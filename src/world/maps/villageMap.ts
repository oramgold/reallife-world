import { TILE_INDEX } from "../assets/worldAtlas2d";
import type { RoomId } from "./interiors";

export type OutdoorZoneId =
  | "haedeun-town-2d"
  | "pine-forest-2d"
  | "coastal-walk-2d"
  | "moonlight-hill-2d"
  | "riverside-market-2d";

export type OutdoorActivityKind =
  | "order-board"
  | "workshop"
  | "kitchen-dining"
  | "gather-wood"
  | "farm"
  | "fish"
  | "errand"
  | "market"
  | "forest"
  | "beach"
  | "quests"
  | "pet"
  | "o2o-missions";

export interface MapObjectPlacement {
  id: string;
  frameKey: string;
  /** Top-left tile of footprint */
  tx: number;
  ty: number;
  label?: string;
  interior?: RoomId;
  activity?: OutdoorActivityKind;
}

export interface PortalPlacement {
  tx: number;
  ty: number;
  targetZone: OutdoorZoneId;
  targetSpawn: { tx: number; ty: number };
  label: string;
}

export interface OutdoorMap2D {
  id: OutdoorZoneId;
  name: string;
  subtitle: string;
  width: number;
  height: number;
  spawn: { tx: number; ty: number };
  dogSpawn: { tx: number; ty: number };
  /** 2D array indexed as ground[ty][tx] using TILE_INDEX values */
  ground: number[][];
  portals: PortalPlacement[];
  objects: MapObjectPlacement[];
}

/* -------------------------------------------------------------------------- */
/* 1. 해든 동네 광장 (Dongne Main Town — 28×22)                                 */
/* -------------------------------------------------------------------------- */
const TOWN_W = 28;
const TOWN_H = 22;

function buildVillageGround(): number[][] {
  const g: number[][] = [];
  for (let ty = 0; ty < TOWN_H; ty++) {
    const row: number[] = [];
    for (let tx = 0; tx < TOWN_W; tx++) {
      // North portal to Moonlight Hill Camping (tx 13..14, ty 1)
      if ((tx === 13 || tx === 14) && ty === 1) {
        row.push(TILE_INDEX.tile_portal);
        continue;
      }
      // West portal to Riverside Market Street (tx 1, ty 9..10)
      if (tx === 1 && (ty === 9 || ty === 10)) {
        row.push(TILE_INDEX.tile_portal);
        continue;
      }
      // East portal to Pine Forest (tx 26, ty 9..10)
      if (tx === 26 && (ty === 9 || ty === 10)) {
        row.push(TILE_INDEX.tile_portal);
        continue;
      }
      // South portal to Coastal Walk (tx 13..14, ty 18)
      if ((tx === 13 || tx === 14) && ty === 18) {
        row.push(TILE_INDEX.tile_portal);
        continue;
      }

      // Southern stream bank (ty 19) & stream water (ty 20..21)
      if (ty === 19) {
        row.push(TILE_INDEX.tile_water_bank);
        continue;
      }
      if (ty >= 20) {
        row.push(TILE_INDEX.tile_water);
        continue;
      }

      // Main horizontal asphalt road with central crosswalk & manholes
      if ((ty === 9 || ty === 10) && tx >= 2 && tx <= 25) {
        if (tx === 13 || tx === 14) {
          row.push(TILE_INDEX.tile_crosswalk);
        } else if ((tx === 7 && ty === 9) || (tx === 21 && ty === 10)) {
          row.push(TILE_INDEX.tile_asphalt_manhole);
        } else {
          row.push(TILE_INDEX.tile_asphalt_road);
        }
        continue;
      }

      // Shopfront sidewalks (north ty=5, south ty=15)
      if ((ty === 5 || ty === 15) && tx >= 2 && tx <= 25) {
        row.push(TILE_INDEX.tile_cobble);
        continue;
      }

      // North-south alley stone road & central plaza
      const isNorthSouthRoad = (tx === 13 || tx === 14) && ty >= 2 && ty <= 17;
      const isCentralPlaza =
        tx >= 9 &&
        tx <= 18 &&
        ((ty >= 6 && ty <= 8) || (ty >= 11 && ty <= 12));
      const isPierPath = tx >= 18 && tx <= 21 && ty >= 16 && ty <= 18;
      const isFarmPath = tx >= 2 && tx <= 8 && ty === 6;
      if (isNorthSouthRoad || isCentralPlaza || isPierPath || isFarmPath) {
        row.push(TILE_INDEX.tile_alley_stone);
        continue;
      }

      // Farm soil zone (west side)
      if (tx >= 3 && tx <= 7 && ty >= 7 && ty <= 8) {
        row.push(TILE_INDEX.tile_soil);
        continue;
      }

      // Playground sand/dirt ground (east park)
      if (tx >= 20 && tx <= 26 && ty >= 6 && ty <= 8) {
        row.push(TILE_INDEX.tile_dirt);
        continue;
      }

      row.push(TILE_INDEX.tile_grass);
    }
    g.push(row);
  }
  return g;
}

