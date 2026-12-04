import {
  BAKERY_SPACE_ID,
  BEACH_SHELL_COOLDOWN_SECONDS,
  BEACH_WALK_SPACE_ID,
  BURGER_ALLEY_SPACE_ID,
  BURGER_SHOP_SPACE_ID,
  CAFE_SPACE_ID,
  DEMO_CHARACTER_ID,
  DEMO_USER_ID,
  ERRAND_DELIVER_WAIT_SECONDS,
  FARM_HARVEST_WAIT_SECONDS,
  FARM_SPACE_ID,
  FISH_CAST_COOLDOWN_SECONDS,
  FISHING_PIER_SPACE_ID,
  FOREST_FORAGE_COOLDOWN_SECONDS,
  FOREST_HARDWOOD_COOLDOWN_SECONDS,
  FOREST_TRAIL_SPACE_ID,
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
  PET_CARE_COOLDOWN_SECONDS,
  PLAZA_STAGE_SPACE_ID,
  SKILL_XP_PER_LEVEL,
  WORKSHOP_INTERIOR_SPACE_ID,
} from "./constants";
import { createIdempotencyKey } from "./idempotency";
import {
  ApiClientError,
  type ActionDef,
  type ActionRun,
  type AdoptPetRequest,
  type Balance,
  type CarePetRequest,
  type Claim,
  type ClaimPage,
  type CodexCategory,
  type CodexEntry,
  type CodexMilestone,
  type CodexPage,
  type CouponOffer,
  type CreateClaim,
  type CreateGatheringRequest,
  type CreateListingRequest,
  type CreateOrder,
  type CreateSimulatedClaimRequest,
  type DeliverOrderRequest,
  type Delivery,
  type Effect,
  type EvidenceUploadRequest,
  type EvidenceUploadResponse,
  type FestivalProgress,
  type Gathering,
  type GrowthHome,
  type GuestbookEntry,
  type HomeDirectoryEntry,
  type LedgerEntry,
  type LedgerEntryPage,
  type ListingPurchaseResult,
  type ListingStatus,
  type ListOrdersParams,
  type MarketListing,
  type Order,
  type OrderPage,
  type Pet,
  type PetSpecies,
  type Placement,
  type PlaceItemRequest,
  type Quantity,
  type Quest,
  type QuestPage,
  type QuestStatus,
  type ReallifeApiClient,
  type Redemption,
  type RunAction,
  type SkillSummary,
  type Space,
  type Wallet,
  type WriteOptions,
} from "./types";

const ORDER_FEE_BPS = 2000; // 20% default per docs/api-contract.yaml
const FLEA_MARKET_FEE_BPS = 1000; // 10% flea market listing fee

interface IdempotencyRecord {
  fingerprint: string;
  response?: unknown;
  error?: { status: number; code: string; message: string; retryAfterSeconds?: number };
}

interface InternalQuestDef {
  id: string;
  key: string;
  title: string;
  story_step?: number;
  target: number;
  reward: {
    coins: number;
    xp: number;
    item?: string;
    recipe?: string;
  };
}

interface InternalPetRecord {
  id: string;
  species: PetSpecies;
  affinity: number;
  lastCareAtMs: number | null;
}

export interface MockAdapterOptions {
  /** Custom clock (epoch ms) for deterministic cooldown & daily-cap tests. */
  now?: () => number;
}

