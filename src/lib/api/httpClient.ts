import { resolveSupabaseUrl } from "./auth";
import {
  DEMO_CHARACTER_ID,
  DEMO_USER_ID,
  NEIGHBOR_HOUSE_SPACE_ID,
} from "./constants";
import { createIdempotencyKey } from "./idempotency";
import {
  ApiClientError,
  type ActionDef,
  type ActionRun,
  type ApiErrorBody,
  type Claim,
  type ClaimPage,
  type CouponOffer,
  type CreateClaim,
  type CreateGatheringRequest,
  type CreateOrder,
  type CreateSimulatedClaimRequest,
  type DeliverOrderRequest,
  type Delivery,
  type Effect,
  type EvidenceUploadRequest,
  type EvidenceUploadResponse,
  type Gathering,
  type LedgerEntryPage,
  type ListOrdersParams,
  type Order,
  type OrderPage,
  type Placement,
  type PlaceItemRequest,
  type Quantity,
  type ReallifeApiClient,
  type Redemption,
  type RunAction,
  type Space,
  type Wallet,
  type WriteOptions,
} from "./types";

export interface HttpClientConfig {
  baseUrl: string;
  getAccessToken?: () => string | null;
  anonKey?: string;
  currentCharacterId?: string;
  currentUserId?: string;
}

/**
 * Real HTTP client implementing all /v1 endpoints from docs/api-contract.yaml.
 * Automatically attaches Idempotency-Key on every write request and rotates
 * the key if a previous attempt with that key failed (since the backend caches
 * domain rejections in world.command_receipts).
 */
export class HttpReallifeApiClient implements ReallifeApiClient {
  readonly mode = "http" as const;
  readonly currentCharacterId: string;
  readonly currentUserId: string;

  private readonly baseUrl: string;
  private readonly getAccessToken?: () => string | null;
  private readonly anonKey?: string;
  private readonly failedIdempotencyKeys = new Set<string>();

  constructor(config: HttpClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.getAccessToken = config.getAccessToken;
    this.anonKey = config.anonKey;
    this.currentCharacterId = config.currentCharacterId ?? DEMO_CHARACTER_ID;
    this.currentUserId = config.currentUserId ?? DEMO_USER_ID;
  }

  private resolveWriteKey(opts?: WriteOptions): string {
    const provided = opts?.idempotencyKey;
    if (!provided) {
      return createIdempotencyKey();
    }
    if (!opts?.preserveKeyOnRetry && this.failedIdempotencyKeys.has(provided)) {
      return createIdempotencyKey();
    }
    return provided;
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    options?: {
      query?: Record<string, string | number | boolean | undefined>;
      body?: unknown;
      writeOptions?: WriteOptions;
    }
  ): Promise<T> {
    const url = new URL(`${this.baseUrl}${path}`);
    if (options?.query) {
      for (const [key, value] of Object.entries(options.query)) {
        if (value !== undefined) {
          url.searchParams.set(key, String(value));
        }
      }
    }

    const headers: Record<string, string> = {
      Accept: "application/json",
    };

    if (this.anonKey) {
      headers.apikey = this.anonKey;
    }

    const token = this.getAccessToken?.();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let usedIdempotencyKey: string | undefined;
    if (method === "POST") {
      usedIdempotencyKey = this.resolveWriteKey(options?.writeOptions);
      headers["Idempotency-Key"] = usedIdempotencyKey;
      if (options?.body !== undefined) {
        headers["Content-Type"] = "application/json";
      }
    }

    const res = await fetch(url.toString(), {
      method,
      headers,
      body:
        method === "POST" && options?.body !== undefined
          ? JSON.stringify(options.body)
          : undefined,
    });

    const text = await res.text();
    const parsed = text ? (JSON.parse(text) as unknown) : undefined;

    if (!res.ok) {
      // Backend caches domain rejections in command_receipts; mark this key so retries rotate it.
      if (usedIdempotencyKey && res.status >= 400 && res.status < 500) {
        this.failedIdempotencyKeys.add(usedIdempotencyKey);
      }

      const retryHeader = res.headers.get("Retry-After");
      const parsedRetry = retryHeader ? Number.parseInt(retryHeader, 10) : NaN;

      const errBody: ApiErrorBody =
        parsed &&
        typeof parsed === "object" &&
        "code" in parsed &&
        "message" in parsed
          ? (parsed as ApiErrorBody)
          : {
              code: `http_${res.status}`,
              message: `Request failed with status ${res.status}`,
            };

      if (
        errBody.retry_after_seconds === undefined &&
        !Number.isNaN(parsedRetry)
      ) {
        errBody.retry_after_seconds = parsedRetry;
      }

      throw new ApiClientError(res.status, errBody);
    }

    return parsed as T;
  }

  getWallet(): Promise<Wallet> {
    return this.request<Wallet>("GET", "/v1/wallet");
  }

