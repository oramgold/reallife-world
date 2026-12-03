import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import pg from "pg";

// Exercise the real upgrade boundary with an already-posted, nonempty 0001 ledger.
it("backfills legacy SIM_COIN exactly once and enrolls existing users without changing their journals", async () => {
  const url = new URL(process.env.TEST_DATABASE_URL!);
  const admin = new pg.Client({ connectionString: url.href });
  const name = "table_upgrade_" + crypto.randomUUID().replaceAll("-", "");
  await admin.connect();
  try {
    await admin.query("CREATE DATABASE " + name);
    url.pathname = "/" + name;
    const db = new pg.Client({ connectionString: url.href });
    await db.connect();
    try {
      const stub = await readFile("tests/local_auth_stub.sql", "utf8");
      await db.query(stub.replace(/^CREATE ROLE .*;$/gm, ""));
      const apply = async (file: string) => db.query(await readFile("supabase/migrations/" + file, "utf8"));
      await apply("0001_economy.sql");
      const id = crypto.randomUUID(), request = crypto.randomUUID();
      await db.query("INSERT INTO auth.users VALUES($1)", [id]);
      const args = [id, request, "a".repeat(64), new Date().toISOString()];
      const claim = await db.query("SELECT * FROM economy.accept_simulated_meal($1,$2,$3,$4)", args);
      await apply("0002_wallet_lots.sql");
      await apply("0003_world_loop.sql");
      await apply("0004_review_limits.sql");
      await apply("0005_claims_coupons.sql");
      const replay = await db.query("SELECT * FROM economy.accept_simulated_meal($1,$2,$3,$4)", args);
      expect(replay.rows).toEqual(claim.rows);
      expect((await db.query("SELECT remaining::int,redeemable FROM economy.wallet_lots")).rows)
        .toEqual([{ remaining: 120, redeemable: false }]);
      expect((await db.query("SELECT owner_id FROM world.characters")).rows).toEqual([{ owner_id: id }]);
      expect((await db.query("SELECT * FROM economy.wallet_lot_audit WHERE NOT valid")).rowCount).toBe(0);
    } finally {
      await db.end();
    }
  } finally {
    await admin.query("DROP DATABASE IF EXISTS " + name);
    await admin.end();
  }
});
