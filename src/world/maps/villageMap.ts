import { TILE_INDEX } from "../assets/worldAtlas2d";
import type { RoomId } from "./interiors";

export type OutdoorActivityKind =
  | "order-board"
  | "workshop"
  | "kitchen-dining"
  | "gather-wood"
  | "farm"
  | "fish"
  | "errand"
  | "market";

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

export interface OutdoorMap2D {
  id: "haedeun-town-2d";
  name: string;
  subtitle: string;
  width: number;
  height: number;
  spawn: { tx: number; ty: number };
  dogSpawn: { tx: number; ty: number };
  /** 2D array indexed as ground[ty][tx] using TILE_INDEX values */
  ground: number[][];
  objects: MapObjectPlacement[];
}

const WIDTH = 28;
const HEIGHT = 22;

function buildVillageGround(): number[][] {
  const g: number[][] = [];
  for (let ty = 0; ty < HEIGHT; ty++) {
    const row: number[] = [];
    for (let tx = 0; tx < WIDTH; tx++) {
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
      const isNorthSouthRoad = (tx === 13 || tx === 14) && ty >= 5 && ty <= 18;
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

/**
 * Unified 2D Top-Down 3/4 Orthographic Town Map ('해든 마을 · 광장').
 * Includes all 6 enterable buildings, farm plots, riverside fishing pier,
 * market stall, quest board, delivery bike, shared dining table, oak trees,
 * street lamps, and an autonomous village dog.
 */
export const HAEDEUN_VILLAGE_2D: OutdoorMap2D = {
  id: "haedeun-town-2d",
  name: "해든 마을",
  subtitle: "2D 탑다운 생활 타운 · 실내 진입 & 생활 활동",
  width: WIDTH,
  height: HEIGHT,
  spawn: { tx: 13, ty: 9 },
  dogSpawn: { tx: 14, ty: 10 },
  ground: buildVillageGround(),
  objects: [
    // North row enterable buildings (5x2 footprint, entrance tile right below doorTile)
    {
      id: "my-home",
      frameKey: "bldg_my_home",
      tx: 3,
      ty: 3,
      label: "마이홈 (문 앞으로 이동/클릭하여 입장 · 꾸미기)",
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
      label: "이웃 주민의 집 (입장)",
      interior: "interior_neighbor_house",
    },

    // Central plaza activity landmarks
    {
      id: "quest-board",
      frameKey: "prop_quest_board",
      tx: 10,
      ty: 7,
      label: "식탁 의뢰 게시판",
      activity: "order-board",
    },
    {
      id: "market-stall",
      frameKey: "prop_market_stall",
      tx: 16,
      ty: 7,
      label: "광장 농산물·생선 노점상",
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
      label: "해든 텃밭 · 씨앗 심기 & 수확",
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

    // My Home mailbox
    {
      id: "home-mailbox",
      frameKey: "prop_mailbox",
      tx: 8,
      ty: 4,
      label: "마이홈 우체통",
    },

    // Warm street lamps
    { id: "lamp-nw", frameKey: "prop_street_lamp", tx: 9, ty: 6 },
    { id: "lamp-ne", frameKey: "prop_street_lamp", tx: 18, ty: 6 },
    { id: "lamp-sw", frameKey: "prop_street_lamp", tx: 9, ty: 12 },
    { id: "lamp-se", frameKey: "prop_street_lamp", tx: 18, ty: 12 },

    // Oak trees (clickable for gather.wood!)
    {
      id: "oak-e1",
      frameKey: "prop_tree_oak",
      tx: 24,
      ty: 6,
      label: "참나무 숲 (목재 채집)",
      activity: "gather-wood",
    },
    {
      id: "oak-e2",
      frameKey: "prop_tree_oak",
      tx: 25,
      ty: 8,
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