  listWalletEntries(cursor?: string, limit?: number): Promise<LedgerEntryPage> {
    return this.request<LedgerEntryPage>("GET", "/v1/wallet/entries", {
      query: { cursor, limit },
    });
  }

  createEvidenceUpload(
    body: EvidenceUploadRequest,
    opts?: WriteOptions
  ): Promise<EvidenceUploadResponse> {
    return this.request<EvidenceUploadResponse>("POST", "/v1/evidence/uploads", {
      body,
      writeOptions: opts,
    });
  }

  createClaim(body: CreateClaim, opts?: WriteOptions): Promise<Claim> {
    return this.request<Claim>("POST", "/v1/claims", {
      body,
      writeOptions: opts,
    });
  }

  listClaims(cursor?: string, limit?: number): Promise<ClaimPage> {
    return this.request<ClaimPage>("GET", "/v1/claims", {
      query: { cursor, limit },
    });
  }

  getClaim(claimId: string): Promise<Claim> {
    return this.request<Claim>("GET", `/v1/claims/${claimId}`);
  }

  createOrder(body: CreateOrder, opts?: WriteOptions): Promise<Order> {
    return this.request<Order>("POST", "/v1/orders", {
      body,
      writeOptions: opts,
    });
  }

  listOrders(params?: ListOrdersParams): Promise<OrderPage> {
    return this.request<OrderPage>("GET", "/v1/orders", {
      query: {
        town_id: params?.town_id,
        status: params?.status,
        mine: params?.mine,
        cursor: params?.cursor,
        limit: params?.limit,
      },
    });
  }

  getOrder(orderId: string): Promise<Order> {
    return this.request<Order>("GET", `/v1/orders/${orderId}`);
  }

  acceptOrder(orderId: string, opts?: WriteOptions): Promise<Order> {
    return this.request<Order>("POST", `/v1/orders/${orderId}/accept`, {
      writeOptions: opts,
    });
  }

  deliverOrder(
    orderId: string,
    body: DeliverOrderRequest,
    opts?: WriteOptions
  ): Promise<Delivery> {
    return this.request<Delivery>("POST", `/v1/orders/${orderId}/deliver`, {
      body,
      writeOptions: opts,
    });
  }

  cancelOrder(orderId: string, opts?: WriteOptions): Promise<Order> {
    return this.request<Order>("POST", `/v1/orders/${orderId}/cancel`, {
      writeOptions: opts,
    });
  }

  listActionDefs(spaceId?: string): Promise<{ items: ActionDef[] }> {
    return this.request<{ items: ActionDef[] }>("GET", "/v1/action-defs", {
      query: { space_id: spaceId },
    });
  }

  runAction(body: RunAction, opts?: WriteOptions): Promise<ActionRun> {
    return this.request<ActionRun>("POST", "/v1/actions", {
      body,
      writeOptions: opts,
    });
  }

  getInventory(): Promise<{ items: Quantity[] }> {
    return this.request<{ items: Quantity[] }>("GET", "/v1/inventory");
  }

  listEffects(): Promise<{ items: Effect[] }> {
    return this.request<{ items: Effect[] }>("GET", "/v1/effects");
  }

  getSpace(spaceId: string): Promise<Space> {
    return this.request<Space>("GET", `/v1/spaces/${spaceId}`);
  }

  placeItem(
    spaceId: string,
    body: PlaceItemRequest,
    opts?: WriteOptions
  ): Promise<Placement> {
    return this.request<Placement>(
      "POST",
      `/v1/spaces/${spaceId}/placements`,
      {
        body,
        writeOptions: opts,
      }
    );
  }

  createGathering(
    body: CreateGatheringRequest,
    opts?: WriteOptions
  ): Promise<Gathering> {
    return this.request<Gathering>("POST", "/v1/gatherings", {
      body,
      writeOptions: opts,
    });
  }

  joinGathering(gatheringId: string, opts?: WriteOptions): Promise<Gathering> {
    return this.request<Gathering>(
      "POST",
      `/v1/gatherings/${gatheringId}/join`,
      {
        writeOptions: opts,
      }
    );
  }

  listCouponOffers(): Promise<{ items: CouponOffer[] }> {
    return this.request<{ items: CouponOffer[] }>("GET", "/v1/coupon-offers");
  }

  createRedemption(
    body: { offer_id: string; price_version: number },
    opts?: WriteOptions
  ): Promise<Redemption> {
    return this.request<Redemption>("POST", "/v1/redemptions", {
      body,
      writeOptions: opts,
    });
  }

  getRedemption(redemptionId: string): Promise<Redemption> {
    return this.request<Redemption>("GET", `/v1/redemptions/${redemptionId}`);
  }

  private cachedMyHomeSpaceId: string | null = null;