export const HAEDEUN_VILLAGE_2D: OutdoorMap2D = {
  id: "haedeun-town-2d",
  name: "해든 동네 광장",
  subtitle: "동: 솔숲 · 남: 해변 · 북: 달빛 언덕 · 서: 강변 시장 연결",
  width: TOWN_W,
  height: TOWN_H,
  spawn: { tx: 13, ty: 9 },
  dogSpawn: { tx: 14, ty: 10 },
  ground: buildVillageGround(),
  portals: [
    {
      tx: 13,
      ty: 1,
      targetZone: "moonlight-hill-2d",
      targetSpawn: { tx: 11, ty: 15 },
      label: "북쪽 포털 → 달빛 언덕 캠핑장",
    },
    {
      tx: 14,
      ty: 1,
      targetZone: "moonlight-hill-2d",
      targetSpawn: { tx: 12, ty: 15 },
      label: "북쪽 포털 → 달빛 언덕 캠핑장",
    },
    {
      tx: 1,
      ty: 9,
      targetZone: "riverside-market-2d",
      targetSpawn: { tx: 23, ty: 8 },
      label: "서쪽 포털 → 강변 시장 거리",
    },
    {
      tx: 1,
      ty: 10,
      targetZone: "riverside-market-2d",
      targetSpawn: { tx: 23, ty: 9 },
      label: "서쪽 포털 → 강변 시장 거리",
    },
    {
      tx: 26,
      ty: 9,
      targetZone: "pine-forest-2d",
      targetSpawn: { tx: 2, ty: 9 },
      label: "동쪽 포털 → 솔숲 채집길",
    },
    {
      tx: 26,
      ty: 10,
      targetZone: "pine-forest-2d",
      targetSpawn: { tx: 2, ty: 9 },
      label: "동쪽 포털 → 솔숲 채집길",
    },
    {
      tx: 13,
      ty: 18,
      targetZone: "coastal-walk-2d",
      targetSpawn: { tx: 11, ty: 2 },
      label: "남쪽 포털 → 해변 산책로",
    },
    {
      tx: 14,
      ty: 18,
      targetZone: "coastal-walk-2d",
      targetSpawn: { tx: 12, ty: 2 },
      label: "남쪽 포털 → 해변 산책로",
    },
  ],
  objects: [
    // North row Dongne buildings (doors open onto ty=5 sidewalk)
    {
      id: "my-home",
      frameKey: "bld_rooftop",
      tx: 2,
      ty: 2,
      label: "마이홈 옥탑방 (문 앞으로 이동/클릭하여 입장 · 꾸미기 & 확장)",
      interior: "interior_my_home",
    },
    {
      id: "shop-convenience",
      frameKey: "bld_convenience",
      tx: 7,
      ty: 3,
      label: "동네 편의점 (간식 & 장보기)",
      activity: "market",
    },
    {
      id: "burger-shop",
      frameKey: "bld_bunsik",
      tx: 10,
      ty: 3,
      label: "동네 분식집 (입장 · 요리 & 식사)",
      interior: "interior_burger_shop",
    },
    {
      id: "sunny-bakery",
      frameKey: "bld_bakery",
      tx: 15,
      ty: 3,
      label: "동네 빵집 (입장 · 빵 굽기)",
      interior: "interior_bakery",
    },
    {
      id: "shop-pharmacy",
      frameKey: "bld_pharmacy",
      tx: 18,
      ty: 3,
      label: "동네 약국",
    },
    {
      id: "shop-laundry",
      frameKey: "bld_laundry",
      tx: 21,
      ty: 3,
      label: "동네 세탁소",
    },
    {
      id: "shop-hair",
      frameKey: "bld_hair_salon",
      tx: 24,
      ty: 3,
      label: "동네 미용실",
    },

    // South row Dongne buildings (doors open onto ty=15 sidewalk)
    {
      id: "craft-workshop",
      frameKey: "bld_stationery",
      tx: 2,
      ty: 13,
      label: "동네 문방구 & 공방 (입장 · 가구 제작)",
      interior: "interior_workshop",
    },
    {
      id: "shop-mart",
      frameKey: "bld_mart",
      tx: 5,
      ty: 13,
      label: "동네 마트 (식재료 구매)",
      activity: "market",
    },
    {
      id: "roast-cafe",
      frameKey: "bld_cafe",
      tx: 9,
      ty: 13,
      label: "동네 로스트 카페 (입장 · 휴식 & 식사)",
      interior: "interior_cafe",
    },
    {
      id: "shop-diner",
      frameKey: "bld_diner",
      tx: 15,
      ty: 13,
      label: "동네 백반 식당 (함께 식사)",
      activity: "kitchen-dining",
    },
    {
      id: "neighbor-house",
      frameKey: "bld_villa_brick",
      tx: 19,
      ty: 12,
      label: "벽돌 빌라 이웃집 (입장 · 배달 완료)",
      interior: "interior_neighbor_house",
    },
    {
      id: "shop-community",
      frameKey: "bld_community",
      tx: 24,
      ty: 13,
      label: "동네 작은 도서관",
    },

    // East park: playground & exercise set on dirt ground
    {
      id: "dongne-playground",
      frameKey: "prop_playground",
      tx: 20,
      ty: 6,
      label: "동네 놀이터",
    },
    {
      id: "dongne-exercise",
      frameKey: "prop_exercise_set",
      tx: 24,
      ty: 6,
      label: "공원 운동기구",
    },

    // Central plaza activity landmarks
    {
      id: "quest-board",
      frameKey: "prop_quest_board",
      tx: 11,
      ty: 7,
      label: "식탁 의뢰 게시판",
      activity: "order-board",
    },
    {
      id: "festival-quest-board",
      frameKey: "prop_quest_board",
      tx: 12,
      ty: 7,
      label: "해든 광장 축제·일일 미션 게시판",
      activity: "quests",
    },
    {
      id: "market-stall",
      frameKey: "prop_street_stall",
      tx: 16,
      ty: 7,
      label: "동네 분식 노점 · 주말 마켓",
      activity: "market",
    },
    {
      id: "dongne-bus-stop",
      frameKey: "prop_bus_stop",
      tx: 15,
      ty: 8,
      label: "마을버스 정류장",
    },
    {
      id: "shared-dining-table",
      frameKey: "prop_bench",
      tx: 10,
      ty: 11,
      label: "동네 평상 쉼터 (함께 식사)",
      activity: "kitchen-dining",
    },
    {
      id: "delivery-bike",
      frameKey: "prop_bicycle",
      tx: 16,
      ty: 11,
      label: "동네 배달 자전거 (배달 의뢰)",
      activity: "errand",
    },

    // West farm zone (2x2 farm plots)
    {
      id: "farm-plot-west",
      frameKey: "prop_farm_plot",
      tx: 3,
      ty: 7,
      label: "해든 텃밭 · 당근 심기 & 수확",
      activity: "farm",
    },
    {
      id: "farm-plot-east",
      frameKey: "prop_farm_plot",
      tx: 6,
      ty: 7,
      label: "해든 텃밭 · 제철 작물 재배",
      activity: "farm",
    },

    // Southern stream fishing deck & stepping stones (walkable over water)
    {
      id: "fishing-pier",
      frameKey: "prop_fishing_deck",
      tx: 19,
      ty: 19,
      label: "하천 낚시터 (낚시하기)",
      activity: "fish",
    },
    {
      id: "stream-stepping-stones",
      frameKey: "prop_stepping_stones",
      tx: 10,
      ty: 19,
      label: "개천 징검다리",
    },

    // Street props: vending machine, postbox/bins, plants, basins, fence, utility poles, streetlamps
    {
      id: "vending-machine",
      frameKey: "prop_vending_machine",
      tx: 6,
      ty: 4,
      label: "동네 자판기",
      activity: "market",
    },
    {
      id: "postbox-bins",
      frameKey: "prop_postbox_bins",
      tx: 9,
      ty: 8,
      label: "우체통과 분리수거함",
    },
    {
      id: "potted-plants",
      frameKey: "prop_potted_plants",
      tx: 8,
      ty: 14,
      label: "골목 화분",
    },
    {
      id: "basins-barrel",
      frameKey: "prop_basins_barrel",
      tx: 23,
      ty: 14,
      label: "고무 대야와 물통",
    },
    {
      id: "brick-fence",
      frameKey: "prop_fence_wall",
      tx: 5,
      ty: 17,
      label: "벽돌 담장",
    },
    { id: "utility-pole-nw", frameKey: "prop_utility_pole", tx: 8, ty: 8, label: "전봇대" },
    { id: "utility-pole-se", frameKey: "prop_utility_pole", tx: 19, ty: 11, label: "전봇대" },

    { id: "lamp-nw", frameKey: "prop_streetlamp", tx: 9, ty: 6 },
    { id: "lamp-ne", frameKey: "prop_streetlamp", tx: 18, ty: 6 },
    { id: "lamp-sw", frameKey: "prop_streetlamp", tx: 9, ty: 11 },
    { id: "lamp-se", frameKey: "prop_streetlamp", tx: 18, ty: 11 },

    // Dongne trees (clickable for gather.wood)
    {
      id: "oak-w1",
      frameKey: "tree_cherry",
      tx: 1,
      ty: 6,
      label: "동네 벚나무 (목재 채집)",
      activity: "gather-wood",
    },
    {
      id: "oak-w2",
      frameKey: "tree_broadleaf",
      tx: 1,
      ty: 11,
      label: "동네 활엽수 (목재 채집)",
      activity: "gather-wood",
    },
    {
      id: "oak-se",
      frameKey: "tree_cherry",
      tx: 26,
      ty: 11,
      label: "동네 벚나무 (목재 채집)",
      activity: "gather-wood",
    },
    {
      id: "oak-sw",
      frameKey: "tree_willow",
      tx: 2,
      ty: 17,
      label: "개천 버드나무 (목재 채집)",
      activity: "gather-wood",
    },
    {
      id: "oak-river-e",
      frameKey: "tree_willow",
      tx: 24,
      ty: 17,
      label: "개천 버드나무 (목재 채집)",
      activity: "gather-wood",
    },
    {
      id: "shrub-south",
      frameKey: "tree_shrub",
      tx: 7,
      ty: 17,
      label: "관목과 꽃화분",
    },
  ],
};

