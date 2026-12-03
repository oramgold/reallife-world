import {
  BAKERY_SPACE_ID,
  BURGER_ALLEY_SPACE_ID,
  BURGER_SHOP_SPACE_ID,
  CAFE_SPACE_ID,
  computeSkillProgress,
  CORE_SKILL_META,
  DEMO_CHARACTER_ID,
  DEMO_USER_ID,
  ERRAND_DELIVER_WAIT_SECONDS,
  FARM_HARVEST_WAIT_SECONDS,
  FARM_SPACE_ID,
  FISH_CAST_COOLDOWN_SECONDS,
  FISHING_PIER_SPACE_ID,
  GATHER_WOOD_COIN_REWARD,
  GATHER_WOOD_COOLDOWN_SECONDS,
  GATHER_WOOD_DAILY_CAP_COINS,
  getFacilityFootprint,
  HAEDEUN_KITCHEN_SPACE_ID,
  HAEDEUN_MARKET_SPACE_ID,
  HAEDEUN_SHOP_SPACE_ID,
  HAEDEUN_TOWN_ID,
  HAEDEUN_WORKSHOP_SPACE_ID,
  HOME_TIER_SPECS,
  MARKET_STALL_SPACE_ID,
  NEIGHBOR_CHARACTER_ID,
  NEIGHBOR_HOUSE_SPACE_ID,
  WORKSHOP_INTERIOR_SPACE_ID,
} from "./constants";
import { createIdempotencyKey } from "./idempotency";
import {
  ApiClientError,
  type ActionDef,
  type ActionRun,
  type Balance,
  type Claim,
  type ClaimPage,
  type CoreSkillKey,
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
  type HomeExpansionState,
  type HomeTier,
  type LedgerEntry,
  type LedgerEntryPage,
  type ListOrdersParams,
  type Order,
  type OrderPage,
  type PetInteractionKind,
  type PetInteractionResult,
  type PetState,
  type Placement,
  type PlaceItemRequest,
  type Quantity,
  type Quest,
  type QuestClaimResult,
  type ReallifeApiClient,
  type Redemption,
  type RunAction,
  type SkillProgress,
  type Space,
  type Wallet,
  type WriteOptions,
} from "./types";

const ORDER_FEE_BPS = 2000; // 20% default per docs/api-contract.yaml

interface IdempotencyRecord {
  fingerprint: string;
  response?: unknown;
  error?: { status: number; code: string; message: string; retryAfterSeconds?: number };
}

export interface MockAdapterOptions {
  /** Custom clock (epoch ms) for deterministic cooldown & daily-cap tests. */
  now?: () => number;
}

/**
 * In-memory mock adapter implementing the exact /v1 ReallifeApiClient contract
 * from docs/api-contract.yaml and synchronized 1:1 with backend 0003..0006 SQL.
 */
export class InMemoryMockApiAdapter implements ReallifeApiClient {
  readonly mode = "mock" as const;
  readonly currentCharacterId = DEMO_CHARACTER_ID;
  readonly currentUserId = DEMO_USER_ID;

  private readonly now: () => number;
  private readonly myHomeSpaceId: string;
  private cursorSeq = 1;
  private idempotencyStore = new Map<string, IdempotencyRecord>();

  private balances = new Map<string, Balance>();
  private ledger: LedgerEntry[] = [];
  private claims: Claim[] = [];
  private usedTransactions = new Set<string>();
  private orders = new Map<string, Order>();
  private actionDefs: ActionDef[] = [];
  private actionRuns = new Map<string, ActionRun>();
  private usedActionRunIds = new Set<string>();
  private effects: Effect[] = [];
  private spaces = new Map<string, Space>();
  private gatherings = new Map<string, Gathering>();
  private couponOffers: CouponOffer[] = [];
  private redemptions = new Map<string, Redemption>();

  /** PR #13: Quests, 5-skill progression, pet companion, and My Home expansion tier */
  private quests: Array<Quest & { matchKeys: string[] }> = [];
  private skillXp: Record<CoreSkillKey, number> = {
    foraging: 10,
    farming: 5,
    fishing: 0,
    cooking: 0,
    woodwork: 15,
  };
  private pet: PetState = {
    adopted: false,
    name: "해든이",
    affinity: 0,
    hearts: 0,
    mood: "광장을 산책하며 친구를 기다리는 중",
    interactions_today: 0,
  };
  private homeTier: HomeTier = 1;

  /** gather.wood cooldown & daily cap tracking (0004_review_limits.sql) */
  private lastGatherWoodAtMs: number | null = null;
  private gatherWoodCoinsByKstDay = new Map<string, number>();

  /** 0006 action_timers tracking: fish.cast (30s), farm.harvest (60s after plant), errand.deliver (15s after pickup) */
  private lastFishCastAtMs: number | null = null;
  private farmPlantTimestamps: number[] = [];
  private errandPickupTimestamps: number[] = [];

  /** Pre-seeded neighbor gathering id so join flow can be tested immediately. */
  readonly seedNeighborGatheringId = "50000000-0000-4000-8000-000000000001";

  constructor(options?: MockAdapterOptions) {
    this.now = options?.now ?? (() => Date.now());
    this.myHomeSpaceId = createIdempotencyKey();
    this.seedInitialState();
    this.seedQuests();
  }

  async resolveMyHomeSpaceId(): Promise<string> {
    return this.myHomeSpaceId;
  }

  private getKstDayKey(epochMs: number): string {
    const kst = new Date(epochMs + 9 * 60 * 60 * 1000);
    return kst.toISOString().slice(0, 10);
  }

  private secondsUntilNextKstDay(epochMs: number): number {
    const kstMs = epochMs + 9 * 60 * 60 * 1000;
    const msInDay = 24 * 60 * 60 * 1000;
    const remainder = msInDay - (kstMs % msInDay);
    return Math.max(1, Math.ceil(remainder / 1000));
  }

  private nextCursor(): string {
    return String(this.cursorSeq++);
  }

