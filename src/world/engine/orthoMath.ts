import {
  CULL_PADDING_PX,
  LAYER_GROUND,
  TILE_SIZE,
} from "../config/worldConstants";
import type { World2DLayer } from "../assets/worldAtlas2d";

export interface TileCoord {
  tx: number;
  ty: number;
}

export interface WorldPoint {
  x: number;
  y: number;
}

export interface CullableBounds {
  x: number;
  y: number;
  halfWidth: number;
  halfHeight: number;
}

export interface ViewportRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Converts integer tile coordinate to the center of the 48x48 tile in world pixels. */
export function tileToWorldCenter(tx: number, ty: number): WorldPoint {
  return {
    x: (tx + 0.5) * TILE_SIZE,
    y: (ty + 0.5) * TILE_SIZE,
  };
}

/** Converts integer tile coordinate to the foot baseline (bottom-center) for 1x1 actors. */
export function tileToActorFoot(tx: number, ty: number): WorldPoint {
  return {
    x: (tx + 0.5) * TILE_SIZE,
    y: (ty + 1) * TILE_SIZE - 4,
  };
}

/** Converts top-left footprint tile (tx, ty) and size (w, h) to sprite baseline (footX, footY). */
export function footprintToFootPos(
  tx: number,
  ty: number,
  footprintW: number,
  footprintH: number
): WorldPoint {
  return {
    x: (tx + footprintW / 2) * TILE_SIZE,
    y: (ty + footprintH) * TILE_SIZE,
  };
}

/** Converts world pixel coordinates to integer tile coordinates. */
export function worldToTile(wx: number, wy: number): TileCoord {
  return {
    tx: Math.floor(wx / TILE_SIZE),
    ty: Math.floor(wy / TILE_SIZE),
  };
}

/**
 * Computes Y-sort depth per GEMINI-2D-GUIDE.md:
 * - ground/floor layers sit just above the tilemap (LAYER_GROUND + footY/10000)
 * - objects & actors sort strictly by footY baseline
 */
export function computeOrthoDepth(
  layer: World2DLayer | undefined,
  footY: number
): number {
  if (layer === "ground" || layer === "floor") {
    return LAYER_GROUND + footY / 10000;
  }
  return footY;
}

export function createPaddedViewport(
  x: number,
  y: number,
  width: number,
  height: number,
  paddingX = CULL_PADDING_PX,
  paddingY = CULL_PADDING_PX
): ViewportRect {
  return {
    left: x - paddingX,
    right: x + width + paddingX,
    top: y - paddingY,
    bottom: y + height + paddingY,
  };
}

export function isWithinViewport(
  bounds: CullableBounds,
  viewport: ViewportRect
): boolean {
  return !(
    bounds.x + bounds.halfWidth < viewport.left ||
    bounds.x - bounds.halfWidth > viewport.right ||
    bounds.y + bounds.halfHeight < viewport.top ||
    bounds.y - bounds.halfHeight > viewport.bottom
  );
}

const CARDINAL_DIRS: readonly TileCoord[] = [
  { tx: 1, ty: 0 },
  { tx: -1, ty: 0 },
  { tx: 0, ty: 1 },
  { tx: 0, ty: -1 },
];

/** 4-directional shortest-path BFS on an orthogonal tile grid. */
export function findOrthoPath(
  start: TileCoord,
  goal: TileCoord,
  width: number,
  height: number,
  isWalkable: (tx: number, ty: number) => boolean
): TileCoord[] {
  if (
    goal.tx < 0 ||
    goal.ty < 0 ||
    goal.tx >= width ||
    goal.ty >= height ||
    !isWalkable(goal.tx, goal.ty)
  ) {
    return [];
  }
  if (start.tx === goal.tx && start.ty === goal.ty) {
    return [];
  }

  const key = (tx: number, ty: number) => ty * width + tx;
  const startKey = key(start.tx, start.ty);
  const goalKey = key(goal.tx, goal.ty);

  const visited = new Uint8Array(width * height);
  const parent = new Int32Array(width * height).fill(-1);
  const queue: number[] = [startKey];
  visited[startKey] = 1;

  let head = 0;
  let found = false;

  while (head < queue.length) {
    const cur = queue[head++];
    if (cur === goalKey) {
      found = true;
      break;
    }

    const cx = cur % width;
    const cy = Math.floor(cur / width);

    for (let i = 0; i < CARDINAL_DIRS.length; i++) {
      const nx = cx + CARDINAL_DIRS[i].tx;
      const ny = cy + CARDINAL_DIRS[i].ty;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const nKey = key(nx, ny);
      if (visited[nKey]) continue;
      if (!isWalkable(nx, ny)) continue;

      visited[nKey] = 1;
      parent[nKey] = cur;
      queue.push(nKey);
    }
  }

  if (!found) return [];

  const path: TileCoord[] = [];
  let trace = goalKey;
  while (trace !== startKey && trace !== -1) {
    path.push({ tx: trace % width, ty: Math.floor(trace / width) });
    trace = parent[trace];
  }
  path.reverse();
  return path;
}