/* -------------------------------------------------------------------------- */
/* 2. 솔숲 채집길 (Pine Forest Trail — 24×18)                                  */
/* -------------------------------------------------------------------------- */
const FOREST_W = 24;
const FOREST_H = 18;

function buildForestGround(): number[][] {
  const g: number[][] = [];
  for (let ty = 0; ty < FOREST_H; ty++) {
    const row: number[] = [];
    for (let tx = 0; tx < FOREST_W; tx++) {
      // West portal back to Haedeun Town Plaza
      if (tx === 0 && (ty === 8 || ty === 9)) {
        row.push(TILE_INDEX.tile_portal);
        continue;
      }
      // Small woodland creek on northeast corner
      if (tx >= 19 && ty <= 3) {
        row.push(TILE_INDEX.tile_water);
        continue;
      }
      // Winding dirt trail through pine forest
      const isMainTrail =
        (ty >= 8 && ty <= 9 && tx >= 1 && tx <= 18) ||
        (tx >= 10 && tx <= 11 && ty >= 4 && ty <= 14) ||
        (ty === 13 && tx >= 5 && tx <= 17);
      if (isMainTrail) {
        row.push(TILE_INDEX.tile_dirt);
        continue;
      }
      // Forest mushroom / herb soil foraging clearings
      const isMushroomClearing =
        (tx >= 6 && tx <= 8 && ty >= 4 && ty <= 5) ||
        (tx >= 14 && tx <= 16 && ty >= 11 && ty <= 12);
      if (isMushroomClearing) {
        row.push(TILE_INDEX.tile_soil);
        continue;
      }
      row.push(TILE_INDEX.tile_grass);
    }
    g.push(row);
  }
  return g;
}

