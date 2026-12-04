import { afterAll, expect, it } from "vitest";
import type { components } from "../../supabase/functions/_shared/contract.mts";
import { asUser, balance, db, error, grant, ok, type Player, player, request } from "./harness.mts";

const residentId = (i: number) => "92000000-0000-4000-8000-00000000000" + i;
const path = (i: number, action: string) => "npcs/" + residentId(i) + "/" + action;
const list = (p: Player): Promise<components["schemas"]["NpcListPage"]> => ok(p, "npcs");
const gift = (asset: string) => ({ asset, quantity: 1 });
afterAll(() => db.end());

it("seeds the frontend's residents and reveals only unlocked stories, with KST dates and independent progress", async () => {
  const p = await player(), other = await player();
  const { day, items } = await list(p);
  expect(day).toBe((await db.query("SELECT world.npc_day(now())::text AS day")).rows[0].day);
  expect(items.map((n) => [n.id, n.key, n.name, n.favorite_assets])).toEqual([
    [residentId(1), "npc.doyun", "도윤", ["ITEM_WOOD", "ITEM_HARDWOOD"]],
    [residentId(2), "npc.sora", "소라", ["ITEM_CARROT", "ITEM_BREAD", "ITEM_MUSHROOM"]],
    [residentId(3), "npc.minjae", "민재", ["ITEM_FISH", "ITEM_FISH_STEW", "ITEM_MUSHROOM_SOUP"]],
    [residentId(4), "npc.haneul", "하늘", ["ITEM_SHELL", "ITEM_TABLE", "ITEM_CHAIR"]],
  ]);
  expect(
    items.every((n) =>
      n.affinity === 0 && n.level === 1 && n.max_level === 3 && n.hearts === 0 && !n.talked_today &&
      !n.gifted_today
    ),
  ).toBe(true);
  const chapters = items[0].story_chapters;
  expect(chapters.map((s) => s.unlocked)).toEqual([true, false, false]);
  expect(chapters[1].body).toBe("호감도 Lv.2 달성 시 이야기가 열립니다.");
  const key = crypto.randomUUID(), a = await ok(p, path(1, "talk"), {}, key);
  expect(a).toMatchObject({
    affinity_gained: 10,
    reward_xp: 5,
    npc: { affinity: 10, talked_today: true, gifted_today: false },
  });
  expect(await ok(p, path(1, "talk"), {}, key)).toEqual(a);
  const conflict = await request(p, path(2, "talk"), {}, key);
  expect([conflict.status, (await conflict.json()).code]).toEqual([409, "request_payload_conflict"]);
  await error(p, path(1, "talk"), {}, 409, "already_talked_today");
  expect((await list(other)).items).toEqual(items);
  expect((await ok(other, path(1, "talk"), {})).reward_xp).toBe(5);
  expect((await ok(p, path(2, "talk"), {})).npc.affinity).toBe(10);
});

it("serializes talk and gifts, consumes one item, and grants community XP without any currency posting", async () => {
  const p = await player();
  await grant(p, "ITEM_WOOD", 2);
  await grant(p, "COIN", 23, "verified_game");
  const coinBefore = await balance(p);
  const talkKey = crypto.randomUUID(), giftKey = crypto.randomUUID(), wood = gift("ITEM_WOOD");
  const [one, two, g1, g2] = await Promise.all([
    request(p, path(1, "talk"), {}, talkKey),
    request(p, path(1, "talk"), {}, crypto.randomUUID()),
    request(p, path(1, "gift"), wood, giftKey),
    request(p, path(1, "gift"), wood, giftKey),
  ]);
  expect([one.status, two.status].sort()).toEqual([200, 409]);
  expect((await (one.status === 409 ? one : two).json()).code).toBe("already_talked_today");
  expect([g1.status, g2.status]).toEqual([200, 200]);
  const result = await g1.json();
  expect(await g2.json()).toEqual(result);
  expect(result).toMatchObject({ is_favorite: true, affinity_gained: 25, reward_xp: 10 });
  expect((await list(p)).items[0]).toMatchObject({
    affinity: 35,
    level: 2,
    hearts: 1,
    talked_today: true,
    gifted_today: true,
  });
  await error(p, path(1, "gift"), wood, 409, "already_gifted_today");
  expect((await balance(p, "ITEM_WOOD")).total).toBe(1);
  const normal = await ok(p, path(2, "gift"), wood);
  expect(normal).toMatchObject({ is_favorite: false, affinity_gained: 10, reward_xp: 5 });
  expect((await balance(p, "ITEM_WOOD")).total).toBe(0);
  expect(await balance(p)).toEqual(coinBefore);
  expect(
    (await db.query(
      "SELECT xp::int FROM world.character_skills WHERE character_id=$1 AND skill='community'",
      [p.character],
    )).rows,
  ).toEqual([{ xp: 20 }]);
  expect(
    (await db.query(
      "SELECT asset FROM economy.ledger_transfers t JOIN economy.assets a ON a.code=t.asset WHERE a.kind='coin' AND $1 IN (t.from_account,t.to_account)",
      [p.wallet],
    )).rows,
  ).toEqual([{ asset: "COIN" }]);
});

