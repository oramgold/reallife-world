// The phone origin serves only the companion. The existing game proxy stays on loopback.
import http from "node:http";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";

const hash = (s) => createHash("sha256").update(s).digest("hex");
const assets = new Map([
  ["/", ["daily/index.html", "text/html; charset=utf-8"]],
  ["/daily/index.html", ["daily/index.html", "text/html; charset=utf-8"]],
  ["/daily/app.js", ["daily/app.js", "text/javascript"]],
  ["/daily/style.css", ["daily/style.css", "text/css"]],
  ["/assets/characters/haedeun.png", [
    "assets/characters/haedeun.png",
    "image/png",
  ]],
]);
export function phoneHost() {
  const networks = Object.entries(networkInterfaces()).sort(([a], [b]) =>
    Number(!/^en[01]$/.test(a)) - Number(!/^en[01]$/.test(b))
  );
  for (const [, addresses] of networks) {
    const ip = addresses?.find((i) =>
      !i.internal && i.family === "IPv4" &&
      /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(i.address)
    );
    if (ip) return ip.address;
  }
  return "127.0.0.1";
}
async function transaction(pool, run) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const result = await run(db);
    await db.query("COMMIT");
    return result;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
async function rpc(db, user, op, body) {
  await db.query("SET LOCAL ROLE authenticated");
  await db.query(
    "SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
    [user, JSON.stringify({ sub: user, role: "authenticated" })],
  );
  const { rows } = await db.query(
    "SELECT public.daily_companion($1,$2) AS value",
    [op, body],
  );
  await db.query("RESET ROLE");
  return rows[0].value;
}

export async function startPhone(
  { pool, owner, createGuest, host = phoneHost(), port = 46690 },
) {
  await pool.query(`CREATE TABLE IF NOT EXISTS local_dev.phone_sessions (
    digest text PRIMARY KEY, owner_id uuid NOT NULL REFERENCES auth.users, expires timestamptz NOT NULL);
    DELETE FROM local_dev.phone_sessions WHERE expires<now()`);
  const pairing = String(randomInt(1_000_000_000, 9_999_999_999));
  let pairingAvailable = true, attempts = 0;
  const deadline = Date.now() + 24 * 3600_000;
  let origin, cookieName;
  const server = http.createServer(async (req, res) => {
    const json = (status, data) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    try {
      if ("http://" + req.headers.host !== origin) {
        return json(403, { error: "origin" });
      }
      const path = new URL(req.url, origin).pathname;
      if (req.method === "GET" && assets.has(path)) {
        const [file, type] = assets.get(path);
        const bytes = await readFile(
          new URL("../../../public/" + file, import.meta.url),
        );
        res.writeHead(200, { "Content-Type": type });
        res.end(bytes);
        return;
      }
      if (req.method === "GET" && path === "/daily-config") {
        return json(200, { local: true });
      }
      if (req.method !== "POST" || path !== "/daily/api") {
        return json(404, { error: "not_found" });
      }
      if (
        req.headers.origin !== origin ||
        !/^application\/json(?:;|$)/.test(req.headers["content-type"] ?? "")
      ) return json(403, { error: "origin" });
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        if ((size += chunk.length) > 4096) {
          return json(413, { error: "invalid_request" });
        }
        chunks.push(chunk);
      }
      let input;
      try {
        input = JSON.parse(Buffer.concat(chunks));
      } catch {
        return json(400, { error: "invalid_request" });
      }
      if (
        !input || typeof input.op !== "string" || !input.body ||
        typeof input.body !== "object" || Array.isArray(input.body)
      ) return json(400, { error: "invalid_request" });
      const { op, body } = input;
      const cookie = (req.headers.cookie || "").split(";").map((s) => s.trim())
        .find((s) => s.startsWith(cookieName + "="))?.slice(
          cookieName.length + 1,
        );
      const existing = cookie &&
        (await pool.query(
          "SELECT owner_id FROM local_dev.phone_sessions WHERE digest=$1 AND expires>now()",
          [hash(cookie)],
        )).rows[0]?.owner_id;
      if (op === "pair" || (op === "join" && !existing)) {
        const sid = randomBytes(32).toString("hex");
        let isPair = op === "pair";
        if (isPair) {
          if (
            !pairingAvailable || Date.now() > deadline || attempts >= 40 ||
            typeof body.code !== "string" || body.code !== pairing
          ) {
            attempts++;
            return json(403, { error: "invalid_pair" });
          }
          pairingAvailable = false;
        }
        try {
          const value = await transaction(pool, async (db) => {
            let user = owner;
            if (!isPair) {
              if (!/^[0-9a-f-]{36}$/.test(body.code ?? "")) {
                throw Error("invalid_invite");
              }
              const invite = await db.query(
                "SELECT sender FROM world.daily_invites WHERE code=$1 AND expires>now() FOR UPDATE",
                [body.code],
              );
              if (!invite.rowCount) throw Error("invalid_invite");
              user = await createGuest(body.code);
            }
            await db.query(
              "INSERT INTO local_dev.phone_sessions VALUES($1,$2,now()+interval '90 days')",
              [hash(sid), user],
            );
            return rpc(
              db,
              user,
              isPair ? "state" : "join",
              isPair ? {} : { code: body.code },
            );
          });
          res.setHeader(
            "Set-Cookie",
            cookieName + "=" + sid +
              "; HttpOnly; SameSite=Strict; Path=/daily/; Max-Age=7776000",
          );
          return json(200, value);
        } catch (error) {
          if (isPair) pairingAvailable = true;
          throw error;
        }
      }
      if (!existing) return json(401, { error: "login_required" });
      const value = await transaction(
        pool,
        (db) => rpc(db, existing, op, body),
      );
      return json(200, value);
    } catch (error) {
      const expected = [
        "invalid_name",
        "invalid_request",
        "stale_card",
        "invalid_invite",
        "own_invite",
        "name_required",
      ];
      if (expected.includes(error.message)) {
        return json(422, { error: error.message });
      }
      console.error("Phone mission request failed", error.code ?? error.name);
      return json(503, { error: "unavailable" });
    }
  });
  async function bind(p) {
    return new Promise((resolve, reject) => {
      function failed(e) {
        server.off("listening", ready);
        reject(e);
      }
      function ready() {
        server.off("error", failed);
        resolve();
      }
      server.once("error", failed).once("listening", ready).listen(p, host);
    });
  }
  try {
    await bind(port);
  } catch (error) {
    if (error.code !== "EADDRINUSE") throw error;
    await bind(0);
  }
  origin = "http://" + host + ":" + server.address().port;
  cookieName = "haedeun_daily_" + hash(owner).slice(0, 12);
  return { server, origin, pairing };
}
