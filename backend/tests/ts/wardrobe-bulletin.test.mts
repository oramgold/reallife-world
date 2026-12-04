import { afterAll, expect, it } from "vitest";
import type { components } from "../../supabase/functions/_shared/contract.mts";
import { asUser, balance, db, error, grant, ok, type Player, player, request } from "./harness.mts";
type Models = components["schemas"];
const wardrobe = (p: Player): Promise<Models["WardrobeState"]> => ok(p, "wardrobe");
const bulletin = (p: Player): Promise<Models["BulletinPage"]> => ok(p, "bulletin");
const purchase = "wardrobe/purchase",
  equip = "wardrobe/equip",
  post = "bulletin/posts",
  cheer = "bulletin/festival/cheer";
afterAll(() => db.end());

it("settles a wardrobe purchase once, spends ordinary lots first, and returns the original equipped state on replay", async () => {
  const p = await player(), before = await wardrobe(p);
  expect(before).toMatchObject({
    equipped: { outfit_key: "outfit.default", hat_key: null, title_badge: null },
    unlocked_keys: ["outfit.default"],
    available_titles: [],
  });
  expect(before.items.map((i) => [i.key, i.price_coins])).toEqual([
    ["outfit.default", 0],
    ["outfit.forest_green", 40],
    ["outfit.sunset_coral", 60],
    ["outfit.ocean_blue", 80],
    ["hat.straw", 50],
    ["hat.crown", 120],
  ]);
  const cape = { item_key: "outfit.forest_green" },
    hat = { item_key: "hat.straw" },
    early = crypto.randomUUID();
  await error(p, purchase, { item_key: "outfit.default" }, 409, "already_owned");
  await error(p, purchase, { item_key: "missing" }, 404, "not_found");
  expect((await request(p, purchase, cape, early)).status).toBe(422);
  expect(await wardrobe(p)).toEqual(before);
  await grant(p, "COIN", 100, "verified_game");
  await grant(p, "COIN", 60);
  const failed = await request(p, purchase, cape, early);
  expect([failed.status, (await failed.json()).code]).toEqual([422, "insufficient_balance"]);
  const keys = [crypto.randomUUID(), crypto.randomUUID()];
  const attempts = await Promise.all(keys.map((k) => request(p, purchase, cape, k)));
  expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);
  const winner = attempts.findIndex((r) => r.ok), bought = await attempts[winner].json();
  expect(bought.equipped.outfit_key).toBe(cape.item_key);
  expect(await balance(p)).toMatchObject({ total: 120, redeemable: 100 });
  const both = await ok(p, purchase, hat);
  expect(both.equipped).toMatchObject({ outfit_key: cape.item_key, hat_key: hat.item_key });
  expect(await balance(p)).toMatchObject({ total: 70, redeemable: 70 });
  expect(await ok(p, purchase, cape, keys[winner])).toEqual(bought);
  expect((await request(p, purchase, hat, keys[winner])).status).toBe(409);
  const spent = (await ok(p, "wallet/entries")).items.filter((e: { direction: string }) =>
    e.direction === "out"
  );
  expect(spent).toMatchObject([{ kind: "consumption", quantity: 50, redeemable_part: 30 }, {
    kind: "consumption",
    quantity: 40,
    redeemable_part: 0,
  }]);
  const burned = await db.query(
    `SELECT sum(t.quantity)::int AS coins FROM economy.ledger_transfers t JOIN economy.accounts a ON a.id=t.to_account WHERE t.from_account=$1 AND t.asset='COIN' AND a.purpose='sink'`,
    [p.wallet],
  );
  expect(burned.rows[0].coins).toBe(90);
});

it("equips only owned matching slots and claimed titles; invalid patches cannot change another slot", async () => {
  const p = await player(), stranger = await player();
  await grant(p, "COIN", 100);
  const owned = await ok(p, purchase, { item_key: "hat.straw" });
  await error(p, equip, { outfit_key: "hat.straw" }, 422, "item_not_owned");
  await error(p, equip, { hat_key: "outfit.default" }, 422, "item_not_owned");
  await error(stranger, equip, { hat_key: "hat.straw" }, 422, "item_not_owned");
  for (const item of ["ITEM_WOOD", "ITEM_FISH", "ITEM_SHELL"]) await grant(p, item, 1);
  const badge = "입문 수집가";
  await error(p, equip, { hat_key: null, title_badge: badge }, 422, "title_not_unlocked");
  expect(await wardrobe(p)).toEqual(owned);
  await ok(p, "codex/91000000-0000-4000-8000-000000000001/claim", {});
  expect(await ok(p, equip, { title_badge: badge })).toMatchObject({
    equipped: { hat_key: "hat.straw", title_badge: badge },
    available_titles: [badge],
  });
  await error(stranger, equip, { title_badge: badge }, 422, "title_not_unlocked");
  expect((await ok(p, equip, { hat_key: null })).equipped).toEqual({
    outfit_key: "outfit.default",
    hat_key: null,
    title_badge: badge,
  });
  expect((await ok(p, equip, { title_badge: null })).equipped.title_badge).toBeNull();
  await expect(asUser(p.id, (c) => c.query("UPDATE world.wardrobe_owned SET item_key='hat.crown'"))).rejects
    .toThrow(/permission denied/);
});

