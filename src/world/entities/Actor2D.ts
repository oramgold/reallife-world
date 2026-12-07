import type Phaser from "phaser";
import { WORLD2D_FRAMES } from "../assets/worldAtlas2d";
import {
  getCharacterTextureKey,
  type CharacterId,
} from "../assets/characterSprites";
import {
  ATLAS_DISPLAY_SCALE,
  TILE_SIZE,
  WORLD_ATLAS_KEY,
} from "../config/worldConstants";
import {
  tileToActorFoot,
  worldToTile,
  type TileCoord,
} from "../engine/orthoMath";

export type FacingDir2D = "char_down" | "char_up" | "char_left" | "char_right";

const PLAYER_SPEED_PX_PER_SEC = TILE_SIZE * 4.5; // ~216 logical px/sec (~222ms/tile)
const WALK_BOB_SPEED_RAD = 14.0;
const WALK_BOB_PX = 1.6;
const PLAYER_SHADOW_SCALE = ATLAS_DISPLAY_SCALE * 0.35;
const JUMP_INITIAL_VELOCITY = 220; // logical px/sec upward
const JUMP_GRAVITY = 860; // logical px/sec^2 downward
const LANDING_SQUASH_DURATION_SEC = 0.14;

export function resolveFacing2D(
  dx: number,
  dy: number,
  fallback: FacingDir2D = "char_down"
): FacingDir2D {
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return fallback;
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx > 0 ? "char_right" : "char_left";
  }
  return dy > 0 ? "char_down" : "char_up";
}

export class PlayerActor2D {
  readonly sprite: Phaser.GameObjects.Image;
  readonly shadow: Phaser.GameObjects.Image;
  readonly badgeLabel: Phaser.GameObjects.Text;

  private readonly scene: Phaser.Scene;
  private characterId: CharacterId | null = null;
  private x: number;
  private y: number;
  private facing: FacingDir2D;
  private path: TileCoord[] = [];
  private walkPhase = 0;

  /** Cozy hop/jump physics state */
  private jumpZ = 0;
  private jumpVz = 0;
  private landingSquashTimer = 0;

  constructor(
    scene: Phaser.Scene,
    startTx: number,
    startTy: number,
    initialFacing: FacingDir2D = "char_down"
  ) {
    this.scene = scene;
    this.facing = initialFacing;
    const foot = tileToActorFoot(startTx, startTy);
    this.x = foot.x;
    this.y = foot.y;

    this.shadow = scene.add
      .image(this.x, this.y, WORLD_ATLAS_KEY, "fx_soft_shadow")
      .setOrigin(0.5, 0.5)
      .setScale(PLAYER_SHADOW_SCALE)
      .setAlpha(0.42);

    const anchor = WORLD2D_FRAMES[this.facing];
    this.sprite = scene.add
      .image(this.x, this.y, WORLD_ATLAS_KEY, this.facing)
      .setOrigin(anchor.originX, anchor.originY)
      .setScale(ATLAS_DISPLAY_SCALE);

    this.badgeLabel = scene.add
      .text(this.x, this.y - 60, "", {
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: "10px",
        fontStyle: "bold",
        color: "#3f2818",
        backgroundColor: "#fffaf0e6",
        padding: { x: 4, y: 1 },
      })
      .setOrigin(0.5, 1)
      .setResolution(2)
      .setVisible(false);

    this.syncVisual(0, 1, 1);
  }

  /** Switch the player's playable character avatar from the 10-character roster. */
  setCharacterId(id: CharacterId): void {
    this.characterId = id;
    this.applyFacing();
    this.syncVisual(0, 1, 1);
  }

  private getDisplayScale(): number {
    return this.characterId ? 0.45 : ATLAS_DISPLAY_SCALE;
  }

