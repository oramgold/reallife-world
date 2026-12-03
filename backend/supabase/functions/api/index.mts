import { createHandler, DatabaseError } from "./handler.mts";

import { internalApi } from "./internal.mts";

const base = Deno.env.get("SUPABASE_URL")!;
const apiKey = Deno.env.get("SUPABASE_ANON_KEY")!;
function headers(token: string) {
  return { apikey: apiKey, Authorization: "Bearer " + token, "Content-Type": "application/json" };
}

async function rpc(token: string, name: string, args: object, key = apiKey) {
  const res = await fetch(base + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: { ...headers(token), apikey: key },
    body: JSON.stringify(args),
  });
  if (res.status === 401) throw new DatabaseError("P0001", "unauthorized");
  if (res.status === 429) {
    throw new DatabaseError("P0001", "rate_limited", Number(res.headers.get("Retry-After") ?? 1));
  }
  const text = await res.text();
  const value = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const retry = value.message === "rate_limited" && /^\d+$/.test(value.hint)
      ? Number(value.hint)
      : undefined;
    throw new DatabaseError(value.code ?? "", value.message ?? "", retry);
  }
  return value;
}

Deno.serve(
  { port: Number(Deno.env.get("PORT") ?? 8000), hostname: Deno.env.get("EDGE_BIND_HOST") ?? "0.0.0.0" },
  createHandler(
    {
      async authenticate(token) {
        const res = await fetch(base + "/auth/v1/user", { headers: headers(token) });
        if (res.status === 401 || res.status === 403) return false;
        if (res.status === 429) {
          throw new DatabaseError("P0001", "rate_limited", Number(res.headers.get("Retry-After") ?? 1));
        }
        if (!res.ok) throw new Error("Auth unavailable");
        return typeof (await res.json()).id === "string";
      },
      rpc,
      evidenceUploadUrl(path) {
        return (Deno.env.get("PUBLIC_SUPABASE_URL") ?? base) + "/storage/v1/object/reward-evidence/" + path;
      },
    },
    internalApi({
      simulatorKey: Deno.env.get("SIMULATOR_SERVICE_KEY"),
      receiptSecret: Deno.env.get("RECEIPT_HMAC_SECRET"),
      partnerKeys: JSON.parse(Deno.env.get("REWARD_PARTNER_KEYS") ?? "{}"),
      async call(name, args) {
        const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
        if (!key) throw new Error("Missing internal database credential");
        return rpc(key, name, args, key);
      },
    }),
  ),
);
