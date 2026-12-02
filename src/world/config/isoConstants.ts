/**
 * Core 2.5D isometric constants and mobile 60fps performance budgets.
 * Strictly 2D sprite rendering — no 3D meshes, perspective cameras, or heavy post-processing.
 */

export const ISO_TILE_WIDTH = 64;
export const ISO_TILE_HEIGHT = 32;
export const ISO_HALF_W = ISO_TILE_WIDTH / 2;
export const ISO_HALF_H = ISO_TILE_HEIGHT / 2;

/** Depth bands separating ground tiles, cursor overlays, and Y-sorted entities. */
export const DEPTH_GROUND_BASE = 0;
export const DEPTH_DECAL_BASE = 500;
export const DEPTH_ENTITY_BASE = 1000;
export const DEPTH_OVERLAY_BASE = 100_000;

/** Padding around camera bounds for viewport culling (accounts for tall roofs/signs). */
export const CULL_PADDING_X = 112;
export const CULL_PADDING_Y = 160;

/** Mobile 60fps safety caps. */
export const MAX_DPR = 2;
export const MAX_ACTIVE_PARTICLES = 16;
export const TARGET_FPS = 60;
export const TELEMETRY_EMIT_INTERVAL_MS = 250;

/** Atlas key shared by all world tiles, buildings, props, and avatars for WebGL batching. */
export const WORLD_ATLAS_KEY = "burger-alley-atlas";