  private clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
  }

  private withIdempotency<T>(
    operation: string,
    body: unknown,
    opts: WriteOptions | undefined,
    executor: () => T
  ): T {
    const key = opts?.idempotencyKey ?? createIdempotencyKey();
    const storeKey = `${operation}:${key}`;
    const fingerprint = JSON.stringify(body ?? null);

    const existing = this.idempotencyStore.get(storeKey);
    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        throw new ApiClientError(409, {
          code: "request_payload_conflict",
          message:
            "동일한 Idempotency-Key로 다른 요청 본문을 보낼 수 없습니다.",
        });
      }
      if (existing.error) {
        throw new ApiClientError(existing.error.status, {
          code: existing.error.code,
          message: existing.error.message,
          retry_after_seconds: existing.error.retryAfterSeconds,
        });
      }
      return this.clone(existing.response as T);
    }

    try {
      const result = executor();
      this.idempotencyStore.set(storeKey, {
        fingerprint,
        response: this.clone(result),
      });
      return this.clone(result);
    } catch (err) {
      // Match backend world.table_loop_command: cache domain rejections (4xx) in command_receipts
      if (
        err instanceof ApiClientError &&
        err.status >= 400 &&
        err.status < 500 &&
        err.status !== 429
      ) {
        this.idempotencyStore.set(storeKey, {
          fingerprint,
          error: {
            status: err.status,
            code: err.code,
            message: err.message,
            retryAfterSeconds: err.retryAfterSeconds,
          },
        });
      }
      throw err;
    }
  }

  private getOrCreateBalance(asset: string, kind: Balance["kind"]): Balance {
    let bal = this.balances.get(asset);
    if (!bal) {
      bal = { asset, kind, total: 0, redeemable: 0, escrowed: 0 };
      this.balances.set(asset, bal);
    }
    return bal;
  }

  private addLedger(entry: Omit<LedgerEntry, "id" | "created_at">): void {
    this.ledger.unshift({
      ...entry,
      id: this.nextCursor(),
      created_at: new Date(this.now()).toISOString(),
    });
  }

  private adjustItem(asset: string, delta: number, journalId: string): void {
    const bal = this.getOrCreateBalance(asset, "item");
    if (delta < 0 && bal.total + delta < 0) {
      throw new ApiClientError(422, {
        code: "insufficient_balance",
        message: `${asset} 수량이 부족합니다. (보유: ${bal.total})`,
      });
    }
    bal.total += delta;
    this.addLedger({
      journal_id: journalId,
      kind: delta > 0 ? "reward" : "consumption",
      asset,
      quantity: Math.abs(delta),
      direction: delta > 0 ? "in" : "out",
    });
  }

  private seedInitialState(): void {
    // Starter dual wallet & inventory for immediate end-to-end life-loop + coupon redemption testing
    this.balances.set("COIN", {
      asset: "COIN",
      kind: "coin",
      total: 2600,
      redeemable: 2400,
      escrowed: 0,
    });
    this.balances.set("SIM_COIN", {
      asset: "SIM_COIN",
      kind: "coin",
      total: 0,
      redeemable: 0,
      escrowed: 0,
    });
    this.balances.set("ITEM_WOOD", {
      asset: "ITEM_WOOD",
      kind: "item",
      total: 12,
      redeemable: 0,
      escrowed: 0,
    });
    this.balances.set("ITEM_TABLE", {
      asset: "ITEM_TABLE",
      kind: "item",
      total: 1,
      redeemable: 0,
      escrowed: 0,
    });
    this.balances.set("ITEM_MEAL_BURGER", {
      asset: "ITEM_MEAL_BURGER",
      kind: "item",
      total: 2,
      redeemable: 0,
      escrowed: 0,
    });
    this.balances.set("ITEM_SEED_CARROT", {
      asset: "ITEM_SEED_CARROT",
      kind: "item",
      total: 4,
      redeemable: 0,
      escrowed: 0,
    });
    this.balances.set("ITEM_FLOUR", {
      asset: "ITEM_FLOUR",
      kind: "item",
      total: 3,
      redeemable: 0,
      escrowed: 0,
    });
    this.balances.set("ITEM_BED", {
      asset: "ITEM_BED",
      kind: "item",
      total: 1,
      redeemable: 0,
      escrowed: 0,
    });
    this.balances.set("ITEM_SOFA", {
      asset: "ITEM_SOFA",
      kind: "item",
      total: 1,
      redeemable: 0,
      escrowed: 0,
    });
    this.balances.set("ITEM_BOOKSHELF", {
      asset: "ITEM_BOOKSHELF",
      kind: "item",
      total: 1,
      redeemable: 0,
      escrowed: 0,
    });
    this.balances.set("ITEM_RUG", {
      asset: "ITEM_RUG",
      kind: "item",
      total: 1,
      redeemable: 0,
      escrowed: 0,
    });

    // Server-owned action definitions synchronized 1:1 with 0003 & 0006_expanded_life_activities.sql
    this.actionDefs = [
      {
        id: "00000000-0000-4000-8000-000000000201",
        key: "gather.wood",
        version: 1,
        requires: { skill: null, facility: null },
        consumes: [],
        produces: [
          { asset: "ITEM_WOOD", quantity: 1 },
          { asset: "COIN", quantity: GATHER_WOOD_COIN_REWARD },
        ],
        base_xp: 5,
        grants_effect: false,
        duration_seconds: GATHER_WOOD_COOLDOWN_SECONDS,
      },
      {
        id: "00000000-0000-4000-8000-000000000202",
        key: "craft.table",
        version: 1,
        requires: { skill: null, facility: "workbench" },
        consumes: [{ asset: "ITEM_WOOD", quantity: 2 }],
        produces: [{ asset: "ITEM_TABLE", quantity: 1 }],
        base_xp: 10,
        grants_effect: false,
        duration_seconds: 5,
      },
      {
        id: "00000000-0000-4000-8000-000000000203",
        key: "cook.meal",
        version: 1,
        requires: { skill: null, facility: "stove" },
        consumes: [],
        produces: [{ asset: "ITEM_MEAL", quantity: 1 }],
        base_xp: 5,
        grants_effect: false,
        duration_seconds: 3,
      },
      {
        id: "00000000-0000-4000-8000-000000000204",
        key: "meal.eat",
        version: 1,
        requires: { skill: null, facility: null },
        consumes: [{ asset: "ITEM_MEAL_BURGER", quantity: 1 }],
        produces: [],
        base_xp: 0,
        grants_effect: true,
        duration_seconds: 3,
      },
      {
        id: "00000000-0000-4000-8000-000000000210",
        key: "farm.plant",
        version: 1,
        requires: { skill: null, facility: "farm_plot" },
        consumes: [{ asset: "ITEM_SEED_CARROT", quantity: 1 }],
        produces: [
          { asset: "ITEM_SEEDLING", quantity: 1 },
          { asset: "COIN", quantity: 5 },
        ],
        base_xp: 3,
        grants_effect: false,
        duration_seconds: 2,
      },
      {
        id: "00000000-0000-4000-8000-000000000211",
        key: "farm.harvest",
        version: 1,
        requires: { skill: null, facility: "farm_plot" },
        consumes: [{ asset: "ITEM_SEEDLING", quantity: 1 }],
        produces: [
          { asset: "ITEM_CARROT", quantity: 1 },
          { asset: "ITEM_SEED_CARROT", quantity: 1 },
          { asset: "COIN", quantity: 20 },
        ],
        base_xp: 6,
        grants_effect: false,
        duration_seconds: FARM_HARVEST_WAIT_SECONDS,
      },
      {
        id: "00000000-0000-4000-8000-000000000212",
        key: "fish.cast",
        version: 1,
        requires: { skill: null, facility: "pier" },
        consumes: [],
        produces: [
          { asset: "ITEM_FISH", quantity: 1 },
          { asset: "COIN", quantity: 15 },
        ],
        base_xp: 5,
        grants_effect: false,
        duration_seconds: FISH_CAST_COOLDOWN_SECONDS,
      },
      {
        id: "00000000-0000-4000-8000-000000000213",
        key: "bake.bread",
        version: 1,
        requires: { skill: null, facility: "oven" },
        consumes: [{ asset: "ITEM_FLOUR", quantity: 1 }],
        produces: [
          { asset: "ITEM_BREAD", quantity: 1 },
          { asset: "COIN", quantity: 15 },
        ],
        base_xp: 6,
        grants_effect: false,
        duration_seconds: 4,
      },
      {
        id: "00000000-0000-4000-8000-000000000214",
        key: "cook.fish_stew",
        version: 1,
        requires: { skill: null, facility: "stove" },
        consumes: [
          { asset: "ITEM_FISH", quantity: 1 },
          { asset: "ITEM_CARROT", quantity: 1 },
        ],
        produces: [
          { asset: "ITEM_FISH_STEW", quantity: 1 },
          { asset: "COIN", quantity: 20 },
        ],
        base_xp: 8,
        grants_effect: false,
        duration_seconds: 4,
      },
      {
        id: "00000000-0000-4000-8000-000000000215",
        key: "woodwork.chair",
        version: 1,
        requires: { skill: null, facility: "workbench" },
        consumes: [{ asset: "ITEM_WOOD", quantity: 1 }],
        produces: [
          { asset: "ITEM_CHAIR", quantity: 1 },
          { asset: "COIN", quantity: 10 },
        ],
        base_xp: 5,
        grants_effect: false,
        duration_seconds: 3,
      },
      {
        id: "00000000-0000-4000-8000-000000000216",
        key: "woodwork.bed",
        version: 1,
        requires: { skill: null, facility: "workbench" },
        consumes: [{ asset: "ITEM_WOOD", quantity: 3 }],
        produces: [
          { asset: "ITEM_BED", quantity: 1 },
          { asset: "COIN", quantity: 20 },
        ],
        base_xp: 10,
        grants_effect: false,
        duration_seconds: 5,
      },
      {
        id: "00000000-0000-4000-8000-000000000217",
        key: "woodwork.bookshelf",
        version: 1,
        requires: { skill: null, facility: "workbench" },
        consumes: [{ asset: "ITEM_WOOD", quantity: 3 }],
        produces: [
          { asset: "ITEM_BOOKSHELF", quantity: 1 },
          { asset: "COIN", quantity: 20 },
        ],
        base_xp: 10,
        grants_effect: false,
        duration_seconds: 4,
      },
      {
        id: "00000000-0000-4000-8000-000000000218",
        key: "woodwork.sofa",
        version: 1,
        requires: { skill: null, facility: "workbench" },
        consumes: [{ asset: "ITEM_WOOD", quantity: 4 }],
        produces: [
          { asset: "ITEM_SOFA", quantity: 1 },
          { asset: "COIN", quantity: 25 },
        ],
        base_xp: 12,
        grants_effect: false,
        duration_seconds: 5,
      },
      {
        id: "00000000-0000-4000-8000-000000000219",
        key: "errand.pickup",
        version: 1,
        requires: { skill: null, facility: "market_stall" },
        consumes: [],
        produces: [
          { asset: "ITEM_PARCEL", quantity: 1 },
          { asset: "COIN", quantity: 5 },
        ],
        base_xp: 2,
        grants_effect: false,
        duration_seconds: 2,
      },
      {
        id: "00000000-0000-4000-8000-000000000220",
        key: "errand.deliver",
        version: 1,
        requires: { skill: null, facility: "decor" },
        consumes: [{ asset: "ITEM_PARCEL", quantity: 1 }],
        produces: [
          { asset: "ITEM_SEED_CARROT", quantity: 1 },
          { asset: "ITEM_FLOUR", quantity: 1 },
          { asset: "COIN", quantity: 20 },
        ],
        base_xp: 5,
        grants_effect: false,
        duration_seconds: ERRAND_DELIVER_WAIT_SECONDS,
      },
      {
        id: "00000000-0000-4000-8000-000000000221",
        key: "market.sell_produce",
        version: 1,
        requires: { skill: null, facility: "market_stall" },
        consumes: [{ asset: "ITEM_CARROT", quantity: 1 }],
        produces: [{ asset: "COIN", quantity: 20 }],
        base_xp: 4,
        grants_effect: false,
        duration_seconds: 2,
      },
    ];

    // Seeded spaces synchronized 1:1 with backend 0003_world_loop.sql
    this.spaces.set(HAEDEUN_KITCHEN_SPACE_ID, {
      id: HAEDEUN_KITCHEN_SPACE_ID,
      town_id: HAEDEUN_TOWN_ID,
      kind: "kitchen",
      name: "공동 부엌·식당",
      permissions: ["enter", "act", "host"],
      placements: [
        {
          id: "60000000-0000-4000-8000-000000000002",
          asset: "ITEM_STOVE",
          facility_kind: "stove",
          tile: { x: 0, y: 0, rotation: 0 },
          owner_character_id: NEIGHBOR_CHARACTER_ID,
        },
        {
          id: "60000000-0000-4000-8000-000000000003",
          asset: "ITEM_TABLE",
          facility_kind: "table",
          tile: { x: 1, y: 0, rotation: 0 },
          owner_character_id: NEIGHBOR_CHARACTER_ID,
        },
      ],
    });

    this.spaces.set(HAEDEUN_MARKET_SPACE_ID, {
      id: HAEDEUN_MARKET_SPACE_ID,
      town_id: HAEDEUN_TOWN_ID,
      kind: "market",
      name: "시장·광장",
      permissions: ["enter", "act", "host"],
      placements: [],
    });

    this.spaces.set(HAEDEUN_WORKSHOP_SPACE_ID, {
      id: HAEDEUN_WORKSHOP_SPACE_ID,
      town_id: HAEDEUN_TOWN_ID,
      kind: "workshop",
      name: "공방",
      permissions: ["enter", "act", "host"],
      placements: [
        {
          id: "60000000-0000-4000-8000-000000000001",
          asset: "ITEM_BENCH",
          facility_kind: "workbench",
          tile: { x: 0, y: 0, rotation: 0 },
          owner_character_id: DEMO_CHARACTER_ID,
        },
      ],
    });

    this.spaces.set(HAEDEUN_SHOP_SPACE_ID, {
      id: HAEDEUN_SHOP_SPACE_ID,
      town_id: HAEDEUN_TOWN_ID,
      kind: "shop",
      name: "집·빈 점포",
      permissions: ["enter", "act", "place", "host"],
      placements: [],
    });

    // Seeded spaces synchronized 1:1 with backend 0006_expanded_life_activities.sql (0201~0209)
    this.spaces.set(FARM_SPACE_ID, {
      id: FARM_SPACE_ID,
      town_id: HAEDEUN_TOWN_ID,
      kind: "field_stream",
      name: "텃밭",
      permissions: ["enter", "act", "host"],
      placements: [
        {
          id: "60000000-0000-4000-8000-000000000201",
          asset: "ITEM_FARM_PLOT",
          facility_kind: "farm_plot",
          tile: { x: 2, y: 2, rotation: 0 },
        },
      ],
    });

    this.spaces.set(FISHING_PIER_SPACE_ID, {
      id: FISHING_PIER_SPACE_ID,
      town_id: HAEDEUN_TOWN_ID,
      kind: "field_stream",
      name: "강변 낚시터",
      permissions: ["enter", "act", "host"],
      placements: [
        {
          id: "60000000-0000-4000-8000-000000000202",
          asset: "ITEM_PIER",
          facility_kind: "pier",
          tile: { x: 2, y: 2, rotation: 0 },
        },
      ],
    });

    this.spaces.set(MARKET_STALL_SPACE_ID, {
      id: MARKET_STALL_SPACE_ID,
      town_id: HAEDEUN_TOWN_ID,
      kind: "market",
      name: "플리마켓 노점",
      permissions: ["enter", "act", "host"],
      placements: [
        {
          id: "60000000-0000-4000-8000-000000000203",
          asset: "ITEM_MARKET_STALL",
          facility_kind: "market_stall",
          tile: { x: 2, y: 2, rotation: 0 },
        },
      ],
    });

    this.spaces.set(BURGER_ALLEY_SPACE_ID, {
      id: BURGER_ALLEY_SPACE_ID,
      town_id: HAEDEUN_TOWN_ID,
      kind: "market",
      name: "버거 골목",
      permissions: ["enter", "act", "host"],
      placements: [],
    });

    this.spaces.set(BURGER_SHOP_SPACE_ID, {
      id: BURGER_SHOP_SPACE_ID,
      town_id: HAEDEUN_TOWN_ID,
      kind: "kitchen",
      name: "버거집 내부",
      permissions: ["enter", "act", "host"],
      placements: [
        {
          id: "60000000-0000-4000-8000-000000000205",
          asset: "ITEM_STOVE",
          facility_kind: "stove",
          tile: { x: 2, y: 2, rotation: 0 },
        },
      ],
    });

    this.spaces.set(BAKERY_SPACE_ID, {
      id: BAKERY_SPACE_ID,
      town_id: HAEDEUN_TOWN_ID,
      kind: "kitchen",
      name: "베이커리",
      permissions: ["enter", "act", "host"],
      placements: [
        {
          id: "60000000-0000-4000-8000-000000000206",
          asset: "ITEM_OVEN",
          facility_kind: "oven",
          tile: { x: 2, y: 2, rotation: 0 },
        },
      ],
    });

    this.spaces.set(CAFE_SPACE_ID, {
      id: CAFE_SPACE_ID,
      town_id: HAEDEUN_TOWN_ID,
      kind: "kitchen",
      name: "카페",
      permissions: ["enter", "act", "host"],
      placements: [
        {
          id: "60000000-0000-4000-8000-000000000207",
          asset: "ITEM_TABLE",
          facility_kind: "table",
          tile: { x: 2, y: 2, rotation: 0 },
        },
      ],
    });

    this.spaces.set(WORKSHOP_INTERIOR_SPACE_ID, {
      id: WORKSHOP_INTERIOR_SPACE_ID,
      town_id: HAEDEUN_TOWN_ID,
      kind: "workshop",
      name: "공방 내부",
      permissions: ["enter", "act", "host"],
      placements: [
        {
          id: "60000000-0000-4000-8000-000000000208",
          asset: "ITEM_BENCH",
          facility_kind: "workbench",
          tile: { x: 2, y: 2, rotation: 0 },
        },
      ],
    });

    this.spaces.set(NEIGHBOR_HOUSE_SPACE_ID, {
      id: NEIGHBOR_HOUSE_SPACE_ID,
      town_id: HAEDEUN_TOWN_ID,
      kind: "home",
      name: "이웃집",
      permissions: ["enter", "act", "host"],
      placements: [
        {
          id: "60000000-0000-4000-8000-000000000209",
          asset: "ITEM_RUG",
          facility_kind: "decor",
          tile: { x: 2, y: 2, rotation: 0 },
        },
      ],
    });

    // Dynamic per-character My Home space (matching create_character_home in 0006)
    this.spaces.set(this.myHomeSpaceId, {
      id: this.myHomeSpaceId,
      town_id: HAEDEUN_TOWN_ID,
      kind: "home",
      name: "마이홈",
      permissions: ["enter", "act", "place", "host"],
      placements: [
        {
          id: "60000000-0000-4000-8000-000000000301",
          asset: "ITEM_BED",
          facility_kind: "decor",
          tile: { x: 1, y: 1, rotation: 0 },
          owner_character_id: DEMO_CHARACTER_ID,
        },
        {
          id: "60000000-0000-4000-8000-000000000302",
          asset: "ITEM_BOOKSHELF",
          facility_kind: "decor",
          tile: { x: 4, y: 1, rotation: 0 },
          owner_character_id: DEMO_CHARACTER_ID,
        },
        {
          id: "60000000-0000-4000-8000-000000000303",
          asset: "ITEM_SOFA",
          facility_kind: "decor",
          tile: { x: 6, y: 3, rotation: 0 },
          owner_character_id: DEMO_CHARACTER_ID,
        },
        {
          id: "60000000-0000-4000-8000-000000000304",
          asset: "ITEM_RUG",
          facility_kind: "decor",
          tile: { x: 4, y: 5, rotation: 0 },
          owner_character_id: DEMO_CHARACTER_ID,
        },
      ],
    });

    // Pre-seeded neighbor table order on the Haedeun Village board
    const seedOrderId = "70000000-0000-4000-8000-000000000001";
    this.orders.set(seedOrderId, {
      id: seedOrderId,
      status: "opened",
      requester_character_id: NEIGHBOR_CHARACTER_ID,
      worker_character_id: null,
      space_id: HAEDEUN_KITCHEN_SPACE_ID,
      action_key: "craft.table",
      target: { asset: "ITEM_TABLE", quantity: 1 },
      reward: { asset: "COIN", quantity: 250 },
      escrowed: 250,
      fee_bps: ORDER_FEE_BPS,
      expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      note: "이웃 수진: 공동 부엌에 놓을 원목 식탁 1개 제작 부탁드려요!",
    });

    // Pre-seeded neighbor shared-meal gathering so Join can be tested immediately
    this.gatherings.set(this.seedNeighborGatheringId, {
      id: this.seedNeighborGatheringId,
      space_id: HAEDEUN_KITCHEN_SPACE_ID,
      host_character_id: NEIGHBOR_CHARACTER_ID,
      title: "해든 마을 저녁 함께 식사",
      starts_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      capacity: 4,
      participants: [
        { character_id: NEIGHBOR_CHARACTER_ID, state: "joined" },
        { character_id: DEMO_CHARACTER_ID, state: "invited" },
      ],
    });

    // Test coupon offer per docs/api-contract.yaml defaults (2000 redeemable coins, 1000 KRW)
    this.couponOffers = [
      {
        id: "80000000-0000-4000-8000-000000000001",
        title: "버거 골목 1,000원 테스트 쿠폰",
        face_value_krw: 1000,
        price: { asset: "COIN", quantity: 2000 },
        price_version: 1,
        available_now: 0,
        expires_at: null,
      },
    ];
  }

  async getWallet(): Promise<Wallet> {
    const coinBalances = Array.from(this.balances.values()).filter(
      (b) => b.kind === "coin"
    );
    return this.clone({
      balances: coinBalances,
      cursor: String(this.cursorSeq),
    });
  }

  async listWalletEntries(
    _cursor?: string,
    limit = 30
  ): Promise<LedgerEntryPage> {
    return this.clone({
      items: this.ledger.slice(0, limit),
      next_cursor: null,
    });
  }

  async createEvidenceUpload(
    body: EvidenceUploadRequest,
    opts?: WriteOptions
  ): Promise<EvidenceUploadResponse> {
    return this.withIdempotency("createEvidenceUpload", body, opts, () => {
      const ref = `ev_${createIdempotencyKey()}`;
      return {
        evidence_ref: ref,
        upload_url: `https://mock.local/upload/${ref}`,
        expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      };
    });
  }

  async createClaim(body: CreateClaim, opts?: WriteOptions): Promise<Claim> {
    return this.withIdempotency("createClaim", body, opts, () => {
      const journalId = createIdempotencyKey();
      const coin = this.getOrCreateBalance("COIN", "coin");
      const qty = body.action === "meal.burger" ? 120 : 80;
      coin.total += qty;
      coin.redeemable += qty;

      this.addLedger({
        journal_id: journalId,
        kind: "reward",
        asset: "COIN",
        quantity: qty,
        direction: "in",
        redeemable_part: qty,
      });

      const claim: Claim = {
        id: createIdempotencyKey(),
        status: "approved",
        action: body.action,
        accepted_at: new Date().toISOString(),
        awarded: [{ asset: "COIN", quantity: qty }],
        effect_ids: [],
        zero_reason: null,
        rules_version: 1,
      };
      this.claims.unshift(claim);
      return claim;
    });
  }

  async listClaims(_cursor?: string, limit = 30): Promise<ClaimPage> {
    return this.clone({
      items: this.claims.slice(0, limit),
      next_cursor: null,
    });
  }

  async getClaim(claimId: string): Promise<Claim> {
    const found = this.claims.find((c) => c.id === claimId);
    if (!found) {
      throw new ApiClientError(404, {
        code: "not_found",
        message: "해당 영수증/행동 클레임을 찾을 수 없습니다.",
      });
    }
    return this.clone(found);
  }

  async createOrder(body: CreateOrder, opts?: WriteOptions): Promise<Order> {
    return this.withIdempotency("createOrder", body, opts, () => {
      if (body.reward.quantity <= 0 || body.target.quantity <= 0) {
        throw new ApiClientError(422, {
          code: "invalid_quantity",
          message: "수량과 보상은 1 이상이어야 합니다.",
        });
      }

      const coin = this.getOrCreateBalance(body.reward.asset, "coin");
      if (coin.total < body.reward.quantity) {
        throw new ApiClientError(422, {
          code: "insufficient_balance",
          message: `에스크로 예치 코인이 부족합니다. (보유: ${coin.total}, 필요: ${body.reward.quantity})`,
        });
      }

      const journalId = createIdempotencyKey();
      coin.total -= body.reward.quantity;
      // Preserve invariant redeemable <= total
      if (coin.redeemable > coin.total) {
        coin.redeemable = coin.total;
      }
      coin.escrowed += body.reward.quantity;

      this.addLedger({
        journal_id: journalId,
        kind: "escrow",
        asset: body.reward.asset,
        quantity: body.reward.quantity,
        direction: "out",
      });

      const order: Order = {
        id: createIdempotencyKey(),
        status: "opened",
        requester_character_id: this.currentCharacterId,
        worker_character_id: null,
        space_id: body.space_id,
        action_key: body.action_key,
        target: body.target,
        reward: body.reward,
        escrowed: body.reward.quantity,
        fee_bps: ORDER_FEE_BPS,
        expires_at: body.expires_at,
        note: body.note,
      };
      this.orders.set(order.id, order);
      return order;
    });
  }

  async listOrders(params?: ListOrdersParams): Promise<OrderPage> {
    let items = Array.from(this.orders.values());
    if (params?.status) {
      items = items.filter((o) => o.status === params.status);
    }
    if (params?.mine) {
      items = items.filter(
        (o) =>
          o.requester_character_id === this.currentCharacterId ||
          o.worker_character_id === this.currentCharacterId
      );
    }
    items = items.reverse();
    if (params?.limit) {
      items = items.slice(0, params.limit);
    }
    return this.clone({ items, next_cursor: null });
  }

  async getOrder(orderId: string): Promise<Order> {
    const order = this.orders.get(orderId);
    if (!order) {
      throw new ApiClientError(404, {
        code: "not_found",
        message: "의뢰를 찾을 수 없습니다.",
      });
    }
    return this.clone(order);
  }

  async acceptOrder(orderId: string, opts?: WriteOptions): Promise<Order> {
    return this.withIdempotency("acceptOrder", { orderId }, opts, () => {
      const order = this.orders.get(orderId);
      if (!order) {
        throw new ApiClientError(404, {
          code: "not_found",
          message: "의뢰를 찾을 수 없습니다.",
        });
      }
      if (order.status !== "opened") {
        throw new ApiClientError(409, {
          code: "order_already_accepted",
          message: "이미 수락되었거나 종료된 의뢰입니다.",
        });
      }
      order.status = "accepted";
      order.worker_character_id = this.currentCharacterId;
      return order;
    });
  }

  async deliverOrder(
    orderId: string,
    body: DeliverOrderRequest,
    opts?: WriteOptions
  ): Promise<Delivery> {
    return this.withIdempotency(
      "deliverOrder",
      { orderId, ...body },
      opts,
      () => {
        const order = this.orders.get(orderId);
        if (!order) {
          throw new ApiClientError(404, {
            code: "not_found",
            message: "의뢰를 찾을 수 없습니다.",
          });
        }
        if (order.status !== "accepted") {
          throw new ApiClientError(409, {
            code: "order_not_accepted",
            message: "수락된 상태의 의뢰만 납품할 수 있습니다.",
          });
        }
        if (order.worker_character_id !== this.currentCharacterId) {
          throw new ApiClientError(403, {
            code: "not_permitted",
            message: "본인이 수락한 의뢰만 납품할 수 있습니다.",
          });
        }

        const run = this.actionRuns.get(body.action_run_id);
        if (!run || run.status !== "completed") {
          throw new ApiClientError(422, {
            code: "invalid_action_run",
            message: "유효한 제작 실행 기록(action_run_id)이 필요합니다.",
          });
        }
        if (this.usedActionRunIds.has(run.id)) {
          throw new ApiClientError(409, {
            code: "action_run_already_used",
            message: "이미 다른 의뢰 납품에 사용된 제작 기록입니다.",
          });
        }
        const producedMatch = run.produced.find(
          (p) =>
            p.asset === order.target.asset &&
            p.quantity >= order.target.quantity
        );
        if (!producedMatch) {
          throw new ApiClientError(422, {
            code: "order_target_mismatch",
            message: `의뢰 대상(${order.target.asset})과 제작 결과물이 일치하지 않습니다.`,
          });
        }

        const journalId = createIdempotencyKey();

        // Transfer delivered item from worker inventory to requester (if requester is not self)
        if (order.requester_character_id !== this.currentCharacterId) {
          this.adjustItem(
            order.target.asset,
            -order.target.quantity,
            journalId
          );
        }

        // Atomic escrow settlement: worker payout + protocol fee
        const feeQty = Math.floor((order.reward.quantity * order.fee_bps) / 10000);
        const payoutQty = order.reward.quantity - feeQty;

        const coin = this.getOrCreateBalance(order.reward.asset, "coin");
        if (order.requester_character_id === this.currentCharacterId) {
          coin.escrowed = Math.max(0, coin.escrowed - order.reward.quantity);
        }
        coin.total += payoutQty;
        // Order payouts from coin escrow settle into spendable balance (redeemable capped at total)
        this.addLedger({
          journal_id: journalId,
          kind: "settlement",
          asset: order.reward.asset,
          quantity: payoutQty,
          direction: "in",
        });

        this.usedActionRunIds.add(run.id);
        order.status = "fulfilled";
        order.escrowed = 0;

        return {
          order,
          settlement: {
            journal_id: journalId,
            worker_payout: { asset: order.reward.asset, quantity: payoutQty },
            fee: { asset: order.reward.asset, quantity: feeQty },
            item_delivered: { ...order.target },
          },
        };
      }
    );
  }

  async cancelOrder(orderId: string, opts?: WriteOptions): Promise<Order> {
    return this.withIdempotency("cancelOrder", { orderId }, opts, () => {
      const order = this.orders.get(orderId);
      if (!order) {
        throw new ApiClientError(404, {
          code: "not_found",
          message: "의뢰를 찾을 수 없습니다.",
        });
      }
      if (order.requester_character_id !== this.currentCharacterId) {
        throw new ApiClientError(403, {
          code: "not_permitted",
          message: "본인이 등록한 의뢰만 취소할 수 있습니다.",
        });
      }
      if (order.status !== "opened") {
        throw new ApiClientError(409, {
          code: "order_already_accepted",
          message: "대기 중(opened) 상태의 의뢰만 취소할 수 있습니다.",
        });
      }

      const journalId = createIdempotencyKey();
      const refund = order.escrowed ?? order.reward.quantity;
      const coin = this.getOrCreateBalance(order.reward.asset, "coin");
      coin.escrowed = Math.max(0, coin.escrowed - refund);
      coin.total += refund;

      this.addLedger({
        journal_id: journalId,
        kind: "reversal",
        asset: order.reward.asset,
        quantity: refund,
        direction: "in",
      });

      order.status = "cancelled";
      order.escrowed = 0;
      return order;
    });
  }

  async listActionDefs(spaceId?: string): Promise<{ items: ActionDef[] }> {
    if (!spaceId) {
      return this.clone({ items: this.actionDefs });
    }
    const space = this.spaces.get(spaceId);
    if (!space) {
      return { items: [] };
    }
    const facilities = new Set(
      space.placements
        .map((p) => p.facility_kind)
        .filter((f): f is string => Boolean(f))
    );
    const filtered = this.actionDefs.filter(
      (def) => !def.requires.facility || facilities.has(def.requires.facility)
    );
    return this.clone({ items: filtered });
  }

  async runAction(body: RunAction, opts?: WriteOptions): Promise<ActionRun> {
    return this.withIdempotency("runAction", body, opts, () => {
      const def = this.actionDefs.find((d) => d.key === body.action_key);
      if (!def) {
        throw new ApiClientError(422, {
          code: "invalid_action",
          message: `정의되지 않은 행동(${body.action_key})입니다.`,
        });
      }

      const space = this.spaces.get(body.space_id);
      if (!space) {
        throw new ApiClientError(404, {
          code: "not_found",
          message: "공간을 찾을 수 없습니다.",
        });
      }

      // Enforce gather.wood 30s cooldown & 300 COIN daily cap (0004_review_limits.sql)
      const nowMs = this.now();
      const kstDay = this.getKstDayKey(nowMs);
      let gatherCoinAward = 0;

      if (body.action_key === "gather.wood") {
        if (space.kind !== "market") {
          throw new ApiClientError(422, {
            code: "invalid_action",
            message: "목재 채집(gather.wood)은 시장·광장(market) 공간에서만 실행할 수 있습니다.",
          });
        }

        const earnedToday = this.gatherWoodCoinsByKstDay.get(kstDay) ?? 0;
        const remainingCap = Math.max(0, GATHER_WOOD_DAILY_CAP_COINS - earnedToday);
        gatherCoinAward = Math.min(GATHER_WOOD_COIN_REWARD, remainingCap);

        if (gatherCoinAward <= 0) {
          throw new ApiClientError(429, {
            code: "rate_limited",
            message: `목재 채집 일일 코인 상한(${GATHER_WOOD_DAILY_CAP_COINS}코인)에 도달했습니다. 내일(KST 자정) 다시 시도해 주세요.`,
            retry_after_seconds: this.secondsUntilNextKstDay(nowMs),
          });
        }

        if (this.lastGatherWoodAtMs !== null) {
          const elapsedMs = nowMs - this.lastGatherWoodAtMs;
          const cooldownMs = GATHER_WOOD_COOLDOWN_SECONDS * 1000;
          if (elapsedMs < cooldownMs) {
            const remainingSec = Math.max(
              1,
              Math.ceil((cooldownMs - elapsedMs) / 1000)
            );
            throw new ApiClientError(429, {
              code: "rate_limited",
              message: `목재 채집 쿨다운 중입니다. ${remainingSec}초 후 다시 시도해 주세요.`,
              retry_after_seconds: remainingSec,
            });
          }
        }
      }

      // Enforce 0006 action_timers: fish.cast (30s), farm.harvest (60s after plant), errand.deliver (15s after pickup)
      if (body.action_key === "fish.cast" && this.lastFishCastAtMs !== null) {
        const elapsedMs = nowMs - this.lastFishCastAtMs;
        const cooldownMs = FISH_CAST_COOLDOWN_SECONDS * 1000;
        if (elapsedMs < cooldownMs) {
          const remainingSec = Math.max(
            1,
            Math.ceil((cooldownMs - elapsedMs) / 1000)
          );
          throw new ApiClientError(429, {
            code: "rate_limited",
            message: `낚시 쿨다운 중입니다. ${remainingSec}초 후 다시 던져 주세요.`,
            retry_after_seconds: remainingSec,
          });
        }
      }

      if (body.action_key === "farm.harvest") {
        if (this.farmPlantTimestamps.length === 0) {
          throw new ApiClientError(422, {
            code: "invalid_inputs",
            message: "수확할 당근 모종이 없습니다. 먼저 씨앗 심기(farm.plant)를 실행해 주세요.",
          });
        }
        const oldestPlant = this.farmPlantTimestamps[0];
        const waitMs = FARM_HARVEST_WAIT_SECONDS * 1000;
        if (nowMs - oldestPlant < waitMs) {
          const remainingSec = Math.max(
            1,
            Math.ceil((waitMs - (nowMs - oldestPlant)) / 1000)
          );
          throw new ApiClientError(429, {
            code: "rate_limited",
            message: `작물이 자라는 중입니다. ${remainingSec}초 후 수확할 수 있습니다.`,
            retry_after_seconds: remainingSec,
          });
        }
      }

      if (body.action_key === "errand.deliver") {
        if (this.errandPickupTimestamps.length === 0) {
          throw new ApiClientError(422, {
            code: "invalid_inputs",
            message: "배달할 꾸러미가 없습니다. 먼저 노점(stall)에서 배달 수령(errand.pickup)을 해 주세요.",
          });
        }
        const oldestPickup = this.errandPickupTimestamps[0];
        const waitMs = ERRAND_DELIVER_WAIT_SECONDS * 1000;
        if (nowMs - oldestPickup < waitMs) {
          const remainingSec = Math.max(
            1,
            Math.ceil((waitMs - (nowMs - oldestPickup)) / 1000)
          );
          throw new ApiClientError(429, {
            code: "rate_limited",
            message: `배달 이동 중입니다. ${remainingSec}초 후 배달 완료할 수 있습니다.`,
            retry_after_seconds: remainingSec,
          });
        }
      }

      const requiredFacility =
        body.action_key === "meal.eat" && body.gathering_id
          ? "table"
          : def.requires.facility;

      if (requiredFacility) {
        const hasFacility = space.placements.some(
          (p) => p.facility_kind === requiredFacility
        );
        if (!hasFacility) {
          throw new ApiClientError(422, {
            code: "invalid_facility",
            message: `이 공간에 필요한 시설(${requiredFacility})이 배치되어 있지 않습니다.`,
          });
        }
      }

      const journalId = createIdempotencyKey();
      const effectiveConsumes =
        body.action_key === "meal.eat" && body.inputs && body.inputs.length > 0
          ? body.inputs
          : def.consumes;

      // Validate consumables before mutating
      for (const req of effectiveConsumes) {
        const bal = this.getOrCreateBalance(req.asset, "item");
        if (bal.total < req.quantity) {
          throw new ApiClientError(422, {
            code: "insufficient_balance",
            message: `재료(${req.asset})가 부족합니다. (보유: ${bal.total}, 필요: ${req.quantity})`,
          });
        }
      }

      for (const req of effectiveConsumes) {
        this.adjustItem(req.asset, -req.quantity, journalId);
      }

      const produced: Quantity[] = [];
      if (body.action_key === "gather.wood") {
        this.adjustItem("ITEM_WOOD", 1, journalId);
        produced.push({ asset: "ITEM_WOOD", quantity: 1 });

        if (gatherCoinAward > 0) {
          const coin = this.getOrCreateBalance("COIN", "coin");
          coin.total += gatherCoinAward;
          this.addLedger({
            journal_id: journalId,
            kind: "reward",
            asset: "COIN",
            quantity: gatherCoinAward,
            direction: "in",
          });
          produced.push({ asset: "COIN", quantity: gatherCoinAward });
          this.gatherWoodCoinsByKstDay.set(
            kstDay,
            (this.gatherWoodCoinsByKstDay.get(kstDay) ?? 0) + gatherCoinAward
          );
        }
        this.lastGatherWoodAtMs = nowMs;
      } else {
        if (body.action_key === "farm.plant") {
          this.farmPlantTimestamps.push(nowMs);
        } else if (body.action_key === "farm.harvest") {
          this.farmPlantTimestamps.shift();
        } else if (body.action_key === "fish.cast") {
          this.lastFishCastAtMs = nowMs;
        } else if (body.action_key === "errand.pickup") {
          this.errandPickupTimestamps.push(nowMs);
        } else if (body.action_key === "errand.deliver") {
          this.errandPickupTimestamps.shift();
        }

        for (const prod of def.produces) {
          if (prod.asset === "COIN") {
            const coin = this.getOrCreateBalance("COIN", "coin");
            coin.total += prod.quantity;
            this.addLedger({
              journal_id: journalId,
              kind: "reward",
              asset: "COIN",
              quantity: prod.quantity,
              direction: "in",
            });
          } else {
            this.adjustItem(prod.asset, prod.quantity, journalId);
          }
          produced.push({ ...prod });
        }
      }

      const effectsUsed: string[] = [];
      const effectsCreated: Effect[] = [];
      let xpMultiplier = 1;
      const baseXp = def.base_xp ?? 0;

      // Consume 1 use from the front-most active xp_boost effect on XP-granting actions
      if (baseXp > 0 && this.effects.length > 0) {
        const active = this.effects[0];
        xpMultiplier = active.multiplier;
        active.remaining_uses -= 1;
        effectsUsed.push(active.id);
        if (active.remaining_uses <= 0) {
          this.effects.shift();
          this.effects.forEach((ef, idx) => {
            ef.queued_position = idx;
          });
        }
      }

      // Eating a meal grants an xp_boost growth effect per 0003 & 0006 food_rules
      if (def.grants_effect) {
        const eatenAsset = effectiveConsumes[0]?.asset ?? "ITEM_MEAL_BURGER";
        const foodRuleMap: Record<string, { multiplier: number; uses: number }> = {
          ITEM_MEAL_BURGER: { multiplier: 2, uses: 3 },
          ITEM_BREAD: { multiplier: 2, uses: 1 },
          ITEM_FISH_STEW: { multiplier: 2, uses: 2 },
        };
        const rule = foodRuleMap[eatenAsset];
        if (rule) {
          const newEffect: Effect = {
            id: createIdempotencyKey(),
            kind: "xp_boost",
            multiplier: rule.multiplier,
            remaining_uses: rule.uses,
            source_asset: eatenAsset,
            queued_position: this.effects.length,
          };
          this.effects.push(newEffect);
          effectsCreated.push(newEffect);
        }
      }

      const skillByAction: Record<string, string> = {
        "gather.wood": "foraging",
        "craft.table": "woodwork",
        "cook.meal": "cooking",
        "farm.plant": "farming",
        "farm.harvest": "farming",
        "fish.cast": "fishing",
        "bake.bread": "baking",
        "cook.fish_stew": "cooking",
        "woodwork.chair": "woodwork",
        "woodwork.bed": "woodwork",
        "woodwork.bookshelf": "woodwork",
        "woodwork.sofa": "woodwork",
        "errand.pickup": "delivery",
        "errand.deliver": "delivery",
        "market.sell_produce": "trading",
      };
      const xpEntries =
        baseXp > 0 && skillByAction[body.action_key]
          ? [
              {
                skill: skillByAction[body.action_key],
                amount: Math.round(baseXp * xpMultiplier),
                multiplier: xpMultiplier,
              },
            ]
          : [];

      for (const x of xpEntries) {
        this.recordSkillXp(x.skill, x.amount);
      }
      this.advanceQuestsForEvent(body.action_key);

      const run: ActionRun = {
        id: createIdempotencyKey(),
        status: "completed",
        action_key: body.action_key,
        consumed: this.clone(effectiveConsumes),
        produced,
        xp: xpEntries,
        effects_created: effectsCreated,
        effects_used: effectsUsed,
        journal_id: journalId,
      };
      this.actionRuns.set(run.id, run);
      return run;
    });
  }

  async getInventory(): Promise<{ items: Quantity[] }> {
    const items: Quantity[] = [];
    for (const bal of this.balances.values()) {
      if (bal.kind === "item" && bal.total > 0) {
        items.push({ asset: bal.asset, quantity: bal.total });
      }
    }
    return this.clone({ items });
  }

  async listEffects(): Promise<{ items: Effect[] }> {
    return this.clone({ items: this.effects });
  }

  async getSpace(spaceId: string): Promise<Space> {
    const space = this.spaces.get(spaceId);
    if (!space) {
      throw new ApiClientError(404, {
        code: "not_found",
        message: "공간을 찾을 수 없습니다.",
      });
    }
    return this.clone(space);
  }

  async placeItem(
    spaceId: string,
    body: PlaceItemRequest,
    opts?: WriteOptions
  ): Promise<Placement> {
    return this.withIdempotency(
      "placeItem",
      { spaceId, ...body },
      opts,
      () => {
        const space = this.spaces.get(spaceId);
        if (!space) {
          throw new ApiClientError(404, {
            code: "not_found",
            message: "공간을 찾을 수 없습니다.",
          });
        }
        if (!space.permissions.includes("place")) {
          throw new ApiClientError(403, {
            code: "not_permitted",
            message: "이 공간에 가구를 배치할 권한이 없습니다.",
          });
        }
        const newFp = getFacilityFootprint(body.asset);
        const rot = body.tile.rotation ?? 0;
        const newW = rot === 90 || rot === 270 ? newFp.h : newFp.w;
        const newH = rot === 90 || rot === 270 ? newFp.w : newFp.h;

        const occupied = space.placements.some((p) => {
          const fp = getFacilityFootprint(p.asset);
          const pRot = p.tile.rotation ?? 0;
          const pW = pRot === 90 || pRot === 270 ? fp.h : fp.w;
          const pH = pRot === 90 || pRot === 270 ? fp.w : fp.h;
          return (
            p.tile.x < body.tile.x + newW &&
            p.tile.y < body.tile.y + newH &&
            body.tile.x < p.tile.x + pW &&
            body.tile.y < p.tile.y + pH
          );
        });
        if (occupied) {
          throw new ApiClientError(409, {
            code: "tile_occupied",
            message: `타일 (${body.tile.x}, ${body.tile.y}) 영역(${newW}×${newH})에 이미 가구가 배치되어 있습니다.`,
          });
        }

        const journalId = createIdempotencyKey();
        this.adjustItem(body.asset, -1, journalId);

        const facilityByAsset: Record<string, string> = {
          ITEM_TABLE: "table",
          ITEM_BED: "decor",
          ITEM_SOFA: "decor",
          ITEM_BOOKSHELF: "decor",
          ITEM_RUG: "decor",
          ITEM_CHAIR: "decor",
          ITEM_BENCH: "workbench",
          ITEM_STOVE: "stove",
          ITEM_OVEN: "oven",
        };
        const placement: Placement = {
          id: createIdempotencyKey(),
          asset: body.asset,
          facility_kind: facilityByAsset[body.asset] ?? null,
          tile: { ...body.tile, rotation: rot },
          owner_character_id: this.currentCharacterId,
        };
        space.placements.push(placement);
        return placement;
      }
    );
  }

  async createGathering(
    body: CreateGatheringRequest,
    opts?: WriteOptions
  ): Promise<Gathering> {
    return this.withIdempotency("createGathering", body, opts, () => {
      const space = this.spaces.get(body.space_id);
      if (!space) {
        throw new ApiClientError(404, {
          code: "not_found",
          message: "모임을 열 공간을 찾을 수 없습니다.",
        });
      }
      if (!space.permissions.includes("host")) {
        throw new ApiClientError(403, {
          code: "not_permitted",
          message: "이 공간에서 모임을 주최할 권한이 없습니다.",
        });
      }
      const hasTable = space.placements.some(
        (p) => p.facility_kind === "table"
      );
      if (!hasTable) {
        throw new ApiClientError(409, {
          code: "missing_facility",
          message: "함께 식사 모임을 열려면 먼저 식탁을 배치해야 합니다.",
        });
      }

      const gathering: Gathering = {
        id: createIdempotencyKey(),
        space_id: body.space_id,
        host_character_id: this.currentCharacterId,
        title: body.title.trim() || "해든 마을 함께 식사",
        starts_at: body.starts_at,
        capacity: Math.max(2, Math.min(12, body.capacity)),
        participants: [
          { character_id: this.currentCharacterId, state: "joined" },
          ...(body.invitee_character_ids ?? []).map((id) => ({
            character_id: id,
            state: "invited" as const,
          })),
        ],
      };
      this.gatherings.set(gathering.id, gathering);
      return gathering;
    });
  }

  async joinGathering(
    gatheringId: string,
    opts?: WriteOptions
  ): Promise<Gathering> {
    return this.withIdempotency("joinGathering", { gatheringId }, opts, () => {
      const gathering = this.gatherings.get(gatheringId);
      if (!gathering) {
        throw new ApiClientError(404, {
          code: "not_found",
          message: "모임을 찾을 수 없습니다.",
        });
      }

      const existing = gathering.participants.find(
        (p) => p.character_id === this.currentCharacterId
      );
      if (existing?.state === "joined") {
        throw new ApiClientError(409, {
          code: "already_joined",
          message: "이미 참여 중인 식사 모임입니다.",
        });
      }

      const joinedCount = gathering.participants.filter(
        (p) => p.state === "joined"
      ).length;
      if (joinedCount >= gathering.capacity) {
        throw new ApiClientError(409, {
          code: "gathering_full",
          message: "모임 정원이 가득 찼습니다.",
        });
      }

      if (existing) {
        existing.state = "joined";
      } else {
        gathering.participants.push({
          character_id: this.currentCharacterId,
          state: "joined",
        });
      }

      return gathering;
    });
  }

  async listCouponOffers(): Promise<{ items: CouponOffer[] }> {
    const coin = this.getOrCreateBalance("COIN", "coin");
    const offers = this.couponOffers.map((offer) => ({
      ...offer,
      available_now: Math.floor(coin.redeemable / offer.price.quantity),
    }));
    return this.clone({ items: offers });
  }

  async createRedemption(
    body: { offer_id: string; price_version: number },
    opts?: WriteOptions
  ): Promise<Redemption> {
    return this.withIdempotency("createRedemption", body, opts, () => {
      const offer = this.couponOffers.find((o) => o.id === body.offer_id);
      if (!offer) {
        throw new ApiClientError(404, {
          code: "not_found",
          message: "쿠폰 상품을 찾을 수 없습니다.",
        });
      }
      if (offer.price_version !== body.price_version) {
        throw new ApiClientError(409, {
          code: "price_version_conflict",
          message: "쿠폰 가격 버전이 변경되었습니다.",
        });
      }
      const coin = this.getOrCreateBalance("COIN", "coin");
      if (coin.redeemable < offer.price.quantity) {
        throw new ApiClientError(422, {
          code: "insufficient_balance",
          message: "쿠폰 교환 가능 코인이 부족합니다.",
        });
      }

      const journalId = createIdempotencyKey();
      coin.total -= offer.price.quantity;
      coin.redeemable -= offer.price.quantity;
      this.addLedger({
        journal_id: journalId,
        kind: "exchange",
        asset: "COIN",
        quantity: offer.price.quantity,
        direction: "out",
        redeemable_part: offer.price.quantity,
      });

      const redemption: Redemption = {
        id: createIdempotencyKey(),
        offer_id: offer.id,
        status: "issued",
        code: `RLW-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      };
      this.redemptions.set(redemption.id, redemption);
      return redemption;
    });
  }

  async getRedemption(redemptionId: string): Promise<Redemption> {
    const found = this.redemptions.get(redemptionId);
    if (!found) {
      throw new ApiClientError(404, {
        code: "not_found",
        message: "쿠폰 교환 내역을 찾을 수 없습니다.",
      });
    }
    return this.clone(found);
  }

  async createSimulatedClaim(
    body: CreateSimulatedClaimRequest,
    opts?: WriteOptions
  ): Promise<Claim> {
    return this.withIdempotency("createSimulatedClaim", body, opts, () => {
      const purchasedMs = Date.parse(body.purchased_at);
      if (Number.isNaN(purchasedMs) || purchasedMs > Date.now() + 60_000) {
        throw new ApiClientError(422, {
          code: "invalid_evidence_time",
          message: "구매 시각이 유효하지 않거나 미래 시각입니다.",
        });
      }

      const txKey = `${body.merchant_id}:${body.transaction_id}`;
      if (this.usedTransactions.has(txKey)) {
        throw new ApiClientError(409, {
          code: "evidence_already_used",
          message: "이미 보상이 지급된 영수증 거래번호(transaction_id)입니다.",
        });
      }
      this.usedTransactions.add(txKey);

      const journalId = createIdempotencyKey();
      // Per docs/api-contract.yaml: SIM_COIN is non-redeemable; meal.burger = 120
      const simCoin = this.getOrCreateBalance("SIM_COIN", "coin");
      simCoin.total += 120;
      this.addLedger({
        journal_id: journalId,
        kind: "reward",
        asset: "SIM_COIN",
        quantity: 120,
        direction: "in",
        redeemable_part: 0,
      });

      this.adjustItem("ITEM_MEAL_BURGER", 1, journalId);

      const claim: Claim = {
        id: createIdempotencyKey(),
        status: "approved",
        action: "meal.burger",
        accepted_at: new Date().toISOString(),
        awarded: [
          { asset: "SIM_COIN", quantity: 120 },
          { asset: "ITEM_MEAL_BURGER", quantity: 1 },
        ],
        effect_ids: [],
        zero_reason: null,
        rules_version: 1,
      };
      this.claims.unshift(claim);
      return claim;
    });
  }

  private seedQuests(): void {
    this.quests = [
      {
        id: "quest-daily-forage",
        kind: "daily",
        title: "솔숲 원목 채집하기",
        description: "솔숲 채집길이나 마을 참나무에서 목재를 1회 채집하세요.",
        progress: 0,
        target: 1,
        status: "in_progress",
        reward_coins: 60,
        reward_xp: { skill: "foraging", amount: 15 },
        matchKeys: ["gather.wood"],
      },
      {
        id: "quest-daily-farm",
        kind: "daily",
        title: "해든 텃밭 당근 심기",
        description: "텃밭에서 당근 씨앗을 1회 심어보세요.",
        progress: 0,
        target: 1,
        status: "in_progress",
        reward_coins: 50,
        reward_xp: { skill: "farming", amount: 15 },
        matchKeys: ["farm.plant"],
      },
      {
        id: "quest-daily-fish",
        kind: "daily",
        title: "강변·해변 낚시 도전",
        description: "강변 낚시터 또는 해변 산책로 부두에서 낚시를 1회 실행하세요.",
        progress: 0,
        target: 1,
        status: "in_progress",
        reward_coins: 50,
        reward_xp: { skill: "fishing", amount: 15 },
        matchKeys: ["fish.cast"],
      },
      {
        id: "quest-chain-woodwork",
        kind: "chain",
        title: "해든 목공방 가구 제작",
        description: "목공방에서 원목 식탁 또는 꾸미기 가구를 1개 제작하세요.",
        progress: 0,
        target: 1,
        status: "in_progress",
        reward_coins: 100,
        reward_xp: { skill: "woodwork", amount: 20 },
        matchKeys: [
          "craft.table",
          "woodwork.chair",
          "woodwork.bed",
          "woodwork.bookshelf",
          "woodwork.sofa",
        ],
      },
      {
        id: "quest-chain-delivery",
        kind: "chain",
        title: "동네 자전거 배달 완료",
        description: "노점상에서 꾸러미를 수령해 이웃집이나 마이홈에 배달하세요.",
        progress: 0,
        target: 1,
        status: "in_progress",
        reward_coins: 80,
        matchKeys: ["errand.deliver"],
      },
      {
        id: "quest-ach-pet-bond",
        kind: "achievement",
        title: "반려견과 단짝 되기",
        description: "마을 강아지를 입양하고 밥 주기·쓰다듬기·산책을 3회 함께하세요.",
        progress: 0,
        target: 3,
        status: "in_progress",
        reward_coins: 120,
        matchKeys: ["pet.interact"],
      },
    ];
  }

  private recordSkillXp(skill: string, amount: number): void {
    const mapped: CoreSkillKey | null =
      skill === "foraging"
        ? "foraging"
        : skill === "farming"
          ? "farming"
          : skill === "fishing"
            ? "fishing"
            : skill === "cooking" || skill === "baking"
              ? "cooking"
              : skill === "woodwork"
                ? "woodwork"
                : null;
    if (mapped && amount > 0) {
      this.skillXp[mapped] += amount;
    }
  }

  private advanceQuestsForEvent(eventKey: string): void {
    for (const q of this.quests) {
      if (q.status !== "in_progress") continue;
      if (q.matchKeys.includes(eventKey)) {
        q.progress = Math.min(q.target, q.progress + 1);
        if (q.progress >= q.target) {
          q.status = "completed";
        }
      }
    }
  }

  async listQuests(): Promise<{ items: Quest[] }> {
    const items: Quest[] = this.quests.map((entry) => ({
      id: entry.id,
      kind: entry.kind,
      title: entry.title,
      description: entry.description,
      progress: entry.progress,
      target: entry.target,
      status: entry.status,
      reward_coins: entry.reward_coins,
      reward_xp: entry.reward_xp ? { ...entry.reward_xp } : undefined,
    }));
    return this.clone({ items });
  }

  async claimQuest(
    questId: string,
    opts?: WriteOptions
  ): Promise<QuestClaimResult> {
    return this.withIdempotency("claimQuest", { questId }, opts, () => {
      const q = this.quests.find((item) => item.id === questId);
      if (!q) {
        throw new ApiClientError(404, {
          code: "not_found",
          message: "퀘스트를 찾을 수 없습니다.",
        });
      }
      if (q.status === "claimed") {
        throw new ApiClientError(409, {
          code: "quest_already_claimed",
          message: "이미 보상을 수령한 퀘스트입니다.",
        });
      }
      if (q.status !== "completed") {
        throw new ApiClientError(422, {
          code: "quest_not_completed",
          message: "아직 퀘스트 목표를 달성하지 못했습니다.",
        });
      }

      q.status = "claimed";
      const journalId = createIdempotencyKey();
      const coin = this.getOrCreateBalance("COIN", "coin");
      coin.total += q.reward_coins;
      coin.redeemable += q.reward_coins;
      this.addLedger({
        journal_id: journalId,
        kind: "reward",
        asset: "COIN",
        quantity: q.reward_coins,
        direction: "in",
        redeemable_part: q.reward_coins,
      });

      if (q.reward_xp) {
        this.recordSkillXp(q.reward_xp.skill, q.reward_xp.amount);
      }

      const questDto: Quest = {
        id: q.id,
        kind: q.kind,
        title: q.title,
        description: q.description,
        progress: q.progress,
        target: q.target,
        status: q.status,
        reward_coins: q.reward_coins,
        reward_xp: q.reward_xp ? { ...q.reward_xp } : undefined,
      };
      return {
        quest: questDto,
        reward_coins: q.reward_coins,
        reward_xp: q.reward_xp ? { ...q.reward_xp } : undefined,
      };
    });
  }

  async listSkills(): Promise<{ items: SkillProgress[] }> {
    const items = CORE_SKILL_META.map((m) =>
      computeSkillProgress(m.skill, this.skillXp[m.skill])
    );
    return this.clone({ items });
  }

  async getPet(): Promise<PetState> {
    return this.clone(this.pet);
  }

  async adoptPet(name: string, opts?: WriteOptions): Promise<PetState> {
    return this.withIdempotency("adoptPet", { name }, opts, () => {
      this.pet = {
        adopted: true,
        name: name.trim() || "해든이",
        affinity: Math.max(20, this.pet.affinity),
        hearts: Math.max(1, Math.min(5, Math.floor(Math.max(20, this.pet.affinity) / 20))),
        mood: "꼬리를 흔들며 당신을 졸졸 따라다닙니다!",
        interactions_today: this.pet.interactions_today,
      };
      return this.pet;
    });
  }

  async interactPet(
    kind: PetInteractionKind,
    opts?: WriteOptions
  ): Promise<PetInteractionResult> {
    return this.withIdempotency("interactPet", { kind }, opts, () => {
      if (!this.pet.adopted) {
        throw new ApiClientError(422, {
          code: "pet_not_adopted",
          message: "먼저 마을 강아지를 입양해 주세요.",
        });
      }

      const delta = kind === "feed" ? 20 : 15;
      const nextAff = Math.min(100, this.pet.affinity + delta);
      const mood =
        kind === "feed"
          ? "맛있게 간식을 먹고 행복해합니다!"
          : kind === "pet"
            ? "기분 좋게 배를 보이며 애교를 부립니다!"
            : "신나게 마을을 함께 산책했습니다!";

      this.pet = {
        ...this.pet,
        affinity: nextAff,
        hearts: Math.min(5, Math.floor(nextAff / 20)),
        mood,
        interactions_today: this.pet.interactions_today + 1,
      };
      this.advanceQuestsForEvent("pet.interact");

      return {
        pet: this.clone(this.pet),
        affinity_delta: delta,
        message: `${this.pet.name}: ${mood} (친밀도 +${delta})`,
      };
    });
  }

  async getHomeExpansion(): Promise<HomeExpansionState> {
    const spec = HOME_TIER_SPECS[this.homeTier];
    return this.clone({
      tier: spec.tier,
      width: spec.width,
      height: spec.height,
      max_slots: spec.max_slots,
    });
  }

  async upgradeHome(
    targetTier: 2 | 3,
    opts?: WriteOptions
  ): Promise<HomeExpansionState> {
    return this.withIdempotency("upgradeHome", { targetTier }, opts, () => {
      if (targetTier <= this.homeTier) {
        throw new ApiClientError(409, {
          code: "already_upgraded",
          message: "이미 해당 단계 이상으로 마이홈이 확장되어 있습니다.",
        });
      }
      if (targetTier !== this.homeTier + 1) {
        throw new ApiClientError(422, {
          code: "invalid_tier_step",
          message: "마이홈은 1단계씩 순서대로 확장할 수 있습니다.",
        });
      }

      const spec = HOME_TIER_SPECS[targetTier];
      const coin = this.getOrCreateBalance("COIN", "coin");
      const wood = this.getOrCreateBalance("ITEM_WOOD", "item");

      if (coin.total < spec.costCoins) {
        throw new ApiClientError(422, {
          code: "insufficient_balance",
          message: `코인이 부족합니다. (${spec.costCoins} COIN 필요)`,
        });
      }
      if (wood.total < spec.costWood) {
        throw new ApiClientError(422, {
          code: "insufficient_balance",
          message: `원목 목재가 부족합니다. (${spec.costWood}개 필요)`,
        });
      }

      const journalId = createIdempotencyKey();
      coin.total -= spec.costCoins;
      if (coin.redeemable > coin.total) {
        coin.redeemable = coin.total;
      }
      this.addLedger({
        journal_id: journalId,
        kind: "consumption",
        asset: "COIN",
        quantity: spec.costCoins,
        direction: "out",
      });
      this.adjustItem("ITEM_WOOD", -spec.costWood, journalId);

      this.homeTier = targetTier;
      return {
        tier: spec.tier,
        width: spec.width,
        height: spec.height,
        max_slots: spec.max_slots,
      };
    });
  }
}
