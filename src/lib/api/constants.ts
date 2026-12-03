/**
 * Official seed UUIDs synchronized 1:1 with:
 * - backend/supabase/migrations/0003_world_loop.sql (0001, 0101~0104)
 * - backend/supabase/migrations/0006_expanded_life_activities.sql (0201~0209)
 * - backend/supabase/migrations/0007_world_quests_growth.sql (0301~0303)
 */
export const HAEDEUN_TOWN_ID = "00000000-0000-4000-8000-000000000001";

/** Seeded spaces in 0003_world_loop.sql */
export const HAEDEUN_KITCHEN_SPACE_ID = "00000000-0000-4000-8000-000000000101"; // kind: kitchen
export const HAEDEUN_MARKET_SPACE_ID = "00000000-0000-4000-8000-000000000102"; // kind: market (gather.wood)
export const HAEDEUN_WORKSHOP_SPACE_ID = "00000000-0000-4000-8000-000000000103"; // kind: workshop
export const HAEDEUN_SHOP_SPACE_ID = "00000000-0000-4000-8000-000000000104"; // kind: shop (place)

/** Seeded spaces in 0006_expanded_life_activities.sql (0201~0209) */
export const FARM_SPACE_ID = "00000000-0000-4000-8000-000000000201"; // zone: farm (field_stream)
export const FISHING_PIER_SPACE_ID = "00000000-0000-4000-8000-000000000202"; // zone: pier (field_stream)
export const MARKET_STALL_SPACE_ID = "00000000-0000-4000-8000-000000000203"; // zone: stall (market: errand.pickup & market.sell_produce)
export const BURGER_ALLEY_SPACE_ID = "00000000-0000-4000-8000-000000000204"; // zone: alley (market)
export const BURGER_SHOP_SPACE_ID = "00000000-0000-4000-8000-000000000205"; // zone: burger_interior (kitchen, stove)
export const BAKERY_SPACE_ID = "00000000-0000-4000-8000-000000000206"; // zone: bakery (kitchen, oven)
export const CAFE_SPACE_ID = "00000000-0000-4000-8000-000000000207"; // zone: cafe (kitchen, table)
export const WORKSHOP_INTERIOR_SPACE_ID = "00000000-0000-4000-8000-000000000208"; // zone: workshop_interior (workshop, workbench)
export const NEIGHBOR_HOUSE_SPACE_ID = "00000000-0000-4000-8000-000000000209"; // zone: neighbor_home (home, decor)

/** Seeded spaces in 0007_world_quests_growth.sql (0301~0303) */
export const FOREST_TRAIL_SPACE_ID = "00000000-0000-4000-8000-000000000301"; // zone: forest_trail (field_stream, trail)
export const BEACH_WALK_SPACE_ID = "00000000-0000-4000-8000-000000000302"; // zone: beach_walk (market, beach_stand)
export const PLAZA_STAGE_SPACE_ID = "00000000-0000-4000-8000-000000000303"; // zone: plaza_stage (market, stage)

/** Cooldown & timer constants synchronized with 0004, 0006 & 0007 SQL */
export const GATHER_WOOD_COOLDOWN_SECONDS = 30;
export const GATHER_WOOD_COIN_REWARD = 25;
export const GATHER_WOOD_DAILY_CAP_COINS = 300;
export const FISH_CAST_COOLDOWN_SECONDS = 30;
export const FARM_HARVEST_WAIT_SECONDS = 60;
export const ERRAND_DELIVER_WAIT_SECONDS = 15;
export const FOREST_FORAGE_COOLDOWN_SECONDS = 15;
export const FOREST_HARDWOOD_COOLDOWN_SECONDS = 120;
export const BEACH_SHELL_COOLDOWN_SECONDS = 15;
export const PET_CARE_COOLDOWN_SECONDS = 30;

export const DEMO_USER_ID = "30000000-0000-4000-8000-000000000001";
export const DEMO_CHARACTER_ID = "40000000-0000-4000-8000-000000000001";
export const NEIGHBOR_CHARACTER_ID = "40000000-0000-4000-8000-000000000002";

export const ASSET_LABELS: Record<string, string> = {
  COIN: "월드 코인",
  SIM_COIN: "시뮬 코인(비교환)",
  ITEM_WOOD: "원목 목재",
  ITEM_HARDWOOD: "단단한 원목",
  ITEM_TABLE: "원목 식탁",
  ITEM_MEAL: "마을 식사",
  ITEM_MEAL_BURGER: "수제버거 식사",
  ITEM_STOVE: "조리 화덕",
  ITEM_OVEN: "베이커리 오븐",
  ITEM_BENCH: "목공 작업대",
  ITEM_SEED_CARROT: "당근 씨앗",
  ITEM_SEEDLING: "자라는 새싹",
  ITEM_CARROT: "당근",
  ITEM_FLOUR: "밀가루",
  ITEM_FISH: "강변 생선",
  ITEM_BREAD: "갓 구운 빵",
  ITEM_FISH_STEW: "생선 스튜",
  ITEM_MUSHROOM: "솔숲 버섯",
  ITEM_MUSHROOM_SOUP: "버섯 수프",
  ITEM_SHELL: "바다 조개",
  ITEM_PARCEL: "동네 배달 꾸러미",
  ITEM_BED: "아늑한 침대",
  ITEM_SOFA: "패브릭 소파",
  ITEM_BOOKSHELF: "원목 책장",
  ITEM_RUG: "포근한 러그",
  ITEM_CHAIR: "원목 의자",
  ITEM_SHELL_CHAIR: "조개 의자",
};

