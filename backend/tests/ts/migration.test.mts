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
      const oldSpaces = "SELECT id,town_id,name,kind,resident_permissions,storage,tile_width,tile_height FROM world.spaces ORDER BY id";
      const spacesBefore = (await db.query(oldSpaces)).rows;
      const ids = spacesBefore.map(space => space.id);
      const fixtures = "SELECT * FROM world.placements WHERE space_id=ANY($1) ORDER BY id";
      const fixturesBefore = (await db.query(fixtures, [ids])).rows;

      await apply("0006_expanded_life_activities.sql");
      await apply("0007_world_quests_growth.sql");
      await apply("0008_flea_market_visits.sql");
      // Imported home furniture can predate any item transfer to its owner's wallet.
      await db.query(`INSERT INTO world.placements(space_id,asset,x,y)
        SELECT s.id,'ITEM_SOFA',0,0 FROM world.spaces s JOIN world.characters c ON c.id=s.home_character_id
        WHERE c.owner_id=$1`, [id]);
      await apply("0009_collections_codex.sql");
      await apply("0010_npc_affinity.sql");
      await apply("0011_wardrobe_and_bulletin.sql");
      await apply("0012_o2o_missions.sql");
      await apply("0013_home_living.sql");
      await apply("0014_daily_companion.sql");
      const wardrobe = await db.query("SELECT world.wardrobe_state(c) AS state FROM world.characters c WHERE owner_id=$1", [id]);
      expect(wardrobe.rows[0].state).toMatchObject({
        unlocked_keys: ["outfit.default"], equipped: { outfit_key: "outfit.default", hat_key: null, title_badge: null },
      });
      const legacyFind = await db.query(`SELECT e.quantity::int, e.first_at
        FROM world.characters c CROSS JOIN LATERAL world.codex_entries(c) e
        WHERE c.owner_id=$1 AND e.asset='ITEM_SOFA'`, [id]);
      expect(legacyFind.rows).toEqual([{quantity:1,first_at:expect.any(Date)}]);
      expect((await db.query(oldSpaces)).rows.filter(space => ids.includes(space.id))).toEqual(spacesBefore);
      expect((await db.query(fixtures, [ids])).rows).toEqual(fixturesBefore);
      await db.query("SELECT world.enroll($1)", [id]);
      const homes = await db.query(`
        SELECT s.kind,s.resident_permissions,g.permissions,a.purpose
        FROM world.characters c JOIN world.spaces s ON s.home_character_id=c.id
        JOIN world.space_grants g ON g.space_id=s.id AND g.character_id=c.id
        JOIN economy.accounts a ON a.id=s.storage WHERE c.owner_id=$1`, [id]);
      expect(homes.rows).toEqual([{
        kind: "home", resident_permissions: [], permissions: ["enter", "act", "place", "host"], purpose: "storage",
      }]);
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