  /** Apply equipped wardrobe appearance (outfit tint, hat emoji, codex title badge). */
  setAppearance(appearance: {
    tintHex: string | null;
    hatEmoji: string | null;
    titleBadge: string | null;
  }): void {
    if (appearance.tintHex) {
      const hexNum = Number.parseInt(appearance.tintHex.replace("#", ""), 16);
      if (!Number.isNaN(hexNum)) {
        this.sprite.setTint(hexNum);
      }
    } else {
      this.sprite.clearTint();
    }

    const parts: string[] = [];
    if (appearance.hatEmoji) parts.push(appearance.hatEmoji);
    if (appearance.titleBadge) parts.push(`[${appearance.titleBadge}]`);
    if (parts.length > 0) {
      this.badgeLabel.setText(parts.join(" ")).setVisible(true);
    } else {
      this.badgeLabel.setText("").setVisible(false);
    }
  }

  /** Trigger a playful hop if currently grounded. Returns true if jump started. */
  jump(): boolean {
    if (this.jumpZ > 0.5 || this.jumpVz > 0) return false;
    this.jumpVz = JUMP_INITIAL_VELOCITY;
    this.jumpZ = 0.6;
    this.landingSquashTimer = 0;
    return true;
  }

  setFacing(facing: FacingDir2D): void {
    this.facing = facing;
    this.applyFacing();
  }

  /** Play a small rhythmic bounce pulse for active field actions (chopping, fishing tug, planting). */
  playWorkPulse(): void {
    this.landingSquashTimer = LANDING_SQUASH_DURATION_SEC;
  }

  hasActivePath(): boolean {
    return this.path.length > 0;
  }

  isAirborne(): boolean {
    return this.jumpZ > 0.1 || this.jumpVz > 0;
  }

  setPath(path: TileCoord[]): void {
    this.path = path.slice();
  }

  clearPath(): void {
    this.path.length = 0;
  }

  setTile(tx: number, ty: number, facing?: FacingDir2D): void {
    this.clearPath();
    const foot = tileToActorFoot(tx, ty);
    this.x = foot.x;
    this.y = foot.y;
    this.jumpZ = 0;
    this.jumpVz = 0;
    this.landingSquashTimer = 0;
    if (facing) {
      this.facing = facing;
      this.applyFacing();
    }
    this.walkPhase = 0;
    this.syncVisual(0, 1, 1);
  }

  getTile(): TileCoord {
    return worldToTile(this.x, this.y - 4);
  }

  getPosition(): { x: number; y: number } {
    return { x: this.x, y: this.y };
  }

  getDepth(): number {
    return this.sprite.depth;
  }

  private applyFacing(): void {
    if (this.characterId) {
      const texKey = getCharacterTextureKey(this.characterId, this.facing);
      if (this.scene.textures.exists(texKey)) {
        if (this.sprite.texture.key !== texKey) {
          this.sprite.setTexture(texKey);
          this.sprite.setOrigin(0.5, 0.975);
        }
        this.sprite.setFlipX(this.facing === "char_left");
        return;
      }
    }
    this.sprite.setFlipX(false);
    if (this.sprite.frame.name !== this.facing) {
      const anchor = WORLD2D_FRAMES[this.facing];
      this.sprite.setTexture(WORLD_ATLAS_KEY, this.facing);
      this.sprite.setOrigin(anchor.originX, anchor.originY);
    }
  }

