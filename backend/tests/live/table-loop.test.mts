import { expect, it } from "vitest";
import type { components } from "../../supabase/functions/_shared/contract.mts";

type Models = components["schemas"];
const base = process.env.SUPABASE_URL!;
const anon = process.env.SUPABASE_ANON_KEY!;
const edge = process.env.TABLE_LOOP_EDGE_URL ?? base + "/functions/v1/api";
async function signUp() {
  const res = await fetch(base + "/auth/v1/signup", {
    method: "POST",
    headers: { apikey: anon, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: crypto.randomUUID() + "@example.org",
      password: crypto.randomUUID() + "!",
    }),
  });
  expect(res.ok).toBe(true);
  const { access_token } = await res.json();
  expect(typeof access_token).toBe("string");
  return access_token as string;
}
async function call<T>(token: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(edge + "/v1/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      apikey: anon,
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
    },
    body: JSON.stringify(body),
  });
  const value = await res.json();
  expect(res.status, JSON.stringify(value)).toBeLessThan(300);
  return value;
}
it(
  "two real Auth sessions commission a table, place it and dine through the Deno HTTP endpoint",
  async () => {
    const space = {
      kitchen: "00000000-0000-4000-8000-000000000101",
      market: "00000000-0000-4000-8000-000000000102",
      workshop: "00000000-0000-4000-8000-000000000103",
      shop: "00000000-0000-4000-8000-000000000104",
    };
    const requester = await signUp(), worker = await signUp();
    const action = (p: string, key: string, id: string, extra: Partial<Models["RunAction"]> = {}) =>
      call<Models["ActionRun"]>(p, "actions", { action_key: key, space_id: id, ...extra });
    for (let round = 0; round < 4; round++) {
      if (round) await new Promise((resolve) => setTimeout(resolve, 30_100));
      await action(requester, "gather.wood", space.market);
      if (round < 2) await action(worker, "gather.wood", space.market);
    }
    const order = await call<Models["Order"]>(requester, "orders", {
      space_id: space.shop,
      action_key: "craft.table",
      target: { asset: "ITEM_TABLE", quantity: 1 },
      reward: { asset: "COIN", quantity: 100 },
      expires_at: new Date(Date.now() + 3600000).toISOString(),
    });
    const path = "orders/" + order.id;
    const accepted = await call<Models["Order"]>(worker, path + "/accept", {});
    const run = await action(worker, "craft.table", space.workshop, { order_id: order.id });
    const delivery = await call<Models["Delivery"]>(worker, path + "/deliver", { action_run_id: run.id });
    expect(delivery.settlement.worker_payout.quantity).toBe(80);
    expect(delivery.settlement.fee.quantity).toBe(20);
    const shop = await call<Models["Space"]>(requester, "spaces/" + space.shop);
    const tiles = Array.from({ length: 256 }, (_, i) => ({ x: i % 16, y: Math.floor(i / 16) }));
    const tile = tiles.find((t) => shop.placements.every((p) => p.tile.x !== t.x || p.tile.y !== t.y));
    expect(tile).toBeDefined();
    const table = await call<Models["Placement"]>(requester, "spaces/" + space.shop + "/placements", {
      asset: "ITEM_TABLE",
      tile,
    });
    const startsAt = Date.now() + 1500;
    const gathering = await call<Models["Gathering"]>(requester, "gatherings", {
      space_id: space.shop,
      title: "저녁",
      capacity: 2,
      starts_at: new Date(startsAt).toISOString(),
      invitee_character_ids: [accepted.worker_character_id],
    });
    await call(worker, "gatherings/" + gathering.id + "/join", {});
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, startsAt - Date.now() + 10)));
    for (const p of [requester, worker]) {
      await action(p, "cook.meal", space.kitchen);
      const meal = await action(p, "meal.eat", space.shop, {
        gathering_id: gathering.id,
        placement_id: table.id,
      });
      expect(meal.consumed).toEqual([{ asset: "ITEM_MEAL", quantity: 1 }]);
    }
  },
  150000,
);

it("applies the same domain bounds at PostgREST without the HTTP handler", async () => {
  const token = await signUp();
  const shop = "00000000-0000-4000-8000-000000000104";
  async function command(op: string, target: string | null, body: unknown) {
    const res = await fetch(base + "/rest/v1/rpc/table_loop_command", {
      method: "POST",
      headers: { apikey: anon, Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ op, target, body, request_key: crypto.randomUUID() }),
    });
    expect(res.ok).toBe(true);
    return (await res.json()).failure;
  }
  expect(await command("placeItem", shop, { asset: "ITEM_TABLE", tile: { x: 16, y: 0 } })).toBe(
    "invalid_request",
  );
  expect(
    await command("createOrder", null, {
      space_id: shop,
      action_key: "craft.table",
      target: { asset: "ITEM_TABLE", quantity: 1 },
      reward: { asset: "COIN", quantity: 100 },
      expires_at: new Date(Date.now() + 8 * 86400000).toISOString(),
    }),
  ).toBe("invalid_expiry");
  expect(
    await command("createGathering", null, {
      space_id: shop,
      title: "식사",
      capacity: 2,
      starts_at: new Date(Date.now() - 60000).toISOString(),
    }),
  ).toBe("invalid_request");
});
