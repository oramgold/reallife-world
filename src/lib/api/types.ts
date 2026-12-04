/**
 * Official Reallife World /v1 API TypeScript types.
 * Strictly derived from docs/api-contract.yaml (OpenAPI 3.1.0).
 */

export interface ApiErrorBody {
  code: string;
  message: string;
  retry_after_seconds?: number;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfterSeconds?: number;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = body.code;
    this.retryAfterSeconds = body.retry_after_seconds;
  }
}

export interface Quantity {
  asset: string;
  quantity: number;
}

export type BalanceKind = "coin" | "item" | "coupon";

export interface Balance {
  asset: string;
  kind: BalanceKind;
  total: number;
  redeemable: number;
  escrowed: number;
}

export interface Wallet {
  balances: Balance[];
  cursor: string;
}

export type LedgerEntryKind =
  | "reward"
  | "transfer"
  | "consumption"
  | "exchange"
  | "reversal"
  | "escrow"
  | "settlement";

export interface LedgerEntry {
  id: string;
  journal_id: string;
  kind: LedgerEntryKind;
  asset: string;
  quantity: number;
  direction: "in" | "out";
  redeemable_part?: number;
  created_at: string;
}

export interface LedgerEntryPage {
  items: LedgerEntry[];
  next_cursor?: string | null;
}

export interface EvidenceUploadRequest {
  content_type: "image/jpeg" | "image/png" | "image/webp";
}

export interface EvidenceUploadResponse {
  evidence_ref: string;
  upload_url: string;
  expires_at: string;
}

export type ClaimAction = "meal.burger" | "meal.cafe" | "walk.steps";

export interface CreateClaim {
  action: ClaimAction;
  evidence_ref: string;
}

export type ClaimStatus =
  | "pending_verification"
  | "pending_review"
  | "approved"
  | "rejected"
  | "cancelled";

export interface Claim {
  id: string;
  status: ClaimStatus;
  action: string;
  accepted_at: string;
  awarded?: Quantity[];
  effect_ids?: string[];
  zero_reason?: "daily_cap" | "expired" | null;
  rules_version?: number;
}

export interface ClaimPage {
  items: Claim[];
  next_cursor?: string | null;
}

export type OrderStatus =
  | "opened"
  | "accepted"
  | "fulfilled"
  | "cancelled"
  | "expired";

export interface CreateOrder {
  space_id: string;
  action_key: string;
  target: Quantity;
  reward: Quantity;
  expires_at: string;
  note?: string;
}

export interface Order {
  id: string;
  status: OrderStatus;
  requester_character_id: string;
  worker_character_id?: string | null;
  space_id: string;
  action_key: string;
  target: Quantity;
  reward: Quantity;
  escrowed?: number;
  fee_bps: number;
  expires_at: string;
  note?: string;
}

export interface OrderPage {
  items: Order[];
  next_cursor?: string | null;
}

export interface DeliverOrderRequest {
  action_run_id: string;
}

export interface Delivery {
  order: Order;
  settlement: {
    journal_id: string;
    worker_payout: Quantity;
    fee: Quantity;
    item_delivered: Quantity;
  };
}

export interface ActionDef {
  id: string;
  key: string;
  version?: number;
  requires: {
    skill?: string | null;
    facility?: string | null;
  };
  consumes: Quantity[];
  produces: Quantity[];
  base_xp?: number;
  grants_effect?: boolean;
  duration_seconds?: number;
}

export interface RunAction {
  action_key: string;
  space_id: string;
  placement_id?: string | null;
  order_id?: string | null;
  gathering_id?: string | null;
  inputs?: Quantity[];
}

export interface Effect {
  id: string;
  kind: "xp_boost";
  multiplier: number;
  remaining_uses: number;
  source_asset: string;
  queued_position?: number;
}

export interface ActionRunXp {
  skill: string;
  amount: number;
  multiplier: number;
}

export interface ActionRun {
  id: string;
  status: "completed" | "rejected";
  action_key: string;
  consumed: Quantity[];
  produced: Quantity[];
  xp?: ActionRunXp[];
  effects_created?: Effect[];
  effects_used?: string[];
  journal_id?: string | null;
}