/**
 * In-memory mock adapter implementing the exact /v1 ReallifeApiClient contract
 * from docs/api-contract.yaml and synchronized 1:1 with backend 0003..0008 SQL.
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

  /** 0007_world_quests_growth.sql state */
  private questDefs: InternalQuestDef[] = [];
  private claimedQuests = new Set<string>(); // `${questId}:${period}`
  private skillXp = new Map<string, number>();
  private unlockedSkills = new Set<string>();
  private petRecord: InternalPetRecord | null = null;
  private homeTier: 1 | 2 | 3 = 1;
  private festivalContributions = 4; // seeded town activity
  private festivalMine = 0;
  private actionCooldowns = new Map<string, number>(); // actionKey -> lastRunMs
  private actionRunHistory: Array<{ key: string; atMs: number }> = [];

  /** PR #15 (0008 planned): Flea Market listings & Neighbor Home Directory / Guestbook */
  private listings = new Map<string, MarketListing>();
  private guestbookBySpace = new Map<string, GuestbookEntry[]>();
  private neighborHomesMeta: Array<{
    space_id: string;
    owner_character_id: string;
    owner_name: string;
    title: string;
    tier: number;
    width: number;
    height: number;
  }> = [];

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
    this.seedFleaMarketAndHomes();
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
    if (delta > 0) {
      this.recordCodexDiscovery(asset, delta);
    }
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
    this.balances.set("ITEM_MEAL", {
      asset: "ITEM_MEAL",
      kind: "item",
      total: 2,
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
      // 0007_world_quests_growth.sql action_defs
      {
        id: "00000000-0000-4000-8000-000000000311",
        key: "forest.forage",
        version: 1,
        requires: { skill: null, facility: "trail" },
        consumes: [],
        produces: [{ asset: "ITEM_MUSHROOM", quantity: 1 }],
        base_xp: 5,
        grants_effect: false,
        duration_seconds: FOREST_FORAGE_COOLDOWN_SECONDS,
      },
      {
        id: "00000000-0000-4000-8000-000000000312",
        key: "forest.hardwood",
        version: 1,
        requires: { skill: "mastery.foraging", facility: "trail" },
        consumes: [],
        produces: [{ asset: "ITEM_HARDWOOD", quantity: 1 }],
        base_xp: 8,
        grants_effect: false,
        duration_seconds: FOREST_HARDWOOD_COOLDOWN_SECONDS,
      },
      {
        id: "00000000-0000-4000-8000-000000000313",
        key: "beach.gather_shell",
        version: 1,
        requires: { skill: null, facility: "beach_stand" },
        consumes: [],
        produces: [{ asset: "ITEM_SHELL", quantity: 1 }],
        base_xp: 5,
        grants_effect: false,
        duration_seconds: BEACH_SHELL_COOLDOWN_SECONDS,
      },
      {
        id: "00000000-0000-4000-8000-000000000314",
        key: "beach.sell_shell",
        version: 1,
        requires: { skill: null, facility: "beach_stand" },
        consumes: [{ asset: "ITEM_SHELL", quantity: 1 }],
        produces: [{ asset: "COIN", quantity: 15 }],
        base_xp: 4,
        grants_effect: false,
        duration_seconds: 0,
      },
      {
        id: "00000000-0000-4000-8000-000000000315",
        key: "festival.contribute",
        version: 1,
        requires: { skill: null, facility: "stage" },
        consumes: [{ asset: "ITEM_MUSHROOM", quantity: 1 }],
        produces: [],
        base_xp: 5,
        grants_effect: false,
        duration_seconds: 0,
      },
      {
        id: "00000000-0000-4000-8000-000000000316",
        key: "farm.sort_seeds",
        version: 1,
        requires: { skill: "mastery.farming", facility: "farm_plot" },
        consumes: [{ asset: "ITEM_CARROT", quantity: 1 }],
        produces: [{ asset: "ITEM_SEED_CARROT", quantity: 3 }],
        base_xp: 5,
        grants_effect: false,
        duration_seconds: 0,
      },
      {
        id: "00000000-0000-4000-8000-000000000317",
        key: "cook.mushroom_soup",
        version: 1,
        requires: { skill: "mastery.cooking", facility: "stove" },
        consumes: [{ asset: "ITEM_MUSHROOM", quantity: 2 }],
        produces: [{ asset: "ITEM_MUSHROOM_SOUP", quantity: 1 }],
        base_xp: 8,
        grants_effect: false,
        duration_seconds: 0,
      },
      {
        id: "00000000-0000-4000-8000-000000000318",
        key: "woodwork.carved_sofa",
        version: 1,
        requires: { skill: "mastery.woodwork", facility: "workbench" },
        consumes: [{ asset: "ITEM_HARDWOOD", quantity: 1 }],
        produces: [{ asset: "ITEM_SOFA", quantity: 1 }],
        base_xp: 10,
        grants_effect: false,
        duration_seconds: 0,
      },
      {
        id: "00000000-0000-4000-8000-000000000319",
        key: "woodwork.shell_chair",
        version: 1,
        requires: { skill: "recipe.shell_chair", facility: "workbench" },
        consumes: [
          { asset: "ITEM_SHELL", quantity: 1 },
          { asset: "ITEM_WOOD", quantity: 1 },
        ],
        produces: [{ asset: "ITEM_SHELL_CHAIR", quantity: 1 }],
        base_xp: 10,
        grants_effect: false,
        duration_seconds: 0,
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

    // Seeded 0007_world_quests_growth.sql spaces (0301~0303)
    this.spaces.set(FOREST_TRAIL_SPACE_ID, {
      id: FOREST_TRAIL_SPACE_ID,
      town_id: HAEDEUN_TOWN_ID,
      kind: "field_stream",
      name: "솔숲 채집길",
      permissions: ["enter", "act", "host"],
      placements: [
        {
          id: "60000000-0000-4000-8000-000000000311",
          asset: "ITEM_TRAIL_SIGN",
          facility_kind: "trail",
          tile: { x: 2, y: 2, rotation: 0 },
        },
      ],
    });

    this.spaces.set(BEACH_WALK_SPACE_ID, {
      id: BEACH_WALK_SPACE_ID,
      town_id: HAEDEUN_TOWN_ID,
      kind: "market",
      name: "해변 산책로와 카페거리",
      permissions: ["enter", "act", "host"],
      placements: [
        {
          id: "60000000-0000-4000-8000-000000000312",
          asset: "ITEM_SHELL_CART",
          facility_kind: "beach_stand",
          tile: { x: 2, y: 2, rotation: 0 },
        },
      ],
    });

    this.spaces.set(PLAZA_STAGE_SPACE_ID, {
      id: PLAZA_STAGE_SPACE_ID,
      town_id: HAEDEUN_TOWN_ID,
      kind: "market",
      name: "마을 광장 이벤트존",
      permissions: ["enter", "act", "host"],
      placements: [
        {
          id: "60000000-0000-4000-8000-000000000313",
          asset: "ITEM_STAGE",
          facility_kind: "stage",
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

      // 0007_world_quests_growth.sql mastery/recipe skill gate
      if (def.requires.skill && !this.unlockedSkills.has(def.requires.skill)) {
        throw new ApiClientError(422, {
          code: "missing_skill",
          message: `필요한 스킬/레시피(${def.requires.skill})가 아직 해금되지 않았습니다.`,
        });
      }

      // 0007_world_quests_growth.sql per-recipe cooldowns
      const recipeCooldownSec: Record<string, number> = {
        "forest.forage": FOREST_FORAGE_COOLDOWN_SECONDS,
        "forest.hardwood": FOREST_HARDWOOD_COOLDOWN_SECONDS,
        "beach.gather_shell": BEACH_SHELL_COOLDOWN_SECONDS,
      };
      const cdSec = recipeCooldownSec[body.action_key];
      if (cdSec) {
        const lastAt = this.actionCooldowns.get(body.action_key);
        if (lastAt !== undefined) {
          const elapsedMs = nowMs - lastAt;
          const cdMs = cdSec * 1000;
          if (elapsedMs < cdMs) {
            const remainingSec = Math.max(1, Math.ceil((cdMs - elapsedMs) / 1000));
            throw new ApiClientError(429, {
              code: "rate_limited",
              message: `${remainingSec}초 후 다시 실행할 수 있습니다.`,
              retry_after_seconds: remainingSec,
            });
          }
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

      // Eating a meal grants an xp_boost growth effect per 0003, 0006 & 0007 food_rules
      if (def.grants_effect) {
        const eatenAsset = effectiveConsumes[0]?.asset ?? "ITEM_MEAL_BURGER";
        const foodRuleMap: Record<string, { multiplier: number; uses: number }> = {
          ITEM_MEAL_BURGER: { multiplier: 2, uses: 3 },
          ITEM_BREAD: { multiplier: 2, uses: 1 },
          ITEM_FISH_STEW: { multiplier: 2, uses: 2 },
          ITEM_MUSHROOM_SOUP: { multiplier: 2, uses: 2 },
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

      if (body.action_key === "festival.contribute") {
        this.festivalContributions += 1;
        this.festivalMine += 1;
      }
      if (cdSec) {
        this.actionCooldowns.set(body.action_key, nowMs);
      }
      this.actionRunHistory.push({ key: body.action_key, atMs: nowMs });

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
        "forest.forage": "foraging",
        "forest.hardwood": "foraging",
        "beach.gather_shell": "foraging",
        "beach.sell_shell": "trading",
        "festival.contribute": "community",
        "farm.sort_seeds": "farming",
        "cook.mushroom_soup": "cooking",
        "woodwork.carved_sofa": "woodwork",
        "woodwork.shell_chair": "woodwork",
      };
      const targetSkill = skillByAction[body.action_key];
      let earnedXp = baseXp > 0 && targetSkill ? Math.round(baseXp * xpMultiplier) : 0;
      if (
        earnedXp > 0 &&
        this.petRecord &&
        (targetSkill === "foraging" || targetSkill === "farming")
      ) {
        const petLevel = 1 + Math.floor(this.petRecord.affinity / 30);
        const bonus = Math.min(6, 2 * (petLevel - 1));
        earnedXp += bonus;
      }

      const xpEntries =
        earnedXp > 0 && targetSkill
          ? [
              {
                skill: targetSkill,
                amount: earnedXp,
                multiplier: xpMultiplier,
              },
            ]
          : [];

      for (const x of xpEntries) {
        this.recordSkillXp(x.skill, x.amount);
      }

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
    this.questDefs = [
      {
        id: "70000000-0000-4000-8000-000000000001",
        key: "daily.gather",
        title: "오늘의 채집",
        target: 2,
        reward: { coins: 10, xp: 10, item: "ITEM_MUSHROOM" },
      },
      {
        id: "70000000-0000-4000-8000-000000000002",
        key: "daily.fish",
        title: "오늘의 낚시",
        target: 1,
        reward: { coins: 10, xp: 10 },
      },
      {
        id: "70000000-0000-4000-8000-000000000003",
        key: "daily.delivery",
        title: "오늘의 배달",
        target: 1,
        reward: { coins: 15, xp: 15, item: "ITEM_FLOUR" },
      },
      {
        id: "70000000-0000-4000-8000-000000000011",
        key: "story.home",
        title: "마이홈 첫 가구",
        story_step: 1,
        target: 1,
        reward: { coins: 15, xp: 20, item: "ITEM_FLOUR" },
      },
      {
        id: "70000000-0000-4000-8000-000000000012",
        key: "story.bread",
        title: "첫 빵 굽기",
        story_step: 2,
        target: 1,
        reward: { coins: 15, xp: 25, item: "ITEM_HARDWOOD" },
      },
      {
        id: "70000000-0000-4000-8000-000000000013",
        key: "story.order",
        title: "첫 이웃 의뢰 납품",
        story_step: 3,
        target: 1,
        reward: { coins: 20, xp: 30, item: "ITEM_MEAL" },
      },
      {
        id: "70000000-0000-4000-8000-000000000014",
        key: "story.pet",
        title: "반려동물과의 첫날",
        story_step: 4,
        target: 1,
        reward: {
          coins: 20,
          xp: 35,
          item: "ITEM_SHELL",
          recipe: "recipe.shell_chair",
        },
      },
      {
        id: "70000000-0000-4000-8000-000000000015",
        key: "story.coupon",
        title: "첫 쿠폰 발급",
        story_step: 5,
        target: 1,
        reward: { coins: 25, xp: 40, item: "ITEM_HARDWOOD" },
      },
    ];
  }

  private getQuestPeriod(def: InternalQuestDef): string {
    return def.story_step === undefined ? this.getKstDayKey(this.now()) : "story";
  }

  private recordSkillXp(skill: string, amount: number): void {
    if (amount <= 0) return;
    const prev = this.skillXp.get(skill) ?? 0;
    const next = prev + amount;
    this.skillXp.set(skill, next);

    if (
      (skill === "foraging" ||
        skill === "farming" ||
        skill === "cooking" ||
        skill === "woodwork") &&
      1 + Math.floor(next / SKILL_XP_PER_LEVEL) >= 3
    ) {
      this.unlockedSkills.add(`mastery.${skill}`);
    }
  }

  private computeQuestProgress(def: InternalQuestDef): number {
    const todayKst = this.getKstDayKey(this.now());
    let n = 0;
    if (def.story_step === undefined) {
      const todayRuns = this.actionRunHistory.filter(
        (r) => this.getKstDayKey(r.atMs) === todayKst
      );
      if (def.key === "daily.gather") {
        n = todayRuns.filter((r) =>
          [
            "gather.wood",
            "forest.forage",
            "forest.hardwood",
            "beach.gather_shell",
          ].includes(r.key)
        ).length;
      } else if (def.key === "daily.fish") {
        n = todayRuns.filter((r) => r.key === "fish.cast").length;
      } else if (def.key === "daily.delivery") {
        n = todayRuns.filter((r) => r.key === "errand.deliver").length;
      }
    } else if (def.key === "story.home") {
      const myHome = this.spaces.get(this.myHomeSpaceId);
      n = (myHome?.placements ?? []).filter(
        (p) =>
          p.owner_character_id === this.currentCharacterId &&
          (p.facility_kind === "decor" || p.facility_kind === "table")
      ).length;
    } else if (def.key === "story.bread") {
      n = this.actionRunHistory.filter((r) => r.key === "bake.bread").length;
    } else if (def.key === "story.order") {
      n = Array.from(this.orders.values()).filter(
        (o) =>
          o.worker_character_id === this.currentCharacterId &&
          o.status === "fulfilled"
      ).length;
    } else if (def.key === "story.pet") {
      n = this.petRecord ? 1 : 0;
    } else if (def.key === "story.coupon") {
      n = Array.from(this.redemptions.values()).filter(
        (r) => r.status === "issued" || r.status === "used"
      ).length;
    }
    return Math.min(def.target, n);
  }

  private toQuestDto(def: InternalQuestDef): Quest {
    const claimKey = `${def.id}:${this.getQuestPeriod(def)}`;
    let status: QuestStatus;
    let progress: number;

    if (this.claimedQuests.has(claimKey)) {
      status = "claimed";
      progress = def.target;
    } else if (def.story_step !== undefined && def.story_step > 1) {
      const prevDef = this.questDefs.find(
        (d) => d.story_step === def.story_step! - 1
      );
      const prevClaimed = prevDef
        ? this.claimedQuests.has(`${prevDef.id}:${this.getQuestPeriod(prevDef)}`)
        : true;
      if (!prevClaimed) {
        status = "locked";
        progress = 0;
      } else {
        progress = this.computeQuestProgress(def);
        status = progress >= def.target ? "ready" : "active";
      }
    } else {
      progress = this.computeQuestProgress(def);
      status = progress >= def.target ? "ready" : "active";
    }

    return {
      id: def.id,
      key: def.key,
      title: def.title,
      ...(def.story_step !== undefined ? { story_step: def.story_step } : {}),
      progress,
      target: def.target,
      status,
      reward: {
        coins: def.reward.coins,
        xp: def.reward.xp,
        ...(def.reward.item ? { item: def.reward.item } : {}),
        ...(def.reward.recipe ? { recipe: def.reward.recipe } : {}),
      },
    };
  }

  private toPetDto(rec: InternalPetRecord): Pet {
    return {
      id: rec.id,
      species: rec.species,
      affinity: rec.affinity,
      level: 1 + Math.floor(rec.affinity / 30),
      ...(rec.lastCareAtMs !== null
        ? {
            next_care_at: new Date(
              rec.lastCareAtMs + PET_CARE_COOLDOWN_SECONDS * 1000
            ).toISOString(),
          }
        : {}),
    };
  }

  private toGrowthHomeDto(): GrowthHome {
    const spec = HOME_TIER_SPECS[this.homeTier];
    const nextSpec =
      this.homeTier < 3
        ? HOME_TIER_SPECS[(this.homeTier + 1) as 2 | 3]
        : undefined;
    return {
      id: this.myHomeSpaceId,
      tier: spec.tier,
      width: spec.width,
      height: spec.height,
      ...(nextSpec
        ? {
            next_cost: {
              coins: nextSpec.costCoins,
              wood: nextSpec.costWood,
            },
          }
        : {}),
    };
  }

  async listQuests(): Promise<QuestPage> {
    let totalXp = 0;
    for (const v of this.skillXp.values()) {
      totalXp += v;
    }

    const coreSkills = [
      "foraging",
      "farming",
      "fishing",
      "cooking",
      "woodwork",
    ];
    const skills: SkillSummary[] = coreSkills.map((k) => {
      const xp = this.skillXp.get(k) ?? 0;
      return {
        skill: k,
        xp,
        level: 1 + Math.floor(xp / SKILL_XP_PER_LEVEL),
      };
    });

    const festival: FestivalProgress = {
      target: 30,
      contributions: this.festivalContributions,
      mine: this.festivalMine,
      ends_at: new Date(this.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
    };

    const page: QuestPage = {
      day: this.getKstDayKey(this.now()),
      items: this.questDefs.map((d) => this.toQuestDto(d)),
      xp: totalXp,
      level: 1 + Math.floor(totalXp / 100),
      skills,
      ...(this.petRecord ? { pet: this.toPetDto(this.petRecord) } : {}),
      home: this.toGrowthHomeDto(),
      festival,
    };
    return this.clone(page);
  }

  async claimQuest(questId: string, opts?: WriteOptions): Promise<Quest> {
    return this.withIdempotency("claimQuest", { questId }, opts, () => {
      const def = this.questDefs.find((d) => d.id === questId);
      if (!def) {
        throw new ApiClientError(404, {
          code: "not_found",
          message: "퀘스트를 찾을 수 없습니다.",
        });
      }
      const current = this.toQuestDto(def);
      if (current.status === "claimed") {
        throw new ApiClientError(409, {
          code: "quest_already_claimed",
          message: "이미 보상을 수령한 퀘스트입니다.",
        });
      }
      if (current.status !== "ready") {
        throw new ApiClientError(422, {
          code: "quest_not_ready",
          message: "아직 퀘스트 목표를 달성하지 못했습니다.",
        });
      }

      const claimKey = `${def.id}:${this.getQuestPeriod(def)}`;
      this.claimedQuests.add(claimKey);

      const journalId = createIdempotencyKey();
      // Per docs/api-contract.yaml: quest reward coins are non-redeemable COIN
      const coin = this.getOrCreateBalance("COIN", "coin");
      coin.total += def.reward.coins;
      this.addLedger({
        journal_id: journalId,
        kind: "transfer",
        asset: "COIN",
        quantity: def.reward.coins,
        direction: "in",
        redeemable_part: 0,
      });

      if (def.reward.item) {
        this.adjustItem(def.reward.item, 1, journalId);
      }
      this.recordSkillXp("quest", def.reward.xp);
      if (def.reward.recipe) {
        this.unlockedSkills.add(def.reward.recipe);
      }

      return this.toQuestDto(def);
    });
  }

  async adoptPet(body: AdoptPetRequest, opts?: WriteOptions): Promise<Pet> {
    return this.withIdempotency("adoptPet", body, opts, () => {
      if (this.petRecord) {
        throw new ApiClientError(409, {
          code: "pet_already_adopted",
          message: "이미 반려동물을 입양했습니다.",
        });
      }
      if (body.species !== "dog" && body.species !== "cat") {
        throw new ApiClientError(422, {
          code: "invalid_request",
          message: "반려동물 종류는 dog 또는 cat만 선택할 수 있습니다.",
        });
      }
      this.petRecord = {
        id: createIdempotencyKey(),
        species: body.species,
        affinity: 0,
        lastCareAtMs: null,
      };
      return this.toPetDto(this.petRecord);
    });
  }

  async carePet(
    petId: string,
    body: CarePetRequest,
    opts?: WriteOptions
  ): Promise<Pet> {
    return this.withIdempotency("carePet", { petId, ...body }, opts, () => {
      if (!this.petRecord || this.petRecord.id !== petId) {
        throw new ApiClientError(404, {
          code: "not_found",
          message: "반려동물을 찾을 수 없습니다.",
        });
      }
      const nowMs = this.now();
      if (this.petRecord.lastCareAtMs !== null) {
        const nextAtMs =
          this.petRecord.lastCareAtMs + PET_CARE_COOLDOWN_SECONDS * 1000;
        if (nextAtMs > nowMs) {
          const remainingSec = Math.max(
            1,
            Math.ceil((nextAtMs - nowMs) / 1000)
          );
          throw new ApiClientError(429, {
            code: "rate_limited",
            message: `반려동물 돌보기는 ${remainingSec}초 후 다시 할 수 있습니다.`,
            retry_after_seconds: remainingSec,
          });
        }
      }

      if (body.activity === "feed") {
        const meal = this.getOrCreateBalance("ITEM_MEAL", "item");
        if (meal.total < 1) {
          throw new ApiClientError(422, {
            code: "insufficient_balance",
            message: "밥 주기에는 마을 식사(ITEM_MEAL) 1개가 필요합니다.",
          });
        }
        const journalId = createIdempotencyKey();
        this.adjustItem("ITEM_MEAL", -1, journalId);
      }

      this.petRecord.affinity += 10;
      this.petRecord.lastCareAtMs = nowMs;
      return this.toPetDto(this.petRecord);
    });
  }

  async upgradeHome(opts?: WriteOptions): Promise<GrowthHome> {
    return this.withIdempotency("upgradeHome", {}, opts, () => {
      if (this.homeTier >= 3) {
        throw new ApiClientError(409, {
          code: "home_max_tier",
          message: "이미 최고 단계(3단계)로 마이홈이 확장되어 있습니다.",
        });
      }

      const nextTier = (this.homeTier + 1) as 2 | 3;
      const spec = HOME_TIER_SPECS[nextTier];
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

      this.homeTier = nextTier;
      return this.toGrowthHomeDto();
    });
  }

  private seedFleaMarketAndHomes(): void {
    const nowIso = new Date(this.now()).toISOString();
    const minsuCharId = "40000000-0000-4000-8000-000000000003";
    const jiaCharId = "40000000-0000-4000-8000-000000000004";
    const minsuHomeId = "00000000-0000-4000-8000-000000000401";
    const jiaHomeId = "00000000-0000-4000-8000-000000000402";

    // Seed neighbor Flea Market listings
    const seededListings: MarketListing[] = [
      {
        id: "80000000-0000-4000-8000-000000000001",
        seller_character_id: NEIGHBOR_CHARACTER_ID,
        seller_name: "이웃 수진",
        space_id: MARKET_STALL_SPACE_ID,
        item: { asset: "ITEM_SOFA", quantity: 1 },
        price: { asset: "COIN", quantity: 180 },
        fee_bps: FLEA_MARKET_FEE_BPS,
        status: "active",
        note: "해든 목공방에서 갓 만든 폭신한 패브릭 소파예요!",
        created_at: nowIso,
      },
      {
        id: "80000000-0000-4000-8000-000000000002",
        seller_character_id: minsuCharId,
        seller_name: "목수 민수",
        space_id: MARKET_STALL_SPACE_ID,
        item: { asset: "ITEM_BOOKSHELF", quantity: 1 },
        price: { asset: "COIN", quantity: 140 },
        fee_bps: FLEA_MARKET_FEE_BPS,
        status: "active",
        note: "원목 책장 · 마이홈 서재 꾸미기 추천",
        created_at: nowIso,
      },
      {
        id: "80000000-0000-4000-8000-000000000003",
        seller_character_id: jiaCharId,
        seller_name: "제빵사 지아",
        space_id: MARKET_STALL_SPACE_ID,
        item: { asset: "ITEM_BREAD", quantity: 2 },
        price: { asset: "COIN", quantity: 60 },
        fee_bps: FLEA_MARKET_FEE_BPS,
        status: "active",
        note: "아침에 구운 따끈한 빵 2개 세트 (XP ×2 버프)",
        created_at: nowIso,
      },
      {
        id: "80000000-0000-4000-8000-000000000004",
        seller_character_id: NEIGHBOR_CHARACTER_ID,
        seller_name: "이웃 수진",
        space_id: MARKET_STALL_SPACE_ID,
        item: { asset: "ITEM_MUSHROOM_SOUP", quantity: 1 },
        price: { asset: "COIN", quantity: 80 },
        fee_bps: FLEA_MARKET_FEE_BPS,
        status: "active",
        note: "솔숲 버섯으로 끓인 진한 수프",
        created_at: nowIso,
      },
    ];
    for (const l of seededListings) {
      this.listings.set(l.id, l);
    }

    // Seed additional visitable neighbor homes
    this.spaces.set(minsuHomeId, {
      id: minsuHomeId,
      town_id: HAEDEUN_TOWN_ID,
      kind: "home",
      name: "민수의 목공 아틀리에 하우스",
      permissions: ["enter", "act"],
      placements: [
        {
          id: "60000000-0000-4000-8000-000000000411",
          asset: "ITEM_BENCH",
          facility_kind: "workbench",
          tile: { x: 2, y: 2, rotation: 0 },
          owner_character_id: minsuCharId,
        },
        {
          id: "60000000-0000-4000-8000-000000000412",
          asset: "ITEM_BOOKSHELF",
          facility_kind: "decor",
          tile: { x: 5, y: 1, rotation: 0 },
          owner_character_id: minsuCharId,
        },
        {
          id: "60000000-0000-4000-8000-000000000413",
          asset: "ITEM_SOFA",
          facility_kind: "decor",
          tile: { x: 10, y: 4, rotation: 0 },
          owner_character_id: minsuCharId,
        },
        {
          id: "60000000-0000-4000-8000-000000000414",
          asset: "ITEM_TABLE",
          facility_kind: "table",
          tile: { x: 7, y: 6, rotation: 0 },
          owner_character_id: minsuCharId,
        },
        {
          id: "60000000-0000-4000-8000-000000000415",
          asset: "ITEM_RUG",
          facility_kind: "decor",
          tile: { x: 6, y: 8, rotation: 0 },
          owner_character_id: minsuCharId,
        },
      ],
    });

    this.spaces.set(jiaHomeId, {
      id: jiaHomeId,
      town_id: HAEDEUN_TOWN_ID,
      kind: "home",
      name: "지아의 햇살 카페 하우스",
      permissions: ["enter", "act"],
      placements: [
        {
          id: "60000000-0000-4000-8000-000000000421",
          asset: "ITEM_STOVE",
          facility_kind: "stove",
          tile: { x: 2, y: 1, rotation: 0 },
          owner_character_id: jiaCharId,
        },
        {
          id: "60000000-0000-4000-8000-000000000422",
          asset: "ITEM_TABLE",
          facility_kind: "table",
          tile: { x: 5, y: 4, rotation: 0 },
          owner_character_id: jiaCharId,
        },
        {
          id: "60000000-0000-4000-8000-000000000423",
          asset: "ITEM_BED",
          facility_kind: "decor",
          tile: { x: 9, y: 2, rotation: 0 },
          owner_character_id: jiaCharId,
        },
        {
          id: "60000000-0000-4000-8000-000000000424",
          asset: "ITEM_RUG",
          facility_kind: "decor",
          tile: { x: 4, y: 6, rotation: 0 },
          owner_character_id: jiaCharId,
        },
      ],
    });

    this.neighborHomesMeta = [
      {
        space_id: NEIGHBOR_HOUSE_SPACE_ID,
        owner_character_id: NEIGHBOR_CHARACTER_ID,
        owner_name: "이웃 수진",
        title: "수진의 아늑한 집",
        tier: 1,
        width: 12,
        height: 10,
      },
      {
        space_id: minsuHomeId,
        owner_character_id: minsuCharId,
        owner_name: "목수 민수",
        title: "민수의 목공 아틀리에 하우스",
        tier: 2,
        width: 16,
        height: 12,
      },
      {
        space_id: jiaHomeId,
        owner_character_id: jiaCharId,
        owner_name: "제빵사 지아",
        title: "지아의 햇살 카페 하우스",
        tier: 1,
        width: 12,
        height: 10,
      },
    ];

    this.guestbookBySpace.set(NEIGHBOR_HOUSE_SPACE_ID, [
      {
        id: "90000000-0000-4000-8000-000000000001",
        space_id: NEIGHBOR_HOUSE_SPACE_ID,
        author_character_id: jiaCharId,
        author_name: "제빵사 지아",
        message: "수진님 집 러그가 너무 포근해요! 다음에 빵 들고 놀러올게요 🥖",
        created_at: nowIso,
      },
    ]);
    this.guestbookBySpace.set(minsuHomeId, [
      {
        id: "90000000-0000-4000-8000-000000000002",
        space_id: minsuHomeId,
        author_character_id: NEIGHBOR_CHARACTER_ID,
        author_name: "이웃 수진",
        message: "2단계 확장 축하해요! 작업대랑 소파 배치가 멋지네요 👏",
        created_at: nowIso,
      },
    ]);
    this.guestbookBySpace.set(this.myHomeSpaceId, [
      {
        id: "90000000-0000-4000-8000-000000000003",
        space_id: this.myHomeSpaceId,
        author_character_id: NEIGHBOR_CHARACTER_ID,
        author_name: "이웃 수진",
        message: "해든 마을에 오신 걸 환영해요! 플리마켓에서도 자주 봬요 🏡",
        created_at: nowIso,
      },
    ]);
  }

  async listListings(
    status?: ListingStatus
  ): Promise<{ items: MarketListing[] }> {
    let items = Array.from(this.listings.values());
    if (status) {
      items = items.filter((l) => l.status === status);
    }
    return this.clone({ items: items.reverse() });
  }

  async createListing(
    body: CreateListingRequest,
    opts?: WriteOptions
  ): Promise<MarketListing> {
    return this.withIdempotency("createListing", body, opts, () => {
      if (body.item.quantity < 1 || body.price.quantity < 1) {
        throw new ApiClientError(422, {
          code: "invalid_request",
          message: "수량과 가격은 1 이상이어야 합니다.",
        });
      }
      if (body.price.asset !== "COIN") {
        throw new ApiClientError(422, {
          code: "invalid_request",
          message: "플리마켓 가격은 COIN으로만 설정할 수 있습니다.",
        });
      }
      const itemBal = this.getOrCreateBalance(body.item.asset, "item");
      if (itemBal.total < body.item.quantity) {
        throw new ApiClientError(422, {
          code: "insufficient_balance",
          message: `진열할 아이템(${body.item.asset})이 부족합니다.`,
        });
      }

      const journalId = createIdempotencyKey();
      this.adjustItem(body.item.asset, -body.item.quantity, journalId);

      const listing: MarketListing = {
        id: createIdempotencyKey(),
        seller_character_id: this.currentCharacterId,
        seller_name: "나 (해든 주민)",
        space_id: body.space_id,
        item: { ...body.item },
        price: { ...body.price },
        fee_bps: FLEA_MARKET_FEE_BPS,
        status: "active",
        note: body.note?.trim() || undefined,
        created_at: new Date(this.now()).toISOString(),
      };
      this.listings.set(listing.id, listing);
      return listing;
    });
  }

  async buyListing(
    listingId: string,
    opts?: WriteOptions
  ): Promise<ListingPurchaseResult> {
    return this.withIdempotency("buyListing", { listingId }, opts, () => {
      const listing = this.listings.get(listingId);
      if (!listing) {
        throw new ApiClientError(404, {
          code: "not_found",
          message: "플리마켓 매물을 찾을 수 없습니다.",
        });
      }
      if (listing.status !== "active") {
        throw new ApiClientError(409, {
          code: "listing_not_active",
          message: "이미 판매되었거나 취소된 매물입니다.",
        });
      }
      if (listing.seller_character_id === this.currentCharacterId) {
        throw new ApiClientError(409, {
          code: "cannot_buy_own_listing",
          message: "본인이 등록한 매물은 구매할 수 없습니다.",
        });
      }

      const coin = this.getOrCreateBalance("COIN", "coin");
      if (coin.total < listing.price.quantity) {
        throw new ApiClientError(422, {
          code: "insufficient_balance",
          message: `코인이 부족합니다. (${listing.price.quantity} COIN 필요)`,
        });
      }

      const journalId = createIdempotencyKey();
      const feeQty = Math.floor(
        (listing.price.quantity * listing.fee_bps) / 10000
      );
      const payoutQty = listing.price.quantity - feeQty;

      coin.total -= listing.price.quantity;
      if (coin.redeemable > coin.total) {
        coin.redeemable = coin.total;
      }
      this.addLedger({
        journal_id: journalId,
        kind: "settlement",
        asset: "COIN",
        quantity: listing.price.quantity,
        direction: "out",
      });
      this.adjustItem(listing.item.asset, listing.item.quantity, journalId);

      listing.status = "sold";

      return {
        listing: this.clone(listing),
        settlement: {
          journal_id: journalId,
          seller_payout: { asset: "COIN", quantity: payoutQty },
          fee: { asset: "COIN", quantity: feeQty },
          item_received: { ...listing.item },
        },
      };
    });
  }

  async cancelListing(
    listingId: string,
    opts?: WriteOptions
  ): Promise<MarketListing> {
    return this.withIdempotency("cancelListing", { listingId }, opts, () => {
      const listing = this.listings.get(listingId);
      if (!listing) {
        throw new ApiClientError(404, {
          code: "not_found",
          message: "플리마켓 매물을 찾을 수 없습니다.",
        });
      }
      if (listing.seller_character_id !== this.currentCharacterId) {
        throw new ApiClientError(403, {
          code: "not_permitted",
          message: "본인이 등록한 매물만 취소할 수 있습니다.",
        });
      }
      if (listing.status !== "active") {
        throw new ApiClientError(409, {
          code: "listing_not_active",
          message: "이미 판매되었거나 취소된 매물입니다.",
        });
      }

      const journalId = createIdempotencyKey();
      this.adjustItem(listing.item.asset, listing.item.quantity, journalId);
      listing.status = "cancelled";
      return this.clone(listing);
    });
  }

  async listHomeDirectory(): Promise<{ items: HomeDirectoryEntry[] }> {
    const myHomeSpec = HOME_TIER_SPECS[this.homeTier];
    const myHomeSpace = this.spaces.get(this.myHomeSpaceId);

    const mine: HomeDirectoryEntry = {
      space_id: this.myHomeSpaceId,
      owner_character_id: this.currentCharacterId,
      owner_name: "나 (해든 주민)",
      title: "내 마이홈",
      tier: myHomeSpec.tier,
      width: myHomeSpec.width,
      height: myHomeSpec.height,
      furniture_count: myHomeSpace?.placements.length ?? 0,
      guestbook_count: (this.guestbookBySpace.get(this.myHomeSpaceId) ?? [])
        .length,
      is_mine: true,
    };

    const neighbors: HomeDirectoryEntry[] = this.neighborHomesMeta.map((m) => {
      const space = this.spaces.get(m.space_id);
      return {
        ...m,
        furniture_count: space?.placements.length ?? 0,
        guestbook_count: (this.guestbookBySpace.get(m.space_id) ?? []).length,
        is_mine: false,
      };
    });

    return this.clone({ items: [mine, ...neighbors] });
  }

  async listGuestbook(spaceId: string): Promise<{ items: GuestbookEntry[] }> {
    const entries = this.guestbookBySpace.get(spaceId) ?? [];
    return this.clone({ items: [...entries].reverse() });
  }

  async writeGuestbook(
    spaceId: string,
    body: { message: string },
    opts?: WriteOptions
  ): Promise<GuestbookEntry> {
    return this.withIdempotency(
      "writeGuestbook",
      { spaceId, ...body },
      opts,
      () => {
        const trimmed = body.message.trim();
        if (!trimmed || trimmed.length > 140) {
          throw new ApiClientError(422, {
            code: "invalid_request",
            message: "방명록 메시지는 1~140자 이내로 입력해 주세요.",
          });
        }
        const entry: GuestbookEntry = {
          id: createIdempotencyKey(),
          space_id: spaceId,
          author_character_id: this.currentCharacterId,
          author_name: "나 (해든 주민)",
          message: trimmed,
          created_at: new Date(this.now()).toISOString(),
        };
        const list = this.guestbookBySpace.get(spaceId) ?? [];
        list.push(entry);
        this.guestbookBySpace.set(spaceId, list);
        return entry;
      }
    );
  }

  /** PR #17 (0009 planned): Village Codex / Collections */
  private codexCounts = new Map<string, number>();
  private codexFirstAt = new Map<string, string>();
  private claimedCodexMilestones = new Set<string>();

  private static readonly CODEX_CATALOG: Array<{
    asset: string;
    category: CodexCategory;
    title: string;
  }> = [
    // forage_fish (5)
    { asset: "ITEM_WOOD", category: "forage_fish", title: "원목 목재" },
    { asset: "ITEM_HARDWOOD", category: "forage_fish", title: "단단한 원목" },
    { asset: "ITEM_MUSHROOM", category: "forage_fish", title: "솔숲 버섯" },
    { asset: "ITEM_FISH", category: "forage_fish", title: "강변 생선" },
    { asset: "ITEM_SHELL", category: "forage_fish", title: "바다 조개" },
    // crops_cooking (5)
    { asset: "ITEM_CARROT", category: "crops_cooking", title: "당근" },
    { asset: "ITEM_BREAD", category: "crops_cooking", title: "갓 구운 빵" },
    { asset: "ITEM_FISH_STEW", category: "crops_cooking", title: "생선 스튜" },
    { asset: "ITEM_MUSHROOM_SOUP", category: "crops_cooking", title: "버섯 수프" },
    { asset: "ITEM_MEAL_BURGER", category: "crops_cooking", title: "수제버거 식사" },
    // furniture (5)
    { asset: "ITEM_TABLE", category: "furniture", title: "원목 식탁" },
    { asset: "ITEM_CHAIR", category: "furniture", title: "원목 의자" },
    { asset: "ITEM_SHELL_CHAIR", category: "furniture", title: "조개 의자" },
    { asset: "ITEM_BED", category: "furniture", title: "아늑한 침대" },
    { asset: "ITEM_SOFA", category: "furniture", title: "패브릭 소파" },
  ];

  private static readonly CODEX_MILESTONES: Array<{
    id: string;
    key: string;
    title: string;
    category: CodexCategory | null;
    target: number;
    reward: { coins: number; xp: number; title_badge: string };
  }> = [
    {
      id: "91000000-0000-4000-8000-000000000001",
      key: "codex.first3",
      title: "해든 마을 입문 수집가",
      category: null,
      target: 3,
      reward: { coins: 15, xp: 15, title_badge: "입문 수집가" },
    },
    {
      id: "91000000-0000-4000-8000-000000000002",
      key: "codex.forage3",
      title: "숲과 바다의 탐험가",
      category: "forage_fish",
      target: 3,
      reward: { coins: 20, xp: 20, title_badge: "자연 탐험가" },
    },
    {
      id: "91000000-0000-4000-8000-000000000003",
      key: "codex.cooking3",
      title: "해든 마을 미식가",
      category: "crops_cooking",
      target: 3,
      reward: { coins: 20, xp: 20, title_badge: "해든 미식가" },
    },
    {
      id: "91000000-0000-4000-8000-000000000004",
      key: "codex.furniture3",
      title: "아늑한 인테리어 장인",
      category: "furniture",
      target: 3,
      reward: { coins: 25, xp: 25, title_badge: "인테리어 장인" },
    },
  ];

  private recordCodexDiscovery(asset: string, delta: number): void {
    const prev = this.codexCounts.get(asset) ?? 0;
    this.codexCounts.set(asset, prev + delta);
    if (!this.codexFirstAt.has(asset)) {
      this.codexFirstAt.set(asset, new Date(this.now()).toISOString());
    }
  }

  private buildCodexEntries(): CodexEntry[] {
    const myHomePlacements = this.spaces.get(this.myHomeSpaceId)?.placements ?? [];
    return InMemoryMockApiAdapter.CODEX_CATALOG.map((item) => {
      const earnedCount = this.codexCounts.get(item.asset) ?? 0;
      const ownedQty = this.balances.get(item.asset)?.total ?? 0;
      const placedQty = myHomePlacements.filter((p) => p.asset === item.asset).length;
      const count = Math.max(earnedCount, ownedQty + placedQty);
      const discovered = count > 0;
      return {
        asset: item.asset,
        category: item.category,
        title: item.title,
        discovered,
        count,
        first_discovered_at: discovered
          ? this.codexFirstAt.get(item.asset) ?? new Date(this.now()).toISOString()
          : null,
      };
    });
  }

  private buildCodexMilestoneDto(
    def: (typeof InMemoryMockApiAdapter.CODEX_MILESTONES)[number],
    entries: CodexEntry[]
  ): CodexMilestone {
    const relevant = def.category
      ? entries.filter((e) => e.category === def.category)
      : entries;
    const progress = Math.min(
      def.target,
      relevant.filter((e) => e.discovered).length
    );
    const status = this.claimedCodexMilestones.has(def.id)
      ? "claimed"
      : progress >= def.target
        ? "ready"
        : "active";

    return {
      id: def.id,
      key: def.key,
      title: def.title,
      category: def.category,
      target: def.target,
      progress,
      status,
      reward: { ...def.reward },
    };
  }

  async getCodex(): Promise<CodexPage> {
    const entries = this.buildCodexEntries();
    const milestones = InMemoryMockApiAdapter.CODEX_MILESTONES.map((def) =>
      this.buildCodexMilestoneDto(def, entries)
    );
    const titles = milestones
      .filter((m) => m.status === "claimed" && m.reward.title_badge)
      .map((m) => m.reward.title_badge!);

    return this.clone({
      discovered_count: entries.filter((e) => e.discovered).length,
      total_count: entries.length,
      entries,
      milestones,
      titles,
    });
  }

  async claimCodexMilestone(
    milestoneId: string,
    opts?: WriteOptions
  ): Promise<CodexMilestone> {
    return this.withIdempotency(
      "claimCodexMilestone",
      { milestoneId },
      opts,
      () => {
        const def = InMemoryMockApiAdapter.CODEX_MILESTONES.find(
          (m) => m.id === milestoneId
        );
        if (!def) {
          throw new ApiClientError(404, {
            code: "not_found",
            message: "도감 마일스톤을 찾을 수 없습니다.",
          });
        }
        const entries = this.buildCodexEntries();
        const current = this.buildCodexMilestoneDto(def, entries);
        if (current.status === "claimed") {
          throw new ApiClientError(409, {
            code: "milestone_already_claimed",
            message: "이미 보상을 수령한 도감 마일스톤입니다.",
          });
        }
        if (current.status !== "ready") {
          throw new ApiClientError(422, {
            code: "milestone_not_ready",
            message: "아직 도감 수집 목표를 달성하지 못했습니다.",
          });
        }

        this.claimedCodexMilestones.add(def.id);
        const journalId = createIdempotencyKey();
        // Non-redeemable COIN reward (strict anti-inflation rule)
        const coin = this.getOrCreateBalance("COIN", "coin");
        coin.total += def.reward.coins;
        this.addLedger({
          journal_id: journalId,
          kind: "transfer",
          asset: "COIN",
          quantity: def.reward.coins,
          direction: "in",
          redeemable_part: 0,
        });
        this.recordSkillXp("codex", def.reward.xp);

        return this.buildCodexMilestoneDto(def, entries);
      }
    );
  }

  /** PR #19 (0010 planned): Village NPCs, Affinity & Story Chapters (0 COIN, pure affinity + community XP) */
  private npcAffinity = new Map<string, number>();
  private npcTalkedDay = new Map<string, string>();
  private npcGiftedDay = new Map<string, string>();

  private static readonly NPC_CATALOG: Array<{
    id: string;
    key: string;
    name: string;
    role: string;
    location_label: string;
    favorite_assets: string[];
    greeting: string;
    talk_lines: string[];
    stories: Array<{ level: number; title: string; body: string }>;
  }> = [
    {
      id: "92000000-0000-4000-8000-000000000001",
      key: "npc.doyun",
      name: "도윤",
      role: "목공방 장인",
      location_label: "해든 목공방 앞",
      favorite_assets: ["ITEM_WOOD", "ITEM_HARDWOOD"],
      greeting: "나무결이 오늘따라 참 곱군요. 식탁 하나 깎아볼까요?",
      talk_lines: [
        "솔숲에서 가져온 단단한 원목으로 의자를 만들면 10년은 거뜬하답니다.",
        "마을 광장 테이블도 사실 제가 처음 해든 마을에 왔을 때 깎은 거예요.",
        "공방 대패 소리를 듣고 있으면 하루 피로가 스르르 풀리죠.",
      ],
      stories: [
        {
          level: 1,
          title: "첫 대패질의 기억",
          body: "도윤은 도시의 가구 회사를 떠나 해든 마을 바닷바람을 맞으며 작은 목공방을 열었습니다.",
        },
        {
          level: 2,
          title: "이웃들과 함께 만든 광장 식탁",
          body: "마을 사람들이 하나둘 원목을 모아와 광장 공동 식탁을 완성하던 날, 모두가 따뜻한 스튜를 나눠 먹었습니다.",
        },
        {
          level: 3,
          title: "해든 마을의 집을 짓는 꿈",
          body: "당신이 마이홈을 넓혀갈 때마다 도윤은 몰래 가장 튼튼한 서까래를 골라두고 있답니다.",
        },
      ],
    },
    {
      id: "92000000-0000-4000-8000-000000000002",
      key: "npc.sora",
      name: "소라",
      role: "베이커리 & 카페 사장",
      location_label: "해든 베이커리 앞",
      favorite_assets: ["ITEM_CARROT", "ITEM_BREAD", "ITEM_MUSHROOM"],
      greeting: "어서 오세요! 방금 오븐에서 고소한 빵이 막 나왔어요.",
      talk_lines: [
        "아침 햇살이 베이커리 창문으로 들어올 때가 하루 중 제일 좋아요.",
        "텃밭에서 갓 뽑은 당근으로 당근 케이크를 구워볼까 고민 중이에요!",
        "비 오는 날엔 따뜻한 버섯 수프랑 갓 구운 빵이 최고죠.",
      ],
      stories: [
        {
          level: 1,
          title: "새벽 5시의 오븐 불빛",
          body: "해든 마을에서 가장 먼저 불이 켜지는 곳은 소라의 베이커리입니다. 골목 끝까지 버터 향이 퍼집니다.",
        },
        {
          level: 2,
          title: "비밀 레시피 노트",
          body: "소라의 앞치마 주머니에는 이웃들이 알려준 제철 재료 조합이 빼곡히 적힌 작은 수첩이 들어 있습니다.",
        },
        {
          level: 3,
          title: "해든 마을의 작은 축제 티타임",
          body: "언젠가 광장 축제 날 마을 주민 모두에게 무료로 빵과 커피를 대접하는 것이 소라의 오랜 소원입니다.",
        },
      ],
    },
    {
      id: "92000000-0000-4000-8000-000000000003",
      key: "npc.minjae",
      name: "민재",
      role: "버거 골목 셰프",
      location_label: "버거 골목 가게 앞",
      favorite_assets: ["ITEM_FISH", "ITEM_FISH_STEW", "ITEM_MUSHROOM_SOUP"],
      greeting: "지글지글! 오늘 패티 굽기가 완벽한데요? 한 입 드셔보실래요?",
      talk_lines: [
        "강변 낚시터에서 갓 잡은 생선으로 만든 피시 버거, 다음 신메뉴로 어떨까요?",
        "현실에서 맛있는 버거를 먹고 오면 여기 마을에서도 힘이 펄펄 난다던데요!",
        "요리는 타이밍이 생명이에요. 주방 미니게임에서 PERFECT 띄우면 손맛이 끝내주죠!",
      ],
      stories: [
        {
          level: 1,
          title: "버거 골목의 불판",
          body: "민재는 현실과 마을을 잇는 맛있는 한 끼를 만들고 싶어 버거 골목에 작은 주방을 열었습니다.",
        },
        {
          level: 2,
          title: "공동 식탁의 단골 요리사",
          body: "혼자 먹는 밥보다 여럿이 둘러앉아 먹는 식사가 XP도 기분도 두 배라는 걸 민재는 잘 알고 있습니다.",
        },
        {
          level: 3,
          title: "전설의 해든 시그니처 버거",
          body: "당신과 함께 연구한 솔숲 버섯 소스가 들어간 해든 시그니처 버거가 마을 명물이 되었습니다!",
        },
      ],
    },
    {
      id: "92000000-0000-4000-8000-000000000004",
      key: "npc.haneul",
      name: "하늘",
      role: "광장 & 해변 안내인",
      location_label: "해든 광장 분수 옆",
      favorite_assets: ["ITEM_SHELL", "ITEM_TABLE", "ITEM_CHAIR"],
      greeting: "오늘 해든 마을 바람이 참 부드럽네요! 해변 산책로도 다녀오셨나요?",
      talk_lines: [
        "노을 질 때 해변 산책로에 가면 모래사장이 주황빛으로 반짝여서 정말 예뻐요.",
        "마을 광장에서 스페이스바를 눌러 깡총 뛰어보세요! 기분이 한결 가벼워질 거예요.",
        "이웃집 방명록에 따뜻한 한 줄을 남기면 마을 전체가 환해지는 기분이 들어요.",
      ],
      stories: [
        {
          level: 1,
          title: "해든 마을 지도를 그리다",
          body: "하늘은 광장에서 동쪽 솔숲과 남쪽 해변까지 이어지는 산책길을 직접 표지판으로 이어 놓았습니다.",
        },
        {
          level: 2,
          title: "조개 껍데기에 담긴 파도 소리",
          body: "해변에서 주운 조개를 귀에 대면, 해든 마을이 처음 생겼던 날의 잔잔한 파도 소리가 들린다고 합니다.",
        },
        {
          level: 3,
          title: "우리 모두의 해든 마을",
          body: "하늘은 당신이 마을에 들어온 뒤로 광장에 웃음소리가 훨씬 많아졌다며 진심으로 고마워합니다.",
        },
      ],
    },
  ];

  private computeNpcLevel(affinity: number): number {
    if (affinity >= 70) return 3;
    if (affinity >= 30) return 2;
    return 1;
  }

  private buildNpcDto(
    def: (typeof InMemoryMockApiAdapter.NPC_CATALOG)[number],
    day: string
  ): import("./types").NpcSummary {
    const affinity = this.npcAffinity.get(def.id) ?? 0;
    const level = this.computeNpcLevel(affinity);
    const hearts = Math.min(5, Math.floor(affinity / 20));
    return {
      id: def.id,
      key: def.key,
      name: def.name,
      role: def.role,
      location_label: def.location_label,
      affinity,
      level,
      max_level: 3,
      hearts,
      talked_today: this.npcTalkedDay.get(def.id) === day,
      gifted_today: this.npcGiftedDay.get(def.id) === day,
      favorite_assets: [...def.favorite_assets],
      greeting: def.greeting,
      story_chapters: def.stories.map((s) => ({
        level: s.level,
        title: s.title,
        body: level >= s.level ? s.body : `호감도 Lv.${s.level} 달성 시 이야기가 열립니다.`,
        unlocked: level >= s.level,
      })),
    };
  }

  async listNpcs(): Promise<import("./types").NpcListPage> {
    const day = this.getKstDayKey(this.now());
    return this.clone({
      day,
      items: InMemoryMockApiAdapter.NPC_CATALOG.map((def) =>
        this.buildNpcDto(def, day)
      ),
    });
  }

  async talkToNpc(
    npcId: string,
    opts?: WriteOptions
  ): Promise<import("./types").NpcTalkResult> {
    return this.withIdempotency("talkToNpc", { npcId }, opts, () => {
      const def = InMemoryMockApiAdapter.NPC_CATALOG.find(
        (n) => n.id === npcId || n.key === npcId
      );
      if (!def) {
        throw new ApiClientError(404, {
          code: "not_found",
          message: "주민을 찾을 수 없습니다.",
        });
      }
      const day = this.getKstDayKey(this.now());
      if (this.npcTalkedDay.get(def.id) === day) {
        throw new ApiClientError(409, {
          code: "already_talked_today",
          message: `${def.name}님과는 오늘 이미 인사를 나눴습니다.`,
        });
      }

      const prev = this.npcAffinity.get(def.id) ?? 0;
      const gained = 10;
      this.npcAffinity.set(def.id, prev + gained);
      this.npcTalkedDay.set(def.id, day);
      this.recordSkillXp("community", 5);

      const lineIdx = Math.floor((prev / 10) % def.talk_lines.length);
      return {
        npc: this.buildNpcDto(def, day),
        affinity_gained: gained,
        dialogue: def.talk_lines[lineIdx],
        reward_xp: 5,
      };
    });
  }

  async giftToNpc(
    npcId: string,
    body: import("./types").NpcGiftRequest,
    opts?: WriteOptions
  ): Promise<import("./types").NpcGiftResult> {
    return this.withIdempotency("giftToNpc", { npcId, body }, opts, () => {
      const def = InMemoryMockApiAdapter.NPC_CATALOG.find(
        (n) => n.id === npcId || n.key === npcId
      );
      if (!def) {
        throw new ApiClientError(404, {
          code: "not_found",
          message: "주민을 찾을 수 없습니다.",
        });
      }
      if (!body.asset || body.quantity !== 1) {
        throw new ApiClientError(422, {
          code: "invalid_gift_quantity",
          message: "선물은 1개 단위로만 전달할 수 있습니다.",
        });
      }
      const day = this.getKstDayKey(this.now());
      if (this.npcGiftedDay.get(def.id) === day) {
        throw new ApiClientError(409, {
          code: "already_gifted_today",
          message: `${def.name}님께는 오늘 이미 선물을 드렸습니다.`,
        });
      }

      const inv = this.balances.get(body.asset);
      if (!inv || inv.total < 1) {
        throw new ApiClientError(422, {
          code: "insufficient_inventory",
          message: "선물할 아이템이 인벤토리에 부족합니다.",
        });
      }

      const journalId = createIdempotencyKey();
      this.adjustItem(body.asset, -1, journalId);

      const isFavorite = def.favorite_assets.includes(body.asset);
      const gained = isFavorite ? 25 : 10;
      const xp = isFavorite ? 10 : 5;
      this.npcAffinity.set(def.id, (this.npcAffinity.get(def.id) ?? 0) + gained);
      this.npcGiftedDay.set(def.id, day);
      this.recordSkillXp("community", xp);

      return {
        npc: this.buildNpcDto(def, day),
        affinity_gained: gained,
        is_favorite: isFavorite,
        reaction: isFavorite
          ? `와!! 제가 제일 좋아하는 거예요! 정말 고마워요! (+${gained} ♥)`
          : `따뜻한 마음 정말 감사해요. 소중히 간직할게요! (+${gained} ♥)`,
        reward_xp: xp,
      };
    });
  }

  /** PR #21 (0011 planned): Character Wardrobe (COIN sink) & Village Bulletin + Seasonal Festival (0 COIN) */
  private wardrobeUnlocked = new Set<string>(["outfit.default"]);
  private wardrobeEquipped: import("./types").WardrobeEquipped = {
    outfit_key: "outfit.default",
    hat_key: null,
    title_badge: null,
  };

  private static readonly WARDROBE_CATALOG: Array<{
    key: string;
    slot: import("./types").WardrobeSlot;
    name: string;
    price_coins: number;
    tint_hex?: string | null;
    badge_emoji?: string | null;
  }> = [
    {
      key: "outfit.default",
      slot: "outfit",
      name: "해든 기본 튜닉",
      price_coins: 0,
      tint_hex: null,
      badge_emoji: "👕",
    },
    {
      key: "outfit.forest_green",
      slot: "outfit",
      name: "솔숲 탐험 망토",
      price_coins: 40,
      tint_hex: "#c8f0d4",
      badge_emoji: "🧥",
    },
    {
      key: "outfit.sunset_coral",
      slot: "outfit",
      name: "노을빛 카디건",
      price_coins: 60,
      tint_hex: "#ffd2be",
      badge_emoji: "🧶",
    },
    {
      key: "outfit.ocean_blue",
      slot: "outfit",
      name: "해변 마린 셔츠",
      price_coins: 80,
      tint_hex: "#c7e6ff",
      badge_emoji: "⚓",
    },
    {
      key: "hat.straw",
      slot: "hat",
      name: "해든 밀짚모자",
      price_coins: 50,
      tint_hex: null,
      badge_emoji: "👒",
    },
    {
      key: "hat.crown",
      slot: "hat",
      name: "축제 작은 왕관",
      price_coins: 120,
      tint_hex: null,
      badge_emoji: "👑",
    },
  ];

  private buildWardrobeState(): import("./types").WardrobeState {
    const entries = this.buildCodexEntries();
    const availableTitles = InMemoryMockApiAdapter.CODEX_MILESTONES.map((def) =>
      this.buildCodexMilestoneDto(def, entries)
    )
      .filter((m) => m.status === "claimed" && m.reward.title_badge)
      .map((m) => m.reward.title_badge!);

    return {
      equipped: { ...this.wardrobeEquipped },
      unlocked_keys: Array.from(this.wardrobeUnlocked),
      items: InMemoryMockApiAdapter.WARDROBE_CATALOG.map((item) => ({
        ...item,
        unlocked: this.wardrobeUnlocked.has(item.key),
      })),
      available_titles: availableTitles,
    };
  }

  async getWardrobe(): Promise<import("./types").WardrobeState> {
    return this.clone(this.buildWardrobeState());
  }

  async purchaseWardrobeItem(
    body: { item_key: string },
    opts?: WriteOptions
  ): Promise<import("./types").WardrobeState> {
    return this.withIdempotency("purchaseWardrobeItem", body, opts, () => {
      const def = InMemoryMockApiAdapter.WARDROBE_CATALOG.find(
        (i) => i.key === body.item_key
      );
      if (!def) {
        throw new ApiClientError(404, {
          code: "not_found",
          message: "옷장 아이템을 찾을 수 없습니다.",
        });
      }
      if (this.wardrobeUnlocked.has(def.key)) {
        throw new ApiClientError(409, {
          code: "already_owned",
          message: "이미 보유한 옷장 아이템입니다.",
        });
      }

      const coin = this.getOrCreateBalance("COIN", "coin");
      if (coin.total < def.price_coins) {
        throw new ApiClientError(422, {
          code: "insufficient_balance",
          message: `코인이 부족합니다. (${def.price_coins} COIN 필요)`,
        });
      }

      // Coin sink: consume non-redeemable first, then redeemable if needed
      const nonRedeemable = coin.total - coin.redeemable;
      const redeemableUsed = Math.max(0, def.price_coins - nonRedeemable);
      coin.total -= def.price_coins;
      coin.redeemable -= redeemableUsed;

      this.addLedger({
        journal_id: createIdempotencyKey(),
        kind: "consumption",
        asset: "COIN",
        quantity: def.price_coins,
        direction: "out",
        redeemable_part: redeemableUsed,
      });

      this.wardrobeUnlocked.add(def.key);
      if (def.slot === "outfit") {
        this.wardrobeEquipped.outfit_key = def.key;
      } else {
        this.wardrobeEquipped.hat_key = def.key;
      }

      return this.buildWardrobeState();
    });
  }

  async equipWardrobe(
    body: import("./types").EquipWardrobeRequest,
    opts?: WriteOptions
  ): Promise<import("./types").WardrobeState> {
    return this.withIdempotency("equipWardrobe", body, opts, () => {
      if (body.outfit_key !== undefined) {
        if (!this.wardrobeUnlocked.has(body.outfit_key)) {
          throw new ApiClientError(422, {
            code: "item_not_owned",
            message: "보유하지 않은 의상은 장착할 수 없습니다.",
          });
        }
        this.wardrobeEquipped.outfit_key = body.outfit_key;
      }

      if (body.hat_key !== undefined) {
        if (body.hat_key !== null && !this.wardrobeUnlocked.has(body.hat_key)) {
          throw new ApiClientError(422, {
            code: "item_not_owned",
            message: "보유하지 않은 모자는 장착할 수 없습니다.",
          });
        }
        this.wardrobeEquipped.hat_key = body.hat_key;
      }

      if (body.title_badge !== undefined) {
        if (body.title_badge !== null) {
          const state = this.buildWardrobeState();
          if (!state.available_titles.includes(body.title_badge)) {
            throw new ApiClientError(422, {
              code: "title_not_unlocked",
              message: "아직 해금하지 않은 도감 칭호입니다.",
            });
          }
        }
        this.wardrobeEquipped.title_badge = body.title_badge;
      }

      return this.buildWardrobeState();
    });
  }

  private bulletinPosts: import("./types").BulletinPost[] = [
    {
      id: "93000000-0000-4000-8000-000000000001",
      author_character_id: "92000000-0000-4000-8000-000000000004",
      author_name: "하늘 (광장 안내인)",
      message: "이번 주말 해든 광장 마켓이 열립니다! 솔숲 버섯과 따뜻한 빵을 나눠요 🎪",
      created_at: new Date(Date.now() - 3600_000 * 3).toISOString(),
    },
    {
      id: "93000000-0000-4000-8000-000000000002",
      author_character_id: "92000000-0000-4000-8000-000000000002",
      author_name: "소라 (베이커리)",
      message: "비 오는 날엔 따뜻한 버섯 수프 한 그릇 드시러 들르세요! 🥐",
      created_at: new Date(Date.now() - 3600_000).toISOString(),
    },
  ];
  private seasonFestivalGoal = 50;
  private seasonFestivalProgress = 18;
  private festivalCheeredDay: string | null = null;

  async getBulletin(): Promise<import("./types").BulletinPage> {
    const day = this.getKstDayKey(this.now());
    return this.clone({
      season_title: "봄빛 해든 주말 마켓 축제",
      season_subtitle: "마을 주민 모두가 함께 채우는 주간 공동 응원 게이지",
      festival_goal: this.seasonFestivalGoal,
      festival_progress: this.seasonFestivalProgress,
      cheered_today: this.festivalCheeredDay === day,
      posts: this.bulletinPosts.slice(0, 20),
    });
  }

  async postBulletin(
    body: { message: string },
    opts?: WriteOptions
  ): Promise<import("./types").BulletinPost> {
    return this.withIdempotency("postBulletin", body, opts, () => {
      const trimmed = (body.message ?? "").trim();
      if (!trimmed || trimmed.length > 160) {
        throw new ApiClientError(422, {
          code: "invalid_bulletin_message",
          message: "마을 소식은 1~160자 이내로 작성해 주세요.",
        });
      }
      const post: import("./types").BulletinPost = {
        id: createIdempotencyKey(),
        author_character_id: this.currentCharacterId,
        author_name: "나 (해든 주민)",
        message: trimmed,
        created_at: new Date(this.now()).toISOString(),
      };
      this.bulletinPosts.unshift(post);
      return post;
    });
  }

  async cheerFestival(
    opts?: WriteOptions
  ): Promise<import("./types").FestivalCheerResult> {
    return this.withIdempotency("cheerFestival", {}, opts, () => {
      const day = this.getKstDayKey(this.now());
      if (this.festivalCheeredDay === day) {
        throw new ApiClientError(409, {
          code: "already_cheered_today",
          message: "오늘 이미 주말 마켓 축제를 응원했습니다!",
        });
      }
      this.festivalCheeredDay = day;
      this.seasonFestivalProgress = Math.min(
        this.seasonFestivalGoal,
        this.seasonFestivalProgress + 1
      );
      this.recordSkillXp("community", 5);
      return {
        festival_goal: this.seasonFestivalGoal,
        festival_progress: this.seasonFestivalProgress,
        cheered_today: true,
        reward_xp: 5,
      };
    });
  }

  /** PR #26 (0012 planned): Real-Life <-> Game Bidirectional O2O Missions (non-redeemable self-checkin COIN + item + XP + stamps) */
  private o2oTotalStamps = 0;
  private o2oCompletedDay = new Map<string, string>();

  private static readonly O2O_MISSIONS: Array<{
    id: string;
    key: string;
    title: string;
    real_life_task: string;
    location_hint: string;
    category: "walk" | "cafe" | "dining" | "culture";
    real_life_reward_label: string;
    game_reward: {
      coins: number;
      redeemable: boolean;
      xp: number;
      skill: string;
      item: string | null;
      stamps: number;
    };
  }> = [
    {
      id: "94000000-0000-4000-8000-000000000001",
      key: "o2o.walk_3000",
      title: "동네 산책 3,000보 걷기",
      real_life_task: "밖에서 가볍게 20분 산책하고 오늘의 걸음을 인증해 주세요.",
      location_hint: "어디서나 산책로 · 공원",
      category: "walk",
      real_life_reward_label: "현실 건강 스탬프 +1",
      game_reward: {
        coins: 30,
        redeemable: false,
        xp: 15,
        skill: "foraging",
        item: "ITEM_WOOD",
        stamps: 1,
      },
    },
    {
      id: "94000000-0000-4000-8000-000000000002",
      key: "o2o.eco_tumbler",
      title: "동네 카페 텀블러 사용하기",
      real_life_task: "카페에서 일회용 컵 대신 개인 텀블러를 사용하고 체크인하세요.",
      location_hint: "동네 카페 · 로컬 로스터리",
      category: "cafe",
      real_life_reward_label: "에코 스탬프 +1 (제휴 카페 할인 연계)",
      game_reward: {
        coins: 25,
        redeemable: false,
        xp: 15,
        skill: "community",
        item: "ITEM_BREAD",
        stamps: 1,
      },
    },
    {
      id: "94000000-0000-4000-8000-000000000003",
      key: "o2o.local_dining",
      title: "로컬 식당에서 따뜻한 한 끼",
      real_life_task: "동네 식당/버거 가게에서 식사하고 캐릭터에게도 버거를 선물하세요.",
      location_hint: "버거 골목 제휴 매장 · 동네 식당",
      category: "dining",
      real_life_reward_label: "미식 스탬프 +1 (영수증 검증 시 교환 가능 코인 별도 지급)",
      game_reward: {
        coins: 35,
        redeemable: false,
        xp: 15,
        skill: "cooking",
        item: "ITEM_MEAL_BURGER",
        stamps: 1,
      },
    },
    {
      id: "94000000-0000-4000-8000-000000000004",
      key: "o2o.bookstore_visit",
      title: "서점·도서관 20분 머물기",
      real_life_task: "조용한 서점이나 도서관에서 책 한 권을 펼치고 체크인하세요.",
      location_hint: "동네 책방 · 도서관",
      category: "culture",
      real_life_reward_label: "문화 스탬프 +1",
      game_reward: {
        coins: 25,
        redeemable: false,
        xp: 20,
        skill: "codex",
        item: null,
        stamps: 1,
      },
    },
  ];

  async listO2oMissions(): Promise<import("./types").O2oMissionPage> {
    const day = this.getKstDayKey(this.now());
    return this.clone({
      day,
      total_stamps: this.o2oTotalStamps,
      items: InMemoryMockApiAdapter.O2O_MISSIONS.map((m) => ({
        ...m,
        completed_today: this.o2oCompletedDay.get(m.id) === day,
      })),
    });
  }

  async checkinO2oMission(
    missionId: string,
    body: { proof_note?: string },
    opts?: WriteOptions
  ): Promise<import("./types").O2oCheckinResult> {
    return this.withIdempotency(
      "checkinO2oMission",
      { missionId, body },
      opts,
      () => {
        const def = InMemoryMockApiAdapter.O2O_MISSIONS.find(
          (m) => m.id === missionId || m.key === missionId
        );
        if (!def) {
          throw new ApiClientError(404, {
            code: "not_found",
            message: "현실 미션을 찾을 수 없습니다.",
          });
        }
        const day = this.getKstDayKey(this.now());
        if (this.o2oCompletedDay.get(def.id) === day) {
          throw new ApiClientError(409, {
            code: "already_checked_in_today",
            message: "오늘 이미 완료한 현실 미션입니다!",
          });
        }

        const note = (body.proof_note ?? "").trim();
        if (note.length > 140) {
          throw new ApiClientError(422, {
            code: "invalid_proof_note",
            message: "인증 메모는 140자 이내로 입력해 주세요.",
          });
        }

        this.o2oCompletedDay.set(def.id, day);
        this.o2oTotalStamps += def.game_reward.stamps;

        const journalId = createIdempotencyKey();
        // Self-checkin O2O mission awards NON-REDEEMABLE COIN only (strict anti-inflation rule)
        const coin = this.getOrCreateBalance("COIN", "coin");
        coin.total += def.game_reward.coins;
        this.addLedger({
          journal_id: journalId,
          kind: "transfer",
          asset: "COIN",
          quantity: def.game_reward.coins,
          direction: "in",
          redeemable_part: 0,
        });

        if (def.game_reward.item) {
          this.adjustItem(def.game_reward.item, 1, journalId);
        }
        this.recordSkillXp(def.game_reward.skill, def.game_reward.xp);

        return {
          mission: {
            ...def,
            completed_today: true,
          },
          total_stamps: this.o2oTotalStamps,
          message: `🌍 [${def.title}] 현실·캐릭터 동시 보상 지급 완료! (+${def.game_reward.coins} COIN · 스탬프 +${def.game_reward.stamps})`,
        };
      }
    );
  }

  private homeLivingState: import("./types").HomeLivingState = {
    themePreset: "warm_wood",
    floorTintHex: null,
    lightingId: "warm",
    prevSnapshot: null,
    restCount: 0,
    restedTodayDay: null,
    knowledgeXp: 0,
    readBookKeys: [],
    platedDish: null,
  };

  private static readonly HOME_LIVING_BOOKS = new Set<import("./types").HomeBookKey>([
    "book.woodcraft",
    "book.seasonal_cook",
    "book.lantern_tales",
  ]);

  private static readonly HOME_LIVING_RECIPES: Record<
    import("./types").HomeDishKey,
    {
      key: import("./types").HomeDishKey;
      label: string;
      emoji: string;
      ingredients: Array<{ asset: string; quantity: number }>;
      product: string | null;
      requiredCookingXp?: number;
    }
  > = {
    mushroom_soup: {
      key: "mushroom_soup",
      label: "솔숲 버섯 수프",
      emoji: "🍲",
      ingredients: [{ asset: "ITEM_MUSHROOM", quantity: 2 }],
      product: "ITEM_MUSHROOM_SOUP",
      requiredCookingXp: 100,
    },
    fish_stew: {
      key: "fish_stew",
      label: "강변 생선 스튜",
      emoji: "🥘",
      ingredients: [
        { asset: "ITEM_FISH", quantity: 1 },
        { asset: "ITEM_CARROT", quantity: 1 },
      ],
      product: "ITEM_FISH_STEW",
    },
    carrot_bread: {
      key: "carrot_bread",
      label: "갓 구운 당근 빵",
      emoji: "🥐",
      ingredients: [{ asset: "ITEM_CARROT", quantity: 1 }],
      product: null,
    },
  };

  private assertOwnedHomeSpace(spaceId: string): void {
    if (spaceId === this.myHomeSpaceId) return;
    const space = this.spaces.get(spaceId);
    if (space?.kind === "home") {
      throw new ApiClientError(403, {
        code: "not_permitted",
        message: "본인 마이홈에서만 사용할 수 있는 기능입니다.",
      });
    }
    throw new ApiClientError(404, {
      code: "not_found",
      message: "개인 홈 공간을 찾을 수 없습니다.",
    });
  }

  async getHomeLiving(
    spaceId: string
  ): Promise<import("./types").HomeLivingState> {
    this.assertOwnedHomeSpace(spaceId);
    return this.clone(this.homeLivingState);
  }

  async restAtHome(
    spaceId: string,
    opts?: WriteOptions
  ): Promise<import("./types").HomeLivingState> {
    this.assertOwnedHomeSpace(spaceId);
    return this.withIdempotency(
      `restAtHome:${spaceId}`,
      {},
      opts,
      () => {
        this.homeLivingState = {
          ...this.homeLivingState,
          restCount: this.homeLivingState.restCount + 1,
          restedTodayDay: this.getKstDayKey(this.now()),
        };
        return this.homeLivingState;
      }
    );
  }

  async readAtHome(
    spaceId: string,
    body: { book_key: import("./types").HomeBookKey },
    opts?: WriteOptions
  ): Promise<import("./types").HomeLivingState> {
    this.assertOwnedHomeSpace(spaceId);
    return this.withIdempotency(
      `readAtHome:${spaceId}`,
      body,
      opts,
      () => {
        if (!InMemoryMockApiAdapter.HOME_LIVING_BOOKS.has(body.book_key)) {
          throw new ApiClientError(422, {
            code: "invalid_book",
            message: "읽을 수 없는 책입니다.",
          });
        }
        const alreadyRead = this.homeLivingState.readBookKeys.includes(
          body.book_key
        );
        this.homeLivingState = {
          ...this.homeLivingState,
          knowledgeXp: this.homeLivingState.knowledgeXp + 10,
          readBookKeys: alreadyRead
            ? this.homeLivingState.readBookKeys
            : [...this.homeLivingState.readBookKeys, body.book_key],
        };
        return this.homeLivingState;
      }
    );
  }

  async cookAtHome(
    spaceId: string,
    body: { dish_key: import("./types").HomeDishKey },
    opts?: WriteOptions
  ): Promise<import("./types").HomeLivingState> {
    this.assertOwnedHomeSpace(spaceId);
    return this.withIdempotency(
      `cookAtHome:${spaceId}`,
      body,
      opts,
      () => {
        const recipe = InMemoryMockApiAdapter.HOME_LIVING_RECIPES[body.dish_key];
        if (!recipe) {
          throw new ApiClientError(422, {
            code: "invalid_recipe",
            message: "유효하지 않은 집 요리 레시피입니다.",
          });
        }
        if (
          recipe.requiredCookingXp !== undefined &&
          (this.skillXp.get("cooking") ?? 0) < recipe.requiredCookingXp
        ) {
          throw new ApiClientError(409, {
            code: "missing_skill",
            message: "요리 Lv.3(100 XP) 달성 후 버섯 수프를 조리할 수 있습니다.",
          });
        }
        for (const ing of recipe.ingredients) {
          const have = this.getOrCreateBalance(ing.asset, "item").total;
          if (have < ing.quantity) {
            throw new ApiClientError(409, {
              code: "insufficient_balance",
              message: `재료가 부족합니다 (${ing.asset} ${have}/${ing.quantity}).`,
            });
          }
        }
        const journalId = createIdempotencyKey();
        for (const ing of recipe.ingredients) {
          this.adjustItem(ing.asset, -ing.quantity, journalId);
        }
        if (recipe.product) {
          this.adjustItem(recipe.product, 1, journalId);
        }
        this.homeLivingState = {
          ...this.homeLivingState,
          platedDish: {
            key: recipe.key,
            label: recipe.label,
            emoji: recipe.emoji,
          },
        };
        return this.homeLivingState;
      }
    );
  }

  async setHomeTheme(
    spaceId: string,
    body: import("./types").SetHomeThemeRequest,
    opts?: WriteOptions
  ): Promise<import("./types").HomeLivingState> {
    this.assertOwnedHomeSpace(spaceId);
    return this.withIdempotency(
      `setHomeTheme:${spaceId}`,
      body,
      opts,
      () => {
        const hasAny =
          body.themePreset !== undefined ||
          body.floorTintHex !== undefined ||
          body.lightingId !== undefined;
        if (!hasAny) {
          throw new ApiClientError(422, {
            code: "invalid_request",
            message: "변경할 테마 항목을 하나 이상 선택해 주세요.",
          });
        }
        const prev = this.homeLivingState;
        this.homeLivingState = {
          ...prev,
          prevSnapshot: {
            themePreset: prev.themePreset,
            floorTintHex: prev.floorTintHex,
            lightingId: prev.lightingId,
          },
          themePreset: body.themePreset ?? prev.themePreset,
          floorTintHex:
            body.floorTintHex !== undefined
              ? body.floorTintHex
              : prev.floorTintHex,
          lightingId: body.lightingId ?? prev.lightingId,
        };
        return this.homeLivingState;
      }
    );
  }

  async undoHomeTheme(
    spaceId: string,
    opts?: WriteOptions
  ): Promise<import("./types").HomeLivingState> {
    this.assertOwnedHomeSpace(spaceId);
    return this.withIdempotency(
      `undoHomeTheme:${spaceId}`,
      {},
      opts,
      () => {
        const snap = this.homeLivingState.prevSnapshot;
        if (!snap) {
          return this.homeLivingState;
        }
        this.homeLivingState = {
          ...this.homeLivingState,
          themePreset: snap.themePreset,
          floorTintHex: snap.floorTintHex,
          lightingId: snap.lightingId,
          prevSnapshot: null,
        };
        return this.homeLivingState;
      }
    );
  }
}
