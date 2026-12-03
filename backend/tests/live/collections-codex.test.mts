import { expect, it } from "vitest";
import type { components } from "../../supabase/functions/_shared/contract.mts";

it("collects three different items through live actions and replays one milestone payout", async () => {
  const base = process.env.SUPABASE_URL!;
  const api = (process.env.TABLE_LOOP_EDGE_URL ?? base + "/functions/v1/api") + "/v1/";
  const headers = { apikey: process.env.SUPABASE_ANON_KEY!, "Content-Type": "application/json" };
  expect((await fetch(api + "codex", { headers })).status).toBe(401);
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
  const initial = await call("codex");
  expect(initial.status).toBe(200);
  const page: components["schemas"]["CodexPage"] = await initial.json();
  expect(page.total_count).toBe(15);
  const path = "codex/" + page.milestones[0].id + "/claim", early = crypto.randomUUID();
  expect((await call(path, {}, early)).status).toBe(422);
  for (const [key, suffix] of [["gather.wood", "102"], ["fish.cast", "202"], ["beach.gather_shell", "302"]]) {
    const run = await call("actions", {
      action_key: key,
      space_id: "00000000-0000-4000-8000-000000000" + suffix,
    });
    expect(run.status, JSON.stringify(await run.json())).toBe(201);
  }
  expect((await call(path, {}, early)).status).toBe(422);
  const key = crypto.randomUUID(), result = await call(path, {}, key);
  expect(result.status).toBe(200);
  const reward = await result.json();
  expect(reward).toMatchObject({
    status: "claimed",
    reward: { coins: 15, xp: 15, title_badge: "입문 수집가" },
  });
  expect(await (await call(path, {}, key)).json()).toEqual(reward);
  expect((await call(path, {})).status).toBe(409);
  expect(await (await call("codex")).json()).toMatchObject({ discovered_count: 3, titles: ["입문 수집가"] });
});
