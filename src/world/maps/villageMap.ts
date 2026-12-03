import { TILE_INDEX } from "../assets/worldAtlas2d";
import type { RoomId } from "./interiors";

export type OutdoorZoneId =
  | "haedeun-town-2d"
  | "pine-forest-2d"
  | "coastal-walk-2d";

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
  | "pet";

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
/* 1. 해든 마을 광장 (Central Town Plaza — 28×22)                               */
/* -------------------------------------------------------------------------- */
const TOWN_W = 28;
const TOWN_H = 22;

function buildVillageGround(): number[][] {
  const g: number[][] = [];
  for (let ty = 0; ty < TOWN_H; ty++) {
    const row: number[] = [];
    for (let tx = 0; tx < TOWN_W; tx++) {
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

      // Southern riverside water band (ty 19..21)
      if (ty >= 19) {
        row.push(TILE_INDEX.tile_water);
        continue;
      }

      // Main village cobble plaza & avenues
      const isCentralSquare = tx >= 9 && tx <= 18 && ty >= 6 && ty <= 12;
      const isMainHorizontal = ty >= 9 && ty <= 10 && tx >= 2 && tx <= 25;
      const isNorthEntranceStrip = ty === 5 && tx >= 3 && tx <= 23;
      const isSouthEntranceStrip = ty === 15 && tx >= 3 && tx <= 23;
      const isNorthSouthRoad = (tx === 13 || tx === 14) && ty >= 5 && ty <= 17;
      if (
        isCentralSquare ||
        isMainHorizontal ||
        isNorthEntranceStrip ||
        isSouthEntranceStrip ||
        isNorthSouthRoad
      ) {
        row.push(TILE_INDEX.tile_cobble);
        continue;
      }

      // Farm soil zone (west side)
      if (tx >= 3 && tx <= 7 && ty >= 7 && ty <= 8) {
        row.push(TILE_INDEX.tile_soil);
        continue;
      }

      // Warm dirt footpath leading to pier & farm
      const isPierPath = tx >= 18 && tx <= 21 && ty >= 15 && ty <= 18;
      const isFarmPath = tx >= 2 && tx <= 8 && ty === 6;
      if (isPierPath || isFarmPath) {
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
  name: "해든 마을 광장",
  subtitle: "주말 마켓 · 생활 시설 · 동쪽 솔숲 / 남쪽 해변 연결",
  width: TOWN_W,
  height: TOWN_H,
  spawn: { tx: 13, ty: 9 },
  dogSpawn: { tx: 14, ty: 10 },
  ground: buildVillageGround(),
  portals: [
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
    // North row enterable buildings (5x2 footprint, entrance tile right below doorTile)
    {
      id: "my-home",
      frameKey: "bldg_my_home",
      tx: 3,
      ty: 3,
      label: "마이홈 (문 앞으로 이동/클릭하여 입장 · 꾸미기 & 확장)",
      interior: "interior_my_home",
    },
    {
      id: "burger-shop",
      frameKey: "bldg_burger_shop",
      tx: 11,
      ty: 3,
      label: "버거 골목 본점 (입장 · 요리 & 식사)",
      interior: "interior_burger_shop",
    },
    {
      id: "sunny-bakery",
      frameKey: "bldg_bakery",
      tx: 19,
      ty: 3,
      label: "써니 번 베이커리 (입장 · 빵 굽기)",
      interior: "interior_bakery",
    },

    // South row enterable buildings (5x2 footprint)
    {
      id: "craft-workshop",
      frameKey: "bldg_workshop",
      tx: 3,
      ty: 13,
      label: "해든 목공방 (입장 · 식탁/가구 제작)",
      interior: "interior_workshop",
    },
    {
      id: "roast-cafe",
      frameKey: "bldg_cafe",
      tx: 11,
      ty: 13,
      label: "로스트 & 워크 카페 (입장 · 휴식 & 식사)",
      interior: "interior_cafe",
    },
    {
      id: "neighbor-house",
      frameKey: "bldg_neighbor_house",
      tx: 19,
      ty: 13,
      label: "이웃 주민의 집 (입장 · 배달 완료)",
      interior: "interior_neighbor_house",
    },

    // Central plaza activity landmarks + festival quest board & weekend market
    {
      id: "quest-board",
      frameKey: "prop_quest_board",
      tx: 10,
      ty: 7,
      label: "식탁 의뢰 게시판",
      activity: "order-board",
    },
    {
      id: "festival-quest-board",
      frameKey: "prop_quest_board",
      tx: 13,
      ty: 6,
      label: "해든 광장 축제·일일 미션 게시판",
      activity: "quests",
    },
    {
      id: "market-stall",
      frameKey: "prop_market_stall",
      tx: 16,
      ty: 7,
      label: "주말 마켓 · 농산물 노점상",
      activity: "market",
    },
    {
      id: "shared-dining-table",
      frameKey: "prop_dining_table",
      tx: 10,
      ty: 11,
      label: "마을 공동 식탁 (함께 식사)",
      activity: "kitchen-dining",
    },
    {
      id: "delivery-bike",
      frameKey: "prop_delivery_bike",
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

    // Southeast riverside fishing pier (2x2 walkable over river edge)
    {
      id: "fishing-pier",
      frameKey: "prop_fishing_pier",
      tx: 19,
      ty: 18,
      label: "강변 낚시터 (낚시하기)",
      activity: "fish",
    },

    // My Home mailbox & road signposts
    {
      id: "home-mailbox",
      frameKey: "prop_mailbox",
      tx: 8,
      ty: 4,
      label: "마이홈 우체통",
    },
    {
      id: "sign-east-forest",
      frameKey: "prop_mailbox",
      tx: 25,
      ty: 8,
      label: "이정표: 동쪽 솔숲 채집길 →",
    },
    {
      id: "sign-south-beach",
      frameKey: "prop_mailbox",
      tx: 12,
      ty: 17,
      label: "이정표: 남쪽 해변 산책로 ↓",
    },

    // Warm street lamps
    { id: "lamp-nw", frameKey: "prop_street_lamp", tx: 9, ty: 6 },
    { id: "lamp-ne", frameKey: "prop_street_lamp", tx: 18, ty: 6 },
    { id: "lamp-sw", frameKey: "prop_street_lamp", tx: 9, ty: 12 },
    { id: "lamp-se", frameKey: "prop_street_lamp", tx: 18, ty: 12 },

    // Oak trees (clickable for gather.wood)
    {
      id: "oak-e1",
      frameKey: "prop_tree_oak",
      tx: 24,
      ty: 6,
      label: "참나무 숲 (목재 채집)",
      activity: "gather-wood",
    },
    {
      id: "oak-w1",
      frameKey: "prop_tree_oak",
      tx: 1,
      ty: 6,
      label: "참나무 (목재 채집)",
      activity: "gather-wood",
    },
    {
      id: "oak-w2",
      frameKey: "prop_tree_oak",
      tx: 1,
      ty: 11,
      label: "참나무 (목재 채집)",
      activity: "gather-wood",
    },
    {
      id: "oak-se",
      frameKey: "prop_tree_oak",
      tx: 25,
      ty: 12,
      label: "참나무 (목재 채집)",
      activity: "gather-wood",
    },
    {
      id: "oak-sw",
      frameKey: "prop_tree_oak",
      tx: 2,
      ty: 17,
      label: "강변 참나무 (목재 채집)",
      activity: "gather-wood",
    },
    {
      id: "oak-river-e",
      frameKey: "prop_tree_oak",
      tx: 24,
      ty: 17,
      label: "강변 참나무 (목재 채집)",
      activity: "gather-wood",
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
      label: "서쪽 포털 → 해든 마을 광장",
    },
    {
      tx: 0,
      ty: 9,
      targetZone: "haedeun-town-2d",
      targetSpawn: { tx: 24, ty: 10 },
      label: "서쪽 포털 → 해든 마을 광장",
    },
  ],
  objects: [
    {
      id: "forest-sign",
      frameKey: "prop_mailbox",
      tx: 2,
      ty: 7,
      label: "이정표: ← 해든 마을 광장 / 솔숲 채집길",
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
      frameKey: "prop_dining_table",
      tx: 13,
      ty: 8,
      label: "숲속 쉼터 식탁 (함께 식사)",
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
    { id: "ftree-1", frameKey: "prop_tree_oak", tx: 3, ty: 2, label: "솔숲 고목 (목재 채집)", activity: "gather-wood" },
    { id: "ftree-2", frameKey: "prop_tree_oak", tx: 9, ty: 2, label: "솔숲 참나무 (목재 채집)", activity: "gather-wood" },
    { id: "ftree-3", frameKey: "prop_tree_oak", tx: 14, ty: 2, label: "솔숲 참나무 (목재 채집)", activity: "gather-wood" },
    { id: "ftree-4", frameKey: "prop_tree_oak", tx: 17, ty: 5, label: "솔숲 참나무 (목재 채집)", activity: "gather-wood" },
    { id: "ftree-5", frameKey: "prop_tree_oak", tx: 20, ty: 7, label: "깊은 숲 원목 (목재 채집)", activity: "gather-wood" },
    { id: "ftree-6", frameKey: "prop_tree_oak", tx: 20, ty: 11, label: "깊은 숲 원목 (목재 채집)", activity: "gather-wood" },
    { id: "ftree-7", frameKey: "prop_tree_oak", tx: 4, ty: 12, label: "솔숲 참나무 (목재 채집)", activity: "gather-wood" },
    { id: "ftree-8", frameKey: "prop_tree_oak", tx: 8, ty: 15, label: "솔숲 참나무 (목재 채집)", activity: "gather-wood" },
    { id: "ftree-9", frameKey: "prop_tree_oak", tx: 16, ty: 15, label: "솔숲 참나무 (목재 채집)", activity: "gather-wood" },
    { id: "flamp-1", frameKey: "prop_street_lamp", tx: 5, ty: 7 },
    { id: "flamp-2", frameKey: "prop_street_lamp", tx: 12, ty: 10 },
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
      label: "북쪽 포털 → 해든 마을 광장",
    },
    {
      tx: 12,
      ty: 0,
      targetZone: "haedeun-town-2d",
      targetSpawn: { tx: 14, ty: 17 },
      label: "북쪽 포털 → 해든 마을 광장",
    },
  ],
  objects: [
    {
      id: "beach-sign",
      frameKey: "prop_mailbox",
      tx: 10,
      ty: 1,
      label: "이정표: ↑ 해든 마을 광장 / 해변 산책로",
    },
    {
      id: "beach-pier",
      frameKey: "prop_fishing_pier",
      tx: 11,
      ty: 12,
      label: "바다 낚시 부두 (낚시하기)",
      activity: "fish",
    },
    {
      id: "beach-market",
      frameKey: "prop_market_stall",
      tx: 16,
      ty: 2,
      label: "해변 조개 가판대 (beach.sell_shell)",
      activity: "beach",
    },
    {
      id: "beach-bench-west",
      frameKey: "prop_dining_table",
      tx: 5,
      ty: 5,
      label: "해변 전망 벤치 (함께 식사)",
      activity: "kitchen-dining",
    },
    {
      id: "beach-bench-east",
      frameKey: "prop_dining_table",
      tx: 17,
      ty: 5,
      label: "파도 소리 벤치 (함께 식사)",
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
    { id: "blamp-1", frameKey: "prop_street_lamp", tx: 4, ty: 2 },
    { id: "blamp-2", frameKey: "prop_street_lamp", tx: 19, ty: 2 },
    { id: "btree-1", frameKey: "prop_tree_oak", tx: 1, ty: 1, label: "해송 (목재 채집)", activity: "gather-wood" },
    { id: "btree-2", frameKey: "prop_tree_oak", tx: 21, ty: 1, label: "해송 (목재 채집)", activity: "gather-wood" },
  ],
};

export const OUTDOOR_ZONES: Record<OutdoorZoneId, OutdoorMap2D> = {
  "haedeun-town-2d": HAEDEUN_VILLAGE_2D,
  "pine-forest-2d": PINE_FOREST_2D,
  "coastal-walk-2d": COASTAL_WALK_2D,
};