export interface Tile {
  x: number;
  y: number;
  rotation?: 0 | 90 | 180 | 270;
}

export interface Placement {
  id: string;
  asset: string;
  facility_kind?: string | null;
  tile: Tile;
  owner_character_id?: string;
}

export type SpaceKind =
  | "kitchen"
  | "field_stream"
  | "market"
  | "workshop"
  | "clinic"
  | "home"
  | "shop";

export type SpacePermission = "enter" | "act" | "place" | "host" | "lease";

export interface Space {
  id: string;
  town_id: string;
  kind: SpaceKind;
  name: string;
  permissions: SpacePermission[];
  placements: Placement[];
}

export interface PlaceItemRequest {
  asset: string;
  tile: Tile;
}

export interface CreateGatheringRequest {
  space_id: string;
  title: string;
  starts_at: string;
  capacity: number;
  invitee_character_ids?: string[];
}

export interface GatheringParticipant {
  character_id: string;
  state: "invited" | "joined" | "declined";
}

export interface Gathering {
  id: string;
  space_id: string;
  host_character_id: string;
  title: string;
  starts_at: string;
  capacity: number;
  participants: GatheringParticipant[];
}

export interface CouponOffer {
  id: string;
  title: string;
  face_value_krw?: number;
  price: Quantity;
  price_version: number;
  available_now: number;
  expires_at?: string | null;
}

export interface Redemption {
  id: string;
  offer_id: string;
  status: "reserved" | "issuing" | "issued" | "failed" | "used" | "expired";
  code?: string | null;
  expires_at?: string | null;
}

/**
 * Developer-only simulator request matching POST /v1/internal/simulated-claims.
 */
export interface CreateSimulatedClaimRequest {
  user_id: string;
  merchant_id: string;
  transaction_id: string;
  purchased_at: string;
}

export interface WriteOptions {
  idempotencyKey?: string;
  /** Keep the provided Idempotency-Key even if it previously failed (for replay tests). */
  preserveKeyOnRetry?: boolean;
}

export interface ListOrdersParams {
  town_id?: string;
  status?: OrderStatus;
  mine?: boolean;
  cursor?: string;
  limit?: number;
}

export interface ReallifeApiClient {
  readonly mode: "http" | "mock";
  readonly currentCharacterId: string;
  readonly currentUserId: string;

  getWallet(): Promise<Wallet>;
  listWalletEntries(cursor?: string, limit?: number): Promise<LedgerEntryPage>;

  createEvidenceUpload(
    body: EvidenceUploadRequest,
    opts?: WriteOptions
  ): Promise<EvidenceUploadResponse>;
  createClaim(body: CreateClaim, opts?: WriteOptions): Promise<Claim>;
  listClaims(cursor?: string, limit?: number): Promise<ClaimPage>;
  getClaim(claimId: string): Promise<Claim>;

  createOrder(body: CreateOrder, opts?: WriteOptions): Promise<Order>;
  listOrders(params?: ListOrdersParams): Promise<OrderPage>;
  getOrder(orderId: string): Promise<Order>;
  acceptOrder(orderId: string, opts?: WriteOptions): Promise<Order>;
  deliverOrder(
    orderId: string,
    body: DeliverOrderRequest,
    opts?: WriteOptions
  ): Promise<Delivery>;
  cancelOrder(orderId: string, opts?: WriteOptions): Promise<Order>;

  listActionDefs(spaceId?: string): Promise<{ items: ActionDef[] }>;
  runAction(body: RunAction, opts?: WriteOptions): Promise<ActionRun>;

  getInventory(): Promise<{ items: Quantity[] }>;
  listEffects(): Promise<{ items: Effect[] }>;
  getSpace(spaceId: string): Promise<Space>;
  placeItem(
    spaceId: string,
    body: PlaceItemRequest,
    opts?: WriteOptions
  ): Promise<Placement>;

  createGathering(
    body: CreateGatheringRequest,
    opts?: WriteOptions
  ): Promise<Gathering>;
  joinGathering(gatheringId: string, opts?: WriteOptions): Promise<Gathering>;

