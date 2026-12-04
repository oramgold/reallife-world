import { afterAll, expect, it } from "vitest";
import { asUser, balance, db, error, grant, ok, type Player, player, request } from "./harness.mts";

const initial = {
  themePreset: "warm_wood",
  floorTintHex: null,
  lightingId: "warm",
  prevSnapshot: null,
  restCount: 0,
  restedTodayDay: null,
  knowledgeXp: 0,
  readBookKeys: [],
  platedDish: null,
};
const kitchen = "00000000-0000-4000-8000-000000000101";
async function home(p: Player) {
  const homes = (await ok(p, "homes/directory")).items as { space_id: string; is_mine: boolean }[];
  return "spaces/" + homes.find((h) => h.is_mine)!.space_id + "/living";
}
const inventory = async (p: Player) =>
  Object.fromEntries(
    (await ok(p, "inventory")).items.map((i: { asset: string; quantity: number }) => [i.asset, i.quantity]),
  );
afterAll(() => db.end());

it("restores rest, repeated reading, custom lighting and a one-step undo for the owner alone", async () => {
  const p = await player(), neighbor = await player(), path = await home(p), other = await home(neighbor);
  expect(await ok(p, path)).toEqual(initial);
  const key = crypto.randomUUID();
  expect(await ok(p, path + "/rest", {}, key)).toMatchObject({
    restCount: 1,
    restedTodayDay: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
  });
  expect((await ok(p, path + "/rest", {}, key)).restCount).toBe(1);
  for (const book_key of ["book.woodcraft", "book.woodcraft", "book.lantern_tales", "book.seasonal_cook"]) {
    await ok(p, path + "/read", { book_key });
  }
  const preset = { themePreset: "forest_study", lightingId: "daylight", floorTintHex: "#d5ebd8" };
  await ok(p, path + "/theme", preset);
  await ok(p, path + "/theme", { lightingId: "moonlight", floorTintHex: null });
  expect(await ok(p, path)).toMatchObject({
    restCount: 1,
    knowledgeXp: 40,
    readBookKeys: ["book.woodcraft", "book.lantern_tales", "book.seasonal_cook"],
    themePreset: "forest_study",
    lightingId: "moonlight",
    floorTintHex: null,
    prevSnapshot: preset,
  });
  expect(await ok(p, path + "/theme/undo", {})).toMatchObject({ ...preset, prevSnapshot: null });
  expect((await ok(p, path)).lightingId).toBe("daylight");
  expect(await ok(neighbor, other)).toEqual(initial);
  await error(neighbor, path, undefined, 403, "not_permitted");
  for (
    const [suffix, body] of [
      ["/rest", {}],
      ["/read", { book_key: "book.woodcraft" }],
      ["/cook", { dish_key: "fish_stew" }],
      ["/theme", preset],
      ["/theme/undo", {}],
    ] as const
  ) {
    await error(neighbor, path + suffix, body, 403, "not_permitted");
  }
  expect((await ok(p, path)).knowledgeXp).toBe(40);
  expect(await balance(p)).toMatchObject({ total: 0, redeemable: 0 });
});

it("rejects invalid books, ingredients, non-home spaces and forged state at HTTP and RPC boundaries", async () => {
  const p = await player(), path = await home(p), id = path.split("/")[1];
  await error(p, path + "/read", { book_key: "unknown" }, 422, "invalid_book");
  await error(p, path + "/cook", { dish_key: "unknown" }, 422, "invalid_recipe");
  await error(
    p,
    path + "/cook",
    { dish_key: "fish_stew", ingredient: "COIN", quantity: -1 },
    422,
    "invalid_request",
  );
  await error(p, path + "/theme", { floorTintHex: "#ffffff" }, 422, "invalid_request");
  await error(p, path + "/theme", {}, 422, "invalid_request");
  await error(p, "spaces/" + kitchen + "/living/rest", {}, 404, "not_found");
  await error(p, "spaces/" + crypto.randomUUID() + "/living", undefined, 404, "not_found");
  for (
    const [op, body, code] of [
      ["readAtHome", { book_key: "unknown" }, "invalid_book"],
      ["cookAtHome", { dish_key: "coin" }, "invalid_recipe"],
      ["cookAtHome", { dish_key: "fish_stew", inputs: [] }, "invalid_request"],
      ["setHomeTheme", { lightingId: null }, "invalid_request"],
      ["restAtHome", { character_id: p.character }, "invalid_request"],
    ] as const
  ) {
    const res = await asUser(
      p.id,
      (c) => c.query("SELECT public.living_command($1,$2,$3,$4) result", [op, id, body, crypto.randomUUID()]),
    );
    expect(res.rows[0].result.failure).toBe(code);
  }
  await expect(asUser(p.id, (c) => c.query("SELECT * FROM world.home_living"))).rejects.toThrow(
    /permission denied/,
  );
  expect(await ok(p, path)).toEqual(initial);
});