export const PINE_FOREST_2D: OutdoorMap2D = {
  id: "pine-forest-2d",
  name: "솔숲 채집길",
  subtitle: "울창한 나무 숲 · 원목·버섯 채집 포인트",
  width: FOREST_W,
  height: FOREST_H,
  spawn: { tx: 2, ty: 9 },
  dogSpawn: { tx: 3, ty: 9 },
  ground: buildForestGround(),
  portals: [
    {
      tx: 0,
      ty: 8,
      targetZone: "haedeun-town-2d",
      targetSpawn: { tx: 24, ty: 9 },
      label: "서쪽 포털 → 해든 동네 광장",
    },
    {
      tx: 0,
      ty: 9,
      targetZone: "haedeun-town-2d",
      targetSpawn: { tx: 24, ty: 10 },
      label: "서쪽 포털 → 해든 동네 광장",
    },
  ],
  objects: [
    {
      id: "forest-sign",
      frameKey: "prop_mailbox",
      tx: 2,
      ty: 7,
      label: "이정표: ← 해든 동네 광장 / 솔숲 채집길",
    },
    {
      id: "forest-quest-board",
      frameKey: "prop_quest_board",
      tx: 12,
      ty: 6,
      label: "솔숲 채집 일일 미션 게시판",
      activity: "quests",
    },
    {
      id: "forest-picnic-table",
      frameKey: "prop_bench",
      tx: 13,
      ty: 8,
      label: "숲속 쉼터 평상 (함께 식사)",
      activity: "kitchen-dining",
    },
    // Mushroom / herb foraging patches (0007 forest.forage / forest.hardwood)
    {
      id: "forest-mushroom-n",
      frameKey: "prop_farm_plot",
      tx: 6,
      ty: 4,
      label: "솔숲 버섯·단단한 원목 채집지 (forest.forage)",
      activity: "forest",
    },
    {
      id: "forest-mushroom-s",
      frameKey: "prop_farm_plot",
      tx: 14,
      ty: 11,
      label: "이끼 버섯 군락지 (forest.forage)",
      activity: "forest",
    },
    // Dense harvestable forest trees
    { id: "ftree-1", frameKey: "tree_broadleaf", tx: 3, ty: 2, label: "솔숲 고목 (목재 채집)", activity: "gather-wood" },
    { id: "ftree-2", frameKey: "tree_broadleaf", tx: 9, ty: 2, label: "솔숲 활엽수 (목재 채집)", activity: "gather-wood" },
    { id: "ftree-3", frameKey: "tree_cherry", tx: 14, ty: 2, label: "솔숲 벚나무 (목재 채집)", activity: "gather-wood" },
    { id: "ftree-4", frameKey: "tree_willow", tx: 17, ty: 5, label: "계곡 버드나무 (목재 채집)", activity: "gather-wood" },
    { id: "ftree-5", frameKey: "tree_broadleaf", tx: 20, ty: 7, label: "깊은 숲 원목 (목재 채집)", activity: "gather-wood" },
    { id: "ftree-6", frameKey: "tree_broadleaf", tx: 20, ty: 11, label: "깊은 숲 원목 (목재 채집)", activity: "gather-wood" },
    { id: "ftree-7", frameKey: "tree_cherry", tx: 4, ty: 12, label: "솔숲 벚나무 (목재 채집)", activity: "gather-wood" },
    { id: "ftree-8", frameKey: "tree_broadleaf", tx: 8, ty: 15, label: "솔숲 활엽수 (목재 채집)", activity: "gather-wood" },
    { id: "ftree-9", frameKey: "tree_willow", tx: 16, ty: 15, label: "솔숲 버드나무 (목재 채집)", activity: "gather-wood" },
    { id: "flamp-1", frameKey: "prop_streetlamp", tx: 5, ty: 7 },
    { id: "flamp-2", frameKey: "prop_streetlamp", tx: 12, ty: 10 },
  ],
};

