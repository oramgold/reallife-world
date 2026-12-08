import { expect, it } from "vitest";
import { HttpReallifeApiClient } from "../../../src/lib/api/httpClient.ts";
import type { components } from "../../supabase/functions/_shared/contract.mts";

it(
  "restores a home after signing back in and keeps home cooking private and coin-neutral over HTTP",
  async () => {
    const base = process.env.SUPABASE_URL!, anon = process.env.SUPABASE_ANON_KEY!;
    const edge = process.env.TABLE_LOOP_EDGE_URL ?? base + "/functions/v1/api";
    const headers = { apikey: anon, "Content-Type": "application/json" };
    const credentials = () => ({
      email: crypto.randomUUID() + "@example.org",
      password: crypto.randomUUID(),
    });
    const sign = async (user: ReturnType<typeof credentials>, returning = false) => {
      const response = await fetch(
        base + "/auth/v1/" + (returning ? "token?grant_type=password" : "signup"),
        {
          method: "POST",
          headers,
          body: JSON.stringify(user),
        },
      );
      expect(response.ok).toBe(true);
      const { access_token: token } = await response.json();
      const client = new HttpReallifeApiClient({ baseUrl: edge, getAccessToken: () => token, anonKey: anon });
      return { client, headers: { ...headers, Authorization: "Bearer " + token } };
    };
    const owner = credentials(), a = await sign(owner), b = await sign(credentials());
    const own = await a.client.resolveMyHomeSpaceId(), other = await b.client.resolveMyHomeSpaceId();
    const path = (id: string) => edge + "/v1/spaces/" + id + "/living";
    const post = (id: string, who: typeof a, op: string, body: object, key = crypto.randomUUID()) =>
      fetch(path(id) + "/" + op, {
        method: "POST",
        headers: { ...who.headers, "Idempotency-Key": key },
        body: JSON.stringify(body),
      });
    expect((await fetch(path(own))).status).toBe(401);
    expect((await post(own, b, "rest", {})).status).toBe(403);
    expect((await fetch(path(other), { headers: a.headers })).status).toBe(403);
    await a.client.runAction({ action_key: "fish.cast", space_id: "00000000-0000-4000-8000-000000000202" });
    // A fish alone cannot turn into marketable stew. Even two mushrooms cannot
    // turn into soup until ordinary kitchen play has unlocked cooking mastery.
    const fishOnly = await post(own, a, "cook", { dish_key: "fish_stew" });
    expect([fishOnly.status, (await fishOnly.json()).code]).toEqual([422, "insufficient_balance"]);
    const forage = { action_key: "forest.forage", space_id: "00000000-0000-4000-8000-000000000301" };
    await a.client.runAction(forage);
    await new Promise((resolve) => setTimeout(resolve, 15_200));
    await a.client.runAction(forage);
    const locked = await post(own, a, "cook", { dish_key: "mushroom_soup" });
    expect([locked.status, (await locked.json()).code]).toEqual([403, "missing_skill"]);
    expect((await a.client.getInventory()).items).toContainEqual({ asset: "ITEM_MUSHROOM", quantity: 2 });
    for (let i = 0; i < 20; i++) {
      await a.client.runAction({
        action_key: "cook.meal",
        space_id: "00000000-0000-4000-8000-000000000101",
      });
    }
    const wallet = await a.client.getWallet();
    for (
      const [op, body] of [["rest", {}], ["read", { book_key: "book.woodcraft" }], ["theme", {
        lightingId: "moonlight",
      }]] as const
    ) {
      expect((await post(own, a, op, body)).status).toBe(200);
    }
    const key = crypto.randomUUID(), cook = () => post(own, a, "cook", { dish_key: "mushroom_soup" }, key);
    const results = await Promise.all([cook(), cook()]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    const [first, replay] = await Promise.all(
      results.map((r) => r.json() as Promise<components["schemas"]["HomeLivingState"]>),
    );
    expect(replay).toEqual(first);
    expect(first).toMatchObject({
      restCount: 1,
      knowledgeXp: 10,
      readBookKeys: ["book.woodcraft"],
      lightingId: "moonlight",
      platedDish: { key: "mushroom_soup", label: "솔숲 버섯 수프", emoji: "🍲" },
    });
    const login = await sign(owner, true);
    expect(await login.client.resolveMyHomeSpaceId()).toBe(own);
    expect(await (await fetch(path(own), { headers: login.headers })).json()).toEqual(first);
    expect((await login.client.getInventory()).items).toContainEqual({
      asset: "ITEM_MUSHROOM_SOUP",
      quantity: 1,
    });
    expect((await login.client.getWallet()).balances.filter((b) => b.kind === "coin")).toEqual(
      wallet.balances.filter((b) => b.kind === "coin"),
    );
    // A single deployed handler must serve both features to the same returning player.
    const missions = await login.client.listO2oMissions();
    const walk = missions.items.find((mission) => mission.key === "o2o.walk_3000")!;
    const checkin = await login.client.checkinO2oMission(walk.id, {});
    expect(checkin.total_stamps).toBe(1);
    const beforeCoins = wallet.balances.find((balance) => balance.asset === "COIN");
    expect((await login.client.getWallet()).balances).toContainEqual(expect.objectContaining({
      asset: "COIN",
      total: (beforeCoins?.total ?? 0) + walk.game_reward.coins,
      redeemable: beforeCoins?.redeemable ?? 0,
    }));
    expect(await (await fetch(path(own), { headers: login.headers })).json()).toEqual(first);
    expect(await (await fetch(path(other), { headers: b.headers })).json()).toMatchObject({
      restCount: 0,
      knowledgeXp: 0,
      lightingId: "warm",
      platedDish: null,
    });
  },
  60_000,
);
