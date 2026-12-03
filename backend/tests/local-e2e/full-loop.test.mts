import pg from "pg";
import { expect, it } from "vitest";
import { setTimeout as delay } from "node:timers/promises";
import { routes } from "../../supabase/functions/_shared/routes.mts";

const base = "http://127.0.0.1:54321", api = base + "/functions/v1/api";
const origin = "http://localhost:3000", anon = process.env.SUPABASE_ANON_KEY!;
const headers = { apikey: anon, "Content-Type": "application/json", Origin: origin };
const space = (suffix: string) => "00000000-0000-4000-8000-000000000" + suffix;

it("accepts the localhost frontend preflight for every contract operation", async () => {
  const auth = await fetch(base + "/auth/v1/token?grant_type=password", {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "apikey,content-type",
    },
  });
  expect(auth.status).toBe(204);
  expect(auth.headers.get("Access-Control-Allow-Origin")).toBe(origin);
  for (const route of routes) {
    const url = api + route.path.replace(/\{\w+\}/g, crypto.randomUUID());
    const required = ["authorization", "apikey", "idempotency-key", "content-type"];
    const res = await fetch(url, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": route.method,
        "Access-Control-Request-Headers": required.join(", "),
      },
    });
    expect(res.status, route.path).toBe(204);
    expect(["*", origin]).toContain(res.headers.get("Access-Control-Allow-Origin"));
    expect(res.headers.get("Access-Control-Allow-Methods")?.split(/,\s*/)).toContain(route.method);
    expect(res.headers.get("Access-Control-Allow-Headers")?.toLowerCase().split(/,\s*/)).toEqual(
      expect.arrayContaining(required),
    );
  }
});

async function signup() {
  const res = await fetch(base + "/auth/v1/signup", {
    method: "POST",
    headers,
    body: JSON.stringify({ email: crypto.randomUUID() + "@example.test", password: crypto.randomUUID() }),
  });
  expect(res.ok).toBe(true);
  expect(res.headers.get("Access-Control-Allow-Origin")).toBe(origin);
  const { user, access_token } = await res.json();
  return { id: user.id as string, token: access_token as string };
}
function localDatabase() {
  const dsn = new URL(process.env.TEST_DATABASE_URL!);
  if (dsn.hostname !== "127.0.0.1" || dsn.port !== "54322" || dsn.pathname !== "/reallife") {
    throw Error(
      "Use backend/dev.sh smoke with the dedicated local DB.",
    );
  }
  return new pg.Client({ connectionString: dsn.href });
}
function request(
  token: string,
  path: string,
  body?: object,
  extra?: Record<string, string>,
  key = crypto.randomUUID(),
) {
  return fetch(api + "/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: { ...headers, Authorization: "Bearer " + token, "Idempotency-Key": key, ...extra },
    body: JSON.stringify(body),
  });
}
async function success(res: Response) {
  const result = await res.json();
  expect(res.status, JSON.stringify(result)).toBeLessThan(300);
  expect(["*", origin]).toContain(res.headers.get("Access-Control-Allow-Origin"));
  return result;
}
it(
  "turns a simulated meal, two timed gathers and a commissioned table into an issued test coupon",
  async () => {
    const a = await signup(), b = await signup();
    // Provision starting state only. All game actions and issuance observations below use HTTP.
    const db = localDatabase();
    await db.connect();
    let offerId: string;
    try {
      await db.query("BEGIN");
      await db.query("SELECT local_dev.seed_pair($1,$2)", [a.id, b.id]);
      const { rows: [offer] } = await db.query(
        "SELECT * FROM rewards.offers WHERE partner='prototype' ORDER BY id LIMIT 1 FOR UPDATE",
      );
      offerId = offer.id;
      // Replace the unit this smoke will consume so manual players keep their initial stock and budget.
      await db.query("INSERT INTO rewards.coupon_units(offer_id) VALUES($1)", [offerId]);
      await db.query(
        "UPDATE rewards.offers SET budget_remaining=budget_remaining+unit_cost_krw WHERE id=$1",
        [offerId],
      );
      await db.query(
        `WITH j AS (INSERT INTO economy.journals(kind) VALUES('transfer') RETURNING id)
      SELECT world.move_asset(j.id,$1,a.id,$2,1) FROM j,economy.accounts a WHERE a.purpose='issuance'`,
        [offer.coupon_asset, offer.storage_account],
      );
      await db.query("COMMIT");
    } finally {
      await db.end();
    }
    const get = async (token: string, path: string) => success(await request(token, path));
    const post = async (token: string, path: string, body: object) =>
      success(await request(token, path, body));
    const makerCoin = async () =>
      (await get(b.token, "wallet")).balances.find((r: { asset: string }) => r.asset === "COIN");
    expect(await makerCoin()).toMatchObject({ total: 1920, redeemable: 1920 });
    const sim = {
      user_id: b.id,
      merchant_id: "local",
      transaction_id: crypto.randomUUID(),
      purchased_at: new Date().toISOString(),
    };
    expect((await request(b.token, "internal/simulated-claims", sim)).status).toBe(401);
    const meal = await success(
      await request(b.token, "internal/simulated-claims", sim, {
        "X-Service-Key": process.env.SIMULATOR_SERVICE_KEY!,
      }),
    );
    expect(meal.awarded).toEqual([{ asset: "SIM_COIN", quantity: 120 }]);
    const effects = async () => (await get(b.token, "effects")).items;
    expect(await effects()).toMatchObject([{ multiplier: 2, remaining_uses: 3 }]);
    const gather = { action_key: "gather.wood", space_id: space("102") };
    const first = await post(b.token, "actions", gather);
    expect(first.xp[0].multiplier).toBe(2);
    const early = await request(b.token, "actions", gather);
    expect([early.status, (await early.json()).code]).toEqual([429, "rate_limited"]);
    const retry = Number(early.headers.get("Retry-After"));
    expect(retry).toBeGreaterThanOrEqual(29);
    expect(retry).toBeLessThanOrEqual(30);
    expect((await effects())[0].remaining_uses).toBe(2);
    const quote = {
      offer_id: offerId,
      price_version: (await get(b.token, "coupon-offers")).items.find((o: { id: string }) => o.id === offerId)
        .price_version,
    };
    expect((await request(b.token, "redemptions", quote)).status).toBe(422);
    const order = await post(a.token, "orders", {
      space_id: space("101"),
      action_key: "craft.table",
      target: { asset: "ITEM_TABLE", quantity: 1 },
      reward: { asset: "COIN", quantity: 100 },
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      note: "LOCAL-E2E",
    });
    const path = "orders/" + order.id;
    await post(b.token, path + "/accept", {});
    await delay(retry * 1000 + 50);
    const second = await post(b.token, "actions", gather);
    expect(second.xp[0].multiplier).toBe(2);
    const table = await post(b.token, "actions", {
      action_key: "craft.table",
      space_id: space("103"),
      order_id: order.id,
    });
    expect(table.consumed).toEqual([{ asset: "ITEM_WOOD", quantity: 2 }]);
    expect(table.xp[0].multiplier).toBe(2);
    expect(await effects()).toHaveLength(0);
    expect(await makerCoin()).toMatchObject({ total: 1970, redeemable: 1920 });
    const paid = await post(b.token, path + "/deliver", { action_run_id: table.id });
    expect(paid.settlement).toMatchObject({
      worker_payout: { asset: "COIN", quantity: 80 },
      fee: { asset: "COIN", quantity: 20 },
    });
    expect(await makerCoin()).toMatchObject({ total: 2050, redeemable: 2000 });
    const key = crypto.randomUUID();
    const reservation = await success(await request(b.token, "redemptions", quote, {}, key));
    expect(reservation.status).toBe("reserved");
    expect(await success(await request(b.token, "redemptions", quote, {}, key))).toEqual(reservation);
    await expect.poll(async () => (await get(b.token, "redemptions/" + reservation.id)).code, {
      timeout: 15000,
    }).toMatch(/^TEST-/);
    expect(await makerCoin()).toMatchObject({ total: 50, redeemable: 0, escrowed: 0 });
    expect((await request(a.token, "redemptions/" + reservation.id)).status).toBe(404);
  },
  60000,
);

