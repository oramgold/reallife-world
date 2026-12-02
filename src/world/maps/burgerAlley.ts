import type { IsoMapDefinition, TileKind } from "./types";

const MAP_WIDTH = 16;
const MAP_HEIGHT = 16;

function buildBurgerAlleyTiles(): TileKind[][] {
  const tiles: TileKind[][] = [];

  for (let gy = 0; gy < MAP_HEIGHT; gy++) {
    const row: TileKind[] = [];
    for (let gx = 0; gx < MAP_WIDTH; gx++) {
      // Main horizontal commercial road (gy = 7, 8)
      if (gy === 7 || gy === 8) {
        if (gx === 6 || gx === 9) {
          row.push("crosswalk");
        } else {
          row.push("road");
        }
        continue;
      }

      // Portal zone at the south exit (toward Haedeun Village, implemented in next PR)
      if ((gx === 7 || gx === 8) && gy === 15) {
        row.push("portal");
        continue;
      }

      // Cozy central plaza & north-south pedestrian alley
      if (
        (gx >= 6 && gx <= 9 && gy >= 1 && gy <= 6) ||
        ((gx === 7 || gx === 8) && gy >= 9 && gy <= 14)
      ) {
        row.push("plaza");
        continue;
      }

      // Outer park corners (soft grass border)
      if (
        gx === 0 ||
        gx === MAP_WIDTH - 1 ||
        gy === 0 ||
        gy === MAP_HEIGHT - 1
      ) {
        row.push("grass");
        continue;
      }

      // Warm brick commercial sidewalks
      row.push("sidewalk");
    }
    tiles.push(row);
  }

  return tiles;
}

/**
 * Commercial District: '버거 골목' (Burger Alley) — 16x16 2.5D Isometric Map.
 * Every building and outdoor billboard has walkable paths both behind and in front
 * so Y-sorting occlusion can be verified naturally while strolling the street.
 */
export const BURGER_ALLEY_MAP: IsoMapDefinition = {
  id: "burger-alley",
  name: "버거 골목",
  subtitle: "상업가 · Burger Alley",
  width: MAP_WIDTH,
  height: MAP_HEIGHT,
  spawn: { gx: 7, gy: 7 },
  tiles: buildBurgerAlleyTiles(),
  props: [
    // Flagship commercial buildings (2x2 footprint, walkable all around)
    {
      id: "burger-flagship",
      kind: "bldg_burger_shop",
      gx: 3,
      gy: 3,
      footprintX: 2,
      footprintY: 2,
      label: "버거 골목 본점 (버거 셰프)",
      solid: true,
    },
    {
      id: "roast-cafe",
      kind: "bldg_cafe",
      gx: 10,
      gy: 3,
      footprintX: 2,
      footprintY: 2,
      label: "로스트 & 워크 카페 (바리스타)",
      solid: true,
    },
    {
      id: "sunny-bakery",
      kind: "bldg_bakery",
      gx: 3,
      gy: 11,
      footprintX: 2,
      footprintY: 2,
      label: "써니 번 베이커리",
      solid: true,
    },
    {
      id: "architect-studio",
      kind: "bldg_studio",
      gx: 11,
      gy: 11,
      footprintX: 2,
      footprintY: 2,
      label: "아틀리에 공방 (건축가)",
      solid: true,
    },

    // Outdoor billboards & street signs (ideal for Y-sorting pass-behind tests)
    {
      id: "billboard-burger",
      kind: "prop_billboard_burger",
      gx: 6,
      gy: 5,
      footprintX: 1,
      footprintY: 1,
      label: "옥외 광고판 · 오늘의 수제버거",
      solid: true,
    },
    {
      id: "billboard-coupon",
      kind: "prop_billboard_coupon",
      gx: 9,
      gy: 9,
      footprintX: 1,
      footprintY: 1,
      label: "옥외 광고판 · 코인 → 현실 쿠폰",
      solid: true,
    },
    {
      id: "sign-burger-alley",
      kind: "prop_sign_alley",
      gx: 6,
      gy: 9,
      footprintX: 1,
      footprintY: 1,
      label: "이정표 · 버거 골목 / 해든 마을",
      solid: true,
    },
    {
      id: "kiosk-stall",
      kind: "prop_stall",
      gx: 9,
      gy: 5,
      footprintX: 1,
      footprintY: 1,
      label: "길거리 팝업 가판대",
      solid: true,
    },

    // Warm streetlamps lining the boulevard
    { id: "lamp-n1", kind: "prop_lamp", gx: 2, gy: 6, footprintX: 1, footprintY: 1, solid: true },
    { id: "lamp-n2", kind: "prop_lamp", gx: 13, gy: 6, footprintX: 1, footprintY: 1, solid: true },
    { id: "lamp-s1", kind: "prop_lamp", gx: 2, gy: 9, footprintX: 1, footprintY: 1, solid: true },
    { id: "lamp-s2", kind: "prop_lamp", gx: 13, gy: 9, footprintX: 1, footprintY: 1, solid: true },

    // Cozy plaza benches
    { id: "bench-north", kind: "prop_bench", gx: 7, gy: 2, footprintX: 1, footprintY: 1, label: "광장 벤치", solid: true },
    { id: "bench-south", kind: "prop_bench", gx: 6, gy: 12, footprintX: 1, footprintY: 1, label: "휴식 벤치", solid: true },

    // Street trees
    { id: "tree-nw", kind: "prop_tree", gx: 1, gy: 1, footprintX: 1, footprintY: 1, solid: true },
    { id: "tree-ne", kind: "prop_tree", gx: 14, gy: 1, footprintX: 1, footprintY: 1, solid: true },
    { id: "tree-w", kind: "prop_tree", gx: 1, gy: 5, footprintX: 1, footprintY: 1, solid: true },
    { id: "tree-e", kind: "prop_tree", gx: 14, gy: 5, footprintX: 1, footprintY: 1, solid: true },
    { id: "tree-sw", kind: "prop_tree", gx: 1, gy: 13, footprintX: 1, footprintY: 1, solid: true },
    { id: "tree-se", kind: "prop_tree", gx: 14, gy: 13, footprintX: 1, footprintY: 1, solid: true },
    { id: "tree-plaza-w", kind: "prop_tree", gx: 5, gy: 1, footprintX: 1, footprintY: 1, solid: true },
    { id: "tree-plaza-e", kind: "prop_tree", gx: 10, gy: 1, footprintX: 1, footprintY: 1, solid: true },

    // South portal arch (non-solid so player can walk right through it onto portal tiles)
    {
      id: "portal-haedeun",
      kind: "prop_portal_arch",
      gx: 7,
      gy: 14,
      footprintX: 1,
      footprintY: 1,
      label: "해든 마을 포털 (밟으면 이동)",
      solid: false,
    },
  ],
  portals: [
    {
      id: "burger-to-haedeun",
      label: "해든 마을로 이동",
      tiles: [
        { gx: 7, gy: 15 },
        { gx: 8, gy: 15 },
      ],
      targetMapId: "haedeun-village",
      targetSpawn: { gx: 7, gy: 2 },
    },
  ],
};