/** 0006 & 0007 facilities footprint sizes (width x height in tiles) */
export const FACILITY_FOOTPRINTS: Record<string, { w: number; h: number }> = {
  ITEM_BED: { w: 1, h: 2 },
  ITEM_SOFA: { w: 2, h: 1 },
  ITEM_BOOKSHELF: { w: 2, h: 1 },
  ITEM_RUG: { w: 2, h: 2 },
  ITEM_CHAIR: { w: 1, h: 1 },
  ITEM_SHELL_CHAIR: { w: 1, h: 1 },
  ITEM_TABLE: { w: 1, h: 1 },
  ITEM_BENCH: { w: 1, h: 1 },
  ITEM_STOVE: { w: 1, h: 1 },
  ITEM_OVEN: { w: 1, h: 1 },
};

export function getFacilityFootprint(asset: string): { w: number; h: number } {
  return FACILITY_FOOTPRINTS[asset] ?? { w: 1, h: 1 };
}

/** Maps backend item asset codes to 2D atlas frame keys for InteriorScene furniture placement. */
export const FURNITURE_ASSET_TO_FRAME: Record<string, string> = {
  ITEM_BED: "furn_bed",
  ITEM_SOFA: "furn_sofa",
  ITEM_BOOKSHELF: "furn_bookshelf",
  ITEM_RUG: "furn_rug",
  ITEM_BENCH: "furn_workbench",
  ITEM_STOVE: "furn_stove",
  ITEM_TABLE: "prop_dining_table",
  ITEM_CHAIR: "prop_dining_table",
  ITEM_SHELL_CHAIR: "prop_dining_table",
};

export const DECORATE_FURNITURE_ASSETS = [
  "ITEM_BED",
  "ITEM_SOFA",
  "ITEM_BOOKSHELF",
  "ITEM_RUG",
  "ITEM_BENCH",
  "ITEM_STOVE",
  "ITEM_TABLE",
  "ITEM_CHAIR",
  "ITEM_SHELL_CHAIR",
] as const;

export function formatAssetLabel(asset: string): string {
  return ASSET_LABELS[asset] ?? asset;
}

/** 0007_world_quests_growth.sql: skill_level(xp) = 1 + xp / 50 */
export const SKILL_XP_PER_LEVEL = 50;

export const CORE_SKILL_META: Array<{
  skill: "foraging" | "farming" | "fishing" | "cooking" | "woodwork";
  label: string;
  unlocks: Record<number, string>;
}> = [
  {
    skill: "foraging",
    label: "채집",
    unlocks: {
      2: "솔숲·해변 채집 숙련",
      3: "단단한 원목 채집(forest.hardwood) 해금!",
      4: "숲의 장인 배지",
    },
  },
  {
    skill: "farming",
    label: "농사",
    unlocks: {
      2: "풍성한 당근 수확 숙련",
      3: "씨앗 선별(farm.sort_seeds) 해금!",
      4: "해든 농부 마스터",
    },
  },
  {
    skill: "fishing",
    label: "낚시",
    unlocks: {
      2: "해변 낚시 포인트 숙련",
      3: "낚시 쿨다운 -10초 단축 해금!",
      4: "강과 바다의 명인",
    },
  },
  {
    skill: "cooking",
    label: "요리",
    unlocks: {
      2: "갓 구운 빵·스튜 버프 숙련",
      3: "버섯 수프(cook.mushroom_soup) 해금!",
      4: "미식가 마스터",
    },
  },
  {
    skill: "woodwork",
    label: "목공",
    unlocks: {
      2: "고급 침대·소파 제작 숙련",
      3: "조각 소파(woodwork.carved_sofa) 해금!",
      4: "건축 마스터",
    },
  },
];

export function getSkillUnlockLabel(skill: string, level: number): string {
  const meta = CORE_SKILL_META.find((m) => m.skill === skill);
  const nextLevel = level + 1;
  if (!meta) return `Lv.${nextLevel} 숙련 보너스`;
  return meta.unlocks[nextLevel] ?? `Lv.${nextLevel} ${meta.label} 숙련 보너스`;
}

export function getSkillKoreanLabel(skill: string): string {
  return CORE_SKILL_META.find((m) => m.skill === skill)?.label ?? skill;
}

/** 0007_world_quests_growth.sql home_tiers: (1,12,10,0,0), (2,16,12,100,2), (3,20,14,250,5) */
export const HOME_TIER_SPECS: Record<
  1 | 2 | 3,
  {
    tier: 1 | 2 | 3;
    name: string;
    width: number;
    height: number;
    costCoins: number;
    costWood: number;
  }
> = {
  1: {
    tier: 1,
    name: "1단계 · 아늑한 원룸",
    width: 12,
    height: 10,
    costCoins: 0,
    costWood: 0,
  },
  2: {
    tier: 2,
    name: "2단계 · 햇살 거실 확장",
    width: 16,
    height: 12,
    costCoins: 100,
    costWood: 2,
  },
  3: {
    tier: 3,
    name: "3단계 · 해든 타운 저택",
    width: 20,
    height: 14,
    costCoins: 250,
    costWood: 5,
  },
};
