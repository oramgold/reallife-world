import { afterAll, beforeAll, expect, it } from "vitest";
import {
  accepted,
  act,
  asUser,
  balance,
  craft,
  db,
  error,
  grant,
  lots,
  ok,
  player,
  quantity,
  quote,
  request,
  spaces,
} from "./harness.mts";

// Advance only this player's previous gather in disposable fixtures. The live suite
// waits the real cooldown; the concurrency test below uses unmodified timestamps.
async function gatherAfterCooldown(p: Awaited<ReturnType<typeof player>>) {
  await db.query(
    `UPDATE world.action_runs r SET completed_at = least(completed_at,now()-interval '31 seconds')
    FROM world.action_defs d WHERE r.definition=d.id AND d.key='gather.wood' AND r.actor=$1`,
    [p.character],
  );
  return act(p, "gather.wood", spaces.market);
}
beforeAll(async () => {
  for (const s of (await db.query(`SELECT id,kind FROM world.spaces
    WHERE id BETWEEN '00000000-0000-4000-8000-000000000101' AND '00000000-0000-4000-8000-000000000104'`)).rows) spaces[s.kind] = s.id;
});
afterAll(async () => {
  await db.end();
});

it("rejects wrong quotes, insufficient funds and sub-unit fee configurations without creating escrow", async () => {
  const a = await player();
  await error(a, "orders", quote(), 422, "insufficient_balance");
  await grant(a, "COIN", 100);
  await error(a, "orders", { ...quote(), reward: quantity("COIN", 99) }, 422, "quote_mismatch");
  await error(a, "orders", { ...quote(), target: quantity("ITEM_TABLE", 2) }, 422, "quote_mismatch");
  await expect(db.query(`INSERT INTO economy.economy_config
    (action,asset,effective_at,base_units,multiplier,decay_step,decay_factor,max_age,daily_cap,fee_bps)
    VALUES ('order.craft.table','COIN',now(),4,1,'1 day',1,'1 day',300,2000)`))
    .rejects.toMatchObject({ constraint: "nonzero_order_shares" });
  expect(await balance(a)).toMatchObject({ total: 100, escrowed: 0 });
  expect((await ok(a, "orders?mine=true")).items).toEqual([]);
});

it("uses ineligible lots first and restores the original lot IDs on cancel", async () => {
  const a = await player();
  await grant(a, "COIN", 80, "verified_game");
  await grant(a, "COIN", 70, "real_purchase");
  const before = await lots(a);
  const order = await ok(a, "orders", quote());
  expect(await lots(a)).toEqual([{ ...before[0], remaining: 50 }, { ...before[1], remaining: 0 }]);
  expect(await balance(a)).toMatchObject({ total: 50, redeemable: 50, escrowed: 100 });
  await ok(a, `orders/${order.id}/cancel`, {});
  expect(await lots(a)).toEqual(before);
  expect(await balance(a)).toMatchObject({ total: 150, redeemable: 80, escrowed: 0 });
});

it("marks simulated purchases and partner grants ineligible, including a retry", async () => {
  const a = await player();
  const key = crypto.randomUUID();
  const args = [a.id, key, key.replaceAll("-", "").repeat(2), new Date().toISOString()];
  for (let retry = 0; retry < 2; retry++) {
    await db.query("SELECT economy.accept_simulated_meal($1,$2,$3,$4)", args);
  }
  await grant(a, "COIN", 20, "partner_bonus");
  await grant(a, "SIM_COIN", 5, "verified_game");
  expect(await balance(a, "SIM_COIN")).toMatchObject({ total: 125, redeemable: 0 });
  expect(await balance(a)).toMatchObject({ redeemable: 0 });
});

