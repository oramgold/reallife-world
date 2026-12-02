import type { IsoMapDefinition, TileKind } from "./types";

const MAP_WIDTH = 16;
const MAP_HEIGHT = 16;

function buildHaedeunVillageTiles(): TileKind[][] {
  const tiles: TileKind[][] = [];

  for (let gy = 0; gy < MAP_HEIGHT; gy++) {
    const row: TileKind[] = [];
    for (let gx = 0; gx < MAP_WIDTH; gx++) {
      // North exit portal returning to Burger Alley
      if ((gx === 7 || gx === 8) && gy === 0) {
        row.push("portal");
        continue;
      }

      // Cozy village pond in the southeast corner (non-walkable water)
      if (gx >= 13 && gx <= 14 && gy >= 12 && gy <= 14) {
        row.push("water");
        continue;
      }

      // Central community plaza (quest board & shared dining space)
      if (gx >= 6 && gx <= 9 && gy >= 6 && gy <= 9) {
        row.push("plaza");
        continue;
      }

      // Community garden soil beds in the southwest
      if (gx >= 2 && gx <= 4 && gy >= 10 && gy <= 11) {
        row.push("garden_soil");
        continue;
      }

      // Main north-south and east-west village dirt paths
      if (
        ((gx === 7 || gx === 8) && gy >= 1 && gy <= 14) ||
        ((gy === 7 || gy === 8) && gx >= 1 && gx <= 14)
      ) {
        row.push("dirt_path");
        continue;
      }

      // Soft sunlit village grass
      row.push("grass");
    }
    tiles.push(row);
  }

  return tiles;
}

/**
 * Residential District: '해든 마을' (Haedeun Village) — 16x16 2.5D Isometric Map.
 * Designed around the core life-loop: 식탁 의뢰(게시판) → 제작 납품(공방/텃밭) → 함께 식사(공동 부엌/식탁).
 * Every 2x2 building and prop has walkable paths all around for natural Y-sorting occlusion.
 */
export const HAEDEUN_VILLAGE_MAP: IsoMapDefinition = {
  id: "haedeun-village",
  name: "해든 마을",
  subtitle: "주거지 · Haedeun Village",
  width: MAP_WIDTH,
  height: MAP_HEIGHT,
  spawn: { gx: 7, gy: 7 },
  tiles: buildHaedeunVillageTiles(),
  props: [
    // 2x2 Residential & Life-Loop Buildings (all walkable around their perimeter)
    {
      id: "my-home",
      kind: "bldg_my_home",
      gx: 2,
      gy: 3,
      footprintX: 2,
      footprintY: 2,
      label: "마이홈 (내 집 · 휴식 공간)",
      solid: true,
    },
    {
      id: "craft-workshop",
      kind: "bldg_workshop",
      gx: 11,
      gy: 3,
      footprintX: 2,
      footprintY: 2,
      label: "해든 공방 (작업대 · 제작 납품)",
      solid: true,
    },
    {
      id: "community-kitchen",
      kind: "bldg_community_kitchen",
      gx: 10,
      gy: 10,
      footprintX: 2,
      footprintY: 2,
      label: "공동 부엌 · 마을 식당 (함께 식사)",
      solid: true,
    },
    {
      id: "neighbor-house",
      kind: "bldg_neighbor_house",
      gx: 3,
      gy: 13,
      footprintX: 2,
      footprintY: 2,
      label: "이웃 주민의 집",
      solid: true,
    },

    // Central plaza life-loop landmarks
    {
      id: "village-quest-board",
      kind: "prop_quest_board",
      gx: 6,
      gy: 6,
      footprintX: 1,
      footprintY: 1,
      label: "식탁 의뢰 게시판 (오늘의 의뢰 확인)",
      solid: true,
    },
    {
      id: "shared-dining-table",
      kind: "prop_dining_table",
      gx: 9,
      gy: 9,
      footprintX: 1,
      footprintY: 1,
      label: "마을 공동 식탁 (함께 식사)",
      solid: true,
    },

    // My Home mailbox
    {
      id: "home-mailbox",
      kind: "prop_mailbox",
      gx: 4,
      gy: 5,
      footprintX: 1,
      footprintY: 1,
      label: "마이홈 우체통",
      solid: true,
    },

    // Community garden beds (southwest)
    {
      id: "garden-bed-west",
      kind: "prop_garden_bed",
      gx: 2,
      gy: 10,
      footprintX: 1,
      footprintY: 1,
      label: "해든 텃밭 · 허브 & 토마토",
      solid: true,
    },
    {
      id: "garden-bed-east",
      kind: "prop_garden_bed",
      gx: 4,
      gy: 10,
      footprintX: 1,
      footprintY: 1,
      label: "해든 텃밭 · 제철 채소",
      solid: true,
    },

    // Cozy village benches
    {
      id: "village-bench-workshop",
      kind: "prop_bench",
      gx: 10,
      gy: 5,
      footprintX: 1,
      footprintY: 1,
      label: "공방 앞 쉼터 벤치",
      solid: true,
    },
    {
      id: "village-bench-pond",
      kind: "prop_bench",
      gx: 12,
      gy: 13,
      footprintX: 1,
      footprintY: 1,
      label: "연못가 벤치",
      solid: true,
    },

    // Warm village streetlamps
    { id: "v-lamp-nw", kind: "prop_lamp", gx: 5, gy: 6, footprintX: 1, footprintY: 1, solid: true },
    { id: "v-lamp-ne", kind: "prop_lamp", gx: 10, gy: 6, footprintX: 1, footprintY: 1, solid: true },
    { id: "v-lamp-sw", kind: "prop_lamp", gx: 5, gy: 9, footprintX: 1, footprintY: 1, solid: true },
    { id: "v-lamp-se", kind: "prop_lamp", gx: 13, gy: 9, footprintX: 1, footprintY: 1, solid: true },

    // Village trees framing the residential block
    { id: "v-tree-nw", kind: "prop_tree", gx: 1, gy: 1, footprintX: 1, footprintY: 1, solid: true },
    { id: "v-tree-ne", kind: "prop_tree", gx: 14, gy: 1, footprintX: 1, footprintY: 1, solid: true },
    { id: "v-tree-w", kind: "prop_tree", gx: 1, gy: 6, footprintX: 1, footprintY: 1, solid: true },
    { id: "v-tree-e", kind: "prop_tree", gx: 14, gy: 6, footprintX: 1, footprintY: 1, solid: true },
    { id: "v-tree-sw", kind: "prop_tree", gx: 1, gy: 14, footprintX: 1, footprintY: 1, solid: true },
    { id: "v-tree-s", kind: "prop_tree", gx: 9, gy: 14, footprintX: 1, footprintY: 1, solid: true },

    // North portal arch back to Burger Alley (non-solid so player walks right through)
    {
      id: "portal-burger-alley",
      kind: "prop_portal_arch_burger",
      gx: 7,
      gy: 1,
      footprintX: 1,
      footprintY: 1,
      label: "버거 골목 포털 (밟으면 이동)",
      solid: false,
    },
  ],
  portals: [
    {
      id: "haedeun-to-burger",
      label: "버거 골목으로 이동",
      tiles: [
        { gx: 7, gy: 0 },
        { gx: 8, gy: 0 },
      ],
      targetMapId: "burger-alley",
      targetSpawn: { gx: 7, gy: 13 },
    },
  ],
};