  update(
    deltaMs: number,
    inputDir: { dx: number; dy: number },
    isWalkable: (tx: number, ty: number) => boolean,
    onLand?: () => void
  ): boolean {
    const dt = Math.min(deltaMs, 50) / 1000;
    let moved = false;
    let moveDx = 0;
    let moveDy = 0;

    if (inputDir.dx !== 0 || inputDir.dy !== 0) {
      this.clearPath();
      const len = Math.hypot(inputDir.dx, inputDir.dy) || 1;
      const stepX = (inputDir.dx / len) * PLAYER_SPEED_PX_PER_SEC * dt;
      const stepY = (inputDir.dy / len) * PLAYER_SPEED_PX_PER_SEC * dt;

      const nextX = this.x + stepX;
      const nextY = this.y + stepY;

      // Axis-separated collision against tile walkability (half-box 10px around feet)
      const checkPos = (px: number, py: number) => {
        const t1 = worldToTile(px - 10, py - 8);
        const t2 = worldToTile(px + 10, py - 8);
        const t3 = worldToTile(px - 10, py - 1);
        const t4 = worldToTile(px + 10, py - 1);
        return (
          isWalkable(t1.tx, t1.ty) &&
          isWalkable(t2.tx, t2.ty) &&
          isWalkable(t3.tx, t3.ty) &&
          isWalkable(t4.tx, t4.ty)
        );
      };

      if (checkPos(nextX, this.y)) {
        this.x = nextX;
        moved = true;
      }
      if (checkPos(this.x, nextY)) {
        this.y = nextY;
        moved = true;
      }
      moveDx = inputDir.dx;
      moveDy = inputDir.dy;
    } else if (this.path.length > 0) {
      const targetTile = this.path[0];
      const targetPos = tileToActorFoot(targetTile.tx, targetTile.ty);
      const dx = targetPos.x - this.x;
      const dy = targetPos.y - this.y;
      const dist = Math.hypot(dx, dy);
      const maxStep = PLAYER_SPEED_PX_PER_SEC * dt;

      if (dist <= maxStep) {
        this.x = targetPos.x;
        this.y = targetPos.y;
        this.path.shift();
      } else {
        this.x += (dx / dist) * maxStep;
        this.y += (dy / dist) * maxStep;
      }
      moveDx = dx;
      moveDy = dy;
      moved = true;
    }

    // Update jump parabolic arc
    let visualDirty = false;
    if (this.jumpZ > 0 || this.jumpVz > 0) {
      this.jumpZ += this.jumpVz * dt;
      this.jumpVz -= JUMP_GRAVITY * dt;
      if (this.jumpZ <= 0) {
        this.jumpZ = 0;
        this.jumpVz = 0;
        this.landingSquashTimer = LANDING_SQUASH_DURATION_SEC;
        onLand?.();
      }
      visualDirty = true;
    } else if (this.landingSquashTimer > 0) {
      this.landingSquashTimer = Math.max(0, this.landingSquashTimer - dt);
      visualDirty = true;
    }

    if (moved) {
      this.facing = resolveFacing2D(moveDx, moveDy, this.facing);
      this.applyFacing();
      if (!this.isAirborne()) {
        this.walkPhase += WALK_BOB_SPEED_RAD * dt;
      }
      visualDirty = true;
    } else if (this.walkPhase !== 0) {
      this.walkPhase = 0;
      visualDirty = true;
    }

    if (visualDirty) {
      const bounce = this.isAirborne() ? 0 : Math.abs(Math.sin(this.walkPhase));
      const bobY = -bounce * WALK_BOB_PX - this.jumpZ;

      let scaleMultX = 1;
      let scaleMultY = 1 - bounce * 0.03;

      if (this.isAirborne()) {
        // Gentle stretch upward during takeoff & falling
        const stretch = Math.min(0.11, Math.abs(this.jumpVz) / 2200);
        scaleMultX = 1 - stretch * 0.55;
        scaleMultY = 1 + stretch;
      } else if (this.landingSquashTimer > 0) {
        // Cozy elastic squash on landing
        const t = this.landingSquashTimer / LANDING_SQUASH_DURATION_SEC;
        const squash = Math.sin(t * Math.PI) * 0.14;
        scaleMultX = 1 + squash * 0.8;
        scaleMultY = 1 - squash;
      }

      this.syncVisual(bobY, scaleMultX, scaleMultY);
    }

    return moved;
  }