it("concurrent accepts have exactly one winner and command replay preserves the original response", async () => {
  const [a, b, c] = await Promise.all([player(), player(), player()]);
  await grant(a, "COIN", 100);
  const orderKey = crypto.randomUUID();
  const payload = quote();
  const [r1, r2] = await Promise.all([
    request(a, "orders", payload, orderKey),
    request(a, "orders", payload, orderKey),
  ]);
  expect([r1.status, r2.status].sort()).toEqual([200, 201]);
  const order = await r1.json();
  expect(await r2.json()).toEqual(order);
  const path = `orders/${order.id}/accept`;
  const responses = await Promise.all([request(b, path, {}), request(c, path, {})]);
  expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
  expect((await responses.find((r) => r.status === 409)!.json()).code).toBe("order_already_accepted");
  expect(await ok(a, "orders", payload, orderKey)).toEqual(order);
  const conflict = await request(a, "orders", { ...payload, note: "changed" }, orderKey);
  expect([conflict.status, (await conflict.json()).code]).toEqual([409, "request_payload_conflict"]);
});

it("rejects other workers, unrelated orders, standalone runs and already delivered runs", async () => {
  const a = await player(), b = await player(), c = await player();
  const first = await accepted(a, b), second = await accepted(a, b), third = await accepted(a, c);
  const valid = await craft(b, first),
    wrong = await craft(b, second),
    foreign = await craft(c, third),
    unbound = await craft(b);
  const path = `orders/${first}/deliver`;
  for (const run of [wrong, foreign, unbound]) {
    await error(b, path, { action_run_id: run.id }, 422, "invalid_delivery_run");
  }
  const key = crypto.randomUUID(), body = { action_run_id: valid.id };
  const done = await ok(b, path, body, key);
  expect(done.settlement).toMatchObject({ worker_payout: quantity("COIN", 80), fee: quantity("COIN", 20) });
  expect(await ok(b, path, body, key)).toEqual(done);
  await error(b, path, body, 409, "order_closed");
  await error(b, `orders/${second}/deliver`, body, 422, "invalid_delivery_run");
});

it("rolls back item and payout on a failure at the last transfer; retry settles 100 exactly once", async () => {
  const a = await player(), b = await player();
  await grant(a, "COIN", 100, "verified_game");
  const order = await ok(a, "orders", quote()), id = order.id;
  await ok(b, `orders/${id}/accept`, {});
  const run = await craft(b, id), body = { action_run_id: run.id }, key = crypto.randomUUID();
  const escrow = (await db.query("SELECT escrow FROM world.orders WHERE id=$1", [id])).rows[0].escrow;
  // A targeted failure in this disposable DB occurs after item transfer and worker payout.
  await db.query(`CREATE FUNCTION world.test_abort_fee() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.from_account='${escrow}' AND NEW.quantity=20 THEN RAISE EXCEPTION 'test_fault'; END IF;
    RETURN NEW; END $$;
    CREATE TRIGGER test_abort_fee BEFORE INSERT ON economy.ledger_transfers FOR EACH ROW EXECUTE FUNCTION world.test_abort_fee()`);
  try {
    expect((await request(b, `orders/${id}/deliver`, body, key)).status).toBe(500);
    expect((await ok(b, "inventory")).items).toContainEqual(quantity("ITEM_TABLE"));
    expect((await ok(a, "inventory")).items).toEqual([]);
    expect(await balance(a)).toMatchObject({ escrowed: 100, total: 0 });
    expect(await balance(b)).toMatchObject({ total: 0 });
  } finally {
    await db.query(
      "DROP TRIGGER test_abort_fee ON economy.ledger_transfers; DROP FUNCTION world.test_abort_fee()",
    );
  }
  const result = await ok(b, `orders/${id}/deliver`, body, key);
  expect(await balance(b)).toMatchObject({ total: 80, redeemable: 0 });
  expect(await balance(a)).toMatchObject({ escrowed: 0 });
  const legs = await db.query(
    "SELECT quantity::int FROM economy.ledger_transfers WHERE journal_id=$1 AND asset='COIN' ORDER BY quantity",
    [result.settlement.journal_id],
  );
  expect(legs.rows).toEqual([{ quantity: 20 }, { quantity: 80 }]);
});

