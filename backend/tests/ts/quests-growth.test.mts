import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import pg from "pg";
import type * as Harness from "./harness.mts";
import type { Player } from "./harness.mts";
import type { components } from "../../supabase/functions/_shared/contract.mts";

type Quests = components["schemas"]["QuestPage"];
type Quest = components["schemas"]["Quest"];

// Issuance drains the whole coupon queue. Give this story its own stock, worker and
// pre-0007 layout so the test cannot consume another suite's pending reservation.
const admin = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
const url = new URL(process.env.TEST_DATABASE_URL!);
const database = "quest_upgrade_" + crypto.randomUUID().replaceAll("-", "");
url.pathname = "/" + database;
let { act, asUser, balance, db, grant, lots, ok, player, quantity, request } = {} as typeof Harness;
const veteran = crypto.randomUUID();
beforeAll(async () => {
  await admin.connect();
  await admin.query("CREATE DATABASE " + database);
  vi.stubEnv("TEST_DATABASE_URL", url.href);
  try {
    ({ act, asUser, balance, db, grant, lots, ok, player, quantity, request } = await import(
      "./harness.mts"
    ));
  } finally {
    vi.unstubAllEnvs();
  }
  await db.query((await readFile("tests/local_auth_stub.sql", "utf8")).replace(/^CREATE ROLE .*;$/gm, ""));
  const apply = async (file: string) => db.query(await readFile("supabase/migrations/" + file, "utf8"));
  for (
    const file of [
      "0001_economy.sql",
      "0002_wallet_lots.sql",
      "0003_world_loop.sql",
      "0004_review_limits.sql",
      "0005_claims_coupons.sql",
      "0006_expanded_life_activities.sql",
    ]
  ) await apply(file);
  await db.query("INSERT INTO auth.users(id) VALUES($1)", [veteran]);
  await db.query(
    "INSERT INTO world.character_skills SELECT id,'foraging',105 FROM world.characters WHERE owner_id=$1",
    [veteran],
  );
  await db.query(
    `INSERT INTO world.placements(space_id,asset,x,y,rotation,owner_character_id)
    SELECT s.id,'ITEM_BED',14,15,90,c.id FROM world.characters c JOIN world.spaces s ON s.home_character_id=c.id
    WHERE c.owner_id=$1`,
    [veteran],
  );
  await apply("0007_world_quests_growth.sql");
});
afterAll(async () => {
  try {
    await db?.end();
    await admin.query("DROP DATABASE IF EXISTS " + database);
  } finally {
    await admin.end();
  }
});

it("preserves an occupied legacy home edge and unlocks previously earned mastery", async () => {
  const dashboard = await asUser(
    veteran,
    async (c) =>
      (await c.query("SELECT public.growth_read('listQuests',null,'{}') AS v")).rows[0].v as Quests,
  );
  expect(dashboard.home).toMatchObject({ width: 16, height: 16 });
  expect(dashboard.items.find((q) => q.key === "story.home")?.status).toBe("ready");
  expect(
    (await asUser(
      veteran,
      (c) => c.query("SELECT xp FROM world.character_skills WHERE skill='mastery.foraging'"),
    )).rowCount,
  ).toBe(1);
  expect(
    (await db.query("SELECT x,y,rotation FROM world.placements WHERE space_id=$1", [dashboard.home.id])).rows,
  )
    .toEqual([{ x: 14, y: 15, rotation: 90 }]);
});

const room = (n: number) => "00000000-0000-4000-8000-000000000" + n;
const page = (p: Player): Promise<Quests> =>
  asUser(
    p.id,
    async (c) => (await c.query("SELECT public.growth_read('listQuests',null,'{}') AS v")).rows[0].v,
  );
const command = (p: Player, op: string, target: string | null, body = {}, key = crypto.randomUUID()) =>
  asUser(p.id, async (c) =>
    (await c.query(
      "SELECT public.growth_command($1,$2,$3,$4) AS v",
      [op, target, body, key],
    )).rows[0].v);
const mission = async (p: Player, key: string) => (await page(p)).items.find((q) => q.key === key)!;
const claim = (p: Player, q: Quest, key?: ReturnType<typeof crypto.randomUUID>) =>
  command(p, "claimQuest", q.id, {}, key);

