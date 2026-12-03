import { expect, it } from "vitest";
const base = process.env.SUPABASE_URL!;
const api = (process.env.TABLE_LOOP_EDGE_URL ?? base + "/functions/v1/api") + "/v1/";
const headers = { apikey: process.env.SUPABASE_ANON_KEY!, "Content-Type": "application/json" };
it("plays the new quest and pet API through a real user session", async () => {
  const signup = await fetch(base + "/auth/v1/signup", {
    method: "POST",
    headers,
    body: JSON.stringify({ email: crypto.randomUUID() + "@example.org", password: crypto.randomUUID() }),
  });
  expect(signup.ok).toBe(true);
  const token = (await signup.json()).access_token;
  async function call(path: string, body?: object, key = crypto.randomUUID()) {
    return fetch(api + path, {
      method: body ? "POST" : "GET",
      headers: { ...headers, Authorization: "Bearer " + token, "Idempotency-Key": key },
      body: JSON.stringify(body),
    });
  }
  expect((await fetch(api + "quests", { headers })).status).toBe(401);
  const list = await call("quests");
  expect(list.status).toBe(200);
  const dashboard = await list.json();
  expect(dashboard.home).toMatchObject({ tier: 1, width: 12, height: 10 });
  const quest = dashboard.items.find((q: { key: string }) => q.key === "daily.fish");
  const path = "quests/" + quest.id + "/claim";
  expect((await call(path, {})).status).toBe(409);
  expect(
    (await call("actions", { action_key: "fish.cast", space_id: "00000000-0000-4000-8000-000000000202" }))
      .status,
  ).toBe(201);
  const key = crypto.randomUUID();
  const first = await call(path, {}, key);
  expect(first.status).toBe(200);
  const reward = await first.json();
  expect(reward).toMatchObject({ status: "claimed", reward: { coins: 10, xp: 10 } });
  expect(await (await call(path, {}, key)).json()).toEqual(reward);
  expect((await (await call("wallet")).json()).balances.find((b: { asset: string }) => b.asset === "COIN"))
    .toMatchObject({ total: 25, redeemable: 0 });
  expect((await call("pets/adopt", { species: "dog", user_id: crypto.randomUUID() })).status).toBe(422);
  const adoption = await call("pets/adopt", { species: "dog" });
  expect(adoption.status).toBe(201);
  const pet = await adoption.json(), care = "pets/" + pet.id + "/care";
  expect((await call(care, { activity: "walk" })).status).toBe(200);
  const early = await call(care, { activity: "walk" });
  expect(early.status).toBe(429);
  expect(Number(early.headers.get("Retry-After"))).toBeGreaterThan(0);
  expect((await call("home/upgrade", {})).status).toBe(422);
});
