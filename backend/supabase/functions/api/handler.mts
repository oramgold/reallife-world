import type { InternalApi } from "./internal.mts";
import { z } from "zod";
import { routes } from "../_shared/routes.mts";
import type { components, operations } from "../_shared/contract.mts";

export interface RpcArgs {
  op: string;
  target?: string | null;
  params?: Record<string, unknown>;
  body?: Record<string, unknown>;
  request_key?: string;
}
export interface Backend {
  evidenceUploadUrl?(path: string): string;
  authenticate(token: string): Promise<boolean>;
  rpc(
    token: string,
    name:
      | "table_loop_command"
      | "table_loop_read"
      | "reward_command"
      | "reward_read"
      | "growth_command"
      | "growth_read"
      | "living_read"
      | "living_command"
      | "market_command"
      | "market_read"
      | "codex_read"
      | "codex_command"
      | "npc_command"
      | "npc_read"
      | "o2o_read"
      | "o2o_command"
      | "village_read"
      | "village_command",
    args: RpcArgs,
  ): Promise<unknown>;
}
export class DatabaseError extends Error {
  constructor(readonly dbCode: string, message: string, readonly retryAfter?: number) {
    super(message);
  }
}

type Operation = keyof operations;
const readRpc: Partial<
  Record<
    Operation,
    "living_read" | "reward_read" | "growth_read" | "market_read" | "codex_read" | "npc_read" | "village_read" | "o2o_read"
  >
> = {
  getClaim: "reward_read",
  listClaims: "reward_read",
  listCouponOffers: "reward_read",
  getRedemption: "reward_read",
  getHomeLiving: "living_read",
  listQuests: "growth_read",
  listListings: "market_read",
  listHomeDirectory: "market_read",
  listGuestbook: "market_read",
  getCodex: "codex_read",
  listNpcs: "npc_read",
  listO2oMissions: "o2o_read",
  getWardrobe: "village_read",
  getBulletin: "village_read",
};
const commandRpc: Partial<
  Record<
    Operation,
    | "reward_command"
    | "growth_command"
    | "living_command"
    | "market_command"
    | "codex_command"
    | "npc_command"
    | "village_command"
    | "o2o_command"
  >
> = {
  createEvidenceUpload: "reward_command",
  createClaim: "reward_command",
  createRedemption: "reward_command",
  claimQuest: "growth_command",
  adoptPet: "growth_command",
  carePet: "growth_command",
  restAtHome: "living_command",
  readAtHome: "living_command",
  cookAtHome: "living_command",
  setHomeTheme: "living_command",
  undoHomeTheme: "living_command",
  upgradeHome: "growth_command",
  createListing: "market_command",
  buyListing: "market_command",
  cancelListing: "market_command",
  writeGuestbook: "market_command",
  claimCodexMilestone: "codex_command",
  talkToNpc: "npc_command",
  giftToNpc: "npc_command",
  checkinO2oMission: "o2o_command",
  purchaseWardrobeItem: "village_command",
  equipWardrobe: "village_command",
  postBulletin: "village_command",
  cheerFestival: "village_command",
};

const statusByCode: Record<string, number> = {
  unauthorized: 401,
  not_permitted: 403,
  missing_skill: 403,
  not_found: 404,
  request_payload_conflict: 409,
  order_already_accepted: 409,
  order_closed: 409,
  listing_not_active: 409,
  cannot_buy_own_listing: 409,
  tile_occupied: 409,
  gathering_full: 409,
  insufficient_balance: 422,
  quote_mismatch: 422,
  invalid_quote: 422,
  invalid_delivery_run: 422,
  invalid_expiry: 422,
  invalid_inputs: 422,
  invalid_book: 422,
  invalid_recipe: 422,
  invalid_action: 422,
  invalid_facility: 422,
  invalid_asset: 422,
  invalid_invitee: 422,
  invalid_request: 422,
  invalid_evidence: 422,
  invalid_evidence_time: 422,
  invalid_offer: 422,
  evidence_already_used: 409,
  price_changed: 409,
  offer_unavailable: 409,
  quest_not_ready: 409,
  milestone_not_ready: 422,
  already_owned: 409,
  item_not_owned: 422,
  title_not_unlocked: 422,
  invalid_bulletin_message: 422,
  invalid_proof_note: 422,
  already_checked_in_today: 409,
  already_cheered_today: 409,
  already_talked_today: 409,
  already_gifted_today: 409,
  insufficient_inventory: 422,
  invalid_gift_quantity: 422,
  milestone_already_claimed: 409,
  quest_already_claimed: 409,
  pet_already_adopted: 409,
  home_max_tier: 409,
  rate_limited: 429,
};
function failure(status: number, code: string, retryAfter?: number) {
  const body: components["schemas"]["Error"] = { code, message: code.replaceAll("_", " ") };
  if (retryAfter !== undefined) body.retry_after_seconds = retryAfter;
  return Response.json(body, {
    status,
    headers: retryAfter === undefined ? {} : { "Retry-After": String(retryAfter) },
  });
}

const compiled = routes.map((route) => ({
  ...route,
  pattern: new RegExp("^" + route.path.replace(/\{\w+\}/g, "([^/]+)") + "$"),
}));
const envelope = z.object({ replay: z.boolean(), data: z.unknown(), failure: z.string().nullish() });