it("expires opened and accepted orders, returns original lots and leaves crafted furniture with the worker", async () => {
  const a = await player(), b = await player();
  await grant(a, "COIN", 101, "verified_game");
  await grant(a, "COIN", 99);
  const original = await lots(a);
  const o1 = await ok(a, "orders", quote()), o2 = await ok(a, "orders", quote());
  await ok(b, `orders/${o2.id}/accept`, {});
  const run = await craft(b, o2.id);
  await db.query("UPDATE world.orders SET expires_at=now()-interval '1 second' WHERE id=ANY($1::uuid[])", [[
    o1.id,
    o2.id,
  ]]);
  const [delivery] = await Promise.all([
    request(b, `orders/${o2.id}/deliver`, { action_run_id: run.id }),
    db.query("SELECT world.expire_due_orders()"),
  ]);
  await db.query("SELECT world.expire_due_orders()");
  expect(delivery.status).toBe(409);
  expect((await ok(a, `orders/${o1.id}`)).status).toBe("expired");
  expect((await ok(a, `orders/${o2.id}`)).status).toBe("expired");
  expect(await lots(a)).toEqual(original);
  expect((await ok(b, "inventory")).items).toContainEqual(quantity("ITEM_TABLE"));
});

it("runs the public play loop from empty wallets through a placed table to two attendees eating", async () => {
  const a = await player(), b = await player();
  for (let i = 0; i < 4; i++) await gatherAfterCooldown(a);
  const order = await ok(a, "orders", quote());
  await ok(b, `orders/${order.id}/accept`, {});
  await gatherAfterCooldown(b);
  await gatherAfterCooldown(b);
  const run = await act(b, "craft.table", spaces.workshop, { order_id: order.id });
  await ok(b, `orders/${order.id}/deliver`, { action_run_id: run.id });
  const { rows: [tile] } = await db.query(
    `SELECT x,y FROM generate_series(0,15) x,generate_series(0,15) y
    WHERE NOT EXISTS(SELECT FROM world.placements p WHERE p.space_id=$1 AND (p.x,p.y)=(x.x,y.y))
    ORDER BY x,y LIMIT 1`,
    [spaces.shop],
  );
  const placement = await ok(a, `spaces/${spaces.shop}/placements`, { asset: "ITEM_TABLE", tile });
  expect((await ok(a, "inventory")).items).not.toContainEqual(quantity("ITEM_TABLE"));
  expect((await ok(a, `spaces/${spaces.shop}`)).placements).toContainEqual(placement);
  const startsAt = Date.now() + 1000;
  const g = await ok(a, "gatherings", {
    space_id: spaces.shop,
    title: "같이 저녁 먹기",
    capacity: 2,
    starts_at: new Date(startsAt).toISOString(),
    invitee_character_ids: [b.character],
  });
  for (const p of [a, b]) await act(p, "cook.meal", spaces.kitchen);
  await error(
    b,
    "actions",
    { action_key: "meal.eat", space_id: spaces.shop, gathering_id: g.id },
    403,
    "not_permitted",
  );
  await ok(b, `gatherings/${g.id}/join`, {});
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, startsAt - Date.now() + 10)));
  await act(a, "meal.eat", spaces.shop, { gathering_id: g.id, placement_id: placement.id });
  await act(b, "meal.eat", spaces.shop, { gathering_id: g.id });
  for (const p of [a, b]) expect((await ok(p, "inventory")).items).not.toContainEqual(quantity("ITEM_MEAL"));
});

it("requires a table in the gathering space and locks the last chair", async () => {
  const a = await player(), b = await player(), c = await player();
  const startsAt = Date.now() + 1000;
  const g = await ok(a, "gatherings", {
    space_id: spaces.market,
    title: "시장",
    capacity: 2,
    starts_at: new Date(startsAt).toISOString(),
    invitee_character_ids: [b.character, c.character],
  });
  const joined = await Promise.all([
    request(b, `gatherings/${g.id}/join`, {}),
    request(c, `gatherings/${g.id}/join`, {}),
  ]);
  expect(joined.map((r) => r.status).sort()).toEqual([200, 409]);
  await act(a, "cook.meal", spaces.kitchen);
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, startsAt - Date.now() + 10)));
  const eat = { action_key: "meal.eat", space_id: spaces.market, gathering_id: g.id };
  await error(a, "actions", eat, 422, "invalid_facility");
  const otherTable = (await ok(a, `spaces/${spaces.kitchen}`)).placements.find((
    p: { facility_kind: string },
  ) => p.facility_kind === "table");
  await error(a, "actions", { ...eat, placement_id: otherTable.id }, 422, "invalid_facility");
  expect((await ok(a, "inventory")).items).toContainEqual(quantity("ITEM_MEAL"));
});

