import { internalApi } from "../../supabase/functions/api/internal.mts";
import pg from "pg";
import { expect } from "vitest";
import { createHandler, DatabaseError, type RpcArgs } from "../../supabase/functions/api/handler.mts";

if (!process.env.TEST_DATABASE_URL) {
  throw Error("Set TEST_DATABASE_URL to the disposable migrated PostgreSQL database");
}
export const db = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
export const spaces: Record<string, string> = {};
const sessions = new Map<string, string>();
export interface Player {
  id: string;
  character: string;
  wallet: string;
  token: string;
}

export async function player(): Promise<Player> {
  const id = crypto.randomUUID();
  await db.query("INSERT INTO auth.users(id) VALUES($1)", [id]);
  const { rows: [row] } = await db.query(
    "SELECT id AS character,wallet FROM world.characters WHERE owner_id=$1",
    [id],
  );
  const token = crypto.randomUUID();
  sessions.set(token, id);
  return { id, ...row, token };
}

export async function grant(p: Player, asset: string, n: number, origin = "ordinary") {
  await db.query(
    `WITH j AS (INSERT INTO economy.journals(kind) VALUES('transfer') RETURNING id)
    INSERT INTO economy.ledger_transfers(journal_id,asset,from_account,to_account,quantity,origin)
    SELECT j.id,$1,a.id,$2,$3,$4 FROM j,economy.accounts a WHERE a.purpose='issuance'`,
    [asset, p.wallet, n, origin],
  );
}

export async function asUser<T>(user: string, fn: (c: pg.PoolClient) => Promise<T>) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE authenticated");
    await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [user]);
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function rpc(token: string, name: string, args: RpcArgs) {
  try {
    return await asUser(sessions.get(token)!, async (client) => {
      if (name === "reward_command") {
        return (await client.query("SELECT public.reward_command($1,$2,$3) AS value", [
          args.op,
          args.body,
          args.request_key,
        ])).rows[0].value;
      }
      if (name === "reward_read") {
        return (await client.query("SELECT public.reward_read($1,$2,$3) AS value", [
          args.op,
          args.target,
          args.params,
        ])).rows[0].value;
      }
      if (name === "o2o_read" || name === "village_read" || name === "npc_read" || name === "codex_read" || name === "living_read" || name === "market_read") {
        return (await client.query(`SELECT public.${name}($1,$2,$3) AS value`, [
          args.op, args.target, args.params,
        ])).rows[0].value;
      }
      if (name === "o2o_command" || name === "village_command" || name === "npc_command" || name === "codex_command" || name === "living_command" || name === "market_command") {
        return (await client.query(`SELECT public.${name}($1,$2,$3,$4) AS value`, [
          args.op, args.target, args.body, args.request_key,
        ])).rows[0].value;
      }
      const cmd = name === "table_loop_command";
      const sql = cmd
        ? "SELECT public.table_loop_command($1,$2,$3,$4) AS value"
        : "SELECT public.table_loop_read($1,$2,$3) AS value";
      const params = cmd
        ? [args.op, args.target, args.body, args.request_key]
        : [args.op, args.target, args.params];
      return (await client.query(sql, params)).rows[0].value;
    });
  } catch (e) {
    const err = e as pg.DatabaseError;
    throw new DatabaseError(err.code!, err.message, err.hint ? Number(err.hint) : undefined);
  }
}

// HTTP Request/Response and routing are real; only the Auth/PostgREST transport is replaced.
export const testSecrets = {
  simulatorKey: "local-simulator",
  receiptSecret: "local-receipt-test-key-at-least-32-bytes",
  partnerKeys: { prototype: "local-partner-key" },
};
export const handle = createHandler(
  {
    authenticate: async (token) => sessions.has(token),
    rpc,
    evidenceUploadUrl: (path) => "http://storage.local/storage/v1/object/reward-evidence/" + path,
  },
  internalApi({
    ...testSecrets,
    async call(name, args) {
      const client = await db.connect();
      try {
        await client.query("BEGIN");
        await client.query("SET LOCAL ROLE service_role");
        const result = name === "simulated_reward"
          ? await client.query("SELECT public.simulated_reward($1,$2,$3,$4) AS value", [
            args.actor,
            args.request_key,
            args.proof_key,
            args.event_time,
          ])
          : await client.query("SELECT public.apply_reward_event($1,$2) AS value", [
            args.merchant,
            args.body,
          ]);
        await client.query("COMMIT");
        return result.rows[0].value;
      } catch (error) {
        await client.query("ROLLBACK");
        const e = error as pg.DatabaseError;
        throw new DatabaseError(e.code!, e.message);
      } finally {
        client.release();
      }
    },
  }),
);
export function request(p: Player, path: string, body?: unknown, key = crypto.randomUUID()) {
  const headers: Record<string, string> = { Authorization: "Bearer " + p.token };
  if (body !== undefined) headers["Idempotency-Key"] = key;
  return handle(
    new Request("http://localhost/functions/v1/api/v1/" + path, {
      method: body === undefined ? "GET" : "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
}
export async function ok(
  p: Player,
  path: string,
  body?: unknown,
  key?: ReturnType<typeof crypto.randomUUID>,
) {
  const res = await request(p, path, body, key);
  const data = await res.json();
  expect(res.status, JSON.stringify(data)).toBeLessThan(300);
  return data;
}
export async function error(p: Player, path: string, body: unknown, status: number, code: string) {
  const res = await request(p, path, body);
  expect([res.status, (await res.json()).code]).toEqual([status, code]);
}
export const quantity = (asset: string, n = 1) => ({ asset, quantity: n });
export const quote = () => ({
  space_id: spaces.shop,
  action_key: "craft.table",
  target: quantity("ITEM_TABLE"),
  reward: quantity("COIN", 100),
  expires_at: new Date(Date.now() + 3600000).toISOString(),
});
export const act = (p: Player, action_key: string, space_id: string, extra = {}) =>
  ok(p, "actions", { action_key, space_id, ...extra });
export async function accepted(a: Player, b: Player) {
  await grant(a, "COIN", 100);
  const order = await ok(a, "orders", quote());
  await ok(b, `orders/${order.id}/accept`, {});
  return order.id as string;
}
export async function craft(p: Player, order_id?: string) {
  await grant(p, "ITEM_WOOD", 2);
  return act(p, "craft.table", spaces.workshop, { order_id });
}
export const balance = async (p: Player, asset = "COIN") =>
  (await ok(p, "wallet")).balances.find((b: { asset: string }) => b.asset === asset);
export async function lots(p: Player) {
  return (await db.query(
    "SELECT id,remaining::int,redeemable FROM economy.wallet_lots WHERE account_id=$1 ORDER BY id",
    [p.wallet],
  )).rows;
}