it("serializes KST daily claims, keeps the original replay and never issues eligible quest coins", async () => {
  const a = await player(), other = await player();
  const q = await mission(a, "daily.fish");
  expect((await page(a)).items).toHaveLength(8);
  expect((await claim(a, q)).failure).toBe("quest_not_ready");
  await act(a, "fish.cast", room(202));
  const key = crypto.randomUUID();
  const attempts = await Promise.all([claim(a, q, key), claim(a, q, key), claim(a, q)]);
  expect(attempts.filter((r) => !r.replay && r.data?.status === "claimed")).toHaveLength(1);
  const stored = await claim(a, q, key);
  expect(stored.replay).toBe(true);
  expect((await claim(a, q)).failure).toBe("quest_already_claimed");
  expect(await balance(a)).toMatchObject({ total: 25, redeemable: 0 });
  expect((await lots(a)).every((l) => !l.redeemable)).toBe(true);
  expect((await mission(other, "daily.fish")).status).toBe("active");
  expect(
    (await asUser(
      other.id,
      (c) => c.query("SELECT * FROM world.character_quests WHERE character_id=$1", [a.character]),
    )).rowCount,
  ).toBe(0);
  // Move only this fixture's game records across Seoul midnight.
  await db.query(
    "UPDATE world.action_runs SET completed_at=date_trunc('day',now(),'Asia/Seoul')-interval '1 second' WHERE actor=$1",
    [a.character],
  );
  await db.query("UPDATE world.character_quests SET period=period-1 WHERE character_id=$1", [a.character]);
  expect((await mission(a, "daily.fish")).status).toBe("active");
  await act(a, "fish.cast", room(202));
  expect((await claim(a, q)).data.status).toBe("claimed");
  expect(await balance(a)).toMatchObject({ total: 50, redeemable: 0 });
});

it("honors historical story milestones in order and unlocks the usable shell chair recipe", async () => {
  const a = await player(), neighbor = await player(), home = (await page(a)).home;
  const pet = await command(a, "adoptPet", null, { species: "cat" });
  expect(pet.data.species).toBe("cat");
  expect((await mission(a, "story.pet")).status).toBe("locked");
  await grant(a, "ITEM_TABLE", 1);
  await ok(a, "spaces/" + home.id + "/placements", { asset: "ITEM_TABLE", tile: { x: 1, y: 1 } });
  expect((await claim(a, await mission(a, "story.home"))).data.status).toBe("claimed");
  await act(a, "bake.bread", room(206));
  await claim(a, await mission(a, "story.bread"));
  await grant(neighbor, "COIN", 100);
  const order = await ok(neighbor, "orders", {
    space_id: room(104),
    action_key: "craft.table",
    target: quantity("ITEM_TABLE"),
    reward: quantity("COIN", 100),
    expires_at: new Date(Date.now() + 3600000).toISOString(),
  });
  await ok(a, "orders/" + order.id + "/accept", {});
  await grant(a, "ITEM_WOOD", 3);
  const run = await act(a, "craft.table", room(103), { order_id: order.id });
  await ok(a, "orders/" + order.id + "/deliver", { action_run_id: run.id });
  await claim(a, await mission(a, "story.order"));
  await claim(a, await mission(a, "story.pet"));
  expect((await act(a, "woodwork.shell_chair", room(103))).produced).toContainEqual(
    quantity("ITEM_SHELL_CHAIR"),
  );
  await grant(a, "COIN", 2000, "verified_game");
  const offer = (await ok(a, "coupon-offers")).items.find((row: { available_now: number }) =>
    row.available_now > 0
  );
  const redemption = await ok(a, "redemptions", { offer_id: offer.id, price_version: offer.price_version });
  expect(redemption.status).toBe("reserved");
  await db.query("SELECT public.issue_reserved_test_coupons()");
  expect((await claim(a, await mission(a, "story.coupon"))).data.status).toBe("claimed");
  expect((await page(a)).level).toBeGreaterThan(1);
});