it("queues two branded meals, consumes one charge only on successful growth, and replays without double eating", async () => {
  const a = await player();
  await grant(a, "ITEM_MEAL_BURGER", 2);
  const body = { action_key: "meal.eat", space_id: spaces.kitchen, inputs: [quantity("ITEM_MEAL_BURGER")] };
  const key = crypto.randomUUID();
  const first = await ok(a, "actions", body, key);
  expect(await ok(a, "actions", body, key)).toEqual(first);
  expect((await ok(a, "inventory")).items).toContainEqual(quantity("ITEM_MEAL_BURGER"));
  await ok(a, "actions", body);
  expect((await ok(a, "effects")).items.map((e: { remaining_uses: number }) => e.remaining_uses)).toEqual([
    3,
    3,
  ]);
  await error(a, "actions", body, 422, "insufficient_balance");
  await error(
    a,
    "actions",
    { action_key: "craft.table", space_id: spaces.workshop },
    422,
    "insufficient_balance",
  );
  for (let i = 0; i < 3; i++) {
    const run = await gatherAfterCooldown(a);
    expect(run.effects_used).toEqual([first.effects_created[0].id]);
    expect(run.xp[0]).toMatchObject({ amount: 10, multiplier: 2 });
  }
  const remaining = (await ok(a, "effects")).items;
  expect(remaining).toHaveLength(1);
  expect(remaining[0].remaining_uses).toBe(3);
  const next = await act(a, "cook.meal", spaces.kitchen);
  expect(next.effects_used).toEqual([remaining[0].id]);
  await act(a, "meal.eat", spaces.kitchen);
  expect((await ok(a, "effects")).items[0].remaining_uses).toBe(2);
});

it("validates contract inputs, authorization, cursor paging, RLS and wallet invariants", async () => {
  const a = await player(), b = await player();
  await grant(a, "COIN", 10);
  await grant(a, "COIN", 12, "verified_game");
  expect((await ok(a, `action-defs?space_id=${spaces.workshop}`)).items[0].key).toBe("craft.table");
  const page = await ok(a, "wallet/entries?limit=1");
  expect(page.items[0]).toMatchObject({ direction: "in", quantity: 12, redeemable_part: 12 });
  expect((await ok(a, "wallet/entries?limit=1&cursor=" + page.next_cursor)).items[0].quantity).toBe(10);
  await error(a, "wallet/entries?limit=1000", undefined, 422, "invalid_request");
  await error(
    a,
    "actions",
    { action_key: "gather.wood", space_id: spaces.market, actor: b.character },
    422,
    "invalid_request",
  );
  await error(a, `spaces/${spaces.shop}/placements`, { asset: "ITEM_TABLE" }, 422, "invalid_request");
  await error({ ...a, token: "unknown" }, "wallet", undefined, 401, "unauthorized");
  await error(
    a,
    "actions",
    { action_key: "gather.wood", space_id: spaces.market, inputs: [quantity("COIN", 999)] },
    422,
    "invalid_inputs",
  );
  expect(
    (await asUser(b.id, (c) => c.query("SELECT * FROM economy.wallet_lots WHERE account_id=$1", [a.wallet])))
      .rowCount,
  ).toBe(0);
  await expect(asUser(a.id, (c) => c.query("UPDATE world.effects SET remaining_uses=99"))).rejects.toThrow(
    /permission denied/,
  );
  expect((await db.query("SELECT * FROM economy.wallet_lot_audit WHERE NOT valid")).rows).toEqual([]);
});