  private syncVisual(
    bobY: number,
    scaleMultX: number,
    scaleMultY: number
  ): void {
    const heightRatio = Math.min(1, this.jumpZ / 34);
    const shadowScale = PLAYER_SHADOW_SCALE * (1 - heightRatio * 0.34);
    this.shadow.setPosition(this.x, this.y);
    this.shadow.setScale(shadowScale);
    this.shadow.setAlpha(0.42 * (1 - heightRatio * 0.45));
    this.shadow.setDepth(this.y - 0.1);

    const baseScale = this.getDisplayScale();
    this.sprite.setPosition(this.x, this.y + bobY);
    this.sprite.setScale(
      baseScale * scaleMultX,
      baseScale * scaleMultY
    );
    this.sprite.setDepth(this.y);

    this.badgeLabel.setPosition(this.x, this.y + bobY - 60);
    this.badgeLabel.setDepth(this.y + 12);
  }
}

const PET_CAT_TEXTURE_KEY = "pet_cat_2d_generated";

function ensureCatTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(PET_CAT_TEXTURE_KEY)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  // Tail (curled warm ginger-cream)
  g.lineStyle(7, 0xd88c4a, 1);
  g.beginPath();
  g.moveTo(64, 66);
  g.lineTo(78, 54);
  g.lineTo(80, 40);
  g.strokePath();

  // Body (cozy cream-orange tabby)
  g.fillStyle(0xf5c07a, 1);
  g.fillEllipse(48, 66, 40, 28);
  g.fillStyle(0xfff1d6, 1);
  g.fillEllipse(48, 70, 24, 16);

  // Paws
  g.fillStyle(0xfff6e5, 1);
  g.fillCircle(36, 78, 6);
  g.fillCircle(60, 78, 6);

  // Head
  g.fillStyle(0xf5c07a, 1);
  g.fillCircle(48, 44, 20);

  // Pointy cat ears (outer + pink inner)
  g.fillStyle(0xe59f56, 1);
  g.fillTriangle(30, 36, 33, 14, 46, 28);
  g.fillTriangle(66, 36, 63, 14, 50, 28);
  g.fillStyle(0xffb7c5, 1);
  g.fillTriangle(33, 33, 35, 20, 43, 29);
  g.fillTriangle(63, 33, 61, 20, 53, 29);

  // Forehead tabby stripes
  g.fillStyle(0xc97b38, 1);
  g.fillRoundedRect(46, 26, 4, 8, 2);
  g.fillRoundedRect(40, 28, 3, 6, 1);
  g.fillRoundedRect(53, 28, 3, 6, 1);

  // Eyes & pink nose
  g.fillStyle(0x2d1d12, 1);
  g.fillCircle(41, 44, 3);
  g.fillCircle(55, 44, 3);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(40, 43, 1);
  g.fillCircle(54, 43, 1);
  g.fillStyle(0xf08090, 1);
  g.fillTriangle(46, 48, 50, 48, 48, 51);

  // Whiskers
  g.lineStyle(1.5, 0x7a5538, 0.8);
  g.lineBetween(24, 47, 36, 48);
  g.lineBetween(24, 52, 36, 51);
  g.lineBetween(72, 47, 60, 48);
  g.lineBetween(72, 52, 60, 51);

  g.generateTexture(PET_CAT_TEXTURE_KEY, 96, 96);
  g.destroy();
}

/**
 * Village companion pet (npc_dog or cozy generated 2D cat): wanders autonomously
 * around spawn, or trots behind the player once adopted!
 */
export class VillageDog2D {
  readonly sprite: Phaser.GameObjects.Image;
  readonly shadow: Phaser.GameObjects.Image;

  private readonly scene: Phaser.Scene;
  private x: number;
  private y: number;
  private readonly homeTx: number;
  private readonly homeTy: number;
  private targetPos: { x: number; y: number } | null = null;
  private waitMs = 1200;
  private bobPhase = 0;
  private followMode = false;
  private species: "dog" | "cat" = "dog";