it("settles each home recipe once on replay and keeps old command results across later dishes", async () => {
  const p = await player(), path = await home(p), cook = path + "/cook", key = crypto.randomUUID();
  await grant(p, "ITEM_MUSHROOM", 4);
  const body = { dish_key: "mushroom_soup" };
  await error(p, cook, body, 403, "missing_skill");
  await db.query(
    "INSERT INTO world.character_skills VALUES($1,'cooking',99) ON CONFLICT(character_id,skill) DO UPDATE SET xp=99",
    [p.character],
  );
  await error(p, cook, body, 403, "missing_skill");
  expect((await inventory(p)).ITEM_MUSHROOM).toBe(4);
  await db.query("UPDATE world.character_skills SET xp=100 WHERE character_id=$1 AND skill='cooking'", [
    p.character,
  ]);
  const responses = await Promise.all([ok(p, cook, body, key), ok(p, cook, body, key)]);
  expect(responses[1]).toEqual(responses[0]);
  expect(responses[0].platedDish).toEqual({ key: "mushroom_soup", label: "솔숲 버섯 수프", emoji: "🍲" });
  expect(await inventory(p)).toMatchObject({ ITEM_MUSHROOM: 2, ITEM_MUSHROOM_SOUP: 1 });
  const conflict = await request(p, cook, { dish_key: "carrot_bread" }, key);
  expect([conflict.status, (await conflict.json()).code]).toEqual([409, "request_payload_conflict"]);
  await grant(p, "ITEM_CARROT", 1);
  expect((await ok(p, cook, { dish_key: "carrot_bread" })).platedDish.key).toBe("carrot_bread");
  expect((await inventory(p)).ITEM_BREAD ?? 0).toBe(0);
  await grant(p, "ITEM_FISH", 1);
  await error(p, cook, { dish_key: "fish_stew" }, 422, "insufficient_balance");
  expect((await inventory(p)).ITEM_FISH).toBe(1);
  expect((await inventory(p)).ITEM_FISH_STEW ?? 0).toBe(0);
  await grant(p, "ITEM_CARROT", 1);
  await ok(p, cook, { dish_key: "fish_stew" });
  expect((await inventory(p)).ITEM_FISH_STEW).toBe(1);
  expect(await ok(p, cook, body, key)).toEqual(responses[0]);
  expect((await ok(p, path)).platedDish.key).toBe("fish_stew");
  expect(await balance(p)).toMatchObject({ total: 0, redeemable: 0 });
  // The original kitchen still requires its original fish AND carrot recipe.
  await grant(p, "ITEM_FISH", 1);
  await error(p, "actions", { action_key: "cook.fish_stew", space_id: kitchen }, 422, "insufficient_balance");
  await grant(p, "ITEM_CARROT", 1);
  expect((await ok(p, "actions", { action_key: "cook.fish_stew", space_id: kitchen })).consumed).toHaveLength(
    2,
  );
});

it("serializes distinct cook intents with one portion, and replays insufficient-balance failures", async () => {
  const p = await player(), path = await home(p), body = { dish_key: "carrot_bread" };
  await grant(p, "ITEM_CARROT", 1);
  const keys = [crypto.randomUUID(), crypto.randomUUID()];
  const results = await Promise.all(keys.map((k) => request(p, path + "/cook", body, k)));
  expect(results.map((r) => r.status).sort()).toEqual([200, 422]);
  const loser = results.findIndex((r) => r.status === 422);
  expect((await results[loser].json()).code).toBe("insufficient_balance");
  await grant(p, "ITEM_CARROT", 1);
  expect((await request(p, path + "/cook", body, keys[loser])).status).toBe(422);
  expect((await inventory(p)).ITEM_BREAD ?? 0).toBe(0);
  expect((await inventory(p)).ITEM_CARROT).toBe(1);
});

it("rolls back a debit and output if plating fails after both transfers, then retries cleanly", async () => {
  const p = await player(),
    path = await home(p),
    cook = path + "/cook",
    key = crypto.randomUUID(),
    body = { dish_key: "fish_stew" };
  await ok(p, path + "/rest", {});
  await grant(p, "ITEM_FISH", 1);
  await grant(p, "ITEM_CARROT", 1);
  // Constraint only affects this synthetic user and only the final UPDATE of the plate.
  const constraint = "qa_plate_" + p.character.replaceAll("-", "");
  await db.query(
    "ALTER TABLE world.home_living ADD CONSTRAINT " + constraint +
      " CHECK (character_id <> '" + p.character + "' OR plated IS NULL)",
  );
  try {
    expect((await request(p, cook, body, key)).status).toBe(422);
    expect(await inventory(p)).toMatchObject({ ITEM_FISH: 1, ITEM_CARROT: 1 });
    expect((await inventory(p)).ITEM_FISH_STEW ?? 0).toBe(0);
    expect((await ok(p, path)).platedDish).toBeNull();
  } finally {
    await db.query("ALTER TABLE world.home_living DROP CONSTRAINT " + constraint);
  }
  expect((await ok(p, cook, body, key)).platedDish.key).toBe("fish_stew");
  expect((await inventory(p)).ITEM_FISH_STEW).toBe(1);
});

