import { ISO_HALF_H, ISO_HALF_W } from "../config/isoConstants";

export interface GridPoint {
  gx: number;
  gy: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

/**
 * Converts isometric grid coordinates (gx, gy) into 2D world screen coordinates.
 * (gx, gy) refers to the center of the diamond tile.
 */
export function gridToScreen(
  gx: number,
  gy: number,
  originX = 0,
  originY = 0
): ScreenPoint {
  return {
    x: originX + (gx - gy) * ISO_HALF_W,
    y: originY + (gx + gy) * ISO_HALF_H,
  };
}

/**
 * Converts 2D world screen coordinates back into continuous isometric grid coordinates.
 */
export function screenToGrid(
  screenX: number,
  screenY: number,
  originX = 0,
  originY = 0
): GridPoint {
  const dx = screenX - originX;
  const dy = screenY - originY;
  const gx = (dx / ISO_HALF_W + dy / ISO_HALF_H) * 0.5;
  const gy = (dy / ISO_HALF_H - dx / ISO_HALF_W) * 0.5;
  return { gx, gy };
}

/**
 * Snaps screen coordinates to the nearest integer diamond tile index.
 */
export function screenToTile(
  screenX: number,
  screenY: number,
  originX = 0,
  originY = 0
): GridPoint {
  const { gx, gy } = screenToGrid(screenX, screenY, originX, originY);
  return {
    gx: Math.round(gx),
    gy: Math.round(gy),
  };
}
