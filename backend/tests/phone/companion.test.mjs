// Run against a disposable, migrated PostgreSQL with tests/local_auth_stub.sql.
import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { startPhone } from "../../local/phone/server.mjs";

test("two devices join, practice and grow existing game characters exactly once", async (t) => {
  const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  await pool.query("CREATE SCHEMA IF NOT EXISTS local_dev");
  async function newUser() {
    const id = randomUUID();
    await pool.query("INSERT INTO auth.users(id) VALUES($1)", [id]);
    return id;
  }
  const owner = await newUser(), stranger = await newUser();
  await pool.query(
    "INSERT INTO world.character_skills SELECT id,'community',80 FROM world.characters WHERE owner_id=$1",
    [owner],
  );
  await pool.query(
    "INSERT INTO world.daily_profiles(character_id,nickname) SELECT id,'다른 주민' FROM world.characters WHERE owner_id=$1",
    [stranger],
  );
  const { server, origin, pairing } = await startPhone({
    pool,
    owner,
    createGuest: newUser,
    host: "127.0.0.1",
    port: 0,
  });
  t.after(async () => {
    await new Promise((ok) => server.close(ok));
    await pool.end();
  });
  async function request(op, body = {}, cookie = "") {
    const response = await fetch(origin + "/daily/api", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        Cookie: cookie,
      },
      body: JSON.stringify({ op, body }),
    });
    return {
      status: response.status,
      data: await response.json(),
      cookie: response.headers.get("set-cookie")?.split(";")[0],
    };
  }
  assert.equal((await fetch(origin)).status, 200);
  assert.equal((await fetch(origin + "/daily/app.js")).status, 200);
  assert.equal((await request("state")).status, 401);
  const first = await request("pair", { code: pairing });
  assert.equal(first.status, 200);
  assert.equal((await request("pair", { code: pairing })).status, 403);
  const session = first.cookie;
  const call = async (op, body = {}, cookie = session) => {
    const response = await request(op, body, cookie);
    assert.equal(response.status, 200, JSON.stringify(response.data));
    return response.data;
  };
  await call("profile", { nickname: "산책자" });
  const assigned = await call("assign", { goal: "walk", minutes: 10 });
  assert.equal(assigned.card.goal, "walk");
  assert.equal(
    (await call("assign", { goal: "learn", minutes: 3 })).card.id,
    assigned.card.id,
  );
  const submit = { id: assigned.card.id, feedback: "hard" };
  const repeated = await Promise.all([
    call("complete", submit),
    call("complete", submit),
  ]);
  for (const state of repeated) {
    assert.equal(state.xp, 100);
    assert.equal(state.level, 2);
    assert.equal(state.board[0].days, 1);
  }
  assert.equal(
    (await request("complete", { id: randomUUID(), feedback: "easy" }, session))
      .data.error,
    "stale_card",
  );
  const { rows: [balance] } = await pool.query(
    `SELECT sum(t.quantity)::int AS wood FROM economy.ledger_transfers t
    JOIN world.characters c ON c.wallet=t.to_account WHERE c.owner_id=$1 AND t.asset='ITEM_WOOD'`,
    [owner],
  );
  assert.equal(balance.wood, 1);
  // The game's existing growth endpoint sees the same XP.
  const game = await pool.connect();
  try {
    await game.query("BEGIN");
    await game.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [
      owner,
    ]);
    assert.equal(
      (await game.query(
        "SELECT public.growth_read('listQuests',null,'{}')->>'xp' AS xp",
      )).rows[0].xp,
      "100",
    );
    await game.query("ROLLBACK");
  } finally {
    game.release();
  }
  const { code } = await call("invite");
  const guest = await request("join", { code });
  assert.equal(guest.status, 200);
  assert.equal((await request("join", { code })).data.error, "invalid_invite");
  await call("profile", { nickname: "책친구" }, guest.cookie);
  const b = await call("assign", { goal: "learn", minutes: 5 }, guest.cookie);
  await call("complete", { id: b.card.id, feedback: "easy" }, guest.cookie);
  const board = (await call("state")).board;
  assert.deepEqual(board.map((x) => [x.name, x.rank, x.days]), [[
    "산책자",
    1,
    1,
  ], ["책친구", 1, 1]]);
  assert.ok(!board.some((row) => row.name === "다른 주민"));
  // Yesterday's difficult 10-minute assignment reduces today's budget.
  await pool.query("UPDATE world.daily_cards SET day=day-1 WHERE id=$1", [
    assigned.card.id,
  ]);
  const next = await call("state");
  assert.equal(next.card.minutes, 5);
  assert.notEqual(next.card.id, assigned.card.id);
  assert.notEqual(next.card.title, assigned.card.title);
  // Exercise weekly settlement whenever the live KST week has three distinct days.
  if (
    new Date(next.day).getTime() - new Date(next.week).getTime() >= 2 * 86400000
  ) {
    const journal = (await pool.query(
      "INSERT INTO economy.journals(kind) VALUES('transfer') RETURNING id",
    )).rows[0].id;
    await pool.query(
      "INSERT INTO world.daily_cards(character_id,day,template,minutes,done,journal) SELECT character_id,day-1,template,minutes,true,$2 FROM world.daily_cards WHERE id=$1",
      [assigned.card.id, journal],
    );
    await call("complete", { id: next.card.id, feedback: "right" });
    const bread = await pool.query(
      "SELECT t.quantity FROM economy.ledger_transfers t JOIN world.daily_cards d ON d.journal=t.journal_id WHERE d.id=$1 AND t.asset='ITEM_BREAD'",
      [next.card.id],
    );
    assert.equal(Number(bread.rows[0].quantity), 1);
  }
});
