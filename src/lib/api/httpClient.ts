import { DEMO_CHARACTER_ID, DEMO_USER_ID } from "./constants";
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
  private readonly retryKeys = new Map<string, string>();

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
    return opts?.preserveKeyOnRetry ? provided : this.retryKeys.get(provided) ?? provided;
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    options?: {
      signal?: AbortSignal;
      query?: Record<string, string | number | boolean | undefined>;
      body?: unknown;
      writeOptions?: WriteOptions;
    }
  ): Promise<T> {
    const url = new URL(`${this.baseUrl}${path}`, typeof window === "undefined" ? undefined : window.location.origin);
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
      signal: options?.signal,
      method,
      headers,
      body:
        method === "POST" && options?.body !== undefined
          ? JSON.stringify(options.body)
          : undefined,
    });

    const text = await res.text();
    let parsed: unknown = undefined;
    if (text) {
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        parsed = undefined;
      }
    }

    if (!res.ok) {
      // Rotate once for a definitive rejection. A late response for an older
      // attempt must not replace the key currently protecting a retry.
      const intent = options?.writeOptions?.idempotencyKey;
      if (intent && !options?.writeOptions?.preserveKeyOnRetry &&
          res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429 &&
          (this.retryKeys.get(intent) ?? intent) === usedIdempotencyKey) {
        this.retryKeys.set(intent, createIdempotencyKey());
      }

      const retryHeader = res.headers.get("Retry-After");
      const parsedRetry = retryHeader ? Number.parseInt(retryHeader, 10) : NaN;

      let errBody: ApiErrorBody;
      if (
        parsed &&
        typeof parsed === "object" &&
        "code" in parsed &&
        "message" in parsed
      ) {
        errBody = parsed as ApiErrorBody;
      } else {
        const obj =
          parsed && typeof parsed === "object"
            ? (parsed as Record<string, unknown>)
            : null;
        const extractedCode =
          typeof obj?.code === "string"
            ? obj.code
            : typeof obj?.error === "string"
              ? obj.error
              : `http_${res.status}`;
        const extractedMsg =
          typeof obj?.message === "string"
            ? obj.message
            : typeof obj?.msg === "string"
              ? obj.msg
              : typeof obj?.error_description === "string"
                ? obj.error_description
                : `Request failed with status ${res.status}`;
        errBody = {
          code: extractedCode,
          message: extractedMsg,
        };
      }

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
  private cachedMyHomeToken: string | null = null;

  async listQuests(): Promise<import("./types").QuestPage> {
    const token = this.getAccessToken?.() ?? null;
    const page = await this.request<import("./types").QuestPage>(
      "GET",
      "/v1/quests"
    );
    if (page.home?.id && (this.getAccessToken?.() ?? null) === token) {
      this.cachedMyHomeSpaceId = page.home.id;
      this.cachedMyHomeToken = token;
    }
    return page;
  }

  claimQuest(
    questId: string,
    opts?: WriteOptions
  ): Promise<import("./types").Quest> {
    return this.request<import("./types").Quest>(
      "POST",
      `/v1/quests/${questId}/claim`,
      {
        body: {},
        writeOptions: opts,
      }
    );
  }

  adoptPet(
    body: import("./types").AdoptPetRequest,
    opts?: WriteOptions
  ): Promise<import("./types").Pet> {
    return this.request<import("./types").Pet>("POST", "/v1/pets/adopt", {
      body,
      writeOptions: opts,
    });
  }

  carePet(
    petId: string,
    body: import("./types").CarePetRequest,
    opts?: WriteOptions
  ): Promise<import("./types").Pet> {
    return this.request<import("./types").Pet>(
      "POST",
      `/v1/pets/${petId}/care`,
      {
        body,
        writeOptions: opts,
      }
    );
  }

  async upgradeHome(
    opts?: WriteOptions
  ): Promise<import("./types").GrowthHome> {
    const token = this.getAccessToken?.() ?? null;
    const home = await this.request<import("./types").GrowthHome>(
      "POST",
      "/v1/home/upgrade",
      {
        body: {},
        writeOptions: opts,
      }
    );
    if (home.id && (this.getAccessToken?.() ?? null) === token) {
      this.cachedMyHomeSpaceId = home.id;
      this.cachedMyHomeToken = token;
    }
    return home;
  }

  async resolveMyHomeSpaceId(): Promise<string> {
    const token = this.getAccessToken?.() ?? null;
    if (this.cachedMyHomeSpaceId && this.cachedMyHomeToken === token) {
      return this.cachedMyHomeSpaceId;
    }
    const page = await this.listQuests();
    if ((this.getAccessToken?.() ?? null) === token) {
      this.cachedMyHomeSpaceId = page.home.id;
      this.cachedMyHomeToken = token;
    }
    return page.home.id;
  }

  listListings(
    status?: import("./types").ListingStatus
  ): Promise<{ items: import("./types").MarketListing[] }> {
    return this.request<{ items: import("./types").MarketListing[] }>(
      "GET",
      "/v1/listings",
      { query: { status } }
    );
  }

  createListing(
    body: import("./types").CreateListingRequest,
    opts?: WriteOptions
  ): Promise<import("./types").MarketListing> {
    return this.request<import("./types").MarketListing>(
      "POST",
      "/v1/listings",
      { body, writeOptions: opts }
    );
  }

  buyListing(
    listingId: string,
    opts?: WriteOptions
  ): Promise<import("./types").ListingPurchaseResult> {
    return this.request<import("./types").ListingPurchaseResult>(
      "POST",
      `/v1/listings/${listingId}/buy`,
      { body: {}, writeOptions: opts }
    );
  }

  cancelListing(
    listingId: string,
    opts?: WriteOptions
  ): Promise<import("./types").MarketListing> {
    return this.request<import("./types").MarketListing>(
      "POST",
      `/v1/listings/${listingId}/cancel`,
      { body: {}, writeOptions: opts }
    );
  }

  listHomeDirectory(): Promise<{
    items: import("./types").HomeDirectoryEntry[];
  }> {
    return this.request<{ items: import("./types").HomeDirectoryEntry[] }>(
      "GET",
      "/v1/homes/directory"
    );
  }

  listGuestbook(
    spaceId: string
  ): Promise<{ items: import("./types").GuestbookEntry[] }> {
    return this.request<{ items: import("./types").GuestbookEntry[] }>(
      "GET",
      `/v1/spaces/${spaceId}/guestbook`
    );
  }

  writeGuestbook(
    spaceId: string,
    body: { message: string },
    opts?: WriteOptions
  ): Promise<import("./types").GuestbookEntry> {
    return this.request<import("./types").GuestbookEntry>(
      "POST",
      `/v1/spaces/${spaceId}/guestbook`,
      { body, writeOptions: opts }
    );
  }

  getCodex(): Promise<import("./types").CodexPage> {
    return this.request<import("./types").CodexPage>("GET", "/v1/codex");
  }

  claimCodexMilestone(
    milestoneId: string,
    opts?: WriteOptions
  ): Promise<import("./types").CodexMilestone> {
    return this.request<import("./types").CodexMilestone>(
      "POST",
      `/v1/codex/${milestoneId}/claim`,
      { body: {}, writeOptions: opts }
    );
  }

  listNpcs(): Promise<import("./types").NpcListPage> {
    return this.request<import("./types").NpcListPage>("GET", "/v1/npcs");
  }

  talkToNpc(
    npcId: string,
    opts?: WriteOptions
  ): Promise<import("./types").NpcTalkResult> {
    return this.request<import("./types").NpcTalkResult>(
      "POST",
      `/v1/npcs/${npcId}/talk`,
      { body: {}, writeOptions: opts }
    );
  }

  giftToNpc(
    npcId: string,
    body: import("./types").NpcGiftRequest,
    opts?: WriteOptions
  ): Promise<import("./types").NpcGiftResult> {
    return this.request<import("./types").NpcGiftResult>(
      "POST",
      `/v1/npcs/${npcId}/gift`,
      { body, writeOptions: opts }
    );
  }

  getWardrobe(): Promise<import("./types").WardrobeState> {
    return this.request<import("./types").WardrobeState>("GET", "/v1/wardrobe");
  }

  purchaseWardrobeItem(
    body: { item_key: string },
    opts?: WriteOptions
  ): Promise<import("./types").WardrobeState> {
    return this.request<import("./types").WardrobeState>(
      "POST",
      "/v1/wardrobe/purchase",
      { body, writeOptions: opts }
    );
  }

  equipWardrobe(
    body: import("./types").EquipWardrobeRequest,
    opts?: WriteOptions
  ): Promise<import("./types").WardrobeState> {
    return this.request<import("./types").WardrobeState>(
      "POST",
      "/v1/wardrobe/equip",
      { body, writeOptions: opts }
    );
  }

  getBulletin(): Promise<import("./types").BulletinPage> {
    return this.request<import("./types").BulletinPage>("GET", "/v1/bulletin");
  }

  postBulletin(
    body: { message: string },
    opts?: WriteOptions
  ): Promise<import("./types").BulletinPost> {
    return this.request<import("./types").BulletinPost>(
      "POST",
      "/v1/bulletin/posts",
      { body, writeOptions: opts }
    );
  }

  cheerFestival(
    opts?: WriteOptions
  ): Promise<import("./types").FestivalCheerResult> {
    return this.request<import("./types").FestivalCheerResult>(
      "POST",
      "/v1/bulletin/festival/cheer",
      { body: {}, writeOptions: opts }
    );
  }

  listO2oMissions(): Promise<import("./types").O2oMissionPage> {
    return this.request<import("./types").O2oMissionPage>(
      "GET",
      "/v1/o2o-missions",
      { signal: AbortSignal.timeout(15000) }
    );
  }

  checkinO2oMission(
    missionId: string,
    body: { proof_note?: string },
    opts?: WriteOptions
  ): Promise<import("./types").O2oCheckinResult> {
    return this.request<import("./types").O2oCheckinResult>(
      "POST",
      `/v1/o2o-missions/${missionId}/checkin`,
      { body, writeOptions: opts, signal: AbortSignal.timeout(15000) }
    );
  }

  getHomeLiving(spaceId: string): Promise<import("./types").HomeLivingState> {
    return this.request<import("./types").HomeLivingState>(
      "GET",
      `/v1/spaces/${spaceId}/living`
    );
  }

  restAtHome(
    spaceId: string,
    opts?: WriteOptions
  ): Promise<import("./types").HomeLivingState> {
    return this.request<import("./types").HomeLivingState>(
      "POST",
      `/v1/spaces/${spaceId}/living/rest`,
      { body: {}, writeOptions: opts }
    );
  }

  readAtHome(
    spaceId: string,
    body: { book_key: import("./types").HomeBookKey },
    opts?: WriteOptions
  ): Promise<import("./types").HomeLivingState> {
    return this.request<import("./types").HomeLivingState>(
      "POST",
      `/v1/spaces/${spaceId}/living/read`,
      { body, writeOptions: opts }
    );
  }

  cookAtHome(
    spaceId: string,
    body: { dish_key: import("./types").HomeDishKey },
    opts?: WriteOptions
  ): Promise<import("./types").HomeLivingState> {
    return this.request<import("./types").HomeLivingState>(
      "POST",
      `/v1/spaces/${spaceId}/living/cook`,
      { body, writeOptions: opts }
    );
  }

  setHomeTheme(
    spaceId: string,
    body: import("./types").SetHomeThemeRequest,
    opts?: WriteOptions
  ): Promise<import("./types").HomeLivingState> {
    return this.request<import("./types").HomeLivingState>(
      "POST",
      `/v1/spaces/${spaceId}/living/theme`,
      { body, writeOptions: opts }
    );
  }

  undoHomeTheme(
    spaceId: string,
    opts?: WriteOptions
  ): Promise<import("./types").HomeLivingState> {
    return this.request<import("./types").HomeLivingState>(
      "POST",
      `/v1/spaces/${spaceId}/living/theme/undo`,
      { body: {}, writeOptions: opts }
    );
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
