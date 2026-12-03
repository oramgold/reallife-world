import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BAKERY_SPACE_ID,
  BURGER_SHOP_SPACE_ID,
  CAFE_SPACE_ID,
  createIdempotencyKey,
  DELIVERY_HUB_SPACE_ID,
  FARM_SPACE_ID,
  FISH_CAST_COOLDOWN_SECONDS,
  FISHING_PIER_SPACE_ID,
  GATHER_WOOD_COOLDOWN_SECONDS,
  HAEDEUN_KITCHEN_SPACE_ID,
  HAEDEUN_MARKET_SPACE_ID,
  HAEDEUN_SHOP_SPACE_ID,
  HAEDEUN_TOWN_ID,
  HAEDEUN_WORKSHOP_SPACE_ID,
  HttpReallifeApiClient,
  InMemoryMockApiAdapter,
  MARKET_STALL_SPACE_ID,
  MY_HOME_SPACE_ID,
  NEIGHBOR_HOUSE_SPACE_ID,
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

  it("supports PR #10 space UUIDs (0201~0209), extended activities, and My Home furniture placement", async () => {
    expect(MY_HOME_SPACE_ID).toBe("00000000-0000-0000-0000-000000000201");
    expect(NEIGHBOR_HOUSE_SPACE_ID).toBe("00000000-0000-0000-0000-000000000202");
    expect(BURGER_SHOP_SPACE_ID).toBe("00000000-0000-0000-0000-000000000203");
    expect(BAKERY_SPACE_ID).toBe("00000000-0000-0000-0000-000000000204");
    expect(CAFE_SPACE_ID).toBe("00000000-0000-0000-0000-000000000205");
    expect(FARM_SPACE_ID).toBe("00000000-0000-0000-0000-000000000206");
    expect(FISHING_PIER_SPACE_ID).toBe("00000000-0000-0000-0000-000000000207");
    expect(DELIVERY_HUB_SPACE_ID).toBe("00000000-0000-0000-0000-000000000208");
    expect(MARKET_STALL_SPACE_ID).toBe("00000000-0000-0000-0000-000000000209");

    let fakeNow = Date.parse("2026-12-03T03:00:00.000Z");
    const api = new InMemoryMockApiAdapter({ now: () => fakeNow });

    // Farm: plant -> harvest (+2 ITEM_CROP)
    await api.runAction(
      { action_key: "farm.plant", space_id: FARM_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    const harvest = await api.runAction(
      { action_key: "farm.harvest", space_id: FARM_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(harvest.produced).toContainEqual({ asset: "ITEM_CROP", quantity: 2 });

    // Fish: cast (+1 ITEM_FISH) & immediate retry hits 20s cooldown 429
    const cast = await api.runAction(
      { action_key: "fish.cast", space_id: FISHING_PIER_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(cast.produced).toContainEqual({ asset: "ITEM_FISH", quantity: 1 });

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

    // Bakery & Fish Stew
    const bread = await api.runAction(
      { action_key: "bake.bread", space_id: BAKERY_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(bread.produced).toContainEqual({ asset: "ITEM_BREAD", quantity: 1 });

    const stew = await api.runAction(
      { action_key: "cook.fish_stew", space_id: BURGER_SHOP_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(stew.produced).toContainEqual({ asset: "ITEM_FISH_STEW", quantity: 1 });

    // Woodwork furniture
    const chair = await api.runAction(
      { action_key: "woodwork.chair", space_id: HAEDEUN_WORKSHOP_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(chair.produced).toContainEqual({ asset: "ITEM_CHAIR", quantity: 1 });

    // Errand bike delivery pickup -> deliver (+40 COIN)
    await api.runAction(
      { action_key: "errand.pickup", space_id: DELIVERY_HUB_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    const delivered = await api.runAction(
      { action_key: "errand.deliver", space_id: DELIVERY_HUB_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(delivered.produced).toContainEqual({ asset: "COIN", quantity: 40 });

    // Market produce stall sell
    fakeNow += (FISH_CAST_COOLDOWN_SECONDS + 1) * 1000;
    await api.runAction(
      { action_key: "fish.cast", space_id: FISHING_PIER_SPACE_ID },
      { idempotencyKey: createIdempotencyKey() }
    );
    const sold = await api.runAction(
      {
        action_key: "market.sell_produce",
        space_id: MARKET_STALL_SPACE_ID,
        inputs: [{ asset: "ITEM_FISH", quantity: 1 }],
      },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(sold.produced).toContainEqual({ asset: "COIN", quantity: 50 });

    // My Home decorate mode placeItem
    const placedHome = await api.placeItem(
      MY_HOME_SPACE_ID,
      { asset: "ITEM_TABLE", tile: { x: 2, y: 4, rotation: 0 } },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(placedHome.asset).toBe("ITEM_TABLE");
    expect(placedHome.tile).toEqual({ x: 2, y: 4, rotation: 0 });
  });
});
