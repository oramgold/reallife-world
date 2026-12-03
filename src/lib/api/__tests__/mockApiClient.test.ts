import { describe, expect, it } from "vitest";
import {
  createIdempotencyKey,
  HAEDEUN_KITCHEN_SPACE_ID,
  HAEDEUN_TOWN_ID,
  HAEDEUN_WORKSHOP_SPACE_ID,
  InMemoryMockApiAdapter,
} from "../index";

describe("Reallife /v1 Mock API Adapter — Table Order Life Loop", () => {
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
    expect(craftRun.xp?.[0].amount).toBe(40);

    const delivery = await api.deliverOrder(
      neighborOrder.id,
      { action_run_id: craftRun.id },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(delivery.order.status).toBe("fulfilled");
    // 250 COIN reward with 20% fee (2000 bps) -> 200 payout + 50 fee
    expect(delivery.settlement.worker_payout.quantity).toBe(200);
    expect(delivery.settlement.fee.quantity).toBe(50);

    // 4. Craft another table and place it in kitchen space
    await api.runAction(
      {
        action_key: "craft.table",
        space_id: HAEDEUN_WORKSHOP_SPACE_ID,
      },
      { idempotencyKey: createIdempotencyKey() }
    );
    const placed = await api.placeItem(
      HAEDEUN_KITCHEN_SPACE_ID,
      { asset: "ITEM_TABLE", tile: { x: 8, y: 9, rotation: 0 } },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(placed.asset).toBe("ITEM_TABLE");
    expect(placed.facility_kind).toBe("table");

    // 5. Join neighbor gathering & run meal.eat to gain xp_boost effect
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
      },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(mealRun.effects_created?.length).toBe(1);
    expect(mealRun.effects_created?.[0].multiplier).toBe(1.5);
    expect(mealRun.effects_created?.[0].remaining_uses).toBe(3);

    // 6. Craft with active meal buff -> boosted XP (40 * 1.5 = 60) & remaining_uses 3 -> 2
    const boostedCraft = await api.runAction(
      {
        action_key: "craft.table",
        space_id: HAEDEUN_WORKSHOP_SPACE_ID,
      },
      { idempotencyKey: createIdempotencyKey() }
    );
    expect(boostedCraft.xp?.[0].amount).toBe(60);
    const effectsAfter = await api.listEffects();
    expect(effectsAfter.items[0].remaining_uses).toBe(2);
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
});
