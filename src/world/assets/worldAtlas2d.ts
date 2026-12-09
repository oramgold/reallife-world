import anchorsData from "../../../public/assets/world-atlas-2d-v1.anchors.json";
import dongneAnchorsData from "../../../public/assets/dongne/anchors.json";
import {
  ATLAS_DISPLAY_SCALE,
  DONGNE_ATLAS_KEY,
  WORLD_ATLAS_KEY,
} from "../config/worldConstants";

export type World2DLayer = "ground" | "floor" | "object" | "actor";
export type AtlasTextureKey = typeof WORLD_ATLAS_KEY | typeof DONGNE_ATLAS_KEY;

export interface World2DFrameAnchor {
  key: string;
  atlasKey: AtlasTextureKey;
  originX: number;
  originY: number;
  logicalW: number;
  logicalH: number;
  displayScale: number;
  footprint?: { w: number; h: number };
  layer?: World2DLayer;
  ySort?: boolean;
  collides?: boolean;
  door?: [number, number];
  interior?: string;
  doorTile?: { x: number; y: number; note?: string };
  kind?: "tile" | "fx" | "ui";
  walkable?: boolean;
  indoor?: boolean;
  seamless?: boolean;
}

/**
 * Ordered tile keys for building the single runtime tileset canvas ("tiles2d").
 * Indices in ground number[][] grids match this array.
 */
export const TILE_KEYS = [
  "tile_grass", // 0 (rendered with dongne tile_grass_park)
  "tile_cobble", // 1 (rendered with dongne tile_sidewalk_block)
  "tile_dirt", // 2 (rendered with dongne tile_dirt_playground)
  "tile_water", // 3 (non-walkable, rendered with dongne tile_water_stream)
  "tile_soil", // 4
  "tile_portal", // 5
  "tile_wood_floor", // 6
  "tile_tile_floor", // 7
  "tile_indoor_wall", // 8 (non-walkable)
  "tile_door_mat", // 9 (drawn as overlay image over floor)
  "tile_asphalt_road", // 10 (dongne procedural asphalt road)
  "tile_alley_stone", // 11 (dongne alley stone)
  "tile_crosswalk", // 12 (dongne crosswalk)
  "tile_asphalt_manhole", // 13 (dongne manhole)
  "tile_water_bank", // 14 (non-walkable dongne water bank)
] as const;

export type Tile2DKey = (typeof TILE_KEYS)[number];

export const TILE_INDEX: Record<Tile2DKey, number> = {
  tile_grass: 0,
  tile_cobble: 1,
  tile_dirt: 2,
  tile_water: 3,
  tile_soil: 4,
  tile_portal: 5,
  tile_wood_floor: 6,
  tile_tile_floor: 7,
  tile_indoor_wall: 8,
  tile_door_mat: 9,
  tile_asphalt_road: 10,
  tile_alley_stone: 11,
  tile_crosswalk: 12,
  tile_asphalt_manhole: 13,
  tile_water_bank: 14,
};

/** Maps each logical tileset slot to its visual atlas + frame (upgrading outdoor ground to Dongne paper-cutout tiles). */
export const TILE_VISUAL_SOURCE: Record<
  Tile2DKey,
  { atlasKey: AtlasTextureKey; frameKey: string }