it("locks pet ownership and care, consumes a meal once and records bonus XP on gathering and farming", async () => {
  const a = await player(), b = await player(), key = crypto.randomUUID();
  const adopt = await command(a, "adoptPet", null, { species: "dog" }, key), id = adopt.data.id;
  expect((await command(a, "adoptPet", null, { species: "dog" }, key)).data).toEqual(adopt.data);
  expect((await command(a, "adoptPet", null, { species: "cat" })).failure).toBe("pet_already_adopted");
  expect((await command(b, "carePet", id, { activity: "walk" })).failure).toBe("not_found");
  expect((await command(a, "carePet", id, { activity: "feed" })).failure).toBe("insufficient_balance");
  await act(a, "cook.meal", room(101));
  const careKey = crypto.randomUUID(), feed = await command(a, "carePet", id, { activity: "feed" }, careKey);
  expect(feed.data.affinity).toBe(10);
  expect((await command(a, "carePet", id, { activity: "feed" }, careKey)).data).toEqual(feed.data);
  await expect(command(a, "carePet", id, { activity: "walk" })).rejects.toThrow("rate_limited");
  for (let i = 0; i < 2; i++) {
    await db.query("UPDATE world.pets SET last_care_at=now()-interval '31 seconds' WHERE id=$1", [id]);
    await command(a, "carePet", id, { activity: "walk" });
  }
  expect((await page(a)).pet?.level).toBe(2);
  const forage = await act(a, "forest.forage", room(301));
  expect(forage.xp[0].amount).toBe(7);
  expect((await db.query("SELECT result FROM world.action_runs WHERE id=$1", [forage.id])).rows[0].result)
    .toEqual(forage);
  await grant(a, "ITEM_SEED_CARROT", 1);
  expect((await act(a, "farm.plant", room(201))).xp[0].amount).toBe(5);
  expect((await act(a, "fish.cast", room(202))).xp[0].amount).toBe(5);
  await expect(asUser(a.id, (c) => c.query("UPDATE world.pets SET affinity=1000"))).rejects.toThrow(
    /permission denied/,
  );
});

it("charges each home tier atomically, keeps furniture and enforces maximum size", async () => {
  const a = await player(), home = (await page(a)).home;
  expect(home).toMatchObject({ tier: 1, width: 12, height: 10 });
  await grant(a, "COIN", 400);
  expect((await command(a, "upgradeHome", null)).failure).toBe("insufficient_balance");
  expect(await balance(a)).toMatchObject({ total: 400 });
  await grant(a, "ITEM_WOOD", 7);
  const key = crypto.randomUUID();
  const both = await Promise.all([
    command(a, "upgradeHome", null, {}, key),
    command(a, "upgradeHome", null, {}, key),
  ]);
  expect(both[0].data).toEqual(both[1].data);
  expect(both[0].data).toMatchObject({ tier: 2, width: 16, height: 12 });
  await grant(a, "ITEM_CHAIR", 1);
  const chair = await ok(a, "spaces/" + home.id + "/placements", {
    asset: "ITEM_CHAIR",
    tile: { x: 15, y: 11 },
  });
  expect((await command(a, "upgradeHome", null)).data).toMatchObject({ tier: 3, width: 20, height: 14 });
  expect((await command(a, "upgradeHome", null)).failure).toBe("home_max_tier");
  expect((await ok(a, "spaces/" + home.id)).placements).toContainEqual(chair);
  expect(await balance(a)).toMatchObject({ total: 50 });
});

it("unlocks mastery recipes, shortens veteran fishing cooldown and shares the town festival count", async () => {
  const a = await player(), b = await player();
  expect((await request(a, "actions", { action_key: "forest.hardwood", space_id: room(301) })).status).toBe(
    403,
  );
  await db.query("INSERT INTO world.character_skills VALUES ($1,'foraging',95),($1,'fishing',100)", [
    a.character,
  ]);
  await act(a, "forest.forage", room(301));
  expect((await act(a, "forest.hardwood", room(301))).produced).toContainEqual(quantity("ITEM_HARDWOOD"));
  const count = (await page(b)).festival.contributions;
  await act(a, "festival.contribute", room(303));
  expect((await page(b)).festival).toMatchObject({ contributions: count + 1, mine: 0 });
  expect((await page(a)).festival.mine).toBe(1);
  await act(a, "beach.gather_shell", room(302));
  await act(a, "beach.sell_shell", room(302));
  const cast = await act(a, "fish.cast", room(202));
  await db.query("UPDATE world.action_runs SET completed_at=now()-interval '21 seconds' WHERE id=$1", [
    cast.id,
  ]);
  await act(a, "fish.cast", room(202));
  expect((await page(a)).skills.find((s) => s.skill === "fishing")?.level).toBe(3);
});