  listCouponOffers(): Promise<{ items: CouponOffer[] }>;
  createRedemption(
    body: { offer_id: string; price_version: number },
    opts?: WriteOptions
  ): Promise<Redemption>;
  getRedemption(redemptionId: string): Promise<Redemption>;

  /** Quests, growth skills, pet, home & weekly festival (/v1/quests, /v1/quests/{questId}/claim). */
  listQuests(): Promise<QuestPage>;
  claimQuest(questId: string, opts?: WriteOptions): Promise<Quest>;

  /** Companion pet (/v1/pets/adopt, /v1/pets/{petId}/care). */
  adoptPet(body: AdoptPetRequest, opts?: WriteOptions): Promise<Pet>;
  carePet(
    petId: string,
    body: CarePetRequest,
    opts?: WriteOptions
  ): Promise<Pet>;

  /** My Home expansion (/v1/home/upgrade). */
  upgradeHome(opts?: WriteOptions): Promise<GrowthHome>;

  /** Flea Market user-to-user listings (/v1/listings). */
  listListings(status?: ListingStatus): Promise<{ items: MarketListing[] }>;
  createListing(
    body: CreateListingRequest,
    opts?: WriteOptions
  ): Promise<MarketListing>;
  buyListing(
    listingId: string,
    opts?: WriteOptions
  ): Promise<ListingPurchaseResult>;
  cancelListing(
    listingId: string,
    opts?: WriteOptions
  ): Promise<MarketListing>;

  /** Neighbor Home Directory & Guestbook (/v1/homes/directory, /v1/spaces/{id}/guestbook). */
  listHomeDirectory(): Promise<{ items: HomeDirectoryEntry[] }>;
  listGuestbook(spaceId: string): Promise<{ items: GuestbookEntry[] }>;
  writeGuestbook(
    spaceId: string,
    body: { message: string },
    opts?: WriteOptions
  ): Promise<GuestbookEntry>;

  /** Village Codex / Collection & Milestone Rewards (/v1/codex, /v1/codex/{milestoneId}/claim). */
  getCodex(): Promise<CodexPage>;
  claimCodexMilestone(
    milestoneId: string,
    opts?: WriteOptions
  ): Promise<CodexMilestone>;

  /** Village NPCs, Affinity & Story Chapters (/v1/npcs, /v1/npcs/{npcId}/talk, /v1/npcs/{npcId}/gift). */
  listNpcs(): Promise<NpcListPage>;
  talkToNpc(npcId: string, opts?: WriteOptions): Promise<NpcTalkResult>;
  giftToNpc(
    npcId: string,
    body: NpcGiftRequest,
    opts?: WriteOptions
  ): Promise<NpcGiftResult>;

  /** Character Wardrobe & Cosmetic Equipment (/v1/wardrobe). */
  getWardrobe(): Promise<WardrobeState>;
  purchaseWardrobeItem(
    body: { item_key: string },
    opts?: WriteOptions
  ): Promise<WardrobeState>;
  equipWardrobe(
    body: EquipWardrobeRequest,
    opts?: WriteOptions
  ): Promise<WardrobeState>;

  /** Village Bulletin Board & Seasonal Festival (/v1/bulletin). */
  getBulletin(): Promise<BulletinPage>;
  postBulletin(
    body: { message: string },
    opts?: WriteOptions
  ): Promise<BulletinPost>;
  cheerFestival(opts?: WriteOptions): Promise<FestivalCheerResult>;

  /** Real-Life <-> Game Bidirectional O2O Missions (/v1/o2o-missions). */
  listO2oMissions(): Promise<O2oMissionPage>;
  checkinO2oMission(
    missionId: string,
    body: { proof_note?: string },
    opts?: WriteOptions
  ): Promise<O2oCheckinResult>;

  /** Resolves the authenticated character's My Home space UUID from GET /v1/quests home.id. */
  resolveMyHomeSpaceId(): Promise<string>;

