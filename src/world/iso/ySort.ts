import { DEPTH_ENTITY_BASE, DEPTH_GROUND_BASE } from "../config/isoConstants";

/**
 * Computes deterministic depth for a flat ground diamond tile.
 * Ground tiles always render underneath all Y-sorted entities.
 */
export function computeGroundDepth(gx: number, gy: number): number {
  return DEPTH_GROUND_BASE + (gx + gy) * 0.1 + gx * 0.001;
}

/**
 * Computes Y-sorting depth for any standing world entity (player, building, sign, tree, billboard).
 *
 * Uses screen-space foot Y (contact point with the ground) as the primary sort key so objects
 * lower on screen cleanly overlap objects behind them, with a tiny deterministic tie-breaker
 * from X to prevent z-fighting when two entities share the exact same foot Y.
 */
export function computeEntityDepth(
  footScreenY: number,
  footScreenX = 0,
  layerBias = 0
): number {
  return DEPTH_ENTITY_BASE + footScreenY + footScreenX * 0.0001 + layerBias;
}