  constructor(
    scene: Phaser.Scene,
    startTx: number,
    startTy: number,
    followMode = false,
    species: "dog" | "cat" = "dog"
  ) {
    this.scene = scene;
    this.homeTx = startTx;
    this.homeTy = startTy;
    this.followMode = followMode;
    this.species = species;
    const foot = tileToActorFoot(startTx, startTy);
    this.x = foot.x;
    this.y = foot.y;

    this.shadow = scene.add
      .image(this.x, this.y, WORLD_ATLAS_KEY, "fx_soft_shadow")
      .setOrigin(0.5, 0.5)
      .setScale(ATLAS_DISPLAY_SCALE * 0.28)
      .setAlpha(0.35);

    const anchor = WORLD2D_FRAMES.npc_dog;
    this.sprite = scene.add
      .image(this.x, this.y, WORLD_ATLAS_KEY, "npc_dog")
      .setOrigin(anchor.originX, anchor.originY)
      .setScale(ATLAS_DISPLAY_SCALE);

    if (species === "cat") {
      this.setSpecies("cat");
    }

    this.syncVisual(0);
  }

  setSpecies(species: "dog" | "cat"): void {
    this.species = species;
    if (species === "cat") {
      ensureCatTexture(this.scene);
      this.sprite
        .setTexture(PET_CAT_TEXTURE_KEY)
        .setOrigin(0.5, 0.88)
        .setScale(ATLAS_DISPLAY_SCALE * 1.15);
    } else {
      const anchor = WORLD2D_FRAMES.npc_dog;
      this.sprite
        .setTexture(WORLD_ATLAS_KEY, "npc_dog")
        .setOrigin(anchor.originX, anchor.originY)
        .setScale(ATLAS_DISPLAY_SCALE);
    }
  }

  getSpecies(): "dog" | "cat" {
    return this.species;
  }

  setFollowMode(enabled: boolean): void {
    this.followMode = enabled;
    if (enabled) {
      this.targetPos = null;
    }
  }

  getPosition(): { x: number; y: number } {
    return { x: this.x, y: this.y };
  }

  hitTest(worldX: number, worldY: number): boolean {
    const dx = worldX - this.x;
    const dy = worldY - (this.y - 14);
    return Math.hypot(dx, dy) <= 26;
  }

  update(
    deltaMs: number,
    isWalkable: (tx: number, ty: number) => boolean,
    playerPos?: { x: number; y: number }
  ): void {
    const dt = Math.min(deltaMs, 50) / 1000;

    // Companion follow mode: stay ~42px behind the player
    if (this.followMode && playerPos) {
      const dx = playerPos.x - this.x;
      const dy = playerPos.y - this.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 44) {
        const speed = TILE_SIZE * 3.8 * dt;
        const step = Math.min(speed, dist - 36);
        this.x += (dx / dist) * step;
        this.y += (dy / dist) * step;
        if (Math.abs(dx) > 0.5) {
          this.sprite.setFlipX(dx < 0);
        }
        this.bobPhase += 14 * dt;
        this.syncVisual(-Math.abs(Math.sin(this.bobPhase)) * 1.8);
      } else if (this.bobPhase !== 0) {
        this.bobPhase = 0;
        this.syncVisual(0);
      }
      return;
    }

    if (!this.targetPos) {
      this.waitMs -= deltaMs;
      if (this.waitMs <= 0) {
        const cur = worldToTile(this.x, this.y - 4);
        const dirs = [
          { dx: 1, dy: 0 },
          { dx: -1, dy: 0 },
          { dx: 0, dy: 1 },
          { dx: 0, dy: -1 },
        ];
        const shuffled = dirs.sort(() => Math.random() - 0.5);
        for (const d of shuffled) {
          const ntx = cur.tx + d.dx;
          const nty = cur.ty + d.dy;
          if (
            Math.abs(ntx - this.homeTx) <= 4 &&
            Math.abs(nty - this.homeTy) <= 3 &&
            isWalkable(ntx, nty)
          ) {
            this.targetPos = tileToActorFoot(ntx, nty);
            break;
          }
        }
        this.waitMs = 900 + Math.random() * 1400;
      }
      return;
    }

