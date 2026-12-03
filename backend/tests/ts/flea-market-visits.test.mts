import { afterAll, expect, it } from "vitest";
import { asUser, balance, db, error, grant, ok, player, quantity, request } from "./harness.mts";
import type { components } from "../../supabase/functions/_shared/contract.mts";

const stall = "00000000-0000-4000-8000-000000000203";
const offer = (price: number, n = 1) => ({
  space_id: stall,
  item: quantity("ITEM_WOOD", n),
  price: quantity("COIN", price),
  note: "목재",
});
afterAll(() => db.end());

it("locks a listing against concurrent buyers and accounts for every mixed-lot coin and item", async () => {
  const seller = await player(), buyers = [await player(), await player()];
  await grant(seller, "ITEM_WOOD", 2);
  for (const buyer of buyers) {
    await grant(buyer, "COIN", 42);
    await grant(buyer, "COIN", 100, "verified_game");
  }
  const key = crypto.randomUUID(), body = offer(101, 2);
  const listing = await ok(seller, "listings", body, key);
  expect(await ok(seller, "listings", body, key)).toEqual(listing);
  expect((await request(seller, "listings", offer(102, 2), key)).status).toBe(409);
  expect(await balance(seller, "ITEM_WOOD")).toMatchObject({ total: 0, escrowed: 2 });
  expect((await ok(seller, "listings?status=active")).items).toContainEqual(listing);
  const path = "listings/" + listing.id + "/buy", buyKey = crypto.randomUUID();
  await error(seller, path, {}, 409, "cannot_buy_own_listing");
  const replies = await Promise.all(buyers.map((p) => request(p, path, {}, buyKey)));
  expect(replies.map((r) => r.status).sort()).toEqual([200, 409]);
  const winner = replies.findIndex((r) => r.status === 200);
  expect(await replies[1 - winner].json()).toMatchObject({ code: "listing_not_active" });
  const sale = await replies[winner].json();
  expect(sale).toMatchObject({
    listing: { status: "sold" },
    settlement: {
      fee: quantity("COIN", 10),
      seller_payout: quantity("COIN", 91),
      item_received: quantity("ITEM_WOOD", 2),
    },
  });
  expect(await ok(buyers[winner], path, {}, buyKey)).toEqual(sale);
  // 42 ordinary + 59 eligible paid. Only floor(59*91/101) = 53 stays eligible.
  expect(await balance(seller)).toMatchObject({ total: 91, redeemable: 53 });
  expect(await balance(buyers[winner])).toMatchObject({ total: 41, redeemable: 41 });
  expect(await balance(buyers[1 - winner])).toMatchObject({ total: 142, redeemable: 100 });
  expect(await balance(buyers[winner], "ITEM_WOOD")).toMatchObject({ total: 2 });
  expect(await balance(seller, "ITEM_WOOD")).toMatchObject({ total: 0, escrowed: 0 });
  const received = await db.query(
    `SELECT sum(t.quantity)::int fee FROM economy.ledger_transfers t
    JOIN economy.accounts a ON a.id=t.to_account WHERE a.purpose='sink' AND t.journal_id=$1`,
    [sale.settlement.journal_id],
  );
  expect(received.rows[0].fee).toBe(10);
  expect((await db.query("SELECT * FROM economy.wallet_lot_audit WHERE NOT valid")).rows).toEqual([]);
  await error(seller, "listings/" + listing.id + "/cancel", {}, 409, "listing_not_active");
});

it.each([[1, 0, 0], [9, 9, 9], [10, 10, 9], [19, 1, 0]])(
  "settles price %i paid with %i eligible coins and credits %i eligible",
  async (price, eligible, expected) => {
    const seller = await player(), buyer = await player();
    await grant(seller, "ITEM_WOOD", 1);
    if (eligible) await grant(buyer, "COIN", eligible, "verified_game");
    if (price > eligible) await grant(buyer, "COIN", price - eligible);
    const listing = await ok(seller, "listings", offer(price));
    const sale = await ok(buyer, "listings/" + listing.id + "/buy", {});
    expect(sale.settlement.fee.quantity).toBe(Math.floor(price / 10));
    expect(await balance(seller)).toMatchObject({
      total: price - Math.floor(price / 10),
      redeemable: expected,
    });
  },
);

it("spends ordinary coins first even when the buyer holds more than enough eligible coins", async () => {
  const seller = await player(), buyer = await player();
  await grant(seller, "ITEM_WOOD", 1);
  await grant(buyer, "COIN", 100, "verified_game");
  await grant(buyer, "COIN", 25);
  const listing = await ok(seller, "listings", offer(20));
  await ok(buyer, "listings/" + listing.id + "/buy", {});
  expect(await balance(buyer)).toMatchObject({ total: 105, redeemable: 100 });
  expect(await balance(seller)).toMatchObject({ total: 18, redeemable: 0 });
});

it("allows only one of purchase and cancellation to release the same escrow", async () => {
  const seller = await player(), buyer = await player();
  await grant(seller, "ITEM_WOOD", 1);
  await grant(buyer, "COIN", 20);
  const listing = await ok(seller, "listings", offer(20)), path = "listings/" + listing.id;
  const [purchase, cancellation] = await Promise.all([
    request(buyer, path + "/buy", {}),
    request(seller, path + "/cancel", {}),
  ]);
  expect([purchase.status, cancellation.status].sort()).toEqual([200, 409]);
  const sold = purchase.ok;
  expect(await balance(seller, "ITEM_WOOD")).toMatchObject({ total: sold ? 0 : 1, escrowed: 0 });
  expect((await balance(buyer, "ITEM_WOOD"))?.total ?? 0).toBe(sold ? 1 : 0);
  expect((await balance(seller)).total).toBe(sold ? 18 : 0);
  expect((await balance(buyer)).total).toBe(sold ? 0 : 20);
});

