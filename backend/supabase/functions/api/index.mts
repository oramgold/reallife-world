import { createHandler, DatabaseError } from "./handler.mts";

const base = Deno.env.get("SUPABASE_URL")!;
const apiKey = Deno.env.get("SUPABASE_ANON_KEY")!;
function headers(token: string) {
  return { apikey: apiKey, Authorization: "Bearer " + token, "Content-Type": "application/json" };
}

Deno.serve(createHandler({
  async authenticate(token) {
    const res = await fetch(base + "/auth/v1/user", { headers: headers(token) });
    if (res.status === 401 || res.status === 403) return false;
    if (res.status === 429) {
      throw new DatabaseError("P0001", "rate_limited", Number(res.headers.get("Retry-After") ?? 1));
    }
    if (!res.ok) throw new Error("Auth unavailable");
    return typeof (await res.json()).id === "string";
  },
  async rpc(token, name, args) {
    const res = await fetch(base + "/rest/v1/rpc/" + name, {
      method: "POST",
      headers: headers(token),
      body: JSON.stringify(args),
    });
    if (res.status === 401) throw new DatabaseError("P0001", "unauthorized");
    if (res.status === 429) {
      throw new DatabaseError("P0001", "rate_limited", Number(res.headers.get("Retry-After") ?? 1));
    }
    const value = await res.json();
    if (!res.ok) {
      const retry = value.message === "rate_limited" && /^\d+$/.test(value.hint)
        ? Number(value.hint)
        : undefined;
      throw new DatabaseError(value.code ?? "", value.message ?? "", retry);
    }
    return value;
  },
}));