    const dx = this.targetPos.x - this.x;
    const dy = this.targetPos.y - this.y;
    const dist = Math.hypot(dx, dy);
    const speed = TILE_SIZE * 1.6 * dt;

    if (Math.abs(dx) > 0.5) {
      this.sprite.setFlipX(dx < 0);
    }

    if (dist <= speed) {
      this.x = this.targetPos.x;
      this.y = this.targetPos.y;
      this.targetPos = null;
      this.bobPhase = 0;
      this.syncVisual(0);
    } else {
      this.x += (dx / dist) * speed;
      this.y += (dy / dist) * speed;
      this.bobPhase += 12 * dt;
      this.syncVisual(-Math.abs(Math.sin(this.bobPhase)) * 1.4);
    }
  }

  private syncVisual(bobY: number): void {
    this.shadow.setPosition(this.x, this.y);
    this.shadow.setDepth(this.y - 0.1);
    this.sprite.setPosition(this.x, this.y + bobY);
    this.sprite.setDepth(this.y);
  }
}

export interface VillageNpcConfig {
  key?: string;
  name: string;
  role: string;
  tx: number;
  ty: number;
  facing?: FacingDir2D;
  tint?: number;
  characterId?: CharacterId;
  isStrollingVisitor?: boolean;
  patrolRadius?: number;
  chatterLines?: string[];
}

/**
 * Living villager NPC or strolling neighbor visitor:
 * actively strolls around the zone, turns to greet nearby players,
 * and shows warm ambient chatter bubbles.
 */
export class VillageNpc2D {
  readonly key?: string;
  readonly name: string;
  readonly role: string;
  readonly isStrollingVisitor: boolean;
  readonly sprite: Phaser.GameObjects.Image;
  readonly shadow: Phaser.GameObjects.Image;
  readonly label: Phaser.GameObjects.Text;
  readonly chatterBubble: Phaser.GameObjects.Text;

  private readonly scene: Phaser.Scene;
  private readonly characterId: CharacterId | null;
  private readonly patrolRadius: number;
  private x: number;
  private y: number;
  private readonly homeTx: number;
  private readonly homeTy: number;
  private facing: FacingDir2D;
  private targetPos: { x: number; y: number } | null = null;
  private waitMs = 600 + Math.random() * 1100;
  private idlePhase: number;
  private walkPhase = 0;
  private readonly chatterLines: string[];
  private chatterCooldownMs = 3000 + Math.random() * 5500;
  private chatterVisibleMs = 0;

