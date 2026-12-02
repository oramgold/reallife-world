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
  currentCharacterId?: string;
  currentUserId?: string;
}

/**
 * Real HTTP client implementing all /v1 endpoints from docs/api-contract.yaml.
 * Automatically attaches Idempotency-Key on every write request.
 */
export class HttpReallifeApiClient implements ReallifeApiClient {
  readonly mode = "http" as const;
  readonly currentCharacterId: string;
  readonly currentUserId: string;

  private readonly baseUrl: string;
  private readonly getAccessToken?: () => string | null;

  constructor(config: HttpClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.getAccessToken = config.getAccessToken;
    this.currentCharacterId = config.currentCharacterId ?? DEMO_CHARACTER_ID;
    this.currentUserId = config.currentUserId ?? DEMO_USER_ID;
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    options?: {
      query?: Record<string, string | number | boolean | undefined>;
      body?: unknown;
      idempotencyKey?: string;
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

    const token = this.getAccessToken?.();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    if (method === "POST") {
      headers["Idempotency-Key"] =
        options?.idempotencyKey ?? createIdempotencyKey();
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
      idempotencyKey: opts?.idempotencyKey,
    });
  }

  createClaim(body: CreateClaim, opts?: WriteOptions): Promise<Claim> {
    return this.request<Claim>("POST", "/v1/claims", {
      body,
      idempotencyKey: opts?.idempotencyKey,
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
      idempotencyKey: opts?.idempotencyKey,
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
      idempotencyKey: opts?.idempotencyKey,
    });
  }

  deliverOrder(
    orderId: string,
    body: DeliverOrderRequest,
    opts?: WriteOptions
  ): Promise<Delivery> {
    return this.request<Delivery>("POST", `/v1/orders/${orderId}/deliver`, {
      body,
      idempotencyKey: opts?.idempotencyKey,
    });
  }

  cancelOrder(orderId: string, opts?: WriteOptions): Promise<Order> {
    return this.request<Order>("POST", `/v1/orders/${orderId}/cancel`, {
      idempotencyKey: opts?.idempotencyKey,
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
      idempotencyKey: opts?.idempotencyKey,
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
        idempotencyKey: opts?.idempotencyKey,
      }
    );
  }

  createGathering(
    body: CreateGatheringRequest,
    opts?: WriteOptions
  ): Promise<Gathering> {
    return this.request<Gathering>("POST", "/v1/gatherings", {
      body,
      idempotencyKey: opts?.idempotencyKey,
    });
  }

  joinGathering(gatheringId: string, opts?: WriteOptions): Promise<Gathering> {
    return this.request<Gathering>(
      "POST",
      `/v1/gatherings/${gatheringId}/join`,
      {
        idempotencyKey: opts?.idempotencyKey,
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
      idempotencyKey: opts?.idempotencyKey,
    });
  }

  getRedemption(redemptionId: string): Promise<Redemption> {
    return this.request<Redemption>("GET", `/v1/redemptions/${redemptionId}`);
  }

  createSimulatedClaim(
    body: CreateSimulatedClaimRequest,
    opts?: WriteOptions
  ): Promise<Claim> {
    return this.request<Claim>("POST", "/v1/internal/simulated-claims", {
      body,
      idempotencyKey: opts?.idempotencyKey,
    });
  }
}