it("cannot sell display bread or unpaid stew; a paid-for stew transfers only buyer-funded eligibility", async () => {
  const seller = await player(), buyer = await player(), cook = await home(seller) + "/cook";
  const offer = (asset: string) => ({
    space_id: "00000000-0000-4000-8000-000000000203",
    item: { asset, quantity: 1 },
    price: { asset: "COIN", quantity: 100 },
  });
  await grant(seller, "ITEM_CARROT", 1);
  await ok(seller, cook, { dish_key: "carrot_bread" });
  await error(seller, "listings", offer("ITEM_BREAD"), 422, "insufficient_balance");
  await grant(seller, "ITEM_FISH", 1);
  await error(seller, cook, { dish_key: "fish_stew" }, 422, "insufficient_balance");
  await error(seller, "listings", offer("ITEM_FISH_STEW"), 422, "insufficient_balance");
  await grant(seller, "ITEM_CARROT", 1);
  await ok(seller, cook, { dish_key: "fish_stew" });
  const items = await inventory(seller);
  expect([items.ITEM_CARROT ?? 0, items.ITEM_FISH ?? 0, items.ITEM_FISH_STEW]).toEqual([0, 0, 1]);
  expect(await balance(seller)).toMatchObject({ total: 0, redeemable: 0 });
  const listing = await ok(seller, "listings", offer("ITEM_FISH_STEW"));
  await error(seller, "listings", offer("ITEM_FISH_STEW"), 422, "insufficient_balance");
  await grant(buyer, "COIN", 100, "verified_game");
  await ok(buyer, "listings/" + listing.id + "/buy", {});
  expect(await balance(seller)).toMatchObject({ total: 90, redeemable: 90 });
  expect(await balance(buyer)).toMatchObject({ total: 0, redeemable: 0 });
  expect((await inventory(buyer)).ITEM_FISH_STEW).toBe(1);
});

it("shares configured cooldowns between home and communal cooking in both directions", async () => {
  // Only this transaction sees the synthetic timer; production currently has none on these recipes.
  for (const homeFirst of [true, false]) {
    const p = await player(), id = (await home(p)).split("/")[1];
    await grant(p, "ITEM_FISH", 2);
    await grant(p, "ITEM_CARROT", 2);
    const connection = await db.connect();
    try {
      await connection.query("BEGIN");
      await connection.query(
        "INSERT INTO world.action_timers(action_key,cooldown_seconds,min_wait_seconds) VALUES('cook.fish_stew',60,0)",
      );
      await connection.query("SET LOCAL ROLE authenticated");
      await connection.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [p.id]);
      const homeCook = () =>
        connection.query("SELECT public.living_command('cookAtHome',$1,$2,$3) AS receipt", [id, {
          dish_key: "fish_stew",
        }, crypto.randomUUID()]);
      const communal = () =>
        connection.query("SELECT public.table_loop_command('runAction',NULL,$1,$2) AS receipt", [{
          action_key: "cook.fish_stew",
          space_id: kitchen,
        }, crypto.randomUUID()]);
      const first = await (homeFirst ? homeCook : communal)();
      expect(first.rows[0].receipt.data).toBeTruthy();
      await connection.query("SAVEPOINT retry");
      await expect((homeFirst ? communal : homeCook)()).rejects.toThrow("rate_limited");
      await connection.query("ROLLBACK TO SAVEPOINT retry");
      const inv = await connection.query(
        "SELECT public.table_loop_read('getInventory',NULL,'{}')->'items' AS items",
      );
      for (const asset of ["ITEM_FISH", "ITEM_CARROT", "ITEM_FISH_STEW"]) {
        expect(inv.rows[0].items).toContainEqual({ asset, quantity: 1 });
      }
    } finally {
      await connection.query("ROLLBACK");
      connection.release();
    }
  }
});

it("obeys updated communal input quantities and requires an accessible matching facility", async () => {
  const p = await player(), id = (await home(p)).split("/")[1];
  await grant(p, "ITEM_CARROT", 1);
  await grant(p, "ITEM_FISH", 1);
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const newVersion = async (version: number, facility: string) =>
      c.query(
        `INSERT INTO world.action_defs(key,version,facility,space_kinds,consumes,produces,base_xp)
       SELECT key,$1,$2,space_kinds,jsonb_set(consumes,'{0,quantity}','2'),produces,base_xp
       FROM world.action_defs WHERE key='cook.fish_stew' AND version=1`,
        [version, facility],
      );
    const attempt = async () => {
      await c.query("SET LOCAL ROLE authenticated");
      await c.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [p.id]);
      const res = await c.query("SELECT public.living_command('cookAtHome',$1,$2,$3) receipt", [id, {
        dish_key: "fish_stew",
      }, crypto.randomUUID()]);
      await c.query("RESET ROLE");
      return res.rows[0].receipt.failure;
    };
    await newVersion(2, "stove");
    expect(await attempt()).toBe("insufficient_balance");
    await newVersion(3, "unavailable_home_test_fixture");
    expect(await attempt()).toBe("invalid_facility");
    expect(
      (await c.query("SELECT count(*)::int n FROM world.action_runs WHERE actor=$1", [p.character])).rows[0]
        .n,
    ).toBe(0);
  } finally {
    await c.query("ROLLBACK");
    c.release();
  }
});