/* -------------------------------------------------------------------------- */
/* 3. 해변 산책로 (Coastal Boardwalk & Beach — 24×18)                          */
/* -------------------------------------------------------------------------- */
const BEACH_W = 24;
const BEACH_H = 18;

function buildBeachGround(): number[][] {
  const g: number[][] = [];
  for (let ty = 0; ty < BEACH_H; ty++) {
    const row: number[] = [];
    for (let tx = 0; tx < BEACH_W; tx++) {
      // North portal back to Haedeun Town Plaza
      if ((tx === 11 || tx === 12) && ty === 0) {
        row.push(TILE_INDEX.tile_portal);
        continue;
      }
      // Southern ocean waves (ty 13..17)
      if (ty >= 13) {
        row.push(TILE_INDEX.tile_water);
        continue;
      }
      // Northern cobble coastal promenade (ty 1..5)
      if (ty >= 2 && ty <= 4 && tx >= 2 && tx <= 21) {
        row.push(TILE_INDEX.tile_cobble);
        continue;
      }
      if ((tx === 11 || tx === 12) && ty >= 1 && ty <= 7) {
        row.push(TILE_INDEX.tile_cobble);
        continue;
      }
      // Shell-gathering wet sand patches
      if (
        (tx >= 4 && tx <= 6 && ty >= 10 && ty <= 11) ||
        (tx >= 17 && tx <= 19 && ty >= 10 && ty <= 11)
      ) {
        row.push(TILE_INDEX.tile_soil);
        continue;
      }
      // Sandy beach (ty 6..12)
      if (ty >= 6) {
        row.push(TILE_INDEX.tile_dirt);
        continue;
      }
      row.push(TILE_INDEX.tile_grass);
    }
    g.push(row);
  }
  return g;
}