  constructor(scene: Phaser.Scene, cfg: VillageNpcConfig) {
    this.scene = scene;
    this.key = cfg.key;
    this.name = cfg.name;
    this.role = cfg.role;
    this.isStrollingVisitor = Boolean(cfg.isStrollingVisitor);
    this.characterId = cfg.characterId ?? null;
    this.patrolRadius = cfg.patrolRadius ?? (this.isStrollingVisitor ? 4 : 3);
    this.homeTx = cfg.tx;
    this.homeTy = cfg.ty;
    this.facing = cfg.facing ?? "char_down";
    this.idlePhase = Math.random() * Math.PI * 2;
    this.chatterLines = cfg.chatterLines ?? ["오늘 해든 마을 날씨가 참 좋네요!"];

    const foot = tileToActorFoot(cfg.tx, cfg.ty);
    this.x = foot.x;
    this.y = foot.y;

    this.shadow = scene.add
      .image(this.x, this.y, WORLD_ATLAS_KEY, "fx_soft_shadow")
      .setOrigin(0.5, 0.5)
      .setScale(PLAYER_SHADOW_SCALE)
      .setAlpha(0.36)
      .setDepth(this.y - 0.1);

    const customKey = this.characterId
      ? getCharacterTextureKey(this.characterId, this.facing)
      : null;
    if (customKey && scene.textures.exists(customKey)) {
      this.sprite = scene.add
        .image(this.x, this.y, customKey)
        .setOrigin(0.5, 0.975)
        .setScale(0.45)
        .setDepth(this.y);
    } else {
      const anchor = WORLD2D_FRAMES[this.facing];
      this.sprite = scene.add
        .image(this.x, this.y, WORLD_ATLAS_KEY, this.facing)
        .setOrigin(anchor.originX, anchor.originY)
        .setScale(ATLAS_DISPLAY_SCALE)
        .setDepth(this.y);
      if (cfg.tint) {
        this.sprite.setTint(cfg.tint);
      }
    }

    this.label = scene.add
      .text(
        this.x,
        this.y - 68,
        this.isStrollingVisitor ? `🚶 ${cfg.name} (마을 NPC)` : `💬 ${cfg.name}`,
        {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "10px",
          fontStyle: "bold",
          color: this.isStrollingVisitor ? "#14532d" : "#3f2818",
          backgroundColor: this.isStrollingVisitor ? "#dcfce7ee" : "#fffaf0e6",
          padding: { x: 5, y: 2 },
        }
      )
      .setOrigin(0.5, 1)
      .setResolution(2)
      .setDepth(this.y + 10);

    this.chatterBubble = scene.add
      .text(this.x, this.y - 88, "", {
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: "10px",
        fontStyle: "normal",
        color: "#4a3220",
        backgroundColor: "#ffffffef",
        padding: { x: 6, y: 3 },
      })
      .setOrigin(0.5, 1)
      .setResolution(2)
      .setDepth(this.y + 15)
      .setVisible(false);
  }

  getPosition(): { x: number; y: number } {
    return { x: this.x, y: this.y };
  }

  hitTest(worldX: number, worldY: number): boolean {
    const dx = worldX - this.x;
    const dy = worldY - (this.y - 24);
    return Math.abs(dx) <= 22 && Math.abs(dy) <= 30;
  }

  greet(): void {
    const line =
      this.chatterLines[Math.floor(Math.random() * this.chatterLines.length)];
    this.chatterBubble.setText(line).setVisible(true);
    this.chatterVisibleMs = 3400;
    this.chatterCooldownMs = 6000 + Math.random() * 6500;
  }

  reactToEmote(
    playerPos: { x: number; y: number },
    replyEmoji: string,
    replyLine: string
  ): void {
    this.targetPos = null;
    this.applyFacing(
      resolveFacing2D(playerPos.x - this.x, playerPos.y - this.y, this.facing)
    );
    this.chatterBubble.setText(`${replyEmoji} ${replyLine}`).setVisible(true);
    this.chatterVisibleMs = 3400;
    this.chatterCooldownMs = 6000;
    this.scene.tweens.add({
      targets: this.sprite,
      y: this.y - 8,
      duration: 130,
      yoyo: true,
      ease: "Quad.easeOut",
    });
  }

  private getDisplayScale(): number {
    return this.characterId ? 0.45 : ATLAS_DISPLAY_SCALE;
  }

  private applyFacing(next: FacingDir2D): void {
    if (this.facing === next) return;
    this.facing = next;
    if (this.characterId) {
      const texKey = getCharacterTextureKey(this.characterId, next);
      if (this.scene.textures.exists(texKey)) {
        this.sprite.setTexture(texKey);
        this.sprite.setOrigin(0.5, 0.975);
        this.sprite.setFlipX(next === "char_left");
        return;
      }
    }
    this.sprite.setFlipX(false);
    const anchor = WORLD2D_FRAMES[next];
    this.sprite.setFrame(next);
    this.sprite.setOrigin(anchor.originX, anchor.originY);
  }

