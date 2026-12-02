import type { GridPoint } from "./isoMath";

const DIRS: readonly GridPoint[] = [
  { gx: 1, gy: 0 },
  { gx: -1, gy: 0 },
  { gx: 0, gy: 1 },
  { gx: 0, gy: -1 },
];

/**
 * Lightweight 4-way BFS pathfinder for small isometric village maps (e.g. 16x16).
 * Returns an array of tiles excluding `start` and ending at `goal` (or empty if unreachable).
 */
export function findGridPath(
  start: GridPoint,
  goal: GridPoint,
  width: number,
  height: number,
  isWalkable: (gx: number, gy: number) => boolean
): GridPoint[] {
  if (
    goal.gx < 0 ||
    goal.gy < 0 ||
    goal.gx >= width ||
    goal.gy >= height ||
    !isWalkable(goal.gx, goal.gy)
  ) {
    return [];
  }

  if (start.gx === goal.gx && start.gy === goal.gy) {
    return [];
  }

  const total = width * height;
  const visited = new Uint8Array(total);
  const parent = new Int32Array(total).fill(-1);
  const queue = new Int32Array(total);

  const toIdx = (gx: number, gy: number) => gy * width + gx;
  const startIdx = toIdx(start.gx, start.gy);
  const goalIdx = toIdx(goal.gx, goal.gy);

  let head = 0;
  let tail = 0;
  queue[tail++] = startIdx;
  visited[startIdx] = 1;

  let found = false;

  while (head < tail) {
    const curr = queue[head++];
    if (curr === goalIdx) {
      found = true;
      break;
    }

    const cx = curr % width;
    const cy = (curr - cx) / width;

    for (let i = 0; i < DIRS.length; i++) {
      const nx = cx + DIRS[i].gx;
      const ny = cy + DIRS[i].gy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const nIdx = toIdx(nx, ny);
      if (visited[nIdx]) continue;
      if (!isWalkable(nx, ny)) continue;

      visited[nIdx] = 1;
      parent[nIdx] = curr;
      queue[tail++] = nIdx;
    }
  }

  if (!found) {
    return [];
  }

  const path: GridPoint[] = [];
  let cursor = goalIdx;
  while (cursor !== startIdx && cursor !== -1) {
    const gx = cursor % width;
    const gy = (cursor - gx) / width;
    path.push({ gx, gy });
    cursor = parent[cursor];
  }

  path.reverse();
  return path;
}
