import type Phaser from "phaser";
import {
  ATLAS_DISPLAY_SCALE,
  ATLAS_FRAME_META,
} from "../assets/proceduralAtlas";
import { ISO_HALF_H, ISO_HALF_W, WORLD_ATLAS_KEY } from "../config/isoConstants";
import { gridToScreen, type GridPoint } from "../iso/isoMath";
import { computeEntityDepth } from "../iso/ySort";

const MOVE_SPEED_TILES_PER_SEC = 4.4;
const WALK_BOB_SPEED_RAD_PER_SEC = 13.5;
const WALK_BOB_HEIGHT_PX = 2.8;
const PLAYER_SHADOW_SCALE = ATLAS_DISPLAY_SCALE * 0.35;

export type PlayerFacingFrame =
  | "player_front_right"
  | "player_front_left"
  | "player_back_right"
  | "player_back_left";

/**
 * Selects the 2.5D directional sprite frame from screen-space movement deltas.
 * Matches world-atlas-v2 directional frames without horizontal flipX.
 */
export function resolvePlayerFacingFrame(
  screenDx: number,
  screenDy: number,
  fallback: PlayerFacingFrame = "player_front_right"
): PlayerFacingFrame {
  if (Math.abs(screenDx) < 0.001 && Math.abs(screenDy) < 0.001) {
    return fallback;
  }
  if (screenDy >= 0) {
    return screenDx >= 0 ? "player_front_right" : "player_front_left";
  }
  return screenDx >= 0 ? "player_back_right" : "player_back_left";
}

export class PlayerAvatar {
  readonly sprite: Phaser.GameObjects.Image;
  readonly shadow: Phaser.GameObjects.Image;
  gx: number;
  gy: number;

  private readonly originX: number;
  private readonly originY: number;
  private path: GridPoint[] = [];
  private facing: PlayerFacingFrame = "player_front_right";
  private walkPhase = 0;

  constructor(
    scene: Phaser.Scene,
    startGx: number,
    startGy: number,
    originX: number,
    originY: number
  ) {
    this.gx = startGx;
    this.gy = startGy;
    this.originX = originX;
    this.originY = originY;

    const meta = ATLAS_FRAME_META[this.facing];
    const pos = gridToScreen(startGx, startGy, originX, originY);

    this.shadow = scene.add
      .image(pos.x, pos.y + 1, WORLD_ATLAS_KEY, "fx_soft_shadow")
      .setOrigin(0.5, 0.5)
      .setScale(PLAYER_SHADOW_SCALE)
      .setAlpha(0.45);

    this.sprite = scene.add.image(pos.x, pos.y, WORLD_ATLAS_KEY, this.facing);
    this.sprite.setOrigin(meta.originX, meta.originY);
    this.sprite.setScale(meta.displayScale);
    this.syncTransform(0, 1, 1);
  }

  setPath(path: GridPoint[]): void {
    this.path = path.slice();
  }

  clearPath(): void {
    this.path.length = 0;
  }

  setTilePosition(gx: number, gy: number): void {
    this.clearPath();
    this.gx = gx;
    this.gy = gy;
    this.walkPhase = 0;
    this.facing = "player_front_right";
    this.applyFacingFrame();
    this.syncTransform(0, 1, 1);
  }

  getTile(): GridPoint {
    return { gx: Math.round(this.gx), gy: Math.round(this.gy) };
  }

  getDepth(): number {
    return this.sprite.depth;
  }

  private applyFacingFrame(): void {
    if (this.sprite.frame.name !== this.facing) {
      const meta = ATLAS_FRAME_META[this.facing];
      this.sprite.setFrame(this.facing);
      this.sprite.setOrigin(meta.originX, meta.originY);
    }
  }

  update(
    deltaMs: number,
    inputDir: { dx: number; dy: number },
    isWalkable: (gx: number, gy: number) => boolean
  ): void {
    const dt = Math.min(deltaMs, 50) / 1000;
    let moved = false;
    let screenDeltaX = 0;
    let screenDeltaY = 0;

    if (inputDir.dx !== 0 || inputDir.dy !== 0) {
      // Manual keyboard input overrides tap-to-move path
      this.clearPath();
      // Map screen-space WASD/Arrows to isometric grid axes
      const rawGx = inputDir.dx + inputDir.dy;
      const rawGy = inputDir.dy - inputDir.dx;
      const len = Math.hypot(rawGx, rawGy) || 1;
      const stepGx = (rawGx / len) * MOVE_SPEED_TILES_PER_SEC * dt;
      const stepGy = (rawGy / len) * MOVE_SPEED_TILES_PER_SEC * dt;

      const nextGx = this.gx + stepGx;
      const nextGy = this.gy + stepGy;

      if (isWalkable(Math.round(nextGx), Math.round(this.gy))) {
        this.gx = nextGx;
        moved = true;
      }
      if (isWalkable(Math.round(this.gx), Math.round(nextGy))) {
        this.gy = nextGy;
        moved = true;
      }
      screenDeltaX = inputDir.dx;
      screenDeltaY = inputDir.dy;
    } else if (this.path.length > 0) {
      const target = this.path[0];
      const diffGx = target.gx - this.gx;
      const diffGy = target.gy - this.gy;
      const dist = Math.hypot(diffGx, diffGy);
      const maxStep = MOVE_SPEED_TILES_PER_SEC * dt;

      if (dist <= maxStep) {
        this.gx = target.gx;
        this.gy = target.gy;
        this.path.shift();
      } else {
        this.gx += (diffGx / dist) * maxStep;
        this.gy += (diffGy / dist) * maxStep;
      }

      screenDeltaX = (diffGx - diffGy) * ISO_HALF_W;
      screenDeltaY = (diffGx + diffGy) * ISO_HALF_H;
      moved = true;
    }

    if (moved) {
      this.facing = resolvePlayerFacingFrame(
        screenDeltaX,
        screenDeltaY,
        this.facing
      );
      this.applyFacingFrame();

      // Smooth bob + subtle squash/stretch bounce without per-frame tween allocation
      this.walkPhase += WALK_BOB_SPEED_RAD_PER_SEC * dt;
      const bounce = Math.abs(Math.sin(this.walkPhase));
      const bobY = -bounce * WALK_BOB_HEIGHT_PX;
      const squashX = 1 - bounce * 0.045;
      const stretchY = 1 + bounce * 0.045;
      this.syncTransform(bobY, squashX, stretchY);
    } else if (this.walkPhase !== 0) {
      this.walkPhase = 0;
      this.syncTransform(0, 1, 1);
    }
  }

  private syncTransform(bobY: number, scaleMultX: number, scaleMultY: number): void {
    const pos = gridToScreen(this.gx, this.gy, this.originX, this.originY);
    const depth = computeEntityDepth(pos.y, pos.x);

    this.shadow.setPosition(pos.x, pos.y + 1);
    this.shadow.setDepth(depth - 0.5);

    this.sprite.setPosition(pos.x, pos.y + bobY);
    this.sprite.setScale(
      ATLAS_DISPLAY_SCALE * scaleMultX,
      ATLAS_DISPLAY_SCALE * scaleMultY
    );
    // Live Y-sorting: character smoothly passes behind/in front of buildings & props
    this.sprite.setDepth(depth);
  }
}
