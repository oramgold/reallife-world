import { afterAll, expect, it } from "vitest";
import {
  act,
  asUser,
  balance,
  db,
  error,
  grant,
  lots,
  ok,
  type Player,
  player,
  quantity,
  request,
} from "./harness.mts";

afterAll(() => db.end());

const room = (n: number) => "00000000-0000-4000-8000-000000000" + n;
const homeFor = async (p: Player) =>
  (await db.query(
    "SELECT id FROM world.spaces WHERE home_character_id=$1",
    [p.character],
  )).rows[0].id as string;

// Advance only this test player's recorded start, keeping real DB timer rules enabled.
async function elapse(p: Player, run: string, seconds: number) {
  await db.query(
    "UPDATE world.action_runs SET completed_at=now()-make_interval(secs=>$3) WHERE id=$1 AND actor=$2",
    [run, p.character, seconds],
  );
}

it("publishes nine destinations through the existing space contract with usable fixtures and doors", async () => {
  const p = await player();
  const { rows } = await db.query(
    `SELECT s.id,s.zone,s.kind,s.is_indoor,s.door_x,s.door_y,parent.tile_width,parent.tile_height
    FROM world.spaces s LEFT JOIN world.spaces parent ON parent.id=s.parent_space_id
    WHERE s.id BETWEEN $1 AND $2 ORDER BY s.id`,
    [room(201), room(209)],
  );
  expect(rows.map((r) => r.zone)).toEqual([
    "farm",
    "pier",
    "stall",
    "alley",
    "burger_interior",
    "bakery",
    "cafe",
    "workshop_interior",
    "neighbor_home",
  ]);
  for (const [index, r] of rows.entries()) {
    expect(r.is_indoor).toBe(index >= 4);
    if (r.is_indoor) {
      expect(r.door_x).toBeGreaterThanOrEqual(0);
      expect(r.door_x).toBeLessThan(r.tile_width);
      expect(r.door_y).toBeGreaterThanOrEqual(0);
      expect(r.door_y).toBeLessThan(r.tile_height);
    }
    expect(await ok(p, "spaces/" + r.id)).toMatchObject({ id: r.id, kind: r.kind });
  }
  const defs = async (n: number) =>
    (await ok(p, "action-defs?space_id=" + room(n))).items.map((d: { key: string }) => d.key);
  expect(await defs(201)).toContain("farm.plant");
  expect(await defs(201)).not.toContain("fish.cast");
  expect(await defs(206)).toContain("bake.bread");
  expect(await defs(208)).toEqual(
    expect.arrayContaining(["woodwork.bed", "woodwork.bookshelf", "woodwork.chair", "woodwork.sofa"]),
  );
});

it("gives each character a private home and places only furniture that fits its free tiles", async () => {
  const a = await player(), b = await player(), home = await homeFor(a);
  expect(await homeFor(b)).not.toBe(home);
  expect((await ok(a, "spaces/" + home)).permissions).toEqual(["enter", "act", "place", "host"]);
  await error(b, "spaces/" + home, undefined, 404, "not_found");
  const countHomes = (p: Player) =>
    asUser(p.id, (c) => c.query("SELECT id FROM world.spaces WHERE home_character_id IS NOT NULL"));
  expect((await countHomes(a)).rows).toEqual([{ id: home }]);
  await grant(a, "ITEM_WOOD", 4);
  await act(a, "woodwork.chair", room(208));
  await act(a, "woodwork.bed", room(103));
  const place = "spaces/" + home + "/placements";
  const chair = { asset: "ITEM_CHAIR", tile: { x: 0, y: 2 } };
  await error(b, place, chair, 403, "not_permitted");
  await error(a, place, { asset: "ITEM_BED", tile: { x: 15, y: 0, rotation: 90 } }, 422, "invalid_request");
  expect(await ok(a, place, { asset: "ITEM_BED", tile: { x: 0, y: 0, rotation: 90 } })).toMatchObject({
    facility_kind: "decor",
  });
  await error(a, place, { ...chair, tile: { x: 1, y: 0 } }, 409, "tile_occupied");
  expect(await ok(a, place, chair)).toMatchObject({ owner_character_id: a.character });
  expect(
    (await asUser(b.id, (c) => c.query("SELECT * FROM world.placements WHERE space_id=$1", [home]))).rows,
  ).toEqual([]);
});