it.each([
  { note: "ordinary", purchaseCoins: 0, eligibleGain: 0 },
  { note: "LOCAL-E2E", purchaseCoins: 60, eligibleGain: 20 },
])(
  "respects the order marker and escrow source when paying a local maker ($note)",
  async ({ note, purchaseCoins, eligibleGain }) => {
    const a = await signup(), b = await signup();
    const db = localDatabase();
    await db.connect();
    try {
      await db.query("BEGIN");
      await db.query("SELECT local_dev.seed_pair($1,$2)", [a.id, b.id]);
      // Include already gathered materials and, in the mixed case, an ineligible purchase lot.
      await db.query(
        `WITH j AS (INSERT INTO economy.journals(kind) VALUES('transfer') RETURNING id)
      INSERT INTO economy.ledger_transfers(journal_id,asset,quantity,from_account,to_account,origin)
      SELECT j.id,s.asset,s.amount,a.id,c.wallet,s.origin FROM j,economy.accounts a,
        (VALUES ($1::uuid,'COIN',$3::integer,'real_purchase'),($2,'ITEM_WOOD',2,'ordinary')) s(owner_id,asset,amount,origin)
        JOIN world.characters c USING(owner_id) WHERE a.purpose='issuance' AND s.amount>0`,
        [a.id, b.id, purchaseCoins],
      );
      await db.query("COMMIT");
    } finally {
      await db.end();
    }
    const order = await success(
      await request(a.token, "orders", {
        space_id: space("101"),
        action_key: "craft.table",
        target: { asset: "ITEM_TABLE", quantity: 1 },
        reward: { asset: "COIN", quantity: 100 },
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
        note,
      }),
    );
    const path = "orders/" + order.id;
    await success(await request(b.token, path + "/accept", {}));
    const run = await success(
      await request(b.token, "actions", {
        action_key: "craft.table",
        space_id: space("103"),
        order_id: order.id,
      }),
    );
    await success(await request(b.token, path + "/deliver", { action_run_id: run.id }));
    const wallet = await success(await request(b.token, "wallet"));
    expect(wallet.balances.find((r: { asset: string }) => r.asset === "COIN")).toMatchObject({
      total: 2000,
      redeemable: 1920 + eligibleGain,
    });
  },
);