  /** Personal My Home living state & activities (/v1/spaces/{spaceId}/living). */
  getHomeLiving(spaceId: string): Promise<HomeLivingState>;
  restAtHome(spaceId: string, opts?: WriteOptions): Promise<HomeLivingState>;
  readAtHome(
    spaceId: string,
    body: { book_key: HomeBookKey },
    opts?: WriteOptions
  ): Promise<HomeLivingState>;
  cookAtHome(
    spaceId: string,
    body: { dish_key: HomeDishKey },
    opts?: WriteOptions
  ): Promise<HomeLivingState>;
  setHomeTheme(
    spaceId: string,
    body: SetHomeThemeRequest,
    opts?: WriteOptions
  ): Promise<HomeLivingState>;
  undoHomeTheme(spaceId: string, opts?: WriteOptions): Promise<HomeLivingState>;

  /** Developer-only manual simulator endpoint (/v1/internal/simulated-claims). */
  createSimulatedClaim(
    body: CreateSimulatedClaimRequest,
    opts?: WriteOptions
  ): Promise<Claim>;
}

export type QuestStatus = "locked" | "active" | "ready" | "claimed";

export interface QuestReward {
  xp: number;
  coins: number;
  item?: string;
  recipe?: string;
}

export interface Quest {
  id: string;
  key: string;
  title: string;
  story_step?: number;
  progress: number;
  target: number;
  status: QuestStatus;
  reward: QuestReward;
}

export type PetSpecies = "dog" | "cat";
export type PetCareActivity = "feed" | "walk";

export interface AdoptPetRequest {
  species: PetSpecies;
}

export interface CarePetRequest {
  activity: PetCareActivity;
}

export interface Pet {
  id: string;
  species: PetSpecies;
  level: number;
  affinity: number;
  next_care_at?: string;
}

export interface GrowthHome {
  id: string;
  tier: number;
  width: number;
  height: number;
  next_cost?: {
    coins: number;
    wood: number;
  };
}

export interface SkillSummary {
  skill: string;
  xp: number;
  level: number;
}

export interface FestivalProgress {
  target: number;
  contributions: number;
  mine: number;
  ends_at: string;
}

export interface QuestPage {
  day: string;
  items: Quest[];
  xp: number;
  level: number;
  skills: SkillSummary[];
  pet?: Pet;
  home: GrowthHome;
  festival: FestivalProgress;
}

export type ListingStatus = "active" | "sold" | "cancelled";

export interface MarketListing {
  id: string;
  seller_character_id: string;
  seller_name: string;
  space_id: string;
  item: Quantity;
  price: Quantity;
  fee_bps: number;
  status: ListingStatus;
  note?: string;
  created_at: string;
}

export interface CreateListingRequest {
  space_id: string;
  item: Quantity;
  price: Quantity;
  note?: string;
}

export interface ListingPurchaseResult {
  listing: MarketListing;
  settlement: {
    journal_id: string;
    seller_payout: Quantity;
    fee: Quantity;
    item_received: Quantity;
  };
}

export interface HomeDirectoryEntry {
  space_id: string;
  owner_character_id: string;
  owner_name: string;
  title: string;
  tier: number;
  width: number;
  height: number;
  furniture_count: number;
  guestbook_count: number;
  is_mine: boolean;
}

export interface GuestbookEntry {
  id: string;
  space_id: string;
  author_character_id: string;
  author_name: string;
  message: string;
  created_at: string;
}

export type CodexCategory = "forage_fish" | "crops_cooking" | "furniture";
export type CodexMilestoneStatus = "active" | "ready" | "claimed";

export interface CodexEntry {
  asset: string;
  category: CodexCategory;
  title: string;
  discovered: boolean;
  count: number;
  first_discovered_at?: string | null;
}

export interface CodexMilestone {
  id: string;
  key: string;
  title: string;
  category?: CodexCategory | null;
  target: number;
  progress: number;
  status: CodexMilestoneStatus;
  reward: {
    coins: number;
    xp: number;
    title_badge?: string;
  };
}

export interface CodexPage {
  discovered_count: number;
  total_count: number;
  entries: CodexEntry[];
  milestones: CodexMilestone[];
  titles: string[];
}