it("serializes simultaneous casts and rolls back the limited attempt including fish and XP", async () => {
  const p = await player(), body = { action_key: "fish.cast", space_id: room(202) };
  const results = await Promise.all([request(p, "actions", body), request(p, "actions", body)]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 429]);
  const limited = results.find((r) => r.status === 429)!;
  expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
  expect(await balance(p)).toMatchObject({ total: 15, redeemable: 0 });
  expect((await ok(p, "inventory")).items).toEqual([quantity("ITEM_FISH")]);
  expect(
    (await db.query("SELECT xp::int FROM world.character_skills WHERE character_id=$1 AND skill='fishing'", [
      p.character,
    ])).rows,
  ).toEqual([{ xp: 5 }]);
  await elapse(p, (await results.find((r) => r.ok)!.json()).id, 31);
  await act(p, "fish.cast", room(202));
  expect(await lots(p)).toMatchObject([{ redeemable: false, remaining: 15 }, {
    redeemable: false,
    remaining: 15,
  }]);
  expect((await asUser(p.id, (c) => c.query("SELECT action_key FROM world.action_timers"))).rowCount).toBe(3);
  await expect(asUser(p.id, (c) => c.query("UPDATE world.action_timers SET cooldown_seconds=0"))).rejects
    .toThrow(/permission denied/);
});

it("matches a matured pickup or planting once per actor and uses the normal food effect queue", async () => {
  const a = await player(), other = await player();
  const pickup = await act(a, "errand.pickup", room(203));
  const deliver = { action_key: "errand.deliver", space_id: room(209) };
  await grant(other, "ITEM_PARCEL", 1);
  await error(other, "actions", deliver, 422, "invalid_inputs");
  await error(a, "actions", deliver, 429, "rate_limited");
  expect((await ok(a, "inventory")).items).toContainEqual(quantity("ITEM_PARCEL"));
  await elapse(a, pickup.id, 16);
  const delivered = await ok(a, "actions", deliver);
  expect(delivered.produced).toContainEqual(quantity("COIN", 20));
  expect(await balance(a)).toMatchObject({ total: 25, redeemable: 0 });
  expect((await lots(a)).every((r) => !r.redeemable)).toBe(true);
  await grant(a, "ITEM_PARCEL", 1);
  await error(a, "actions", deliver, 422, "invalid_inputs");
  const plant = await act(a, "farm.plant", room(201));
  const harvest = { action_key: "farm.harvest", space_id: room(201) };
  await error(a, "actions", harvest, 429, "rate_limited");
  await elapse(a, plant.id, 61);
  const crop = await ok(a, "actions", harvest);
  expect(
    (await db.query("SELECT prior_run_id FROM world.action_runs WHERE id=$1", [crop.id])).rows[0]
      .prior_run_id,
  ).toBe(plant.id);
  await act(a, "bake.bread", room(206));
  await act(a, "fish.cast", room(202));
  await act(a, "cook.fish_stew", room(205));
  for (const asset of ["ITEM_BREAD", "ITEM_FISH_STEW"]) {
    await act(a, "meal.eat", room(207), { inputs: [quantity(asset)] });
  }
  expect((await ok(a, "effects")).items).toMatchObject([{ source_asset: "ITEM_BREAD", remaining_uses: 1 }, {
    source_asset: "ITEM_FISH_STEW",
    remaining_uses: 2,
  }]);
});

it("caps daily produce-sale coins at 300 and keeps every issued lot ineligible", async () => {
  const a = await player();
  await grant(a, "ITEM_CARROT", 16);
  for (let i = 0; i < 15; i++) await act(a, "market.sell_produce", room(203));
  const extra = await act(a, "market.sell_produce", room(203));
  expect(extra.produced).toEqual([]);
  expect(await balance(a)).toMatchObject({ total: 300, redeemable: 0 });
  expect((await lots(a)).every((r) => !r.redeemable)).toBe(true);
});
