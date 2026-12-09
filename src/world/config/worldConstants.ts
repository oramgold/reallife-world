/**
 * Core 2D Top-Down 3/4 Orthographic constants and 60fps performance budgets.
 * Strictly 2D sprite & tilemap rendering — no 3D meshes, isometric math, or heavy shaders.
 */

export const TILE_SIZE = 48;
export const ATLAS_TILE_PX = 144;
export const ATLAS_PX_PER_LOGICAL_PX = 3;
export const ATLAS_DISPLAY_SCALE = 1 / ATLAS_PX_PER_LOGICAL_PX;

export const WORLD_ATLAS_KEY = "world2d";
export const DONGNE_ATLAS_KEY = "dongne2d";
export const TILESET_KEY = "tiles2d";
export const ATLAS_IMAGE_URL = "/assets/world-atlas-2d-v1.png";
export const ATLAS_JSON_URL = "/assets/world-atlas-2d-v1.json";
export const DONGNE_ATLAS_IMAGE_URL = "/assets/dongne/dongne-atlas.png";
export const DONGNE_ATLAS_JSON_URL = "/assets/dongne/dongne-atlas.json";

/** Depth layers per GEMINI-2D-GUIDE.md */
export const LAYER_TILEMAP = 0;
export const LAYER_GROUND = 1;
export const LAYER_DECAL = 2;

/** Camera zoom (BASE_ZOOM = 2 -> 1 logical 48px tile = 96 CSS px) */
export const BASE_ZOOM = 2.0;
export const MIN_ZOOM = 1.5;
export const MAX_ZOOM = 2.5;

/** Viewport culling padding (2 tiles) & 60fps safety caps */
export const CULL_PADDING_PX = TILE_SIZE * 2;
export const MAX_DPR = 2;
export const MAX_ACTIVE_PARTICLES = 16;
export const TARGET_FPS = 60;
export const TELEMETRY_EMIT_INTERVAL_MS = 250;
