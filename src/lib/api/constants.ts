/**
 * Stable UUIDs for Haedeun Village town, spaces, and demo local session.
 * Real backend sessions override user/character IDs via Bearer JWT.
 */
export const HAEDEUN_TOWN_ID = "10000000-0000-4000-8000-000000000001";
export const HAEDEUN_WORKSHOP_SPACE_ID = "20000000-0000-4000-8000-000000000001";
export const HAEDEUN_KITCHEN_SPACE_ID = "20000000-0000-4000-8000-000000000002";
export const HAEDEUN_HOME_SPACE_ID = "20000000-0000-4000-8000-000000000003";

export const DEMO_USER_ID = "30000000-0000-4000-8000-000000000001";
export const DEMO_CHARACTER_ID = "40000000-0000-4000-8000-000000000001";
export const NEIGHBOR_CHARACTER_ID = "40000000-0000-4000-8000-000000000002";

export const ASSET_LABELS: Record<string, string> = {
  COIN: "월드 코인",
  SIM_COIN: "시뮬 코인(비교환)",
  ITEM_WOOD: "원목 목재",
  ITEM_TABLE: "원목 식탁",
  ITEM_MEAL_BURGER: "수제버거 식사",
};

export function formatAssetLabel(asset: string): string {
  return ASSET_LABELS[asset] ?? asset;
}