  update(
    deltaMs: number,
    isWalkable?: (tx: number, ty: number) => boolean,
    playerPos?: { x: number; y: number }
  ): void {
    const dt = Math.min(deltaMs, 50) / 1000;
    this.idlePhase += dt * 2.4;

    // Periodic ambient chatter bubble
    if (this.chatterVisibleMs > 0) {
      this.chatterVisibleMs -= deltaMs;
      if (this.chatterVisibleMs <= 0) {
        this.chatterBubble.setVisible(false);
      }
    } else {
      this.chatterCooldownMs -= deltaMs;
      if (this.chatterCooldownMs <= 0 && this.chatterLines.length > 0) {
        this.greet();
      }
    }

    // If player is nearby, pause strolling and turn to greet the player
    const nearPlayer =
      playerPos && Math.hypot(playerPos.x - this.x, playerPos.y - this.y) < 76;
    if (nearPlayer && playerPos) {
      this.targetPos = null;
      this.walkPhase = 0;
      this.applyFacing(
        resolveFacing2D(playerPos.x - this.x, playerPos.y - this.y, this.facing)
      );
      this.syncVisual(0, Math.sin(this.idlePhase) * 0.015);
      return;
    }

    // Lively autonomous stroll within patrolRadius tiles of home spot
    if (isWalkable) {
      if (!this.targetPos) {
        this.waitMs -= deltaMs;
        if (this.waitMs <= 0) {
          const cur = worldToTile(this.x, this.y - 4);
          const dirs = [
            { dx: 1, dy: 0 },
            { dx: -1, dy: 0 },
            { dx: 0, dy: 1 },
            { dx: 0, dy: -1 },
          ].sort(() => Math.random() - 0.5);
          for (const d of dirs) {
            const ntx = cur.tx + d.dx;
            const nty = cur.ty + d.dy;
            if (
              Math.abs(ntx - this.homeTx) <= this.patrolRadius &&
              Math.abs(nty - this.homeTy) <= this.patrolRadius &&
              isWalkable(ntx, nty)
            ) {
              this.targetPos = tileToActorFoot(ntx, nty);
              break;
            }
          }
          this.waitMs = this.isStrollingVisitor
            ? 700 + Math.random() * 1100
            : 1100 + Math.random() * 1600;
        }
      } else {
        const dx = this.targetPos.x - this.x;
        const dy = this.targetPos.y - this.y;
        const dist = Math.hypot(dx, dy);
        const speedMult = this.isStrollingVisitor ? 1.45 : 1.3;
        const speed = TILE_SIZE * speedMult * dt;

        this.applyFacing(resolveFacing2D(dx, dy, this.facing));
        if (dist <= speed) {
          this.x = this.targetPos.x;
          this.y = this.targetPos.y;
          this.targetPos = null;
          this.walkPhase = 0;
        } else {
          this.x += (dx / dist) * speed;
          this.y += (dy / dist) * speed;
          this.walkPhase += 11 * dt;
        }
        const bob = -Math.abs(Math.sin(this.walkPhase)) * 1.6;
        this.syncVisual(bob, 0);
        return;
      }
    }

    this.syncVisual(0, Math.sin(this.idlePhase) * 0.015);
  }

  private syncVisual(bobY: number, breathe: number): void {
    const baseScale = this.getDisplayScale();
    this.shadow.setPosition(this.x, this.y).setDepth(this.y - 0.1);
    this.sprite
      .setPosition(this.x, this.y + bobY)
      .setScale(
        baseScale * (1 - breathe * 0.4),
        baseScale * (1 + breathe)
      )
      .setDepth(this.y);
    const labelY = this.y - 68 + bobY + Math.sin(this.idlePhase) * 1.0;
    this.label.setPosition(this.x, labelY).setDepth(this.y + 10);
    this.chatterBubble.setPosition(this.x, labelY - 18).setDepth(this.y + 15);
  }
}
