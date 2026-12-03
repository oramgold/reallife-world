import { afterAll, expect, it } from "vitest";
import type { components } from "../../supabase/functions/_shared/contract.mts";
import { asUser, balance, db, error, grant, ok, type Player, player, request } from "./harness.mts";

type Page = components["schemas"]["CodexPage"];
const page = (p: Player): Promise<Page> => ok(p, "codex");
const claim = (id: string) => "codex/" + id + "/claim";
afterAll(() => db.end());

it("shows the ordered 15-entry catalog, cumulative wallet receipts and only personal-home furniture", async () => {
  const p = await player(), neighbor = await player();
  const empty = await page(p);
  expect(empty).toMatchObject({ discovered_count: 0, total_count: 15, titles: [] });
  expect(empty.entries.map((e) => e.category)).toEqual(
    ["forage_fish", "crops_cooking", "furniture"].flatMap((k) => Array(5).fill(k)),
  );
  expect(empty.entries.every((e) => !e.discovered && e.count === 0 && e.first_discovered_at === null)).toBe(
    true,
  );
  await grant(p, "ITEM_TABLE", 2);
  const first = (await page(p)).entries.find((e) => e.asset === "ITEM_TABLE")!;
  expect(first).toMatchObject({ count: 2, discovered: true });
  const home =
    (await db.query("SELECT id FROM world.spaces WHERE home_character_id=$1", [p.character])).rows[0].id;
  await ok(p, "spaces/" + home + "/placements", { asset: "ITEM_TABLE", tile: { x: 0, y: 0 } });
  expect((await page(p)).entries.find((e) => e.asset === "ITEM_TABLE")).toEqual(first);
  await grant(p, "ITEM_MEAL_BURGER", 1);
  await ok(p, "actions", {
    action_key: "meal.eat",
    space_id: "00000000-0000-4000-8000-000000000101",
    inputs: [{ asset: "ITEM_MEAL_BURGER", quantity: 1 }],
  });
  expect((await page(p)).entries.find((e) => e.asset === "ITEM_MEAL_BURGER")).toMatchObject({
    count: 1,
    discovered: true,
  });
  expect((await page(neighbor)).discovered_count).toBe(0);
});

it("counts distinct species by category, caps progress, and posts titles, XP and nonredeemable lots exactly once", async () => {
  const p = await player();
  const before = await page(p), path = claim(before.milestones[0].id);
  const early = crypto.randomUUID();
  expect((await request(p, path, {}, early)).status).toBe(422);
  await grant(p, "ITEM_WOOD", 20);
  expect((await page(p)).milestones[0].progress).toBe(1);
  for (
    const asset of [
      "ITEM_HARDWOOD",
      "ITEM_FISH",
      "ITEM_SHELL",
      "ITEM_CARROT",
      "ITEM_BREAD",
      "ITEM_FISH_STEW",
      "ITEM_TABLE",
      "ITEM_BED",
      "ITEM_SOFA",
    ]
  ) {
    await grant(p, asset, 1);
  }
  const ready = await page(p);
  expect(ready.discovered_count).toBe(10);
  expect(ready.milestones.map((m) => [m.key, m.progress, m.status, m.reward.coins, m.reward.xp])).toEqual([
    ["codex.first3", 3, "ready", 15, 15],
    ["codex.forage3", 3, "ready", 20, 20],
    ["codex.cooking3", 3, "ready", 20, 20],
    ["codex.furniture3", 3, "ready", 25, 25],
  ]);
  const stillEarly = await request(p, path, {}, early);
  expect([stillEarly.status, (await stillEarly.json()).code]).toEqual([422, "milestone_not_ready"]);
  const key = crypto.randomUUID();
  const parallel = await Promise.all([
    request(p, path, {}, key),
    request(p, path, {}, key),
    request(p, path, {}),
  ]);
  // Distinct keys race. Exactly one command wins, and both same-key callers get the identical result.
  expect(parallel[0].status).toBe(parallel[1].status);
  expect(await parallel[0].json()).toEqual(await parallel[1].json());
  expect([parallel[0].status, parallel[2].status].sort()).toEqual([200, 409]);
  const conflict = await request(p, claim(ready.milestones[1].id), {}, key);
  expect([conflict.status, (await conflict.json()).code]).toEqual([409, "request_payload_conflict"]);
  await error(p, path, {}, 409, "milestone_already_claimed");
  for (const m of ready.milestones.slice(1)) {
    expect(await ok(p, claim(m.id), {})).toEqual({ ...m, status: "claimed" });
  }
  expect((await page(p)).titles).toEqual(["입문 수집가", "자연 탐험가", "해든 미식가", "인테리어 장인"]);
  expect(await balance(p)).toMatchObject({ total: 80, redeemable: 0 });
  const lots = await db.query(
    "SELECT redeemable,remaining::int FROM economy.wallet_lots WHERE account_id=$1 ORDER BY id",
    [p.wallet],
  );
  expect(lots.rows).toEqual([15, 20, 20, 25].map((remaining) => ({ redeemable: false, remaining })));
  const entries = (await ok(p, "wallet/entries")).items.filter((e: { asset: string }) => e.asset === "COIN");
  expect(entries.map((e: { redeemable_part: number }) => e.redeemable_part)).toEqual([0, 0, 0, 0]);
  const xp = await db.query(
    "SELECT xp::int FROM world.character_skills WHERE character_id=$1 AND skill='codex'",
    [p.character],
  );
  expect(xp.rows).toEqual([{ xp: 80 }]);
});

it("replays unknown milestone failures, separates characters and enforces RPC ownership", async () => {
  const a = await player(), b = await player(), missing = crypto.randomUUID(), key = crypto.randomUUID();
  const path = claim((await page(a)).milestones[0].id);
  for (let i = 0; i < 2; i++) {
    const res = await request(a, claim(missing), {}, key);
    expect([res.status, (await res.json()).code]).toEqual([404, "not_found"]);
  }
  expect((await request(a, path, {}, key)).status).toBe(409);
  expect((await request(b, path, {}, key)).status).toBe(422);
  await error(a, path, { character_id: b.character }, 422, "invalid_request");
  await expect(asUser(a.id, (c) => c.query("SELECT * FROM world.codex_claims"))).rejects.toThrow(
    /permission denied/,
  );
});