// Isolate the town-wide total and the latest-20 window from other test files.
async function newTown(...players: Player[]) {
  const town =
    (await db.query("INSERT INTO world.towns(name) VALUES('축제 테스트') RETURNING id")).rows[0].id;
  await db.query(
    `INSERT INTO world.season_festival SELECT $1,season_title,season_subtitle,
    world.festival_week(world.npc_day(now())),50,18 FROM world.season_festival WHERE town_id='00000000-0000-4000-8000-000000000001'`,
    [town],
  );
  await db.query("UPDATE world.characters SET town_id=$1 WHERE id=ANY($2::uuid[])", [
    town,
    players.map((p) => p.character),
  ]);
  return town;
}
it("lists only the latest 20 posts in this town and never pays authors", async () => {
  const p = await player(), neighbor = await player(), outsider = await player();
  await newTown(p, neighbor);
  await error(p, post, { message: " \n\t " }, 422, "invalid_bulletin_message");
  await error(p, post, { message: "\u00a0\u2007\ufeff" }, 422, "invalid_bulletin_message");
  await error(p, post, { message: "가".repeat(161) }, 422, "invalid_bulletin_message");
  const key = crypto.randomUUID(), msg = { message: "  " + "🎪".repeat(160) + "  " };
  const copies = await Promise.all([ok(p, post, msg, key), ok(p, post, msg, key)]);
  expect(copies[1]).toEqual(copies[0]);
  expect(copies[0]).toMatchObject({
    message: msg.message.trim(),
    author_character_id: p.character,
    author_name: "마을 주민 " + p.character.slice(0, 8),
  });
  expect((await request(p, post, { message: "다른 내용" }, key)).status).toBe(409);
  const ids: string[] = [];
  for (let i = 0; i < 21; i++) ids.push((await ok(neighbor, post, { message: "소식 " + i })).id);
  const board = await bulletin(p);
  expect(board.posts.map((v) => v.id)).toEqual(ids.slice(-20).reverse());
  expect((await bulletin(outsider)).posts.some((v) => ids.includes(v.id))).toBe(false);
  expect((await ok(p, "wallet/entries")).items).toHaveLength(0);
});

it("serializes the shared weekly goal and daily XP, including KST rollover and cheering at the cap", async () => {
  const p = await player(), b = await player(), c = await player(), town = await newTown(p, b, c);
  expect(await bulletin(p)).toMatchObject({ festival_goal: 50, festival_progress: 18, cheered_today: false });
  const key = crypto.randomUUID(),
    [first, copy] = await Promise.all([ok(p, cheer, {}, key), ok(p, cheer, {}, key)]);
  expect(first).toEqual({ festival_goal: 50, festival_progress: 19, cheered_today: true, reward_xp: 5 });
  expect(copy).toEqual(first);
  await error(p, cheer, {}, 409, "already_cheered_today");
  await db.query("UPDATE world.season_festival SET festival_progress=49 WHERE town_id=$1", [town]);
  const [one, two, other] = await Promise.all([
    request(b, cheer, {}),
    request(b, cheer, {}),
    ok(c, cheer, {}),
  ]);
  expect([one.status, two.status].sort()).toEqual([200, 409]);
  expect(other.festival_progress).toBe(50);
  expect(await bulletin(b)).toMatchObject({ festival_progress: 50, cheered_today: true });
  const xp = async (p: Player) =>
    (await db.query(
      "SELECT xp::int FROM world.character_skills WHERE character_id=$1 AND skill='community'",
      [p.character],
    )).rows[0].xp;
  expect(await Promise.all([xp(p), xp(b), xp(c)])).toEqual([5, 5, 5]);
  expect((await ok(b, "wallet/entries")).items).toHaveLength(0);
  await db.query("UPDATE world.festival_cheers SET cheered_day=cheered_day-1 WHERE character_id=$1", [
    p.character,
  ]);
  await db.query("UPDATE world.season_festival SET week_start=week_start-7 WHERE town_id=$1", [town]);
  expect(await bulletin(p)).toMatchObject({ festival_progress: 0, cheered_today: false });
  expect(await ok(p, cheer, {}, key)).toEqual(first);
  expect((await ok(p, cheer, {})).festival_progress).toBe(1);
  expect(await xp(p)).toBe(10);
  expect(
    (await db.query(`SELECT world.festival_week(world.npc_day('2026-12-06 14:59:59+00'))::text AS before,
    world.festival_week(world.npc_day('2026-12-06 15:00:00+00'))::text AS after`)).rows[0],
  )
    .toEqual({ before: "2026-11-30", after: "2026-12-07" });
});
