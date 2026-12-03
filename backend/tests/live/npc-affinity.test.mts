import { expect, it } from "vitest";
import type { components } from "../../supabase/functions/_shared/contract.mts";

it("talks and gives a gathered item to Doyun through real Auth, Edge and PostgREST", async () => {
  const base = process.env.SUPABASE_URL!,
    api = (process.env.TABLE_LOOP_EDGE_URL ?? base + "/functions/v1/api") + "/v1/";
  const headers = { apikey: process.env.SUPABASE_ANON_KEY!, "Content-Type": "application/json" };
  expect((await fetch(api + "npcs", { headers })).status).toBe(401);
  const signup = await fetch(base + "/auth/v1/signup", {
    method: "POST",
    headers,
    body: JSON.stringify({ email: crypto.randomUUID() + "@example.org", password: crypto.randomUUID() }),
  });
  expect(signup.ok).toBe(true);
  const { access_token } = await signup.json();
  const call = (path: string, body?: object, key = crypto.randomUUID()) =>
    fetch(api + path, {
      method: body ? "POST" : "GET",
      headers: { ...headers, Authorization: "Bearer " + access_token, "Idempotency-Key": key },
      body: JSON.stringify(body),
    });
  const page: components["schemas"]["NpcListPage"] = await (await call("npcs")).json();
  expect(page.items).toHaveLength(4);
  expect(page.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const path = "npcs/" + page.items[0].id, wood = { asset: "ITEM_WOOD", quantity: 1 };
  expect((await call(path + "/gift", wood)).status).toBe(422);
  expect(
    (await call("actions", { action_key: "gather.wood", space_id: "00000000-0000-4000-8000-000000000102" }))
      .status,
  ).toBe(201);
  const coinBalance = async () =>
    (await (await call("wallet")).json()).balances.filter((b: { kind: string }) => b.kind === "coin");
  const coins = await coinBalance();
  const talked = await call(path + "/talk", {});
  expect(talked.status).toBe(200);
  expect(await talked.json()).toMatchObject({
    affinity_gained: 10,
    reward_xp: 5,
    npc: { talked_today: true },
  });
  const key = crypto.randomUUID(), res = await call(path + "/gift", wood, key);
  expect(res.status).toBe(200);
  const result = await res.json();
  expect(result).toMatchObject({
    affinity_gained: 25,
    reward_xp: 10,
    is_favorite: true,
    npc: { affinity: 35, level: 2, gifted_today: true },
  });
  expect(await (await call(path + "/gift", wood, key)).json()).toEqual(result);
  expect((await call(path + "/gift", wood)).status).toBe(409);
  expect(await coinBalance()).toEqual(coins);
});
