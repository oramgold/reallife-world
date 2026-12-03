/**
 * Official seed UUIDs synchronized with backend/supabase/migrations/0003_world_loop.sql
 * plus PR #10 planned space UUIDs (00000000-0000-0000-0000-000000000201 ~ 0209).
 */
export const HAEDEUN_TOWN_ID = "00000000-0000-4000-8000-000000000001";

/** Seeded spaces in 0003_world_loop.sql */
export const HAEDEUN_KITCHEN_SPACE_ID = "00000000-0000-4000-8000-000000000101"; // kind: kitchen
export const HAEDEUN_MARKET_SPACE_ID = "00000000-0000-4000-8000-000000000102"; // kind: market (gather.wood)
export const HAEDEUN_WORKSHOP_SPACE_ID = "00000000-0000-4000-8000-000000000103"; // kind: workshop (craft.table, woodwork.*)
export const HAEDEUN_SHOP_SPACE_ID = "00000000-0000-4000-8000-000000000104"; // kind: shop (place)

/** Extended spaces synchronized for backend PR #10 (0201 ~ 0209) */
export const MY_HOME_SPACE_ID = "00000000-0000-0000-0000-000000000201";
export const NEIGHBOR_HOUSE_SPACE_ID = "00000000-0000-0000-0000-000000000202";
export const BURGER_SHOP_SPACE_ID = "00000000-0000-0000-0000-000000000203";
export const BAKERY_SPACE_ID = "00000000-0000-0000-0000-000000000204";
export const CAFE_SPACE_ID = "00000000-0000-0000-0000-000000000205";
export const FARM_SPACE_ID = "00000000-0000-0000-0000-000000000206";
export const FISHING_PIER_SPACE_ID = "00000000-0000-0000-0000-000000000207";
export const DELIVERY_HUB_SPACE_ID = "00000000-0000-0000-0000-000000000208";
export const MARKET_STALL_SPACE_ID = "00000000-0000-0000-0000-000000000209";

/** Alias preserved for legacy references */
export const HAEDEUN_HOME_SPACE_ID = MY_HOME_SPACE_ID;

/** Cooldown & cap constants */
export const GATHER_WOOD_COOLDOWN_SECONDS = 30;
export const GATHER_WOOD_COIN_REWARD = 25;
export const GATHER_WOOD_DAILY_CAP_COINS = 300;
export const FISH_CAST_COOLDOWN_SECONDS = 20;

export const DEMO_USER_ID = "30000000-0000-4000-8000-000000000001";
export const DEMO_CHARACTER_ID = "40000000-0000-4000-8000-000000000001";
export const NEIGHBOR_CHARACTER_ID = "40000000-0000-4000-8000-000000000002";

export const ASSET_LABELS: Record<string, string> = {
  COIN: "월드 코인",
  SIM_COIN: "시뮬 코인(비교환)",
  ITEM_WOOD: "원목 목재",
  ITEM_TABLE: "원목 식탁",
  ITEM_MEAL: "마을 식사",
  ITEM_MEAL_BURGER: "수제버거 식사",
  ITEM_STOVE: "조리 화덕",
  ITEM_BENCH: "목공 작업대",
  ITEM_SEED: "작물 씨앗",
  ITEM_CROP: "제철 농산물",
  ITEM_FISH: "강변 생선",
  ITEM_BREAD: "갓 구운 빵",
  ITEM_FISH_STEW: "생선 스튜",
  ITEM_DELIVERY_PARCEL: "배달 꾸러미",
  ITEM_CHAIR: "원목 의자",
  ITEM_BED: "아늑한 침대",
  ITEM_BOOKSHELF: "원목 책장",
  ITEM_SOFA: "패브릭 소파",
  ITEM_RUG: "포근한 러그",
};

/** Furniture assets placeable in My Home decorate mode -> 2D atlas frame key */
export const FURNITURE_ASSET_TO_FRAME: Record<string, string> = {
  ITEM_BED: "furn_bed",
  ITEM_SOFA: "furn_sofa",
  ITEM_BOOKSHELF: "furn_bookshelf",
  ITEM_RUG: "furn_rug",
  ITEM_BENCH: "furn_workbench",
  ITEM_STOVE: "furn_stove",
  ITEM_TABLE: "prop_dining_table",
  ITEM_CHAIR: "prop_dining_table",
};

export const DECORATE_FURNITURE_ASSETS = [
  "ITEM_BED",
  "ITEM_SOFA",
  "ITEM_BOOKSHELF",
  "ITEM_RUG",
  "ITEM_BENCH",
  "ITEM_STOVE",
  "ITEM_TABLE",
] as const;

export function formatAssetLabel(asset: string): string {
  return ASSET_LABELS[asset] ?? asset;
}