it("rolls back a meal consumed before effect creation fails; retry creates one effect", async () => {
  const a = await player();
  await grant(a, "ITEM_MEAL_BURGER", 1);
  const body = { action_key: "meal.eat", space_id: spaces.kitchen, inputs: [quantity("ITEM_MEAL_BURGER")] };
  const key = crypto.randomUUID();
  await db.query(`CREATE FUNCTION world.test_abort_effect() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.character_id='${a.character}' THEN RAISE EXCEPTION 'test_fault'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER test_abort_effect BEFORE INSERT ON world.effects FOR EACH ROW EXECUTE FUNCTION world.test_abort_effect()`);
  try {
    expect((await request(a, "actions", body, key)).status).toBe(500);
    expect((await ok(a, "inventory")).items).toEqual([quantity("ITEM_MEAL_BURGER")]);
    expect((await ok(a, "effects")).items).toEqual([]);
  } finally {
    await db.query(
      "DROP TRIGGER test_abort_effect ON world.effects; DROP FUNCTION world.test_abort_effect()",
    );
  }
  await ok(a, "actions", body, key);
  expect((await ok(a, "inventory")).items).toEqual([]);
  expect((await ok(a, "effects")).items).toHaveLength(1);
});

it("serializes independent deposits from one wallet and preserves a rejected command on retry", async () => {
  const a = await player();
  await grant(a, "COIN", 100);
  const q = quote(), keys = [crypto.randomUUID(), crypto.randomUUID()];
  const responses = await Promise.all(keys.map((k) => request(a, "orders", q, k)));
  expect(responses.map((r) => r.status).sort()).toEqual([201, 422]);
  await grant(a, "COIN", 100);
  const rejected = keys[responses.findIndex((r) => r.status === 422)];
  expect((await request(a, "orders", q, rejected)).status).toBe(422);
  expect((await request(a, "orders", q)).status).toBe(201);
});

