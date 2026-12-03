import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import type { operations } from "../_shared/contract.mts";

type Simulation = operations["createSimulatedClaim"]["requestBody"]["content"]["application/json"];
type PartnerEvent = operations["receivePartnerEvent"]["requestBody"]["content"]["application/json"];

export interface InternalApi {
  authorize(kind: "serviceKey" | "partnerSignature", headers: Headers, raw: string): Promise<string | null>;
  simulate(body: Simulation, key: string): Promise<unknown>;
  partnerEvent(partner: string, body: PartnerEvent): Promise<unknown>;
}
export function internalApi(config: {
  simulatorKey?: string;
  receiptSecret?: string;
  partnerKeys: Record<string, string>;
  call: (name: string, args: Record<string, unknown>) => Promise<unknown>;
}): InternalApi {
  return {
    async authorize(kind, headers, raw) {
      if (kind === "serviceKey") {
        const key = headers.get("X-Service-Key");
        if (!key || !config.simulatorKey) return null;
        const digest = (v: string) => createHash("sha256").update(v).digest();
        return timingSafeEqual(digest(key), digest(config.simulatorKey)) ? "simulator" : null;
      }
      const partner = headers.get("X-Partner-Id"), timestamp = headers.get("X-Partner-Timestamp");
      const signature = headers.get("X-Partner-Signature");
      if (
        !partner || !Object.hasOwn(config.partnerKeys, partner) || !config.partnerKeys[partner] ||
        !timestamp || !/^\d{10}$/.test(timestamp) || !signature || !/^[0-9a-f]{64}$/i.test(signature) ||
        Math.abs(Date.now() / 1000 - Number(timestamp)) > 300
      ) return null;
      const expected = createHmac("sha256", config.partnerKeys[partner]).update(timestamp + raw).digest();
      return timingSafeEqual(expected, Buffer.from(signature, "hex")) ? partner : null;
    },
    async simulate(body, key) {
      if (!config.receiptSecret || config.receiptSecret.length < 32) {
        throw Error("Missing receipt HMAC secret");
      }
      const ids = [body.merchant_id.trim(), body.transaction_id.trim()];
      const proof = createHmac("sha256", config.receiptSecret).update(JSON.stringify(ids)).digest("hex");
      return config.call("simulated_reward", {
        actor: body.user_id,
        request_key: key,
        proof_key: proof,
        event_time: body.purchased_at,
      });
    },
    partnerEvent(merchant, body) {
      return config.call("apply_reward_event", { merchant, body });
    },
  };
}