export const COASTAL_WALK_2D: OutdoorMap2D = {
  id: "coastal-walk-2d",
  name: "해변 산책로",
  subtitle: "모래사장 · 바다 부두 낚시 · 조개 채집 & 해변 벤치",
  width: BEACH_W,
  height: BEACH_H,
  spawn: { tx: 11, ty: 2 },
  dogSpawn: { tx: 12, ty: 3 },
  ground: buildBeachGround(),
  portals: [
    {
      tx: 11,
      ty: 0,
      targetZone: "haedeun-town-2d",
      targetSpawn: { tx: 13, ty: 17 },
      label: "북쪽 포털 → 해든 동네 광장",
    },
    {
      tx: 12,
      ty: 0,
      targetZone: "haedeun-town-2d",
      targetSpawn: { tx: 14, ty: 17 },
      label: "북쪽 포털 → 해든 동네 광장",
    },
  ],
  objects: [
    {
      id: "beach-sign",
      frameKey: "prop_mailbox",
      tx: 10,
      ty: 1,
      label: "이정표: ↑ 해든 동네 광장 / 해변 산책로",
    },
    {
      id: "beach-pier",
      frameKey: "prop_fishing_deck",
      tx: 11,
      ty: 13,
      label: "바다 낚시 부두 (낚시하기)",
      activity: "fish",
    },
    {
      id: "beach-market",
      frameKey: "prop_street_stall",
      tx: 16,
      ty: 2,
      label: "해변 조개 가판대 (beach.sell_shell)",
      activity: "beach",
    },
    {
      id: "beach-bench-west",
      frameKey: "prop_bench",
      tx: 5,
      ty: 5,
      label: "해변 전망 평상 (함께 식사)",
      activity: "kitchen-dining",
    },
    {
      id: "beach-bench-east",
      frameKey: "prop_bench",
      tx: 17,
      ty: 5,
      label: "파도 소리 평상 (함께 식사)",
      activity: "kitchen-dining",
    },
    {
      id: "beach-shells-w",
      frameKey: "prop_farm_plot",
      tx: 4,
      ty: 10,
      label: "모래사장 조개 채집지 (beach.gather_shell)",
      activity: "beach",
    },
    {
      id: "beach-shells-e",
      frameKey: "prop_farm_plot",
      tx: 17,
      ty: 10,
      label: "해변 바지락·조개 포인트 (beach.gather_shell)",
      activity: "beach",
    },
    { id: "blamp-1", frameKey: "prop_streetlamp", tx: 4, ty: 2 },
    { id: "blamp-2", frameKey: "prop_streetlamp", tx: 19, ty: 2 },
    { id: "btree-1", frameKey: "tree_willow", tx: 1, ty: 1, label: "해송 (목재 채집)", activity: "gather-wood" },
    { id: "btree-2", frameKey: "tree_broadleaf", tx: 21, ty: 1, label: "해송 (목재 채집)", activity: "gather-wood" },
  ],
};

/* -------------------------------------------------------------------------- */
/* 4. 달빛 언덕 캠핑장 (Moonlight Hill Camping — 24×18)                         */
/* -------------------------------------------------------------------------- */
const HILL_W = 24;
const HILL_H = 18;

