import { afterAll, expect, it } from "vitest";
import type { components } from "../../supabase/functions/_shared/contract.mts";
import {
  asUser,
  balance,
  db,
  error,
  lots,
  ok,
  player,
  request,
} from "./harness.mts";

const path = "o2o-missions";
const checkin = (id: string) => path + "/" + id + "/checkin";
const rewards = [
  ["o2o.walk_3000", "walk", 30, 15, "foraging", "ITEM_WOOD"],
  ["o2o.eco_tumbler", "cafe", 25, 15, "community", "ITEM_BREAD"],
  ["o2o.local_dining", "dining", 35, 15, "cooking", "ITEM_MEAL_BURGER"],
  ["o2o.bookstore_visit", "culture", 25, 20, "codex", null],
] as const;
afterAll(() => db.end());

it("settles all four catalog rewards into non-redeemable lots, codex items, skills and stamps", async () => {
  const p = await player();
  const initial: components["schemas"]["O2oMissionPage"] = await ok(p, path);
  expect(initial.total_stamps).toBe(0);
  expect(initial.items).toHaveLength(4);
  expect(initial.day).toBe(
    (await db.query(
      "SELECT (now() AT TIME ZONE 'Asia/Seoul')::date::text AS day",
    )).rows[0].day,
  );
  for (
    const [i, [key, category, coins, xp, skill, item]] of rewards.entries()
  ) {
    const mission = initial.items[i];
    expect(mission).toMatchObject({
      id: "94000000-0000-4000-8000-00000000000" + (i + 1),
      key,
      category,
      completed_today: false,
      game_reward: { coins, xp, skill, item, stamps: 1, redeemable: false },
    });
    expect(await ok(p, checkin(mission.id), {})).toMatchObject({
      total_stamps: i + 1,
      mission: { ...mission, completed_today: true },
    });
  }
  expect(await balance(p)).toMatchObject({ total: 115, redeemable: 0 });
  expect((await lots(p)).map((l) => l.redeemable)).toEqual([
    false,
    false,
    false,
    false,
  ]);
  const entries = (await ok(p, "wallet/entries")).items.filter((
    e: { asset: string },
  ) => e.asset === "COIN");
  expect(entries).toHaveLength(4);
  expect(
    entries.every((e: { redeemable_part: number }) => e.redeemable_part === 0),
  ).toBe(true);
  const codex: components["schemas"]["CodexPage"] = await ok(p, "codex");
  expect(codex.discovered_count).toBe(3);
  expect(
    codex.entries.filter((e) => e.discovered).map((e) => [e.asset, e.count]),
  ).toEqual([
    ["ITEM_WOOD", 1],
    ["ITEM_BREAD", 1],
    ["ITEM_MEAL_BURGER", 1],
  ]);
  expect(
    (await db.query(
      "SELECT skill,xp::int FROM world.character_skills WHERE character_id=$1 ORDER BY skill",
      [p.character],
    )).rows,
  )
    .toEqual([{ skill: "codex", xp: 20 }, { skill: "community", xp: 15 }, {
      skill: "cooking",
      xp: 15,
    }, { skill: "foraging", xp: 15 }]);
  expect((await ok(p, path)).total_stamps).toBe(4);
});

it("serializes concurrent checkins, replays the original response, and scopes request keys to payloads", async () => {
  const p = await player(), peer = await player();
  const [walk, cafe] = (await ok(p, path)).items;
  const first = crypto.randomUUID(), second = crypto.randomUUID();
  const results = await Promise.all(
    [first, second].map((key) => request(p, checkin(walk.id), {}, key)),
  );
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const winner = results[0].status === 200 ? 0 : 1;
  const receipt = await results[winner].json();
  expect((await results[1 - winner].json()).code).toBe(
    "already_checked_in_today",
  );
  const goodKey = [first, second][winner], badKey = [first, second][1 - winner];
  await ok(p, checkin(cafe.id), {});
  expect(await ok(p, checkin(walk.id), {}, goodKey)).toEqual(receipt);
  for (
    const [id, body] of [[cafe.id, {}], [walk.id, {
      proof_note: "changed",
    }]] as const
  ) {
    const conflict = await request(p, checkin(id), body, goodKey);
    expect([conflict.status, (await conflict.json()).code]).toEqual([
      409,
      "request_payload_conflict",
    ]);
  }
  // A completed previous day is eligible again, while old keys keep their first results.
  await db.query(
    "UPDATE world.o2o_checkins SET day=day-1 WHERE character_id=$1",
    [p.character],
  );
  expect(
    (await ok(p, path)).items.every((m: { completed_today: boolean }) =>
      !m.completed_today
    ),
  ).toBe(true);
  expect((await request(p, checkin(walk.id), {}, badKey)).status).toBe(409);
  expect((await ok(p, checkin(walk.id), {})).total_stamps).toBe(3);
  expect((await ok(peer, checkin(walk.id), {}, goodKey)).total_stamps).toBe(1);
});

it("limits notes to 140 Unicode characters and rejects direct RPC reward or identity overrides", async () => {
  const p = await player(), [m] = (await ok(p, path)).items;
  const note = "🌍".repeat(140);
  await error(p, checkin(crypto.randomUUID()), {}, 404, "not_found");
  await error(
    p,
    checkin(m.id),
    { proof_note: note + "a" },
    422,
    "invalid_proof_note",
  );
  const direct = (body: object) =>
    asUser(p.id, (client) =>
      client.query(
        "SELECT public.o2o_command('checkinO2oMission',$1,$2,$3) AS result",
        [m.id, body, crypto.randomUUID()],
      ));
  expect((await direct({ proof_note: note + "a" })).rows[0].result.failure)
    .toBe("invalid_proof_note");
  await expect(direct({ actor: p.id, redeemable: true })).rejects.toThrow(
    "invalid_request",
  );
  await expect(
    asUser(p.id, (c) => c.query("SELECT proof_note FROM world.o2o_checkins")),
  ).rejects.toThrow(/permission denied/);
  expect((await ok(p, path)).total_stamps).toBe(0);
  await ok(p, checkin(m.id), { proof_note: note });
  expect(
    (await db.query(
      "SELECT proof_note FROM world.o2o_checkins WHERE character_id=$1",
      [p.character],
    )).rows,
  )
    .toEqual([{ proof_note: note }]);
});

it("rolls back coin and item transfers if granting XP fails, so the same command can retry", async () => {
  const p = await player(),
    [walk] = (await ok(p, path)).items,
    key = crypto.randomUUID();
  // Force an error after both transfers, scoped to this character without changing shared reward rules.
  await db.query(
    "INSERT INTO world.character_skills VALUES ($1,'foraging',9223372036854775807)",
    [p.character],
  );
  const failed = await request(p, checkin(walk.id), {}, key);
  expect(failed.ok).toBe(false);
  expect((await ok(p, path)).total_stamps).toBe(0);
  expect(await lots(p)).toHaveLength(0);
  expect((await ok(p, "codex")).discovered_count).toBe(0);
  expect((await ok(p, "wallet/entries")).items).toHaveLength(0);
  await db.query(
    "UPDATE world.character_skills SET xp=0 WHERE character_id=$1 AND skill='foraging'",
    [p.character],
  );
  expect((await ok(p, checkin(walk.id), {}, key)).total_stamps).toBe(1);
  expect(await balance(p)).toMatchObject({ total: 30, redeemable: 0 });
});
