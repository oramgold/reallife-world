import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { resolve } from "node:path";
import pg from "pg";
import { setTimeout as delay } from "node:timers/promises";
import { base, edge, login, settings } from "./settings.mjs";

const mode = process.argv[2];
const { env, pair } = settings(mode === "start");
function run(cmd, args, extra = {}) {
  const { error, status } = spawnSync(cmd, args, { stdio: "inherit", env: { ...process.env, ...extra } });
  if (error) throw error;
  if (status !== 0) throw Error(cmd + " exited with status " + status);
}
const composeArgs = ["compose", "-p", "reallife-local", "-f", "local/compose.yaml"];
const compose = (...args) => run("docker", [...composeArgs, ...args], env);
function publishedPort(service, target) {
  const address = execFileSync("docker", [...composeArgs, "port", service, String(target)], {
    encoding: "utf8", env: { ...process.env, ...env },
  }).trim();
  const match = /^127\.0\.0\.1:(\d+)$/.exec(address);
  if (!match) throw Error("Expected a loopback port for " + service + ", received " + address);
  return Number(match[1]);
}
const children = [];
let stopping = false;
function finish(code) {
  if (stopping) return;
  stopping = true;
  for (const proc of children) proc.kill("SIGTERM");
  process.exitCode = code;
  // Let Next/Deno release ports before returning control to the caller.
  setTimeout(() => process.exit(code), 800).unref();
}
function child(cmd, args, options) {
  const proc = spawn(cmd, args, { stdio: "inherit", ...options });
  children.push(proc);
  proc.on("error", (err) => {
    console.error(err.message);
    finish(1);
  });
  proc.on("exit", (code, signal) => {
    if (!stopping) {
      console.error(cmd + " stopped (" + (signal ?? code) + ")");
      finish(code || 1);
    }
  });
}
async function ready(label, check) {
  const until = Date.now() + 90_000;
  do {
    try {
      if (await check()) return;
    } catch { /* Service is still starting. */ }
    await delay(500);
  } while (Date.now() < until);
  throw Error(label + " did not become ready. See docker compose logs in backend/local.");
}
async function migrate(db, file, extra) {
  const sql = readFileSync(file, "utf8");
  const hash = createHash("sha256").update(sql).digest("hex");
  await db.query("BEGIN");
  try {
    await db.query("SELECT pg_advisory_xact_lock(8813343)");
    const old = await db.query("SELECT hash FROM local_dev.applied_files WHERE file=$1", [file]);
    if (old.rowCount && old.rows[0].hash !== hash) throw Error("Applied file changed: " + file);
    if (!old.rowCount) {
      // The migration and our checkpoint must commit together.
      await db.query(sql.replace(/^BEGIN;\s*/i, "").replace(/\s*COMMIT;\s*$/i, ""));
      if (extra) await extra();
      await db.query("INSERT INTO local_dev.applied_files VALUES($1,$2)", [file, hash]);
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}
function gateway(ports) {
  const server = http.createServer((req, res) => {
    const match = /^\/(auth|rest|storage|functions)\/v1(\/.*)$/.exec(req.url);
    if (!match) {
      res.writeHead(404);
      res.end();
      return;
    }
    const authCors = match[1] === "auth" && req.headers.origin === "http://localhost:3000"
      ? {
        "access-control-allow-origin": "http://localhost:3000",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "authorization, apikey, content-type",
        "vary": "Origin",
      }
      : {};
    if (match[1] === "auth" && req.method === "OPTIONS" && authCors.vary) {
      res.writeHead(204, authCors);
      res.end();
      return;
    }
    const port = ports[match[1]];
    if (!port) {
      res.writeHead(503);
      res.end();
      return;
    }
    const upstream = http.request({
      hostname: "127.0.0.1",
      port,
      path: match[2],
      method: req.method,
      headers: req.headers,
    }, (r) => {
      res.writeHead(r.statusCode, { ...r.headers, ...authCors });
      r.pipe(res);
    });
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    req.on("aborted", () => upstream.destroy());
    req.pipe(upstream);
  });
  return new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(54321, "127.0.0.1", () => ok(server));
  });
}
async function start() {
  const ports = { functions: 54327 };
  const server = await gateway(ports);
  let db;
  try {
    compose("up", "-d", "--wait", "db");
    const databaseUrl = new URL(env.TEST_DATABASE_URL);
    databaseUrl.port = String(publishedPort("db", 5432));
    env.TEST_DATABASE_URL = databaseUrl.href;
    db = new pg.Client({ connectionString: env.TEST_DATABASE_URL });
    await db.connect();
    await db.query(
      "CREATE SCHEMA IF NOT EXISTS local_dev; CREATE TABLE IF NOT EXISTS local_dev.applied_files(file text PRIMARY KEY,hash text NOT NULL)",
    );
    await migrate(db, "local/platform.sql", async () => {
      // PostgreSQL role passwords cannot be bound as SQL parameters.
      const { rows: [{ literal }] } = await db.query("SELECT quote_literal($1) AS literal", [
        env.LOCAL_DB_PASSWORD,
      ]);
      for (const role of ["authenticator", "supabase_auth_admin", "supabase_storage_admin"]) {
        await db.query("ALTER ROLE " + role + " PASSWORD " + literal);
      }
    });
    compose("up", "-d", "auth", "rest", "storage");
    ports.auth = publishedPort("auth", 9999);
    ports.rest = publishedPort("rest", 3000);
    ports.storage = publishedPort("storage", 5000);
    await ready("Auth", async () => (await fetch(base + "/auth/v1/health")).ok);
    await ready("Storage", async () => (await fetch(base + "/storage/v1/status")).ok);
    for (const file of readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort()) {
      await migrate(db, "supabase/migrations/" + file);
    }
    await migrate(db, "local/fixtures.sql");
    await db.query("NOTIFY pgrst,'reload schema'");
    child("node_modules/.bin/deno", [
      "run",
      "--allow-env",
      "--allow-net",
      "--config",
      "supabase/functions/api/deno.json",
      "supabase/functions/api/index.mts",
    ], {
      env: {
        ...process.env,
        ...env,
        DENO_DIR: resolve(".local/deno"),
        PORT: "54327",
        EDGE_BIND_HOST: "127.0.0.1",
      },
    });
    const requester = await login(pair.requester, env), maker = await login(pair.maker, env);
    await db.query("SELECT local_dev.seed_pair($1,$2)", [requester.user_id, maker.user_id]);
    await ready(
      "Edge wallet",
      async () =>
        (await fetch(edge + "/v1/wallet", {
          headers: { Authorization: "Bearer " + maker.access_token, apikey: env.SUPABASE_ANON_KEY },
        })).ok,
    );
    writeFileSync(".local/players.json", JSON.stringify({ requester, maker }, null, 2), { mode: 0o600 });
    console.log("Local logins and JWTs: backend/.local/players.json\nGame: http://localhost:3000");
    // Next receives only the three public settings from the local stack.
    child(process.execPath, [
      "node_modules/next/dist/bin/next",
      "dev",
      "--hostname",
      "localhost",
      "--port",
      "3000",
    ], {
      cwd: "..",
      env: {
        ...process.env,
        NEXT_PUBLIC_API_BASE_URL: edge,
        NEXT_PUBLIC_SUPABASE_URL: base,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY,
      },
    });
    // Vanilla PostgreSQL has no pg_cron. Run the same two workers as production.
    while (!stopping) {
      await db.query("SELECT world.expire_due_orders(),public.issue_reserved_test_coupons()");
      await delay(1000);
    }
  } finally {
    server.close();
    await db?.end();
  }
}
try {
  if (mode === "stop") compose("stop");
  else if (mode === "play") await (await import("./play.mjs")).play(pair, env);
  else if (mode === "smoke" || mode === "test-live") {
    run("node_modules/.bin/vitest", ["run", mode === "smoke" ? "tests/local-e2e" : "tests/live"], env);
  } else {
    for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => finish(0));
    await start();
  }
} catch (error) {
  console.error(error.message);
  finish(1);
}
