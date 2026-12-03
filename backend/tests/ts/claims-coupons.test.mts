import { createHmac } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import {
  asUser,
  balance,
  db,
  grant,
  handle,
  ok,
  type Player,
  player,
  request,
  testSecrets,
} from "./harness.mts";

afterAll(() => db.end());

async function evidence(p: Player) {
  const key = crypto.randomUUID(), body = { content_type: "image/jpeg" };
  const slot = await ok(p, "evidence/uploads", body, key);
  expect(await ok(p, "evidence/uploads", body, key)).toEqual(slot);
  const path = p.id + "/" + slot.evidence_ref;
  expect(slot.upload_url).toContain(path);
  await asUser(
    p.id,
    (c) =>
      c.query("INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('reward-evidence',$1,$2)", [path, {
        mimetype: "image/jpeg",
      }]),
  );
  return slot.evidence_ref as string;
}
function internal(path: string, body: unknown, headers: Record<string, string> = {}) {
  return handle(
    new Request("http://edge.local/api/v1/internal/" + path, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
}
function event(type: string, reference: string) {
  return { event_id: crypto.randomUUID(), type, reference, occurred_at: new Date().toISOString() };
}
function signed(body: ReturnType<typeof event>) {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  return internal("partner-events", body, {
    "X-Partner-Id": "prototype",
    "X-Partner-Timestamp": timestamp,
    "X-Partner-Signature": createHmac("sha256", testSecrets.partnerKeys.prototype).update(
      timestamp + JSON.stringify(body),
    ).digest("hex"),
  });
}
async function bind(id: string, reference: string) {
  await db.query("SELECT public.bind_reward_evidence($1,'prototype',$2)", [id, reference]);
}
it("reserves private upload slots, checks uploaded MIME and ownership, and rate limits new slots", async () => {
  const a = await player(), other = await player();
  const slot = await ok(a, "evidence/uploads", { content_type: "image/png" });
  const body = { action: "meal.burger", evidence_ref: slot.evidence_ref };
  expect((await request(a, "claims", body)).status).toBe(422);
  await expect(
    asUser(other.id, (c) =>
      c.query("INSERT INTO storage.objects VALUES('reward-evidence',$1,$2)", [
        a.id + "/" + slot.evidence_ref,
        { mimetype: "image/png" },
      ])),
  ).rejects.toThrow(/row-level security/);
  await asUser(
    a.id,
    (c) =>
      c.query("INSERT INTO storage.objects VALUES('reward-evidence',$1,$2)", [
        a.id + "/" + slot.evidence_ref,
        { mimetype: "image/jpeg" },
      ]),
  );
  expect((await request(a, "claims", body)).status).toBe(422);
  expect((await request(other, "claims", body)).status).toBe(422);
  for (let i = 0; i < 4; i++) await ok(a, "evidence/uploads", { content_type: "image/png" });
  expect((await request(a, "evidence/uploads", { content_type: "image/png" })).status).toBe(429);
});

it("settles only a verified receipt, processes event replays, and reverses its reward and remaining effect", async () => {
  const a = await player(), other = await player(), key = crypto.randomUUID(), ref = crypto.randomUUID();
  const b = { action: "meal.burger", evidence_ref: await evidence(a) };
  const submitted = await request(a, "claims", b, key);
  expect(submitted.status).toBe(202);
  const pending = await submitted.json();
  expect(pending.status).toBe("pending_verification");
  expect((await request(a, "claims", b, key)).status).toBe(200);
  expect((await request(a, "claims", b)).status).toBe(409);
  expect((await request(a, "claims", { ...b, action: "meal.cafe" }, key)).status).toBe(409);
  expect((await request(other, "claims/" + pending.id)).status).toBe(404);
  expect((await balance(a)).total).toBe(0);
  const purchase = event("purchase.completed", ref);
  expect((await signed(purchase)).status).toBe(200);
  await bind(pending.id, ref);
  expect((await signed(purchase)).status).toBe(200);
  const approved = await ok(a, "claims/" + pending.id);
  expect(approved).toMatchObject({ status: "approved", awarded: [{ asset: "COIN", quantity: 120 }] });
  expect(approved.effect_ids).toHaveLength(1);
  expect(await balance(a)).toMatchObject({ total: 120, redeemable: 0 });
  expect((await ok(a, "effects")).items[0]).toMatchObject({ multiplier: 2, remaining_uses: 3 });
  const cancel = event("purchase.cancelled", ref);
  expect((await signed(cancel)).status).toBe(200);
  expect((await signed(cancel)).status).toBe(200);
  expect((await ok(a, "claims/" + pending.id)).status).toBe("cancelled");
  expect((await ok(a, "effects")).items).toHaveLength(0);
  expect(await balance(a)).toMatchObject({ total: 0, redeemable: 0 });
});

it("handles cancellation before binding, paginates only own claims and accepts a trusted walking interval", async () => {
  const a = await player(), ref = crypto.randomUUID();
  const cancelled = await ok(a, "claims", { action: "meal.cafe", evidence_ref: await evidence(a) });
  expect((await signed(event("purchase.cancelled", ref))).status).toBe(200);
  await bind(cancelled.id, ref);
  expect((await signed(event("purchase.completed", ref))).status).toBe(200);
  expect((await ok(a, "claims/" + cancelled.id)).status).toBe("cancelled");
  const walk = await ok(a, "claims", { action: "walk.steps", evidence_ref: await evidence(a) });
  await db.query("SELECT public.bind_reward_evidence($1,'pedometer',$2,now())", [
    walk.id,
    crypto.randomUUID(),
  ]);
  const page = await ok(a, "claims?limit=1");
  expect(page.items[0]).toMatchObject({ id: walk.id, awarded: [{ asset: "COIN", quantity: 30 }] });
  expect((await ok(a, "claims?limit=1&cursor=" + page.next_cursor)).items[0].id).toBe(cancelled.id);
  expect((await ok(a, "effects")).items).toHaveLength(0);
});

it("requires distinct internal credentials, blocks direct RPC calls by users and deduplicates simulated meals", async () => {
  const a = await player(), b = await player();
  const sim = {
    user_id: a.id,
    merchant_id: "test",
    transaction_id: crypto.randomUUID(),
    purchased_at: new Date().toISOString(),
  };
  const key = crypto.randomUUID(),
    headers = { "X-Service-Key": testSecrets.simulatorKey, "Idempotency-Key": key };
  expect((await request(a, "internal/simulated-claims", sim)).status).toBe(401);
  expect((await request(a, "internal/partner-events", event("purchase.completed", "1"))).status).toBe(401);
  const old = event("purchase.completed", "2"), ts = "1000000000";
  expect(
    (await internal("partner-events", old, {
      "X-Partner-Timestamp": ts,
      "X-Partner-Id": "prototype",
      "X-Partner-Signature": createHmac("sha256", testSecrets.partnerKeys.prototype).update(
        ts + JSON.stringify(old),
      ).digest("hex"),
    })).status,
  ).toBe(401);
  const res = await internal("simulated-claims", sim, headers), result = await res.json();
  expect(res.status, JSON.stringify(result)).toBe(201);
  expect(result.awarded).toEqual([{ asset: "SIM_COIN", quantity: 120 }]);
  expect(await (await internal("simulated-claims", sim, headers)).json()).toEqual(result);
  expect((await internal("simulated-claims", { ...sim, transaction_id: "different" }, headers)).status).toBe(
    409,
  );
  expect((await internal("simulated-claims", { ...sim, user_id: b.id }, headers)).status).toBe(409);
  expect(await balance(a, "SIM_COIN")).toMatchObject({ total: 120, redeemable: 0 });
  expect((await ok(a, "effects")).items).toHaveLength(1);
  for (
    const sql of [
      "SELECT public.apply_reward_event('x','{}')",
      "SELECT public.issue_reserved_test_coupons()",
      "SELECT public.simulated_reward(gen_random_uuid(),gen_random_uuid(),'x',now())",
      "SELECT public.bind_reward_evidence(gen_random_uuid(),'x','x')",
    ]
  ) {
    await expect(asUser(a.id, (c) => c.query(sql))).rejects.toThrow(/permission denied/);
  }
});

async function offer(cost = 700, budget = 700) {
  const cli = await db.connect();
  try {
    await cli.query("BEGIN");
    const store =
      (await cli.query("INSERT INTO economy.accounts(purpose) VALUES('storage') RETURNING id")).rows[0].id;
    const id = (await cli.query(
      `INSERT INTO rewards.offers(title,partner,rule,unit_cost_krw,budget_remaining,storage_account,coupon_asset)
      VALUES('Fixture','prototype','coupon.prototype',$1,$2,$3,'COUPON_TEST_1000') RETURNING id`,
      [cost, budget, store],
    )).rows[0].id;
    await cli.query("INSERT INTO rewards.coupon_units(offer_id) VALUES($1)", [id]);
    await cli.query(
      `WITH j AS (INSERT INTO economy.journals(kind) VALUES('transfer') RETURNING id)
      SELECT world.move_asset(j.id,'COUPON_TEST_1000',a.id,$1,1) FROM j,economy.accounts a WHERE a.purpose='issuance'`,
      [store],
    );
    await cli.query("COMMIT");
    return id as string;
  } catch (e) {
    await cli.query("ROLLBACK");
    throw e;
  } finally {
    cli.release();
  }
}
async function quote(p: Player, id: string) {
  const row = (await ok(p, "coupon-offers")).items.find((o: { id: string }) => o.id === id);
  return { offer_id: id, price_version: row.price_version };
}

it("reserves only eligible lots, keeps private issuance codes owner-only and processes coupon use once", async () => {
  const a = await player(), other = await player(), id = await offer();
  await grant(a, "COIN", 5000);
  await grant(a, "SIM_COIN", 5000);
  const q = await quote(a, id);
  const failedKey = crypto.randomUUID();
  expect((await request(a, "redemptions", q, failedKey)).status).toBe(422);
  await grant(a, "COIN", 2000, "verified_game");
  expect((await request(a, "redemptions", q, failedKey)).status).toBe(422);
  const conflict = await request(a, "redemptions", { ...q, price_version: -1 }, failedKey);
  expect([conflict.status, (await conflict.json()).code]).toEqual([409, "request_payload_conflict"]);
  expect((await request(a, "redemptions", { ...q, price_version: -1 })).status).toBe(409);
  const key = crypto.randomUUID();
  const responses = await Promise.all([request(a, "redemptions", q, key), request(a, "redemptions", q, key)]);
  expect(responses.map((r) => r.status).sort()).toEqual([200, 201]);
  const r = await responses[0].json();
  expect(r).toMatchObject({ status: "reserved", offer_id: id });
  expect(await balance(a)).toMatchObject({ total: 5000, redeemable: 0, escrowed: 2000 });
  expect(await balance(a, "SIM_COIN")).toMatchObject({ total: 5000 });
  const path = "redemptions/" + r.id;
  expect((await request(other, path)).status).toBe(404);
  await db.query("SELECT public.issue_reserved_test_coupons()");
  const issued = await ok(a, path);
  expect(issued.status).toBe("issued");
  expect(issued.code).toMatch(/^TEST-/);
  expect(await ok(a, "redemptions", q, key)).toEqual(r);
  expect(await balance(a)).toMatchObject({ escrowed: 0 });
  const used = event("coupon.used", r.id);
  expect((await signed(used)).status).toBe(200);
  expect((await signed(used)).status).toBe(200);
  expect((await ok(a, path)).status).toBe("used");
  expect((await db.query("SELECT * FROM economy.wallet_lot_audit WHERE NOT valid")).rowCount).toBe(0);
});

it("serializes the last stock unit across users and checks actual cost and budget at reservation", async () => {
  const a = await player(), b = await player(), id = await offer();
  await grant(a, "COIN", 2000, "verified_game");
  await grant(b, "COIN", 2000, "verified_game");
  for (const bad of [await offer(701, 900), await offer(700, 699)]) {
    const q = await quote(a, bad);
    expect((await request(a, "redemptions", q)).status).toBe(409);
    const list = await ok(a, "coupon-offers");
    expect(list.items.find((o: { id: string }) => o.id === bad).available_now).toBe(0);
  }
  const q = await quote(a, id);
  const both = await Promise.all([request(a, "redemptions", q), request(b, "redemptions", q)]);
  expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  const loser = both[0].status === 409 ? a : b;
  expect((await balance(loser)).redeemable).toBe(2000);
  expect(
    (await db.query("SELECT budget_remaining::int FROM rewards.offers WHERE id=$1", [id])).rows[0]
      .budget_remaining,
  ).toBe(0);
});

it("recovers a spent purchase from later ordinary coins while preserving eligible lots", async () => {
  const a = await player();
  async function meal() {
    const receipt = crypto.randomUUID();
    const claim = await ok(a, "claims", { action: "meal.burger", evidence_ref: await evidence(a) });
    await bind(claim.id, receipt);
    expect((await signed(event("purchase.completed", receipt))).status).toBe(200);
    return { receipt, id: claim.id };
  }
  const first = await meal();
  await grant(a, "COIN", 50, "verified_game");
  await db.query(
    `WITH j AS (INSERT INTO economy.journals(kind) VALUES('consumption') RETURNING id)
    SELECT world.move_asset(j.id,'COIN',$1,a.id,120) FROM j,economy.accounts a WHERE a.purpose='sink'`,
    [a.wallet],
  );
  expect((await signed(event("purchase.cancelled", first.receipt))).status).toBe(200);
  expect(await balance(a)).toMatchObject({ total: 50, redeemable: 50 });
  const debt = async () =>
    Number(
      (await db.query("SELECT outstanding FROM rewards.recoveries WHERE claim_id=$1", [first.id])).rows[0]
        .outstanding,
    );
  expect(await debt()).toBe(120);
  await meal();
  expect(await debt()).toBe(0);
  expect(await balance(a)).toMatchObject({ total: 50, redeemable: 50 });
});