> = {
  tile_grass: { atlasKey: DONGNE_ATLAS_KEY, frameKey: "tile_grass_park" },
  tile_cobble: { atlasKey: DONGNE_ATLAS_KEY, frameKey: "tile_sidewalk_block" },
  tile_dirt: { atlasKey: DONGNE_ATLAS_KEY, frameKey: "tile_dirt_playground" },
  tile_water: { atlasKey: DONGNE_ATLAS_KEY, frameKey: "tile_water_stream" },
  tile_soil: { atlasKey: WORLD_ATLAS_KEY, frameKey: "tile_soil" },
  tile_portal: { atlasKey: WORLD_ATLAS_KEY, frameKey: "tile_portal" },
  tile_wood_floor: { atlasKey: WORLD_ATLAS_KEY, frameKey: "tile_wood_floor" },
  tile_tile_floor: { atlasKey: WORLD_ATLAS_KEY, frameKey: "tile_tile_floor" },
  tile_indoor_wall: { atlasKey: WORLD_ATLAS_KEY, frameKey: "tile_indoor_wall" },
  tile_door_mat: { atlasKey: WORLD_ATLAS_KEY, frameKey: "tile_door_mat" },
  tile_asphalt_road: { atlasKey: DONGNE_ATLAS_KEY, frameKey: "tile_asphalt_road" },
  tile_alley_stone: { atlasKey: DONGNE_ATLAS_KEY, frameKey: "tile_alley_stone" },
  tile_crosswalk: { atlasKey: DONGNE_ATLAS_KEY, frameKey: "tile_crosswalk" },
  tile_asphalt_manhole: { atlasKey: DONGNE_ATLAS_KEY, frameKey: "tile_asphalt_manhole" },
  tile_water_bank: { atlasKey: DONGNE_ATLAS_KEY, frameKey: "tile_water_bank" },
};

type RawAnchor = Omit<World2DFrameAnchor, "key" | "atlasKey" | "displayScale">;

interface RawDongneAnchor {
  originX: number;
  originY: number;
  exportScale: number;
  renderScale: number;
  footprintTiles: { w: number; h: number };
  displayNameKo: string;
  category: "building" | "prop" | "tree" | "tile" | "character" | "pet";
  tileWidth: number;
  tileHeight: number;
  width: number;
  height: number;
}

const WALKABLE_DONGNE_PROPS = new Set([
  "prop_fishing_deck",
  "prop_bridge_wood",
  "prop_stepping_stones",
]);

const NON_WALKABLE_DONGNE_TILES = new Set([
  "tile_water_stream",
  "tile_water_bank",
]);

const rawLegacyFrames = anchorsData.frames as unknown as Record<string, RawAnchor>;
const rawDongneAssets = dongneAnchorsData.assets as unknown as Record<
  string,
  RawDongneAnchor
>;

const legacyEntries: Record<string, World2DFrameAnchor> = Object.fromEntries(
  Object.entries(rawLegacyFrames).map(([key, value]) => [
    key,
    {
      ...value,
      key,
      atlasKey: WORLD_ATLAS_KEY,
      displayScale: ATLAS_DISPLAY_SCALE,
    },
  ])
);

const dongneEntries: Record<string, World2DFrameAnchor> = Object.fromEntries(
  Object.entries(rawDongneAssets).map(([key, asset]) => {
    const isTile = asset.category === "tile";
    const isActor = asset.category === "character" || asset.category === "pet";
    const isBuilding = asset.category === "building";
    const fp = asset.footprintTiles;

    return [
      key,
      {
        key,
        atlasKey: DONGNE_ATLAS_KEY,
        originX: asset.originX,
        originY: asset.originY,
        logicalW: Math.round(asset.width / (asset.exportScale || 3)),
        logicalH: Math.round(asset.height / (asset.exportScale || 3)),
        displayScale: ATLAS_DISPLAY_SCALE,
        footprint: fp,
        layer: isTile ? "ground" : isActor ? "actor" : "object",
        ySort: !isTile,
        collides: !isTile && !isActor && !WALKABLE_DONGNE_PROPS.has(key),
        kind: isTile ? "tile" : undefined,
        walkable: isTile ? !NON_WALKABLE_DONGNE_TILES.has(key) : undefined,
        doorTile: isBuilding
          ? { x: Math.floor(fp.w / 2), y: Math.max(0, fp.h - 1) }
          : undefined,
      },
    ];
  })
);

export const WORLD2D_FRAMES: Record<string, World2DFrameAnchor> = {
  ...legacyEntries,
  ...dongneEntries,
};

export function isTileIndexWalkable(tileIndex: number): boolean {
  const key = TILE_KEYS[tileIndex];
  if (!key) return false;
  return WORLD2D_FRAMES[key]?.walkable !== false;
}