it("stops coin, wood and XP together after the twelfth daily award", async () => {
  const a = await player(), client = await db.connect();
  try {
    await client.query("BEGIN");
    // Isolate the daily quota from the independently tested timer without publishing a rule.
    await client.query(
      `INSERT INTO economy.economy_config(action,effective_at,asset,base_units,multiplier,decay_step,
      decay_factor,max_age,daily_cap,cooldown_seconds)
      SELECT action,clock_timestamp(),asset,base_units,multiplier,decay_step,decay_factor,max_age,daily_cap,0
      FROM world.game_reward('gather.wood')`,
    );
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [a.id]);
    const gather = () =>
      client.query("SELECT public.table_loop_command('runAction',null,$1,$2)", [{
        action_key: "gather.wood",
        space_id: spaces.market,
      }, crypto.randomUUID()]);
    for (let i = 0; i < 12; i++) await gather();
    await client.query("SAVEPOINT at_cap");
    await expect(gather()).rejects.toThrow("rate_limited");
    await client.query("ROLLBACK TO at_cap");
    const wallet = await client.query("SELECT public.table_loop_read('getWallet',NULL,'{}') AS data");
    expect(wallet.rows[0].data.balances).toEqual(expect.arrayContaining([
      expect.objectContaining({ asset: "COIN", total: 300, redeemable: 0 }),
      expect.objectContaining({ asset: "ITEM_WOOD", total: 12 }),
    ]));
    expect(
      (await client.query("SELECT xp::int FROM world.character_skills WHERE character_id=$1", [a.character]))
        .rows,
    ).toEqual([{ xp: 60 }]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

it("enforces space-specific placement bounds at the authenticated RPC", async () => {
  const a = await player();
  await grant(a, "ITEM_TABLE", 1);
  const { rows: [room] } = await db.query(
    `WITH storage AS (INSERT INTO economy.accounts(purpose) VALUES('storage') RETURNING id)
    INSERT INTO world.spaces(town_id,name,kind,storage,resident_permissions,tile_width,tile_height)
    SELECT town_id,'test room','shop',storage.id,'{enter,act,place}',3,2 FROM world.characters,storage WHERE owner_id=$1 RETURNING id`,
    [a.id],
  );
  const place = (x: unknown, y: unknown) =>
    asUser(
      a.id,
      (c) =>
        c.query("SELECT public.table_loop_command('placeItem',$1,$2,$3) AS r", [room.id, {
          asset: "ITEM_TABLE",
          tile: { x, y },
        }, crypto.randomUUID()]),
    );
  for (const [x, y] of [[3, 0], [0, 2], [-1, 0], [1, 0.5], ["1", 0]]) {
    expect((await place(x, y)).rows[0].r.failure).toBe("invalid_request");
  }
  expect((await ok(a, "inventory")).items).toContainEqual(quantity("ITEM_TABLE"));
  expect((await place(2, 1)).rows[0].r.data.tile).toMatchObject({ x: 2, y: 1 });
});

it("validates time windows at the DB command and preserves balances on rejection", async () => {
  const a = await player();
  await grant(a, "COIN", 100);
  const call = (op: string, body: unknown) =>
    asUser(
      a.id,
      (c) => c.query("SELECT public.table_loop_command($1,NULL,$2,$3) AS r", [op, body, crypto.randomUUID()]),
    );
  for (
    const expires_at of [
      new Date(Date.now() - 10000).toISOString(),
      new Date(Date.now() + 8 * 86400000).toISOString(),
      "infinity",
    ]
  ) {
    expect((await call("createOrder", { ...quote(), expires_at })).rows[0].r.failure).toBeTruthy();
  }
  expect(await balance(a)).toMatchObject({ total: 100, escrowed: 0 });
  const gathering = { space_id: spaces.market, title: "식사", capacity: 2 };
  for (const starts_at of [new Date(Date.now() - 10000).toISOString(), "infinity", "tomorrow"]) {
    expect((await call("createGathering", { ...gathering, starts_at })).rows[0].r.failure).toBe(
      "invalid_request",
    );
  }
  expect(
    (await call("createGathering", { ...gathering, starts_at: new Date(Date.now() + 60000).toISOString() }))
      .rows[0].r.data.id,
  ).toBeTruthy();
  expect(
    (await call("createOrder", { ...quote(), expires_at: new Date(Date.now() + 7 * 86400000).toISOString() }))
      .rows[0].r.data.status,
  ).toBe("opened");
});

it("requires permission to act in the order space in addition to entry", async () => {
  const a = await player(), b = await player();
  await grant(a, "COIN", 100);
  const { rows: [room] } = await db.query(
    `WITH storage AS (INSERT INTO economy.accounts(purpose) VALUES('storage') RETURNING id)
    INSERT INTO world.spaces(town_id,name,kind,storage,resident_permissions)
    SELECT town_id,'quiet room','shop',storage.id,'{enter}' FROM world.characters,storage WHERE owner_id=$1 RETURNING id`,
    [a.id],
  );
  await db.query("INSERT INTO world.space_grants VALUES($1,$2,'{act}')", [room.id, a.character]);
  const o = await ok(a, "orders", { ...quote(), space_id: room.id });
  await error(b, `orders/${o.id}/accept`, {}, 403, "not_permitted");
  await db.query("INSERT INTO world.space_grants VALUES($1,$2,'{act}')", [room.id, b.character]);
  expect((await ok(b, `orders/${o.id}/accept`, {})).status).toBe("accepted");
});

it("serializes concurrent gathers and still replays the winning request during cooldown", async () => {
  const a = await player(), body = { action_key: "gather.wood", space_id: spaces.market };
  const keys = [crypto.randomUUID(), crypto.randomUUID()];
  const rs = await Promise.all(keys.map((k) => request(a, "actions", body, k)));
  expect(rs.map((r) => r.status).sort()).toEqual([201, 429]);
  const rejected = rs.find((r) => r.status === 429)!;
  expect(Number(rejected.headers.get("Retry-After"))).toBeGreaterThan(0);
  expect(Number(rejected.headers.get("Retry-After"))).toBeLessThanOrEqual(30);
  const win = rs.findIndex((r) => r.status === 201);
  expect(await ok(a, "actions", body, keys[win])).toEqual(await rs[win].json());
  expect(await balance(a)).toMatchObject({ total: 25 });
  expect((await ok(a, "inventory")).items).toEqual([quantity("ITEM_WOOD")]);
});