function buildMoonlightHillGround(): number[][] {
  const g: number[][] = [];
  for (let ty = 0; ty < HILL_H; ty++) {
    const row: number[] = [];
    for (let tx = 0; tx < HILL_W; tx++) {
      // South portal back to Haedeun Town Plaza (tx 11..12, ty 17)
      if ((tx === 11 || tx === 12) && ty === 17) {
        row.push(TILE_INDEX.tile_portal);
        continue;
      }
      // Small mountain pond at top-right
      if (tx >= 17 && tx <= 21 && ty >= 2 && ty <= 5) {
        row.push(TILE_INDEX.tile_water);
        continue;
      }
      // Central stargazing deck & climbing trail
      const isDeck = tx >= 8 && tx <= 15 && ty >= 6 && ty <= 11;
      const isTrail = (tx === 11 || tx === 12) && ty >= 4 && ty <= 16;
      const isSidePath = ty === 8 && tx >= 4 && tx <= 19;
      if (isDeck) {
        row.push(TILE_INDEX.tile_alley_stone);
        continue;
      }
      if (isTrail || isSidePath) {
        row.push(TILE_INDEX.tile_dirt);
        continue;
      }
      row.push(TILE_INDEX.tile_grass);
    }
    g.push(row);
  }
  return g;
}

export const MOONLIGHT_HILL_2D: OutdoorMap2D = {
  id: "moonlight-hill-2d",
  name: "달빛 언덕 캠핑장",
  subtitle: "별빛 전망대 · 캠프파이어 식탁 · 장작 채집 & 야간 반딧불이 명소",
  width: HILL_W,
  height: HILL_H,
  spawn: { tx: 11, ty: 15 },
  dogSpawn: { tx: 12, ty: 14 },
  ground: buildMoonlightHillGround(),
  portals: [
    {
      tx: 11,
      ty: 17,
      targetZone: "haedeun-town-2d",
      targetSpawn: { tx: 13, ty: 2 },
      label: "남쪽 포털 → 해든 동네 광장",
    },
    {
      tx: 12,
      ty: 17,
      targetZone: "haedeun-town-2d",
      targetSpawn: { tx: 14, ty: 2 },
      label: "남쪽 포털 → 해든 동네 광장",
    },
  ],
  objects: [
    {
      id: "hill-sign",
      frameKey: "prop_mailbox",
      tx: 10,
      ty: 15,
      label: "이정표: ↓ 해든 동네 광장 / ↑ 달빛 언덕 전망대",
    },
    {
      id: "hill-old-house",
      frameKey: "bld_house_old",
      tx: 3,
      ty: 2,
      label: "언덕 오래된 한옥 주택",
    },
    {
      id: "hill-o2o-board",
      frameKey: "prop_quest_board",
      tx: 11,
      ty: 5,
      label: "현실 산책 · 별빛 미션 게시판 (현실 ↔ 게임 보상)",
      activity: "o2o-missions",
    },
    {
      id: "hill-camp-table",
      frameKey: "prop_bench",
      tx: 11,
      ty: 9,
      label: "달빛 캠프파이어 평상 (함께 식사 · 버프)",
      activity: "kitchen-dining",
    },
    {
      id: "hill-wood-w",
      frameKey: "tree_cherry",
      tx: 4,
      ty: 6,
      label: "언덕 벚나무 (목재 채집)",
      activity: "gather-wood",
    },
    {
      id: "hill-wood-e",
      frameKey: "tree_broadleaf",
      tx: 18,
      ty: 10,
      label: "별빛 활엽수 (목재 채집)",
      activity: "gather-wood",
    },
    {
      id: "hill-forage",
      frameKey: "prop_farm_plot",
      tx: 5,
      ty: 11,
      label: "언덕 야생 버섯 군락지 (솔숲 채집)",
      activity: "forest",
    },
    { id: "hlamp-1", frameKey: "prop_streetlamp", tx: 8, ty: 6 },
    { id: "hlamp-2", frameKey: "prop_streetlamp", tx: 15, ty: 6 },
    { id: "hlamp-3", frameKey: "prop_streetlamp", tx: 8, ty: 11 },
    { id: "hlamp-4", frameKey: "prop_streetlamp", tx: 15, ty: 11 },
  ],
};

/* -------------------------------------------------------------------------- */
/* 5. 강변 시장 거리 (Riverside Market Street — 26×18)                          */
/* -------------------------------------------------------------------------- */
const MARKET_W = 26;
const MARKET_H = 18;