it("rolls back a failed gift and keeps idempotent failures while a fresh key can spend new inventory", async () => {
  const p = await player(), route = path(3, "gift"), fish = gift("ITEM_FISH"), key = crypto.randomUUID();
  const missing = await request(p, route, fish, key);
  expect([missing.status, (await missing.json()).code]).toEqual([422, "insufficient_inventory"]);
  await grant(p, "ITEM_FISH", 1);
  expect((await request(p, route, fish, key)).status).toBe(422);
  await grant(p, "COIN", 5);
  await error(p, route, gift("COIN"), 422, "insufficient_inventory");
  await error(p, route, gift("unknown"), 422, "insufficient_inventory");
  for (const quantity of [0, -1, 2, 1.5, "1", null]) {
    await error(p, route, { asset: "ITEM_FISH", quantity }, 422, "invalid_gift_quantity");
  }
  await error(p, route, { ...fish, actor: p.id }, 422, "invalid_request");
  expect((await list(p)).items[2]).toMatchObject({ affinity: 0, gifted_today: false });
  // Distinct keys racing to gift cannot both debit the final item.
  const res = await Promise.all([request(p, route, fish), request(p, route, fish)]);
  expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
  expect((await res.find((r) => r.status === 409)!.json()).code).toBe("already_gifted_today");
  expect((await balance(p, "ITEM_FISH")).total).toBe(0);
  await error(p, "npcs/" + crypto.randomUUID() + "/talk", {}, 404, "not_found");
  await error(p, "npcs/" + crypto.randomUUID() + "/gift", fish, 404, "not_found");
  await expect(asUser(p.id, (c) => c.query("UPDATE world.npc_affinity SET affinity=100"))).rejects.toThrow(
    /permission denied/,
  );
});

it("resets the two daily limits at Seoul midnight and applies exact level and heart thresholds", async () => {
  const p = await player();
  expect(
    (await db.query(`SELECT world.npc_day('2026-12-03 14:59:59+00')::text AS before,
    world.npc_day('2026-12-03 15:00:00+00')::text AS after`)).rows[0],
  ).toEqual({ before: "2026-12-03", after: "2026-12-04" });
  const key = crypto.randomUUID(), original = await ok(p, path(1, "talk"), {}, key);
  await grant(p, "ITEM_WOOD", 2);
  await ok(p, path(1, "gift"), gift("ITEM_WOOD"));
  await db.query(
    "UPDATE world.npc_affinity SET talked_day=world.npc_day(now())-1,gifted_day=world.npc_day(now())-1 WHERE character_id=$1",
    [p.character],
  );
  expect((await list(p)).items[0]).toMatchObject({ affinity: 35, talked_today: false, gifted_today: false });
  expect(await ok(p, path(1, "talk"), {}, key)).toEqual(original);
  await ok(p, path(1, "talk"), {});
  const reached = await ok(p, path(1, "gift"), gift("ITEM_WOOD"));
  expect(reached.npc).toMatchObject({ affinity: 70, level: 3, hearts: 3 });
  expect(reached.npc.story_chapters[2]).toMatchObject({ unlocked: true, title: "해든 마을의 집을 짓는 꿈" });
  for (
    const [points, level, hearts] of [
      [19, 1, 0],
      [20, 1, 1],
      [29, 1, 1],
      [30, 2, 1],
      [69, 2, 3],
      [100, 3, 5],
      [125, 3, 5],
    ]
  ) {
    await db.query("UPDATE world.npc_affinity SET affinity=$2 WHERE character_id=$1", [p.character, points]);
    expect((await list(p)).items[0]).toMatchObject({ level, hearts });
  }
});
