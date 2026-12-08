import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BAKERY_SPACE_ID,
  BEACH_WALK_SPACE_ID,
  BURGER_ALLEY_SPACE_ID,
  BURGER_SHOP_SPACE_ID,
  CAFE_SPACE_ID,
  createIdempotencyKey,
  ERRAND_DELIVER_WAIT_SECONDS,
  FARM_HARVEST_WAIT_SECONDS,
  FARM_SPACE_ID,
  FISH_CAST_COOLDOWN_SECONDS,
  FISHING_PIER_SPACE_ID,
  FOREST_FORAGE_COOLDOWN_SECONDS,
  FOREST_TRAIL_SPACE_ID,
  GATHER_WOOD_COOLDOWN_SECONDS,
  HAEDEUN_KITCHEN_SPACE_ID,
  HAEDEUN_MARKET_SPACE_ID,
  HAEDEUN_SHOP_SPACE_ID,
  HAEDEUN_TOWN_ID,
  HAEDEUN_WORKSHOP_SPACE_ID,
  HttpReallifeApiClient,
  InMemoryMockApiAdapter,
  MARKET_STALL_SPACE_ID,
  NEIGHBOR_HOUSE_SPACE_ID,
  PET_CARE_COOLDOWN_SECONDS,
  PLAZA_STAGE_SPACE_ID,
  WORKSHOP_INTERIOR_SPACE_ID,
} from "../index";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Reallife /v1 Mock API Adapter — Backend Seed Sync & Life Loop", () => {
  it("matches backend 0003_world_loop.sql seed town and space UUIDs exactly", async () => {
    expect(HAEDEUN_TOWN_ID).toBe("00000000-0000-4000-8000-000000000001");
    expect(HAEDEUN_KITCHEN_SPACE_ID).toBe("00000000-0000-4000-8000-000000000101");
    expect(HAEDEUN_MARKET_SPACE_ID).toBe("00000000-0000-4000-8000-000000000102");
    expect(HAEDEUN_WORKSHOP_SPACE_ID).toBe("00000000-0000-4000-8000-000000000103");
    expect(HAEDEUN_SHOP_SPACE_ID).toBe("00000000-0000-4000-8000-000000000104");

    const api = new InMemoryMockApiAdapter();
    const [kitchen, market, workshop, shop] = await Promise.all([
      api.getSpace(HAEDEUN_KITCHEN_SPACE_ID),
      api.getSpace(HAEDEUN_MARKET_SPACE_ID),
      api.getSpace(HAEDEUN_WORKSHOP_SPACE_ID),
      api.getSpace(HAEDEUN_SHOP_SPACE_ID),
    ]);
    expect(kitchen.kind).toBe("kitchen");
    expect(kitchen.permissions).not.toContain("place");
    expect(market.kind).toBe("market");
    expect(workshop.kind).toBe("workshop");
    expect(shop.kind).toBe("shop");
    expect(shop.permissions).toContain("place");
  });

  it("runs the full life loop: order escrow -> craft.table -> deliver -> place -> gathering -> meal.eat buff", async () => {
    const api = new InMemoryMockApiAdapter();

    // 1. Check initial dual wallet invariant (redeemable <= total)
    const initialWallet = await api.getWallet();
    const initialCoin = initialWallet.balances.find((b) => b.asset === "COIN");
    expect(initialCoin).toBeDefined();
    expect(initialCoin!.redeemable).toBeLessThanOrEqual(initialCoin!.total);
    expect(initialCoin!.escrowed).toBe(0);

    // 2. Create own order (escrow) and cancel it (refund)
    const myOrder = await api.createOrder(
      {
        space_id: HAEDEUN_KITCHEN_SPACE_ID,
        action_key: "craft.table",
        target: { asset: "ITEM_TABLE", quantity: 1 },
        reward: { asset: "COIN", quantity: 150 },
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
        note: "테스트 의뢰",
      },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(myOrder.status).toBe("opened");
    const afterEscrow = (await api.getWallet()).balances.find(
      (b) => b.asset === "COIN"
    )!;
    expect(afterEscrow.escrowed).toBe(150);
    expect(afterEscrow.total).toBe(initialCoin!.total - 150);

    const cancelled = await api.cancelOrder(myOrder.id, {
      idempotencyKey: createIdempotencyKey(),
    });
    expect(cancelled.status).toBe("cancelled");
    const afterCancel = (await api.getWallet()).balances.find(
      (b) => b.asset === "COIN"
    )!;
    expect(afterCancel.escrowed).toBe(0);
    expect(afterCancel.total).toBe(initialCoin!.total);

    // 3. Accept seeded neighbor order, craft table at workshop, deliver & settle
    const ordersPage = await api.listOrders({
      town_id: HAEDEUN_TOWN_ID,
      status: "opened",
    });
    expect(ordersPage.items.length).toBeGreaterThan(0);
    const neighborOrder = ordersPage.items[0];

    const accepted = await api.acceptOrder(neighborOrder.id, {
      idempotencyKey: createIdempotencyKey(),
    });
    expect(accepted.status).toBe("accepted");

    const craftRun = await api.runAction(
      {
        action_key: "craft.table",
        space_id: HAEDEUN_WORKSHOP_SPACE_ID,
      },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(craftRun.status).toBe("completed");
    expect(craftRun.produced[0]).toEqual({ asset: "ITEM_TABLE", quantity: 1 });
    expect(craftRun.xp?.[0]).toEqual({
      skill: "woodwork",
      amount: 10,
      multiplier: 1,
    });

    const delivery = await api.deliverOrder(
      neighborOrder.id,
      { action_run_id: craftRun.id },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(delivery.order.status).toBe("fulfilled");
    // 250 COIN reward with 20% fee (2000 bps) -> 200 payout + 50 fee
    expect(delivery.settlement.worker_payout.quantity).toBe(200);
    expect(delivery.settlement.fee.quantity).toBe(50);

    // 4. Craft another table and place it in shop space (resident place permission)
    await api.runAction(
      {
        action_key: "craft.table",
        space_id: HAEDEUN_WORKSHOP_SPACE_ID,
      },
      { idempotencyKey: createIdempotencyKey() }
    );
    const placed = await api.placeItem(
      HAEDEUN_SHOP_SPACE_ID,
      { asset: "ITEM_TABLE", tile: { x: 8, y: 9, rotation: 0 } },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(placed.asset).toBe("ITEM_TABLE");
    expect(placed.facility_kind).toBe("table");

    // 5. Join neighbor gathering & run meal.eat with ITEM_MEAL_BURGER (mult 2, 3 uses per food_rules)
    const joined = await api.joinGathering(api.seedNeighborGatheringId, {
      idempotencyKey: createIdempotencyKey(),
    });
    expect(
      joined.participants.some(
        (p) => p.character_id === api.currentCharacterId && p.state === "joined"
      )
    ).toBe(true);

    const mealRun = await api.runAction(
      {
        action_key: "meal.eat",
        space_id: HAEDEUN_KITCHEN_SPACE_ID,
        gathering_id: joined.id,
        inputs: [{ asset: "ITEM_MEAL_BURGER", quantity: 1 }],
      },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(mealRun.effects_created?.length).toBe(1);
    expect(mealRun.effects_created?.[0].multiplier).toBe(2);
    expect(mealRun.effects_created?.[0].remaining_uses).toBe(3);

    // 6. Craft with active meal buff -> boosted XP (10 * 2 = 20) & remaining_uses 3 -> 2
    const boostedCraft = await api.runAction(
      {
        action_key: "craft.table",
        space_id: HAEDEUN_WORKSHOP_SPACE_ID,
      },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(boostedCraft.xp?.[0].amount).toBe(20);
    const effectsAfter = await api.listEffects();
    expect(effectsAfter.items[0].remaining_uses).toBe(2);
  });

  it("enforces gather.wood 30s cooldown and 300-coin daily cap per 0004_review_limits.sql", async () => {
    let fakeNow = Date.parse("2026-12-03T01:00:00.000Z"); // 10:00 KST
    const api = new InMemoryMockApiAdapter({ now: () => fakeNow });

    // First gather succeeds: +1 ITEM_WOOD, +25 COIN, +5 foraging XP
    const first = await api.runAction(
      { action_key: "gather.wood", space_id: HAEDEUN_MARKET_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(first.produced).toEqual([
      { asset: "ITEM_WOOD", quantity: 1 },
      { asset: "COIN", quantity: 25 },
    ]);
    expect(first.xp?.[0]).toEqual({
      skill: "foraging",
      amount: 5,
      multiplier: 1,
    });

    // Immediate retry within 30s -> 429 rate_limited with retry_after_seconds <= 30
    fakeNow += 10_000;
    await expect(
      api.runAction(
        { action_key: "gather.wood", space_id: HAEDEUN_MARKET_SPACE_ID },
        { idempotencyKey: createIdempotencyKey() }
      )
    ).rejects.toMatchObject({
      status: 429,
      code: "rate_limited",
      retryAfterSeconds: 20,
    });

    // Complete remaining 11 gathers spaced 31s apart (total 12 * 25 = 300 COIN daily cap)
    for (let i = 0; i < 11; i++) {
      fakeNow += (GATHER_WOOD_COOLDOWN_SECONDS + 1) * 1000;
      const run = await api.runAction(
        { action_key: "gather.wood", space_id: HAEDEUN_MARKET_SPACE_ID },
        { idempotencyKey: createIdempotencyKey() }
      );
      expect(run.produced).toContainEqual({ asset: "COIN", quantity: 25 });
    }

    // 13th gather after cooldown -> hits 300 COIN daily cap (429 with retryAfterSeconds > 30)
    fakeNow += (GATHER_WOOD_COOLDOWN_SECONDS + 1) * 1000;
    await expect(
      api.runAction(
        { action_key: "gather.wood", space_id: HAEDEUN_MARKET_SPACE_ID },
        { idempotencyKey: createIdempotencyKey() }
      )
    ).rejects.toMatchObject({
      status: 429,
      code: "rate_limited",
    });
  });

  it("enforces Idempotency-Key replay, 409 conflicts, 422 validation, and simulated claim rules", async () => {
    const api = new InMemoryMockApiAdapter();

    // Idempotent replay vs 409 payload conflict
    const key = createIdempotencyKey();
    const orderPayload = {
      space_id: HAEDEUN_KITCHEN_SPACE_ID,
      action_key: "craft.table",
      target: { asset: "ITEM_TABLE", quantity: 1 },
      reward: { asset: "COIN", quantity: 100 },
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
    };

    const first = await api.createOrder(orderPayload, { idempotencyKey: key });
    const replay = await api.createOrder(orderPayload, { idempotencyKey: key });
    expect(replay.id).toBe(first.id);

    await expect(
      api.createOrder(
        { ...orderPayload, reward: { asset: "COIN", quantity: 120 } },
        { idempotencyKey: key }
      )
    ).rejects.toMatchObject({
      status: 409,
      code: "request_payload_conflict",
    });

    // 422 insufficient balance
    await expect(
      api.createOrder(
        { ...orderPayload, reward: { asset: "COIN", quantity: 999999 } },
        { idempotencyKey: createIdempotencyKey() }
      )
    ).rejects.toMatchObject({
      status: 422,
      code: "insufficient_balance",
    });

    // 409 accepting an already accepted order
    await api.acceptOrder(first.id, { idempotencyKey: createIdempotencyKey() });
    await expect(
      api.acceptOrder(first.id, { idempotencyKey: createIdempotencyKey() })
    ).rejects.toMatchObject({
      status: 409,
      code: "order_already_accepted",
    });

    // Dev simulator (/v1/internal/simulated-claims): SIM_COIN is non-redeemable, duplicate tx -> 409
    const claim = await api.createSimulatedClaim(
      {
        user_id: api.currentUserId,
        merchant_id: "burger-alley-flagship",
        transaction_id: "TX-TEST-001",
        purchased_at: new Date().toISOString(),
      },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(claim.status).toBe("approved");
    const simBal = (await api.getWallet()).balances.find(
      (b) => b.asset === "SIM_COIN"
    )!;
    expect(simBal.total).toBe(120);
    expect(simBal.redeemable).toBe(0);

    await expect(
      api.createSimulatedClaim(
        {
          user_id: api.currentUserId,
          merchant_id: "burger-alley-flagship",
          transaction_id: "TX-TEST-001",
          purchased_at: new Date().toISOString(),
        },
        { idempotencyKey: createIdempotencyKey() }
      )
    ).rejects.toMatchObject({
      status: 409,
      code: "evidence_already_used",
    });

    // Future purchased_at -> 422 invalid_evidence_time
    await expect(
      api.createSimulatedClaim(
        {
          user_id: api.currentUserId,
          merchant_id: "burger-alley-flagship",
          transaction_id: "TX-FUTURE-001",
          purchased_at: new Date(Date.now() + 3600_000).toISOString(),
        },
        { idempotencyKey: createIdempotencyKey() }
      )
    ).rejects.toMatchObject({
      status: 422,
      code: "invalid_evidence_time",
    });
  });

  it("rotates Idempotency-Key automatically in HttpReallifeApiClient after a 422 failure and attaches Bearer token", async () => {
    const seenKeys: string[] = [];
    const seenAuthHeaders: Array<string | null> = [];

    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      seenKeys.push(headers.get("Idempotency-Key") ?? "");
      seenAuthHeaders.push(headers.get("Authorization"));

      if (seenKeys.length === 1) {
        return new Response(
          JSON.stringify({
            code: "insufficient_balance",
            message: "insufficient balance",
          }),
          { status: 422, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({
          id: "00000000-0000-4000-8000-000000000999",
          status: "completed",
          action_key: "craft.table",
          consumed: [{ asset: "ITEM_WOOD", quantity: 2 }],
          produced: [{ asset: "ITEM_TABLE", quantity: 1 }],
        }),
        { status: 201, headers: { "Content-Type": "application/json" } }
      );
    });

    vi.stubGlobal("fetch", fetchMock);

    const client = new HttpReallifeApiClient({
      baseUrl: "https://example.supabase.co/functions/v1/api",
      getAccessToken: () => "test-jwt-token",
    });

    const reusedKey = createIdempotencyKey();

    // 1st attempt fails with 422
    await expect(
      client.runAction(
        { action_key: "craft.table", space_id: HAEDEUN_WORKSHOP_SPACE_ID },
        { idempotencyKey: reusedKey }
      )
    ).rejects.toMatchObject({ status: 422, code: "insufficient_balance" });

    // 2nd attempt accidentally passes the same key -> client rotates to a brand-new UUID!
    const retryRes = await client.runAction(
      { action_key: "craft.table", space_id: HAEDEUN_WORKSHOP_SPACE_ID },
      { idempotencyKey: reusedKey }
    );
    expect(retryRes.status).toBe("completed");
    expect(seenKeys.length).toBe(2);
    expect(seenKeys[0]).toBe(reusedKey);
    expect(seenKeys[1]).not.toBe(reusedKey);
    expect(seenAuthHeaders).toEqual([
      "Bearer test-jwt-token",
      "Bearer test-jwt-token",
    ]);
  });

  it("replays the same rotated key after an ambiguous response", async () => {
    const keys: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      keys.push(new Headers(init.headers).get("Idempotency-Key")!);
      if (keys.length === 1) return new Response("{}", { status: 422 });
      if (keys.length === 2) throw new TypeError("response lost");
      return new Response("{}");
    }));
    const client = new HttpReallifeApiClient({ baseUrl: "https://example.test" });
    const submit = () => client.runAction(
      { action_key: "craft.table", space_id: HAEDEUN_WORKSHOP_SPACE_ID },
      { idempotencyKey: "one-intent" }
    );
    try {
      await expect(submit()).rejects.toMatchObject({ status: 422 });
      await expect(submit()).rejects.toThrow("response lost");
      await submit();
      expect(keys[1]).not.toBe(keys[0]);
      expect(keys[2]).toBe(keys[1]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("matches 0006_expanded_life_activities.sql UUIDs, recipes, timers, dynamic My Home footprints, and coupon redemptions", async () => {
    expect(FARM_SPACE_ID).toBe("00000000-0000-4000-8000-000000000201");
    expect(FISHING_PIER_SPACE_ID).toBe("00000000-0000-4000-8000-000000000202");
    expect(MARKET_STALL_SPACE_ID).toBe("00000000-0000-4000-8000-000000000203");
    expect(BURGER_ALLEY_SPACE_ID).toBe("00000000-0000-4000-8000-000000000204");
    expect(BURGER_SHOP_SPACE_ID).toBe("00000000-0000-4000-8000-000000000205");
    expect(BAKERY_SPACE_ID).toBe("00000000-0000-4000-8000-000000000206");
    expect(CAFE_SPACE_ID).toBe("00000000-0000-4000-8000-000000000207");
    expect(WORKSHOP_INTERIOR_SPACE_ID).toBe("00000000-0000-4000-8000-000000000208");
    expect(NEIGHBOR_HOUSE_SPACE_ID).toBe("00000000-0000-4000-8000-000000000209");

    let fakeNow = Date.parse("2026-12-03T03:00:00.000Z");
    const api = new InMemoryMockApiAdapter({ now: () => fakeNow });

    // Dynamic per-character My Home UUID (not hardcoded 0201)
    const myHomeId = await api.resolveMyHomeSpaceId();
    expect(myHomeId).not.toBe(FARM_SPACE_ID);
    const myHomeSpace = await api.getSpace(myHomeId);
    expect(myHomeSpace.kind).toBe("home");
    expect(myHomeSpace.permissions).toContain("place");

    // Farm: plant (ITEM_SEED_CARROT -> ITEM_SEEDLING + 5 COIN) -> 60s wait -> harvest
    const plant = await api.runAction(
      { action_key: "farm.plant", space_id: FARM_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(plant.produced).toContainEqual({ asset: "ITEM_SEEDLING", quantity: 1 });
    expect(plant.produced).toContainEqual({ asset: "COIN", quantity: 5 });

    // Immediate harvest before 60s -> 429 rate_limited
    fakeNow += 10_000;
    await expect(
      api.runAction(
        { action_key: "farm.harvest", space_id: FARM_SPACE_ID },
        { idempotencyKey: createIdempotencyKey() }
      )
    ).rejects.toMatchObject({
      status: 429,
      code: "rate_limited",
      retryAfterSeconds: FARM_HARVEST_WAIT_SECONDS - 10,
    });

    fakeNow += FARM_HARVEST_WAIT_SECONDS * 1000;
    const harvest = await api.runAction(
      { action_key: "farm.harvest", space_id: FARM_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(harvest.produced).toContainEqual({ asset: "ITEM_CARROT", quantity: 1 });
    expect(harvest.produced).toContainEqual({ asset: "ITEM_SEED_CARROT", quantity: 1 });
    expect(harvest.produced).toContainEqual({ asset: "COIN", quantity: 20 });

    // Fish: cast (+1 ITEM_FISH + 15 COIN) & immediate retry hits 30s cooldown 429
    const cast = await api.runAction(
      { action_key: "fish.cast", space_id: FISHING_PIER_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(cast.produced).toContainEqual({ asset: "ITEM_FISH", quantity: 1 });
    expect(cast.produced).toContainEqual({ asset: "COIN", quantity: 15 });

    fakeNow += 5_000;
    await expect(
      api.runAction(
        { action_key: "fish.cast", space_id: FISHING_PIER_SPACE_ID },
        { idempotencyKey: createIdempotencyKey() }
      )
    ).rejects.toMatchObject({
      status: 429,
      code: "rate_limited",
      retryAfterSeconds: FISH_CAST_COOLDOWN_SECONDS - 5,
    });

    // Bakery (ITEM_FLOUR -> ITEM_BREAD + 15 COIN) & Fish Stew (ITEM_FISH + ITEM_CARROT -> ITEM_FISH_STEW + 20 COIN)
    const bread = await api.runAction(
      { action_key: "bake.bread", space_id: BAKERY_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(bread.produced).toContainEqual({ asset: "ITEM_BREAD", quantity: 1 });
    expect(bread.produced).toContainEqual({ asset: "COIN", quantity: 15 });

    const stew = await api.runAction(
      { action_key: "cook.fish_stew", space_id: BURGER_SHOP_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(stew.produced).toContainEqual({ asset: "ITEM_FISH_STEW", quantity: 1 });
    expect(stew.produced).toContainEqual({ asset: "COIN", quantity: 20 });

    // Woodwork furniture at workshop interior (...0208)
    const chair = await api.runAction(
      { action_key: "woodwork.chair", space_id: WORKSHOP_INTERIOR_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(chair.produced).toContainEqual({ asset: "ITEM_CHAIR", quantity: 1 });
    expect(chair.produced).toContainEqual({ asset: "COIN", quantity: 10 });

    // Errand: pickup at stall (...0203) -> 15s wait -> deliver at neighbor home (...0209)
    const pickup = await api.runAction(
      { action_key: "errand.pickup", space_id: MARKET_STALL_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(pickup.produced).toContainEqual({ asset: "ITEM_PARCEL", quantity: 1 });

    fakeNow += 5_000;
    await expect(
      api.runAction(
        { action_key: "errand.deliver", space_id: NEIGHBOR_HOUSE_SPACE_ID },
        { idempotencyKey: createIdempotencyKey() }
      )
    ).rejects.toMatchObject({
      status: 429,
      code: "rate_limited",
      retryAfterSeconds: ERRAND_DELIVER_WAIT_SECONDS - 5,
    });

    fakeNow += ERRAND_DELIVER_WAIT_SECONDS * 1000;
    const delivered = await api.runAction(
      { action_key: "errand.deliver", space_id: NEIGHBOR_HOUSE_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(delivered.produced).toContainEqual({ asset: "ITEM_SEED_CARROT", quantity: 1 });
    expect(delivered.produced).toContainEqual({ asset: "ITEM_FLOUR", quantity: 1 });
    expect(delivered.produced).toContainEqual({ asset: "COIN", quantity: 20 });

    // Market produce stall sells ITEM_CARROT -> +20 COIN (trading XP 4)
    await api.runAction(
      { action_key: "farm.plant", space_id: FARM_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    fakeNow += FARM_HARVEST_WAIT_SECONDS * 1000;
    await api.runAction(
      { action_key: "farm.harvest", space_id: FARM_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    const sold = await api.runAction(
      {
        action_key: "market.sell_produce",
        space_id: MARKET_STALL_SPACE_ID,
        inputs: [{ asset: "ITEM_CARROT", quantity: 1 }],
      },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(sold.produced).toContainEqual({ asset: "COIN", quantity: 20 });
    expect(sold.xp?.[0]).toEqual({ skill: "trading", amount: 4, multiplier: 1 });

    // My Home decorate mode placeItem: ITEM_BED is 1x2 -> blocks (2,2) and (2,3), persists in getSpace
    const placedBed = await api.placeItem(
      myHomeId,
      { asset: "ITEM_BED", tile: { x: 2, y: 2, rotation: 0 } },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(placedBed.asset).toBe("ITEM_BED");

    await expect(
      api.placeItem(
        myHomeId,
        { asset: "ITEM_TABLE", tile: { x: 2, y: 3, rotation: 0 } },
        { idempotencyKey: createIdempotencyKey() }
      )
    ).rejects.toMatchObject({ status: 409, code: "tile_occupied" });

    const reloadedHome = await api.getSpace(myHomeId);
    expect(reloadedHome.placements.some((p) => p.id === placedBed.id)).toBe(true);

    // Coupon redemption flow: GET /v1/coupon-offers + POST /v1/redemptions
    const offers = await api.listCouponOffers();
    expect(offers.items.length).toBeGreaterThan(0);
    const testOffer = offers.items[0];
    expect(testOffer.price.quantity).toBe(2000);

    const redemption = await api.createRedemption(
      { offer_id: testOffer.id, price_version: testOffer.price_version },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(redemption.status).toBe("issued");
    expect(redemption.code).toBeTruthy();

    // Second redemption exceeds remaining redeemable balance -> 422 insufficient_balance
    await expect(
      api.createRedemption(
        { offer_id: testOffer.id, price_version: testOffer.price_version },
        { idempotencyKey: createIdempotencyKey() }
      )
    ).rejects.toMatchObject({ status: 422, code: "insufficient_balance" });
  });

  it("matches 0007_world_quests_growth.sql QuestPage, 3-zone actions (0301~0303), pets, and 12x10->16x12->20x14 home upgrades", async () => {
    expect(FOREST_TRAIL_SPACE_ID).toBe("00000000-0000-4000-8000-000000000301");
    expect(BEACH_WALK_SPACE_ID).toBe("00000000-0000-4000-8000-000000000302");
    expect(PLAZA_STAGE_SPACE_ID).toBe("00000000-0000-4000-8000-000000000303");

    let fakeNow = Date.parse("2026-12-03T05:00:00.000Z");
    const api = new InMemoryMockApiAdapter({ now: () => fakeNow });

    // 1. GET /v1/quests returns QuestPage with 8 quests, skills, home(12x10), festival
    const initialPage = await api.listQuests();
    expect(initialPage.items.length).toBe(8);
    expect(initialPage.skills.length).toBe(5);
    expect(initialPage.home.width).toBe(12);
    expect(initialPage.home.height).toBe(10);
    expect(initialPage.home.next_cost).toEqual({ coins: 100, wood: 2 });
    expect(initialPage.pet).toBeUndefined();

    // 2. Forest forage (15s cooldown) & Beach shell gather/sell & Festival contribute
    const forage1 = await api.runAction(
      { action_key: "forest.forage", space_id: FOREST_TRAIL_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(forage1.produced).toContainEqual({ asset: "ITEM_MUSHROOM", quantity: 1 });

    // Immediate retry hits 15s cooldown
    fakeNow += 5_000;
    await expect(
      api.runAction(
        { action_key: "forest.forage", space_id: FOREST_TRAIL_SPACE_ID },
        { idempotencyKey: createIdempotencyKey() }
      )
    ).rejects.toMatchObject({
      status: 429,
      code: "rate_limited",
      retryAfterSeconds: FOREST_FORAGE_COOLDOWN_SECONDS - 5,
    });

    const shell = await api.runAction(
      { action_key: "beach.gather_shell", space_id: BEACH_WALK_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(shell.produced).toContainEqual({ asset: "ITEM_SHELL", quantity: 1 });

    const soldShell = await api.runAction(
      { action_key: "beach.sell_shell", space_id: BEACH_WALK_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(soldShell.produced).toContainEqual({ asset: "COIN", quantity: 15 });

    await api.runAction(
      { action_key: "festival.contribute", space_id: PLAZA_STAGE_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );

    // 2 gather actions (forest.forage + beach.gather_shell) -> daily.gather is ready!
    const pageAfterGather = await api.listQuests();
    expect(pageAfterGather.festival.mine).toBe(1);
    const dailyGather = pageAfterGather.items.find((q) => q.key === "daily.gather")!;
    expect(dailyGather.status).toBe("ready");

    // Claim returns single Quest with status: claimed
    const claimed = await api.claimQuest(dailyGather.id, {
      idempotencyKey: createIdempotencyKey(),
    });
    expect(claimed.status).toBe("claimed");
    expect(claimed.reward.coins).toBe(10);

    await expect(
      api.claimQuest(dailyGather.id, { idempotencyKey: createIdempotencyKey() })
    ).rejects.toMatchObject({ status: 409, code: "quest_already_claimed" });

    // 3. Pets: adopt (dog|cat) + care (feed|walk) with 30s shared cooldown
    const pet = await api.adoptPet(
      { species: "cat" },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(pet.species).toBe("cat");
    expect(pet.level).toBe(1);
    expect(pet.affinity).toBe(0);

    const fed = await api.carePet(
      pet.id,
      { activity: "feed" },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(fed.affinity).toBe(10);
    expect(fed.next_care_at).toBeTruthy();

    // Immediate walk hits 30s shared cooldown
    fakeNow += 5_000;
    await expect(
      api.carePet(
        pet.id,
        { activity: "walk" },
        { idempotencyKey: createIdempotencyKey() }
      )
    ).rejects.toMatchObject({
      status: 429,
      code: "rate_limited",
      retryAfterSeconds: PET_CARE_COOLDOWN_SECONDS - 5,
    });

    fakeNow += PET_CARE_COOLDOWN_SECONDS * 1000;
    const walked = await api.carePet(
      pet.id,
      { activity: "walk" },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(walked.affinity).toBe(20);

    // 4. Home upgrade (empty body): 12x10 -> 16x12 (100C+2W) -> 20x14 (250C+5W) -> 409 home_max_tier
    const tier2 = await api.upgradeHome({
      idempotencyKey: createIdempotencyKey(),
    });
    expect(tier2.tier).toBe(2);
    expect(tier2.width).toBe(16);
    expect(tier2.height).toBe(12);
    expect(tier2.next_cost).toEqual({ coins: 250, wood: 5 });

    const tier3 = await api.upgradeHome({
      idempotencyKey: createIdempotencyKey(),
    });
    expect(tier3.tier).toBe(3);
    expect(tier3.width).toBe(20);
    expect(tier3.height).toBe(14);
    expect(tier3.next_cost).toBeUndefined();

    await expect(
      api.upgradeHome({ idempotencyKey: createIdempotencyKey() })
    ).rejects.toMatchObject({ status: 409, code: "home_max_tier" });
  });

  it("calls real 0007 HTTP endpoints and resolves My Home from GET /v1/quests home.id", async () => {
    const calls: Array<{ url: string; method: string; body: string | null }> = [];
    const homeUuid = "99999999-0000-4000-8000-000000000001";
    const petUuid = "88888888-0000-4000-8000-000000000001";

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({
        url,
        method: init?.method ?? "GET",
        body: typeof init?.body === "string" ? init.body : null,
      });

      if (url.endsWith("/v1/quests")) {
        return new Response(
          JSON.stringify({
            day: "2026-12-03",
            items: [],
            xp: 0,
            level: 1,
            skills: [],
            home: { id: homeUuid, tier: 1, width: 12, height: 10 },
            festival: {
              target: 30,
              contributions: 0,
              mine: 0,
              ends_at: "2026-12-10T00:00:00Z",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/v1/pets/adopt")) {
        return new Response(
          JSON.stringify({ id: petUuid, species: "dog", level: 1, affinity: 0 }),
          { status: 201, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith(`/v1/pets/${petUuid}/care`)) {
        return new Response(
          JSON.stringify({ id: petUuid, species: "dog", level: 1, affinity: 10 }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/v1/home/upgrade")) {
        return new Response(
          JSON.stringify({ id: homeUuid, tier: 2, width: 16, height: 12 }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const client = new HttpReallifeApiClient({
      baseUrl: "https://example.supabase.co/functions/v1/api",
      getAccessToken: () => "jwt-token",
    });

    const resolvedHome = await client.resolveMyHomeSpaceId();
    expect(resolvedHome).toBe(homeUuid);
    expect(calls[0].url).toBe("https://example.supabase.co/functions/v1/api/v1/quests");

    const adopted = await client.adoptPet(
      { species: "dog" },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(adopted.id).toBe(petUuid);
    expect(calls[1].body).toBe(JSON.stringify({ species: "dog" }));

    const cared = await client.carePet(
      petUuid,
      { activity: "walk" },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(cared.affinity).toBe(10);
    expect(calls[2].body).toBe(JSON.stringify({ activity: "walk" }));

    const upgraded = await client.upgradeHome({
      idempotencyKey: createIdempotencyKey(),
    });
    expect(upgraded.width).toBe(16);
    expect(calls[3].body).toBe("{}");
  });

  it("supports PR #15 Flea Market listings (list/buy/cancel/fee) and Neighbor Home Directory / Guestbook", async () => {
    const api = new InMemoryMockApiAdapter();

    // 1. Browse seeded neighbor listings and buy one (10% fee)
    const activeListings = (await api.listListings("active")).items;
    expect(activeListings.length).toBeGreaterThanOrEqual(4);
    const neighborSofa = activeListings.find((l) => l.item.asset === "ITEM_SOFA")!;

    const purchase = await api.buyListing(neighborSofa.id, {
      idempotencyKey: createIdempotencyKey(),
    });
    expect(purchase.listing.status).toBe("sold");
    expect(purchase.settlement.item_received).toEqual({ asset: "ITEM_SOFA", quantity: 1 });
    expect(purchase.settlement.fee.quantity).toBe(18); // 10% of 180
    expect(purchase.settlement.seller_payout.quantity).toBe(162);

    // 2. List own item -> cannot buy own listing (409) -> cancel refunds item
    const myListing = await api.createListing(
      {
        space_id: MARKET_STALL_SPACE_ID,
        item: { asset: "ITEM_TABLE", quantity: 1 },
        price: { asset: "COIN", quantity: 200 },
        note: "테스트 진열",
      },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(myListing.status).toBe("active");

    await expect(
      api.buyListing(myListing.id, { idempotencyKey: createIdempotencyKey() })
    ).rejects.toMatchObject({ status: 409, code: "cannot_buy_own_listing" });

    const cancelled = await api.cancelListing(myListing.id, {
      idempotencyKey: createIdempotencyKey(),
    });
    expect(cancelled.status).toBe("cancelled");

    // 3. Neighbor Home Directory & Guestbook
    const directory = (await api.listHomeDirectory()).items;
    expect(directory.length).toBeGreaterThanOrEqual(4);
    const neighborHome = directory.find((h) => !h.is_mine)!;

    const beforeCount = neighborHome.guestbook_count;
    const entry = await api.writeGuestbook(
      neighborHome.space_id,
      { message: "집 인테리어가 정말 멋져요!" },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(entry.message).toBe("집 인테리어가 정말 멋져요!");

    const guestbook = (await api.listGuestbook(neighborHome.space_id)).items;
    expect(guestbook[0].id).toBe(entry.id);
    const afterDir = (await api.listHomeDirectory()).items.find(
      (h) => h.space_id === neighborHome.space_id
    )!;
    expect(afterDir.guestbook_count).toBe(beforeCount + 1);
  });

  it("tracks PR #17 Village Codex discoveries and awards non-redeemable COIN + title badges on milestone claim", async () => {
    const api = new InMemoryMockApiAdapter();

    // 1. Check initial codex catalog (15 entries, 4 milestones)
    const initialCodex = await api.getCodex();
    expect(initialCodex.total_count).toBe(15);
    expect(initialCodex.entries.length).toBe(15);
    expect(initialCodex.milestones.length).toBe(4);
    expect(initialCodex.discovered_count).toBeGreaterThanOrEqual(3);

    const first3 = initialCodex.milestones.find((m) => m.key === "codex.first3")!;
    expect(first3.status).toBe("ready");

    // 2. Claim ready milestone -> awards non-redeemable COIN (redeemable does NOT increase) + title badge
    const walletBefore = (await api.getWallet()).balances.find((b) => b.asset === "COIN")!;
    const claimed = await api.claimCodexMilestone(first3.id, {
      idempotencyKey: createIdempotencyKey(),
    });
    expect(claimed.status).toBe("claimed");
    expect(claimed.reward.title_badge).toBe("입문 수집가");

    const walletAfter = (await api.getWallet()).balances.find((b) => b.asset === "COIN")!;
    expect(walletAfter.total).toBe(walletBefore.total + claimed.reward.coins);
    expect(walletAfter.redeemable).toBe(walletBefore.redeemable);

    const codexAfterClaim = await api.getCodex();
    expect(codexAfterClaim.titles).toContain("입문 수집가");

    // 3. Repeat claim -> 409 milestone_already_claimed
    await expect(
      api.claimCodexMilestone(first3.id, {
        idempotencyKey: createIdempotencyKey(),
      })
    ).rejects.toMatchObject({ status: 409, code: "milestone_already_claimed" });

    // 4. Unready milestone -> 422 milestone_not_ready
    const unready = codexAfterClaim.milestones.find((m) => m.status === "active");
    if (unready) {
      await expect(
        api.claimCodexMilestone(unready.id, {
          idempotencyKey: createIdempotencyKey(),
        })
      ).rejects.toMatchObject({ status: 422, code: "milestone_not_ready" });
    }
  });

  it("supports PR #19 Village NPC daily talk, favorite gifting, story unlock, and 0-COIN economy invariant", async () => {
    const api = new InMemoryMockApiAdapter();

    const page = await api.listNpcs();
    expect(page.items.length).toBe(4);
    const doyun = page.items.find((n) => n.key === "npc.doyun")!;
    expect(doyun.level).toBe(1);
    expect(doyun.talked_today).toBe(false);

    const coinBefore = (await api.getWallet()).balances.find((b) => b.asset === "COIN")!;

    // 1. Daily talk (+10 affinity, +5 community XP, 0 COIN)
    const talked = await api.talkToNpc(doyun.id, {
      idempotencyKey: createIdempotencyKey(),
    });
    expect(talked.affinity_gained).toBe(10);
    expect(talked.npc.talked_today).toBe(true);

    // Repeat talk same day -> 409 already_talked_today
    await expect(
      api.talkToNpc(doyun.id, { idempotencyKey: createIdempotencyKey() })
    ).rejects.toMatchObject({ status: 409, code: "already_talked_today" });

    // 2. Favorite gift (ITEM_WOOD -> +25 affinity, unlocks Lv.2 story at 35 affinity, 0 COIN)
    const gifted = await api.giftToNpc(
      doyun.id,
      { asset: "ITEM_WOOD", quantity: 1 },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(gifted.is_favorite).toBe(true);
    expect(gifted.affinity_gained).toBe(25);
    expect(gifted.npc.affinity).toBe(35);
    expect(gifted.npc.level).toBe(2);
    expect(gifted.npc.story_chapters.find((c) => c.level === 2)?.unlocked).toBe(true);

    // Repeat gift same day -> 409 already_gifted_today
    await expect(
      api.giftToNpc(
        doyun.id,
        { asset: "ITEM_WOOD", quantity: 1 },
        { idempotencyKey: createIdempotencyKey() }
      )
    ).rejects.toMatchObject({ status: 409, code: "already_gifted_today" });

    // Economy invariant: NPC talk & gift award 0 COIN
    const coinAfter = (await api.getWallet()).balances.find((b) => b.asset === "COIN")!;
    expect(coinAfter.total).toBe(coinBefore.total);
    expect(coinAfter.redeemable).toBe(coinBefore.redeemable);
  });

  it("supports PR #21 Character Wardrobe (COIN sink + equip) and Village Bulletin / Festival Cheer (0 COIN)", async () => {
    const api = new InMemoryMockApiAdapter();

    // 1. Wardrobe initial state & purchase (COIN sink)
    const initialWardrobe = await api.getWardrobe();
    expect(initialWardrobe.equipped.outfit_key).toBe("outfit.default");
    expect(initialWardrobe.items.length).toBe(6);

    const coinBefore = (await api.getWallet()).balances.find((b) => b.asset === "COIN")!;
    const afterPurchase = await api.purchaseWardrobeItem(
      { item_key: "outfit.forest_green" },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(afterPurchase.unlocked_keys).toContain("outfit.forest_green");
    expect(afterPurchase.equipped.outfit_key).toBe("outfit.forest_green");

    const coinAfterBuy = (await api.getWallet()).balances.find((b) => b.asset === "COIN")!;
    expect(coinAfterBuy.total).toBe(coinBefore.total - 40);

    // Repeat purchase -> 409 already_owned
    await expect(
      api.purchaseWardrobeItem(
        { item_key: "outfit.forest_green" },
        { idempotencyKey: createIdempotencyKey() }
      )
    ).rejects.toMatchObject({ status: 409, code: "already_owned" });

    // Equip unowned hat -> 422 item_not_owned
    await expect(
      api.equipWardrobe(
        { hat_key: "hat.crown" },
        { idempotencyKey: createIdempotencyKey() }
      )
    ).rejects.toMatchObject({ status: 422, code: "item_not_owned" });

    // 2. Village Bulletin Board & Seasonal Festival Cheer (0 COIN)
    const bulletin = await api.getBulletin();
    expect(bulletin.posts.length).toBeGreaterThanOrEqual(2);
    expect(bulletin.cheered_today).toBe(false);

    const post = await api.postBulletin(
      { message: "오늘 솔숲에서 버섯 듬뿍 땄어요!" },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(post.message).toBe("오늘 솔숲에서 버섯 듬뿍 땄어요!");

    const cheer = await api.cheerFestival({
      idempotencyKey: createIdempotencyKey(),
    });
    expect(cheer.cheered_today).toBe(true);
    expect(cheer.festival_progress).toBe(bulletin.festival_progress + 1);
    expect(cheer.reward_xp).toBe(5);

    // Repeat cheer same day -> 409 already_cheered_today
    await expect(
      api.cheerFestival({ idempotencyKey: createIdempotencyKey() })
    ).rejects.toMatchObject({ status: 409, code: "already_cheered_today" });

    // Economy invariant: Bulletin post & festival cheer award 0 COIN
    const coinAfterBulletin = (await api.getWallet()).balances.find(
      (b) => b.asset === "COIN"
    )!;
    expect(coinAfterBulletin.total).toBe(coinAfterBuy.total);
    expect(coinAfterBulletin.redeemable).toBe(coinAfterBuy.redeemable);
  });

  it("supports PR #26 Real-Life <-> Game O2O Missions (stamps + non-redeemable COIN + item + daily limit)", async () => {
    const api = new InMemoryMockApiAdapter();

    const page = await api.listO2oMissions();
    expect(page.items.length).toBe(4);
    expect(page.total_stamps).toBe(0);
    const walk = page.items.find((m) => m.key === "o2o.walk_3000")!;

    const coinBefore = (await api.getWallet()).balances.find((b) => b.asset === "COIN")!;
    const res = await api.checkinO2oMission(
      walk.id,
      { proof_note: "한강 산책 3,500보 완료!" },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(res.mission.completed_today).toBe(true);
    expect(res.total_stamps).toBe(1);

    // Self-checkin O2O mission awards NON-REDEEMABLE COIN only
    const coinAfter = (await api.getWallet()).balances.find((b) => b.asset === "COIN")!;
    expect(coinAfter.total).toBe(coinBefore.total + walk.game_reward.coins);
    expect(coinAfter.redeemable).toBe(coinBefore.redeemable);

    // Repeat checkin same day -> 409 already_checked_in_today
    await expect(
      api.checkinO2oMission(
        walk.id,
        {},
        { idempotencyKey: createIdempotencyKey() }
      )
    ).rejects.toMatchObject({ status: 409, code: "already_checked_in_today" });
  });
});
