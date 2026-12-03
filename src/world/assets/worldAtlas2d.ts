import anchorsData from "../../../public/assets/world-atlas-2d-v1.anchors.json";
import { ATLAS_DISPLAY_SCALE } from "../config/worldConstants";

export type World2DLayer = "ground" | "floor" | "object" | "actor";

export interface World2DFrameAnchor {
  key: string;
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
  "tile_grass", // 0
  "tile_cobble", // 1
  "tile_dirt", // 2
  "tile_water", // 3 (non-walkable)
  "tile_soil", // 4
  "tile_portal", // 5
  "tile_wood_floor", // 6
  "tile_tile_floor", // 7
  "tile_indoor_wall", // 8 (non-walkable)
  "tile_door_mat", // 9 (drawn as overlay image over floor)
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
};

type RawAnchor = Omit<World2DFrameAnchor, "key" | "displayScale">;

const rawFrames = anchorsData.frames as unknown as Record<string, RawAnchor>;

export const WORLD2D_FRAMES: Record<string, World2DFrameAnchor> =
  Object.fromEntries(
    Object.entries(rawFrames).map(([key, value]) => [
      key,
      {
        ...value,
        key,
        displayScale: ATLAS_DISPLAY_SCALE,
      },
    ])
  );

export function isTileIndexWalkable(tileIndex: number): boolean {
  const key = TILE_KEYS[tileIndex];
  if (!key) return false;
  return WORLD2D_FRAMES[key]?.walkable !== false;
}
