import { createHmac, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";

const random = () => randomBytes(32).toString("hex");
export const base = "http://127.0.0.1:54321";
export const edge = base + "/functions/v1/api";
export function settings(create) {
  const file = ".local/settings.json";
  if (!existsSync(file)) {
    if (!create) throw Error("Run ./backend/dev.sh first.");
    mkdirSync(".local", { recursive: true, mode: 0o700 });
    const options = existsSync(".env.local") ? parseEnv(readFileSync(".env.local", "utf8")) : {};
    const pair = {
      requester: {
        email: options.REQUESTER_EMAIL || "requester@example.test",
        password: random().slice(0, 16),
      },
      maker: { email: options.MAKER_EMAIL || "maker@example.test", password: random().slice(0, 16) },
    };
    if (pair.requester.email === pair.maker.email) throw Error("Use two distinct player emails.");
    writeFileSync(
      file,
      JSON.stringify(
        { db: random(), jwt: random(), simulator: random(), receipt: random(), partner: random(), pair },
        null,
        2,
      ),
      { flag: "wx", mode: 0o600 },
    );
  }
  const saved = JSON.parse(readFileSync(file, "utf8"));
  function token(role) {
    const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const data = b64({ alg: "HS256", typ: "JWT" }) + "." + b64({ role, iss: "supabase" });
    return data + "." + createHmac("sha256", saved.jwt).update(data).digest("base64url");
  }
  const env = {
    LOCAL_DB_PASSWORD: saved.db,
    LOCAL_JWT_SECRET: saved.jwt,
    TEST_DATABASE_URL: "postgresql://postgres:" + saved.db + "@127.0.0.1:54322/reallife",
    SUPABASE_URL: base,
    TABLE_LOOP_EDGE_URL: edge,
    SUPABASE_ANON_KEY: token("anon"),
    SUPABASE_SERVICE_ROLE_KEY: token("service_role"),
    SIMULATOR_SERVICE_KEY: saved.simulator,
    RECEIPT_HMAC_SECRET: saved.receipt,
    REWARD_PARTNER_KEYS: JSON.stringify({ prototype: saved.partner }),
  };
  return { pair: saved.pair, env };
}

export async function login(credentials, env) {
  async function password() {
    return fetch(base + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(credentials),
    });
  }
  let res = await password();
  if (!res.ok) {
    const key = env.SUPABASE_SERVICE_ROLE_KEY;
    const create = await fetch(base + "/auth/v1/admin/users", {
      method: "POST",
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ ...credentials, email_confirm: true }),
    });
    if (!create.ok) {
      throw Error("Local Auth could not create " + credentials.email + " (HTTP " + create.status + ").");
    }
    res = await password();
  }
  if (!res.ok) throw Error("Local Auth login failed (HTTP " + res.status + ").");
  const { access_token, user } = await res.json();
  return { ...credentials, user_id: user.id, access_token };
}