it("rolls back partial debits, replays the rejection and returns the original escrow on cancellation", async () => {
  const seller = await player(), buyer = await player();
  await error(seller, "listings", offer(100), 422, "insufficient_balance");
  await grant(seller, "ITEM_WOOD", 1);
  await error(seller, "listings", { ...offer(100), item: quantity("SIM_COIN") }, 422, "invalid_asset");
  await error(seller, "listings", { ...offer(100), price: quantity("SIM_COIN") }, 422, "invalid_request");
  const listing = await ok(seller, "listings", offer(100)), path = "listings/" + listing.id;
  await grant(buyer, "COIN", 95);
  const key = crypto.randomUUID();
  const denied = await request(buyer, path + "/buy", {}, key);
  expect([denied.status, (await denied.json()).code]).toEqual([422, "insufficient_balance"]);
  expect(await balance(buyer)).toMatchObject({ total: 95 });
  expect(await balance(seller)).toMatchObject({ total: 0 });
  await grant(buyer, "COIN", 5);
  expect((await request(buyer, path + "/buy", {}, key)).status).toBe(422);
  await error(buyer, path + "/cancel", {}, 403, "not_permitted");
  const cancelKey = crypto.randomUUID(), cancelled = await ok(seller, path + "/cancel", {}, cancelKey);
  expect(cancelled.status).toBe("cancelled");
  expect(await ok(seller, path + "/cancel", {}, cancelKey)).toEqual(cancelled);
  expect(await balance(seller, "ITEM_WOOD")).toMatchObject({ total: 1, escrowed: 0 });
  await error(buyer, path + "/buy", {}, 409, "listing_not_active");
});

it("shows read-only neighbor layouts through the directory and records guestbook entries without rewards", async () => {
  const owner = await player(), visitor = await player();
  const home =
    (await db.query("SELECT id FROM world.spaces WHERE home_character_id=$1", [owner.character])).rows[0].id;
  await grant(owner, "ITEM_CHAIR", 1);
  await ok(owner, "spaces/" + home + "/placements", { asset: "ITEM_CHAIR", tile: { x: 0, y: 0 } });
  const space = "spaces/" + home, page = space + "/guestbook";
  await error(visitor, space, undefined, 404, "not_found");
  type Home = components["schemas"]["HomeDirectoryEntry"];
  const homes: Home[] = (await ok(visitor, "homes/directory")).items;
  expect(homes[0]).toMatchObject({ owner_character_id: visitor.character, is_mine: true });
  expect(homes.find((h) => h.space_id === home)).toMatchObject({
    owner_character_id: owner.character,
    furniture_count: 1,
    guestbook_count: 0,
    is_mine: false,
    tier: 1,
    width: 12,
    height: 10,
  });
  expect(await ok(visitor, space)).toMatchObject({
    permissions: ["enter"],
    placements: [{ asset: "ITEM_CHAIR" }],
  });
  await error(
    visitor,
    space + "/placements",
    { asset: "ITEM_TABLE", tile: { x: 4, y: 4 } },
    403,
    "not_permitted",
  );
  await error(visitor, page, { message: "\n\t " }, 422, "invalid_request");
  await error(visitor, page, { message: "가".repeat(141) }, 422, "invalid_request");
  const key = crypto.randomUUID(), message = { message: "  반가워요!  " };
  const entries = await Promise.all([ok(visitor, page, message, key), ok(visitor, page, message, key)]);
  expect(entries[0]).toEqual(entries[1]);
  expect(entries[0]).toMatchObject({
    author_character_id: visitor.character,
    space_id: home,
    message: "반가워요!",
  });
  expect((await request(visitor, page, { message: "다른 글" }, key)).status).toBe(409);
  expect((await ok(owner, page)).items).toEqual([entries[0]]);
  expect((await ok(owner, "homes/directory")).items[0]).toMatchObject({ guestbook_count: 1 });
  const emoji = "🏡".repeat(140);
  expect((await ok(visitor, page, { message: emoji })).message).toBe(emoji);
  await error(visitor, page, { message: emoji + "!" }, 422, "invalid_request");
  expect(await balance(visitor)).toMatchObject({ total: 0, redeemable: 0 });
  await error(visitor, "spaces/" + stall + "/guestbook", { message: "인사" }, 404, "not_found");
  await expect(asUser(visitor.id, (c) => c.query("SELECT * FROM world.space_guestbook"))).rejects.toThrow(
    /permission denied/,
  );
  await expect(asUser(visitor.id, (c) => c.query("DELETE FROM world.market_listings"))).rejects.toThrow(
    /permission denied/,
  );
  const town = (await db.query("INSERT INTO world.towns(name) VALUES('먼 마을') RETURNING id")).rows[0].id;
  await db.query("UPDATE world.characters SET town_id=$1 WHERE id=$2", [town, visitor.character]);
  expect((await ok(visitor, "homes/directory")).items).toEqual([]);
  await error(visitor, page, undefined, 404, "not_found");
  await error(visitor, page, { message: "인사" }, 404, "not_found");
  await error(visitor, space, undefined, 404, "not_found");
});
