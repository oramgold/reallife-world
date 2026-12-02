export type TileKind =
  | "road"
  | "sidewalk"
  | "plaza"
  | "grass"
  | "crosswalk"
  | "portal";

export type PropKind =
  | "bldg_burger_shop"
  | "bldg_cafe"
  | "bldg_bakery"
  | "bldg_studio"
  | "prop_billboard_burger"
  | "prop_billboard_coupon"
  | "prop_sign_alley"
  | "prop_lamp"
  | "prop_tree"
  | "prop_bench"
  | "prop_stall"
  | "prop_portal_arch";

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

export interface IsoMapDefinition {
  id: string;
  name: string;
  subtitle: string;
  width: number;
  height: number;
  spawn: { gx: number; gy: number };
  /** 2D array indexed as tiles[gy][gx] */
  tiles: TileKind[][];
  props: MapPropPlacement[];
}