  async resolveMyHomeSpaceId(): Promise<string> {
    if (this.cachedMyHomeSpaceId) {
      return this.cachedMyHomeSpaceId;
    }

    const supabaseUrl = resolveSupabaseUrl();
    const token = this.getAccessToken?.();
    if (supabaseUrl && token) {
      try {
        const headers: Record<string, string> = {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        };
        if (this.anonKey) {
          headers.apikey = this.anonKey;
        }
        const res = await fetch(
          `${supabaseUrl}/rest/v1/spaces?kind=eq.home&select=id,zone,home_character_id`,
          { headers }
        );
        if (res.ok) {
          const rows = (await res.json()) as Array<{
            id: string;
            zone?: string | null;
            home_character_id?: string | null;
          }>;
          const ownHome =
            rows.find((r) => Boolean(r.home_character_id)) ??
            rows.find((r) => r.zone === "home") ??
            rows.find((r) => r.id !== NEIGHBOR_HOUSE_SPACE_ID);
          if (ownHome?.id) {
            this.cachedMyHomeSpaceId = ownHome.id;
            return ownHome.id;
          }
        }
      } catch {
        // Fallback below if PostgREST spaces query is unavailable
      }
    }

    return NEIGHBOR_HOUSE_SPACE_ID;
  }

  listQuests(): Promise<{ items: import("./types").Quest[] }> {
    return this.request<{ items: import("./types").Quest[] }>(
      "GET",
      "/v1/quests"
    );
  }

  claimQuest(
    questId: string,
    opts?: WriteOptions
  ): Promise<import("./types").QuestClaimResult> {
    return this.request<import("./types").QuestClaimResult>(
      "POST",
      `/v1/quests/${questId}/claim`,
      { writeOptions: opts }
    );
  }

  private localSkillXp: Record<import("./types").CoreSkillKey, number> = {
    foraging: 0,
    farming: 0,
    fishing: 0,
    cooking: 0,
    woodwork: 0,
  };

  private localPet: import("./types").PetState = {
    adopted: false,
    name: "해든이",
    affinity: 0,
    hearts: 0,
    mood: "광장을 산책하며 친구를 기다리는 중",
    interactions_today: 0,
  };

  private localHomeTier: import("./types").HomeTier = 1;

  async listSkills(): Promise<{ items: import("./types").SkillProgress[] }> {
    const { CORE_SKILL_META, computeSkillProgress } = await import("./constants");
    return {
      items: CORE_SKILL_META.map((m) =>
        computeSkillProgress(m.skill, this.localSkillXp[m.skill])
      ),
    };
  }

  async getPet(): Promise<import("./types").PetState> {
    return { ...this.localPet };
  }

  async adoptPet(name: string): Promise<import("./types").PetState> {
    this.localPet = {
      adopted: true,
      name: name.trim() || "해든이",
      affinity: 20,
      hearts: 1,
      mood: "꼬리를 흔들며 당신을 졸졸 따라다닙니다!",
      interactions_today: 0,
    };
    return { ...this.localPet };
  }

  async interactPet(
    kind: import("./types").PetInteractionKind
  ): Promise<import("./types").PetInteractionResult> {
    const delta = kind === "feed" ? 20 : 15;
    const nextAff = Math.min(100, this.localPet.affinity + delta);
    this.localPet = {
      ...this.localPet,
      adopted: true,
      affinity: nextAff,
      hearts: Math.min(5, Math.floor(nextAff / 20)),
      interactions_today: this.localPet.interactions_today + 1,
      mood:
        kind === "feed"
          ? "맛있게 간식을 먹고 행복해합니다!"
          : kind === "pet"
            ? "기분 좋게 배를 보이며 애교를 부립니다!"
            : "신나게 마을을 함께 산책했습니다!",
    };
    return {
      pet: { ...this.localPet },
      affinity_delta: delta,
      message: `${this.localPet.name}: ${this.localPet.mood} (친밀도 +${delta})`,
    };
  }

  async getHomeExpansion(): Promise<import("./types").HomeExpansionState> {
    const { HOME_TIER_SPECS } = await import("./constants");
    const spec = HOME_TIER_SPECS[this.localHomeTier];
    return {
      tier: spec.tier,
      width: spec.width,
      height: spec.height,
      max_slots: spec.max_slots,
    };
  }

  async upgradeHome(
    targetTier: 2 | 3
  ): Promise<import("./types").HomeExpansionState> {
    const { HOME_TIER_SPECS } = await import("./constants");
    this.localHomeTier = targetTier;
    const spec = HOME_TIER_SPECS[this.localHomeTier];
    return {
      tier: spec.tier,
      width: spec.width,
      height: spec.height,
      max_slots: spec.max_slots,
    };
  }

  createSimulatedClaim(
    body: CreateSimulatedClaimRequest,
    opts?: WriteOptions
  ): Promise<Claim> {
    return this.request<Claim>("POST", "/v1/internal/simulated-claims", {
      body,
      writeOptions: opts,
    });
  }
}
