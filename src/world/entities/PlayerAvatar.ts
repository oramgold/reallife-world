import type Phaser from "phaser";
import { ATLAS_FRAME_META } from "../assets/proceduralAtlas";
import { WORLD_ATLAS_KEY } from "../config/isoConstants";
import { gridToScreen, type GridPoint } from "../iso/isoMath";
import { computeEntityDepth } from "../iso/ySort";

const MOVE_SPEED_TILES_PER_SEC = 4.4;
const WALK_FRAME_INTERVAL_MS = 150;

export class PlayerAvatar {
  readonly sprite: Phaser.GameObjects.Image;
  gx: number;
  gy: number;

  private readonly originX: number;
  private readonly originY: number;
  private path: GridPoint[] = [];
  private animTimerMs = 0;
  private animStep = 0;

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

    const meta = ATLAS_FRAME_META.player_idle;
    const pos = gridToScreen(startGx, startGy, originX, originY);

    this.sprite = scene.add.image(pos.x, pos.y, WORLD_ATLAS_KEY, "player_idle");
    this.sprite.setOrigin(meta.originX, meta.originY);
    this.syncTransform();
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
    this.animTimerMs = 0;
    this.sprite.setFrame("player_idle");
    this.syncTransform();
  }

  getTile(): GridPoint {
    return { gx: Math.round(this.gx), gy: Math.round(this.gy) };
  }

  getDepth(): number {
    return this.sprite.depth;
  }

  update(
    deltaMs: number,
    inputDir: { dx: number; dy: number },
    isWalkable: (gx: number, gy: number) => boolean
  ): void {
    const dt = Math.min(deltaMs, 50) / 1000;
    let moved = false;
    let screenDeltaX = 0;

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

      screenDeltaX = diffGx - diffGy;
      moved = true;
    }

    if (moved) {
      if (Math.abs(screenDeltaX) > 0.01) {
        this.sprite.setFlipX(screenDeltaX < 0);
      }
      this.animTimerMs += deltaMs;
      if (this.animTimerMs >= WALK_FRAME_INTERVAL_MS) {
        this.animTimerMs = 0;
        this.animStep = this.animStep === 0 ? 1 : 0;
        this.sprite.setFrame(
          this.animStep === 0 ? "player_walk_1" : "player_walk_2"
        );
      }
      this.syncTransform();
    } else {
      if (this.sprite.frame.name !== "player_idle") {
        this.sprite.setFrame("player_idle");
      }
      this.animTimerMs = 0;
    }
  }

  private syncTransform(): void {
    const pos = gridToScreen(this.gx, this.gy, this.originX, this.originY);
    this.sprite.setPosition(pos.x, pos.y);
    // Live Y-sorting: character smoothly passes behind/in front of buildings & billboards
    this.sprite.setDepth(computeEntityDepth(pos.y, pos.x));
  }
}