function buildRiversideMarketGround(): number[][] {
  const g: number[][] = [];
  for (let ty = 0; ty < MARKET_H; ty++) {
    const row: number[] = [];
    for (let tx = 0; tx < MARKET_W; tx++) {
      // East portal back to Haedeun Town Plaza (tx 25, ty 8..9)
      if (tx === 25 && (ty === 8 || ty === 9)) {
        row.push(TILE_INDEX.tile_portal);
        continue;
      }
      // Southern riverside canal
      if (ty === 15) {
        row.push(TILE_INDEX.tile_water_bank);
        continue;
      }
      if (ty >= 16) {
        row.push(TILE_INDEX.tile_water);
        continue;
      }
      // Long market promenade & side alleys
      const isAvenue = ty >= 7 && ty <= 10 && tx >= 2 && tx <= 24;
      const isPlaza = tx >= 9 && tx <= 16 && ty >= 4 && ty <= 13;
      const isRiverWalk = ty === 13 && tx >= 3 && tx <= 23;
      if (isAvenue) {
        row.push(TILE_INDEX.tile_asphalt_road);
        continue;
      }
      if (isPlaza || isRiverWalk) {
        row.push(TILE_INDEX.tile_alley_stone);
        continue;
      }
      row.push(TILE_INDEX.tile_grass);
    }
    g.push(row);
  }
  return g;
}

export const RIVERSIDE_MARKET_2D: OutdoorMap2D = {
  id: "riverside-market-2d",
  name: "강변 시장 거리",
  subtitle: "로컬 제휴 팝업 부스 · 현실 미션 교환소 · 강변 산책로 & 낚시",
  width: MARKET_W,
  height: MARKET_H,
  spawn: { tx: 23, ty: 8 },
  dogSpawn: { tx: 22, ty: 9 },
  ground: buildRiversideMarketGround(),
  portals: [
    {
      tx: 25,
      ty: 8,
      targetZone: "haedeun-town-2d",
      targetSpawn: { tx: 2, ty: 9 },
      label: "동쪽 포털 → 해든 동네 광장",
    },
    {
      tx: 25,
      ty: 9,
      targetZone: "haedeun-town-2d",
      targetSpawn: { tx: 2, ty: 10 },
      label: "동쪽 포털 → 해든 동네 광장",
    },
  ],
  objects: [
    {
      id: "rm-sign",
      frameKey: "prop_mailbox",
      tx: 23,
      ty: 6,
      label: "이정표: → 해든 동네 광장 / ← 강변 시장 거리",
    },
    {
      id: "rm-o2o-hub",
      frameKey: "prop_street_stall",
      tx: 11,
      ty: 5,
      label: "🌍 현실 ↔ 게임 O2O 미션 팝업 부스 (체크인 · 양방향 보상)",
      activity: "o2o-missions",
    },
    {
      id: "rm-stall-w",
      frameKey: "prop_street_stall",
      tx: 5,
      ty: 5,
      label: "로컬 장터 노점 (배달 · 장터 활동)",
      activity: "market",
    },
    {
      id: "rm-stall-e",
      frameKey: "prop_street_stall",
      tx: 17,
      ty: 5,
      label: "강변 의뢰 게시판",
      activity: "order-board",
    },
    {
      id: "rm-bridge",
      frameKey: "prop_bridge_wood",
      tx: 11,
      ty: 14,
      label: "강변 나무 다리",
    },
    {
      id: "rm-pier",
      frameKey: "prop_fishing_deck",
      tx: 16,
      ty: 15,
      label: "강변 시장 낚시 부두 (낚시하기)",
      activity: "fish",
    },
    {
      id: "rm-dining",
      frameKey: "prop_bench",
      tx: 6,
      ty: 11,
      label: "강변 테라스 평상 (함께 식사)",
      activity: "kitchen-dining",
    },
    { id: "rmlamp-1", frameKey: "prop_streetlamp", tx: 4, ty: 7 },
    { id: "rmlamp-2", frameKey: "prop_streetlamp", tx: 12, ty: 7 },
    { id: "rmlamp-3", frameKey: "prop_streetlamp", tx: 20, ty: 7 },
    { id: "rmtree-1", frameKey: "tree_broadleaf", tx: 2, ty: 2, label: "강변 느티나무 (목재 채집)", activity: "gather-wood" },
    { id: "rmtree-2", frameKey: "tree_willow", tx: 22, ty: 2, label: "강변 버드나무 (목재 채집)", activity: "gather-wood" },
  ],
};

export const OUTDOOR_ZONES: Record<OutdoorZoneId, OutdoorMap2D> = {
  "haedeun-town-2d": HAEDEUN_VILLAGE_2D,
  "pine-forest-2d": PINE_FOREST_2D,
  "coastal-walk-2d": COASTAL_WALK_2D,
  "moonlight-hill-2d": MOONLIGHT_HILL_2D,
  "riverside-market-2d": RIVERSIDE_MARKET_2D,
};
