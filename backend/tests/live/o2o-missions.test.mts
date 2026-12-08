import { expect, it } from "vitest";
import { HttpReallifeApiClient } from "../../../src/lib/api/httpClient.ts";

it("checks in from the PR #26 HTTP client with one journal credit across retries", async () => {
  const base = process.env.SUPABASE_URL!,
    anonKey = process.env.SUPABASE_ANON_KEY!;
  const endpoint = process.env.TABLE_LOOP_EDGE_URL ??
    base + "/functions/v1/api";
  const anonymous = new HttpReallifeApiClient({ baseUrl: endpoint, anonKey });
  await expect(anonymous.listO2oMissions()).rejects.toMatchObject({
    status: 401,
  });

  const signup = await fetch(base + "/auth/v1/signup", {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: crypto.randomUUID() + "@example.org",
      password: crypto.randomUUID(),
    }),
  });
  expect(signup.ok).toBe(true);
  const { access_token } = await signup.json();
  const client = new HttpReallifeApiClient({
    baseUrl: endpoint,
    anonKey,
    getAccessToken: () => access_token,
  });
  const initial = await client.listO2oMissions();
  expect(initial.total_stamps).toBe(0);
  expect(initial.items).toHaveLength(4);
  const walk = initial.items[0], opts = { idempotencyKey: crypto.randomUUID() };
  const note = { proof_note: "해든 공원 산책" };
  const result = await client.checkinO2oMission(walk.id, note, opts);
  expect(result).toMatchObject({
    total_stamps: 1,
    mission: { ...walk, completed_today: true },
  });
  expect(await client.checkinO2oMission(walk.id, note, opts)).toEqual(result);
  await expect(client.checkinO2oMission(walk.id, note)).rejects.toMatchObject({
    status: 409,
    code: "already_checked_in_today",
  });
  expect(
    (await client.listO2oMissions()).items.filter((m) => m.completed_today),
  ).toEqual([result.mission]);
  expect((await client.getWallet()).balances).toContainEqual(
    expect.objectContaining({
      asset: "COIN",
      total: 30,
      redeemable: 0,
    }),
  );
  expect(
    (await client.listWalletEntries()).items.filter((e) => e.asset === "COIN"),
  ).toEqual([
    expect.objectContaining({
      quantity: 30,
      direction: "in",
      redeemable_part: 0,
    }),
  ]);
});
