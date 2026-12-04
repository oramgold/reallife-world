import { expect, it } from "vitest";
it("plays wardrobe purchases, partial equips, bulletin posts and daily cheers over HTTP", async () => {
  const base = process.env.SUPABASE_URL!,
    api = (process.env.TABLE_LOOP_EDGE_URL ?? base + "/functions/v1/api") + "/v1/";
  const headers = { apikey: process.env.SUPABASE_ANON_KEY!, "Content-Type": "application/json" };
  expect((await fetch(api + "wardrobe", { headers })).status).toBe(401);
  const signup = await fetch(base + "/auth/v1/signup", {
    method: "POST",
    headers,
    body: JSON.stringify({ email: crypto.randomUUID() + "@example.org", password: crypto.randomUUID() }),
  });
  expect(signup.ok).toBe(true);
  const { access_token } = await signup.json();
  const call = async (path: string, body?: object, key = crypto.randomUUID()) => {
    const r = await fetch(api + path, {
      method: body ? "POST" : "GET",
      headers: { ...headers, Authorization: "Bearer " + access_token, "Idempotency-Key": key },
      body: JSON.stringify(body),
    });
    return { status: r.status, data: await r.json() };
  };
  const initial = await call("wardrobe");
  expect(initial.status).toBe(200);
  expect(initial.data.items).toHaveLength(6);
  const item = { item_key: "outfit.forest_green" };
  expect(await call("wardrobe/purchase", item)).toMatchObject({
    status: 422,
    data: { code: "insufficient_balance" },
  });
  for (const [key, suffix] of [["gather.wood", "102"], ["fish.cast", "202"]]) {
    expect(
      (await call("actions", { action_key: key, space_id: "00000000-0000-4000-8000-000000000" + suffix }))
        .status,
    ).toBe(201);
  }
  expect(await call("wardrobe/purchase", item)).toMatchObject({
    status: 200,
    data: { equipped: { outfit_key: item.item_key } },
  });
  expect(await call("wardrobe/equip", { outfit_key: "outfit.default", hat_key: null })).toMatchObject({
    status: 200,
    data: { equipped: { outfit_key: "outfit.default" } },
  });
  const wallet = await call("wallet"), msg = { message: "축제에서 만나요!" }, key = crypto.randomUUID();
  const created = await call("bulletin/posts", msg, key);
  expect(created).toMatchObject({ status: 201, data: msg });
  expect(await call("bulletin/posts", msg, key)).toEqual(created);
  const result = await call("bulletin/festival/cheer", {});
  expect(result).toMatchObject({
    status: 200,
    data: { festival_goal: 50, cheered_today: true, reward_xp: 5 },
  });
  expect(await call("bulletin/festival/cheer", {})).toMatchObject({
    status: 409,
    data: { code: "already_cheered_today" },
  });
  const board = await call("bulletin");
  expect(board.data.posts).toContainEqual(created.data);
  expect(board.data.cheered_today).toBe(true);
  expect((await call("wallet")).data.balances).toEqual(wallet.data.balances);
});
