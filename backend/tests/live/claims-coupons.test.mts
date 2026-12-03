import { createHmac } from "node:crypto";
import { expect, it } from "vitest";

const base = process.env.SUPABASE_URL!;
const edge = process.env.TABLE_LOOP_EDGE_URL ?? base + "/functions/v1/api";
const anon = process.env.SUPABASE_ANON_KEY!;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const partnerKeys = JSON.parse(process.env.REWARD_PARTNER_KEYS ?? "{}");

it.skipIf(!service || !partnerKeys.prototype)(
  "uploads private evidence and settles a signed purchase through Auth, Storage, PostgREST and Edge",
  async () => {
    const signup = await fetch(base + "/auth/v1/signup", {
      method: "POST",
      headers: { apikey: anon, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: crypto.randomUUID() + "@example.org",
        password: crypto.randomUUID() + "!",
      }),
    });
    expect(signup.status).toBe(200);
    const token = (await signup.json()).access_token;
    const auth = { apikey: anon, Authorization: "Bearer " + token };
    const jsonHeaders = { ...auth, "Content-Type": "application/json" };
    async function api(path: string, body?: object) {
      const res = await fetch(edge + "/v1/" + path, {
        method: body ? "POST" : "GET",
        headers: { ...jsonHeaders, "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify(body),
      });
      const result = await res.json();
      expect(res.status, JSON.stringify(result)).toBeLessThan(300);
      return result;
    }
    const slot = await api("evidence/uploads", { content_type: "image/png" });
    const bytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aX0AAAAASUVORK5CYII=",
      "base64",
    );
    const upload = await fetch(slot.upload_url, {
      method: "POST",
      headers: { ...auth, "Content-Type": "image/png" },
      body: bytes,
    });
    expect(upload.status, await upload.text()).toBe(200);
    const claim = await api("claims", { action: "meal.burger", evidence_ref: slot.evidence_ref });
    expect(claim.status).toBe("pending_verification");
    const reference = crypto.randomUUID();
    const bind = await fetch(base + "/rest/v1/rpc/bind_reward_evidence", {
      method: "POST",
      headers: { apikey: service!, Authorization: "Bearer " + service, "Content-Type": "application/json" },
      body: JSON.stringify({ claim_id: claim.id, merchant: "prototype", receipt: reference }),
    });
    expect(bind.ok, await bind.text()).toBe(true);
    const event = JSON.stringify({
      event_id: crypto.randomUUID(),
      type: "purchase.completed",
      reference,
      occurred_at: new Date().toISOString(),
    });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const posted = await fetch(edge + "/v1/internal/partner-events", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Partner-Id": "prototype",
        "X-Partner-Timestamp": timestamp,
        "X-Partner-Signature": createHmac("sha256", partnerKeys.prototype).update(timestamp + event).digest(
          "hex",
        ),
      },
      body: event,
    });
    expect(posted.status, await posted.text()).toBe(200);
    expect(await api("claims/" + claim.id)).toMatchObject({
      status: "approved",
      awarded: [{ asset: "COIN", quantity: 120 }],
    });
    expect((await api("effects")).items[0]).toMatchObject({ remaining_uses: 3, multiplier: 2 });
    const { items: [offer] } = await api("coupon-offers");
    expect(offer.available_now).toBe(0);
    const redeem = await fetch(edge + "/v1/redemptions", {
      method: "POST",
      headers: { ...jsonHeaders, "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({ offer_id: offer.id, price_version: offer.price_version }),
    });
    expect([redeem.status, (await redeem.json()).code]).toEqual([422, "insufficient_balance"]);
  },
);