export function createHandler(backend: Backend, internal?: InternalApi) {
  async function handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^(?:\/functions\/v1)?\/api(?=\/)/, "");
    const route = compiled.find((r) => r.method === req.method && r.pattern.test(path));
    if (!route) return failure(404, "not_found");
    const token = req.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    try {
      if (route.auth !== "bearerAuth") {
        if (!internal) return failure(401, "unauthorized");
        const raw = await req.text();
        const identity = await internal.authorize(route.auth, req.headers, raw);
        if (!identity) return failure(401, "unauthorized");
        let input: unknown;
        try {
          input = JSON.parse(raw);
        } catch {
          return failure(422, "invalid_request");
        }
        if (route.op === "receivePartnerEvent") {
          const parsed = route.body.safeParse(input);
          if (!parsed.success) return failure(422, "invalid_request");
          await internal.partnerEvent(identity, parsed.data);
          return new Response(null, { status: 200 });
        }
        const parsed = route.body.safeParse(input);
        if (!parsed.success) return failure(422, "invalid_request");
        const key = z.guid().safeParse(req.headers.get("Idempotency-Key"));
        if (!key.success) return failure(422, "invalid_request");
        if (!parsed.data.merchant_id.trim() || !parsed.data.transaction_id.trim()) {
          return failure(422, "invalid_request");
        }
        return Response.json(route.response.parse(await internal.simulate(parsed.data, key.data)), {
          status: 201,
        });
      }
      if (!token || !await backend.authenticate(token)) return failure(401, "unauthorized");
      const target = route.pattern.exec(path)?.[1] ?? null;
      if (target !== null && !z.guid().safeParse(target).success) return failure(422, "invalid_request");
      let data: unknown;
      let status: number = route.first;
      if (req.method === "GET") {
        const params = route.query.safeParse(Object.fromEntries(url.searchParams));
        if (!params.success) return failure(422, "invalid_request");
        const reader = readRpc[route.op] ?? "table_loop_read";
        const args = { op: route.op, target, params: params.data };
        try {
          data = await backend.rpc(token, reader, args);
        } catch (err) {
          if (route.op !== "getSpace" || !(err instanceof DatabaseError) || err.message !== "not_found") {
            throw err;
          }
          data = await backend.rpc(token, "market_read", { ...args, op: "visitHome" });
        }
      } else {
        const key = z.guid().safeParse(req.headers.get("Idempotency-Key"));
        if (!key.success) return failure(422, "invalid_request");
        let input: unknown = {};
        try {
          const raw = await req.text();
          if (raw) input = JSON.parse(raw);
        } catch {
          return failure(422, "invalid_request");
        }
        const parsed = route.body.safeParse(input);
        if (!parsed.success) {
          if (route.op === "checkinO2oMission" && parsed.error.issues.some(issue => issue.path[0] === "proof_note")) {
            return failure(422, "invalid_proof_note");
          }
          if (
            route.op === "postBulletin" && parsed.error.issues.some((issue) => issue.path[0] === "message")
          ) {
            return failure(422, "invalid_bulletin_message");
          }
          if (route.op === "readAtHome" && parsed.error.issues.some(issue => issue.path[0] === "book_key")) {
            return failure(422, "invalid_book");
          }
          if (route.op === "cookAtHome" && parsed.error.issues.some(issue => issue.path[0] === "dish_key")) {
            return failure(422, "invalid_recipe");
          }
          const badGiftQuantity = route.op === "giftToNpc" &&
            parsed.error.issues.some((issue) => issue.path[0] === "quantity");
          return failure(422, badGiftQuantity ? "invalid_gift_quantity" : "invalid_request");
        }
        const command = commandRpc[route.op] ?? "table_loop_command";
        const result = envelope.parse(
          await backend.rpc(token, command, {
            op: route.op,
            ...(command === "reward_command" ? {} : { target }),
            body: parsed.data,
            request_key: key.data,
          }),
        );
        if (result.failure) throw new DatabaseError("P0001", result.failure);
        status = result.replay ? route.replay : route.first;
        data = result.data;
        if (route.op === "createEvidenceUpload") {
          const { object_path, evidence_ref, expires_at } = z.object({
            object_path: z.string(),
            evidence_ref: z.guid(),
            expires_at: z.string(),
          }).parse(data);
          if (!backend.evidenceUploadUrl) throw new Error("Missing storage URL");
          data = { evidence_ref, expires_at, upload_url: backend.evidenceUploadUrl(object_path) };
        }
      }
      // Do not publish an incomplete settlement or leak internal columns.
      return Response.json(route.response.parse(data), { status });
    } catch (err) {
      if (err instanceof DatabaseError) {
        if (err.dbCode === "P0001" && Object.hasOwn(statusByCode, err.message)) {
          return failure(statusByCode[err.message], err.message, err.retryAfter);
        }
        if (["22P02", "22003", "22007", "22008", "23514", "23502"].includes(err.dbCode)) {
          return failure(422, "invalid_request");
        }
      }
      return failure(500, "internal_error");
    }
  }
  return async (req: Request) => {
    const res = req.method === "OPTIONS" ? new Response(null, { status: 204 }) : await handle(req);
    res.headers.set("Access-Control-Allow-Origin", "*");
    res.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.headers.set(
      "Access-Control-Allow-Headers",
      "authorization, apikey, content-type, idempotency-key, x-client-info",
    );
    res.headers.set("Access-Control-Expose-Headers", "Retry-After");
    return res;
  };
}
