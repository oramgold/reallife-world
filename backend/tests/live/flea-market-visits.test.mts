import { expect, it } from "vitest";
import type { components } from "../../supabase/functions/_shared/contract.mts";

const base = process.env.SUPABASE_URL!;
const api = (process.env.TABLE_LOOP_EDGE_URL ?? base + "/functions/v1/api") + "/v1/";
const headers = { apikey: process.env.SUPABASE_ANON_KEY!, "Content-Type": "application/json" };

async function session() {
  const auth = await fetch(base + "/auth/v1/signup", {
    method: "POST",
    headers,
    body: JSON.stringify({ email: crypto.randomUUID() + "@example.org", password: crypto.randomUUID() }),
  });
  expect(auth.ok).toBe(true);
  const { access_token } = await auth.json();
  return async (path: string, body?: object, key = crypto.randomUUID()) => {
    const res = await fetch(api + path, {
      method: body ? "POST" : "GET",
      headers: { ...headers, Authorization: "Bearer " + access_token, "Idempotency-Key": key },
      body: JSON.stringify(body),
    });
    return { status: res.status, data: await res.json() };
  };
}

it("plays a flea market sale, cancellation and neighbor visit through real Auth and PostgREST", async () => {
  const [seller, a, b] = await Promise.all([session(), session(), session()]);
  const market = "00000000-0000-4000-8000-000000000102", stall = "00000000-0000-4000-8000-000000000203";
  for (const send of [seller, a, b]) {
    expect((await send("actions", { action_key: "gather.wood", space_id: market })).status).toBe(201);
  }
  const offer = {
    space_id: stall,
    item: { asset: "ITEM_WOOD", quantity: 1 },
    price: { asset: "COIN", quantity: 25 },
  };
  const cancelled = await seller("listings", offer);
  expect(cancelled.status).toBe(201);
  expect((await seller("listings/" + cancelled.data.id + "/cancel", {})).data.status).toBe("cancelled");
  const { data: listing, status } = await seller("listings", offer);
  expect(status).toBe(201);
  expect((await a("listings?status=active")).data.items).toContainEqual(listing);
  const path = "listings/" + listing.id + "/buy", key = crypto.randomUUID();
  const buyers = [a, b], replies = await Promise.all(buyers.map((send) => send(path, {}, key)));
  expect(replies.map((r) => r.status).sort()).toEqual([200, 409]);
  const i = replies.findIndex((r) => r.status === 200), sale = replies[i].data;
  expect(replies[1 - i].data.code).toBe("listing_not_active");
  expect((await buyers[i](path, {}, key)).data).toEqual(sale);
  expect(sale.settlement).toMatchObject({
    seller_payout: { asset: "COIN", quantity: 23 },
    fee: { asset: "COIN", quantity: 2 },
    item_received: offer.item,
  });
  expect((await seller("wallet")).data.balances).toContainEqual({
    asset: "COIN",
    kind: "coin",
    total: 48,
    redeemable: 0,
    escrowed: 0,
  });

  type Home = components["schemas"]["HomeDirectoryEntry"];
  const homes: Home[] = (await a("homes/directory")).data.items;
  const home = homes.find((h) => h.owner_character_id === listing.seller_character_id)!;
  expect(home).toMatchObject({ owner_name: listing.seller_name, is_mine: false });
  expect((await a("spaces/" + home.space_id)).data.permissions).toEqual(["enter"]);
  const guestbook = "spaces/" + home.space_id + "/guestbook", msg = { message: "🏡".repeat(140) };
  const posted = await a(guestbook, msg, key);
  expect(posted.status).toBe(201);
  expect((await a(guestbook, msg, key)).data).toEqual(posted.data);
  expect((await seller(guestbook)).data.items).toEqual([posted.data]);
  expect((await seller("homes/directory")).data.items[0]).toMatchObject({
    is_mine: true,
    space_id: home.space_id,
    guestbook_count: 1,
  });
}, 30_000);
