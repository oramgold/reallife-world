/**
 * Official seed UUIDs synchronized 1:1 with backend/supabase/migrations/0003_world_loop.sql.
 * Real backend sessions override user/character IDs via Supabase Auth JWT.
 */
export const HAEDEUN_TOWN_ID = "00000000-0000-4000-8000-000000000001";

/** Seeded spaces in 0003_world_loop.sql */
export const HAEDEUN_KITCHEN_SPACE_ID = "00000000-0000-4000-8000-000000000101"; // kind: kitchen (공동 부엌·식당)
export const HAEDEUN_MARKET_SPACE_ID = "00000000-0000-4000-8000-000000000102"; // kind: market (시장·광장, gather.wood)
export const HAEDEUN_WORKSHOP_SPACE_ID = "00000000-0000-4000-8000-000000000103"; // kind: workshop (공방, craft.table)
export const HAEDEUN_SHOP_SPACE_ID = "00000000-0000-4000-8000-000000000104"; // kind: shop (집·빈 점포, place 권한)

/** Alias preserved for home/residential references */
export const HAEDEUN_HOME_SPACE_ID = HAEDEUN_SHOP_SPACE_ID;

/** gather.wood limits from 0003_world_loop.sql & 0004_review_limits.sql */
export const GATHER_WOOD_COOLDOWN_SECONDS = 30;
export const GATHER_WOOD_COIN_REWARD = 25;
export const GATHER_WOOD_DAILY_CAP_COINS = 300;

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
};

export function formatAssetLabel(asset: string): string {
  return ASSET_LABELS[asset] ?? asset;
}
