export type MapId = "burger-alley" | "haedeun-village";

export type TileKind =
  | "road"
  | "sidewalk"
  | "plaza"
  | "grass"
  | "crosswalk"
  | "portal"
  | "dirt_path"
  | "water"
  | "garden_soil";

export type PropKind =
  | "bldg_burger_shop"
  | "bldg_cafe"
  | "bldg_bakery"
  | "bldg_studio"
  | "bldg_my_home"
  | "bldg_workshop"
  | "bldg_community_kitchen"
  | "bldg_neighbor_house"
  | "prop_billboard_burger"
  | "prop_billboard_coupon"
  | "prop_sign_alley"
  | "prop_lamp"
  | "prop_tree"
  | "prop_bench"
  | "prop_stall"
  | "prop_portal_arch"
  | "prop_portal_arch_burger"
  | "prop_quest_board"
  | "prop_garden_bed"
  | "prop_dining_table"
  | "prop_mailbox";

export interface MapPropPlacement {
  id: string;
  kind: PropKind;
  /** Top-left (minimum gx, gy) tile occupied by this prop. */
  gx: number;
  gy: number;
  /** Footprint in tiles along gx and gy axes (1x1 for props, 2x2 for buildings). */
  footprintX: number;
  footprintY: number;
  /** Optional display label shown on hover/inspection. */
  label?: string;
  /** Whether the prop blocks player movement on its footprint tiles. */
  solid?: boolean;
}

export interface MapPortalDefinition {
  id: string;
  label: string;
  /** Grid tiles that immediately trigger map transition when stepped on. */
  tiles: Array<{ gx: number; gy: number }>;
  targetMapId: MapId;
  /** Safe arrival tile on the destination map (placed outside destination portal tiles). */
  targetSpawn: { gx: number; gy: number };
}

export interface IsoMapDefinition {
  id: MapId;
  name: string;
  subtitle: string;
  width: number;
  height: number;
  spawn: { gx: number; gy: number };
  /** 2D array indexed as tiles[gy][gx] */
  tiles: TileKind[][];
  props: MapPropPlacement[];
  portals: MapPortalDefinition[];
}

export const NON_WALKABLE_TILES: ReadonlySet<TileKind> = new Set<TileKind>([
  "water",
]);

export function isTileKindWalkable(kind: TileKind): boolean {
  return !NON_WALKABLE_TILES.has(kind);
}