export interface NpcStoryChapter {
  level: number;
  title: string;
  body: string;
  unlocked: boolean;
}

export interface NpcSummary {
  id: string;
  key: string;
  name: string;
  role: string;
  location_label: string;
  affinity: number;
  level: number;
  max_level: number;
  hearts: number;
  talked_today: boolean;
  gifted_today: boolean;
  favorite_assets: string[];
  greeting: string;
  story_chapters: NpcStoryChapter[];
}

export interface NpcListPage {
  day: string;
  items: NpcSummary[];
}

export interface NpcTalkResult {
  npc: NpcSummary;
  affinity_gained: number;
  dialogue: string;
  reward_xp: number;
}

export interface NpcGiftRequest {
  asset: string;
  quantity: number;
}

export interface NpcGiftResult {
  npc: NpcSummary;
  affinity_gained: number;
  is_favorite: boolean;
  reaction: string;
  reward_xp: number;
}

export type WardrobeSlot = "outfit" | "hat";

export interface WardrobeItem {
  key: string;
  slot: WardrobeSlot;
  name: string;
  price_coins: number;
  tint_hex?: string | null;
  badge_emoji?: string | null;
  unlocked: boolean;
}

export interface WardrobeEquipped {
  outfit_key: string;
  hat_key: string | null;
  title_badge: string | null;
}

export interface WardrobeState {
  equipped: WardrobeEquipped;
  unlocked_keys: string[];
  items: WardrobeItem[];
  available_titles: string[];
}

export interface EquipWardrobeRequest {
  outfit_key?: string;
  hat_key?: string | null;
  title_badge?: string | null;
}

export interface BulletinPost {
  id: string;
  author_character_id: string;
  author_name: string;
  message: string;
  created_at: string;
}

export interface BulletinPage {
  season_title: string;
  season_subtitle: string;
  festival_goal: number;
  festival_progress: number;
  cheered_today: boolean;
  posts: BulletinPost[];
}

export interface FestivalCheerResult {
  festival_goal: number;
  festival_progress: number;
  cheered_today: boolean;
  reward_xp: number;
}

export interface O2oMission {
  id: string;
  key: string;
  title: string;
  real_life_task: string;
  location_hint: string;
  category: "walk" | "cafe" | "dining" | "culture";
  completed_today: boolean;
  real_life_reward_label: string;
  game_reward: {
    coins: number;
    redeemable: boolean;
    xp: number;
    skill: string;
    item?: string | null;
    stamps: number;
  };
}

export interface O2oMissionPage {
  day: string;
  total_stamps: number;
  items: O2oMission[];
}

export interface O2oCheckinResult {
  mission: O2oMission;
  total_stamps: number;
  message: string;
}

export type HomeThemePresetId = "warm_wood" | "forest_study" | "sunset_bistro";
export type HomeLightingId = "warm" | "daylight" | "moonlight";
export type HomeFloorTintHex = "#d5ebd8" | "#ffe0cc" | "#d2def2" | null;
export type HomeBookKey =
  | "book.woodcraft"
  | "book.seasonal_cook"
  | "book.lantern_tales";
export type HomeDishKey = "mushroom_soup" | "fish_stew" | "carrot_bread";

export interface HomeLivingThemeSnapshot {
  themePreset: HomeThemePresetId;
  floorTintHex: HomeFloorTintHex;
  lightingId: HomeLightingId;
}

export interface HomePlatedDish {
  key: HomeDishKey;
  label: string;
  emoji: string;
}

export interface HomeLivingState {
  themePreset: HomeThemePresetId;
  floorTintHex: HomeFloorTintHex;
  lightingId: HomeLightingId;
  prevSnapshot: HomeLivingThemeSnapshot | null;
  restCount: number;
  restedTodayDay: string | null;
  knowledgeXp: number;
  readBookKeys: HomeBookKey[];
  platedDish: HomePlatedDish | null;
}

export interface SetHomeThemeRequest {
  themePreset?: HomeThemePresetId;
  floorTintHex?: HomeFloorTintHex;
  lightingId?: HomeLightingId;
}





