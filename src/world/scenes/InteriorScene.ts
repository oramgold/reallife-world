import * as Phaser from "phaser";
import {
  FURNITURE_ASSET_TO_FRAME,
  getFacilityFootprint,
  HOME_TIER_SPECS,
} from "@/lib/api";
import { TILE_INDEX, WORLD2D_FRAMES } from "../assets/worldAtlas2d";
import type {
  ActivityModalTarget,
  WorldCommand,
  WorldEventBridge,
} from "../bridge/worldEvents";
import {
  ATLAS_DISPLAY_SCALE,
  ATLAS_TILE_PX,
  BASE_ZOOM,
  LAYER_DECAL,
  LAYER_GROUND,
  LAYER_TILEMAP,
  MAX_ACTIVE_PARTICLES,
  MAX_ZOOM,
  MIN_ZOOM,
  TELEMETRY_EMIT_INTERVAL_MS,
  TILE_SIZE,
  TILESET_KEY,
  WORLD_ATLAS_KEY,
} from "../config/worldConstants";
import {
  computeOrthoDepth,
  findOrthoPath,
  footprintToFootPos,
  tileToWorldCenter,
  worldToTile,
} from "../engine/orthoMath";
import { PlayerActor2D } from "../entities/Actor2D";
import { ROOMS, type RoomDefinition, type RoomId } from "../maps/interiors";
import {
  LANTERN_COLORS,
  type LanternColorKey,
  type LanternStoryStep,
} from "../systems/lanternStory";
import { soundEngine } from "../systems/soundEngine";

export interface InteriorSceneInitData {
  roomId: RoomId;
  returnTo: { sceneKey: string; tx: number; ty: number };
  visitTarget?: import("../bridge/worldEvents").VisitHomeTarget;
}

interface PlacedFurnitureItem {
  id: string;
  asset: string;
  frameKey: string;
  tx: number;
  ty: number;
  sprite: Phaser.GameObjects.Image;
  shadow?: Phaser.GameObjects.Image;
  isSeed?: boolean;
}

const FADE_MS = 180;
const EXIT_COOLDOWN_MS = 550;

/**
 * Single data-driven InteriorScene for all 6 enterable buildings and visited neighbor homes.
 * Supports door mat return to WorldScene, interior facility clicks,
 * persisted placement sync on room re-entry, server-driven My Home sizing,
 * and My Home decorate mode.
 */
export class InteriorScene extends Phaser.Scene {
  private room!: RoomDefinition;
  private returnTo!: { sceneKey: string; tx: number; ty: number };
  private resolvedSpaceId: string | null = null;

  private placedItems: PlacedFurnitureItem[] = [];
  private blockedTiles = new Set<string>();
  private labelsByTile = new Map<string, string>();
  private facilityByTile = new Map<string, string>();

  private player!: PlayerActor2D;
  private hoverCursor!: Phaser.GameObjects.Image;
  private sparkleEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;

  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd?: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };
  private spaceKey?: Phaser.Input.Keyboard.Key;
  private inputBlocked = false;

  private bridge?: WorldEventBridge;
  private unsubscribeCommand?: () => void;

  private logicalZoom = BASE_ZOOM;
  private isTransitioning = false;
  private exitCooldownMs = EXIT_COOLDOWN_MS;
  private hoveredLabel: string | null = null;
  private telemetryTimerMs = 0;

  // My Home Decorate Mode state
  private decorateMode = false;
  private selectedDecorateAsset = "ITEM_TABLE";
  private movingItemId: string | null = null;
  private homeLanternGlow?: Phaser.GameObjects.Arc;
  private homeLanternIcon?: Phaser.GameObjects.Text;

  private renderMyHomeLanternKeepsake(): void {
    this.homeLanternGlow?.destroy();
    this.homeLanternIcon?.destroy();
    this.homeLanternGlow = undefined;
    this.homeLanternIcon = undefined;

    if (this.room.id !== "interior_my_home") return;
    const saved = this.registry.get("lanternStory") as
      | { step: LanternStoryStep; lanternColor: LanternColorKey | null }
      | undefined;
    if (!saved || saved.step !== "lit_lantern" || !saved.lanternColor) return;

    const spec = LANTERN_COLORS[saved.lanternColor];
    const spot = tileToWorldCenter(Math.min(this.room.width - 2, 3), 2);
    this.homeLanternGlow = this.add
      .circle(spot.x, spot.y - 4, 46, spec.phaserColor, 0.34)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(spot.y + 4);
    this.homeLanternIcon = this.add
      .text(spot.x, spot.y - 8, `🏮 ${spec.emoji}`, {
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: "14px",
        fontStyle: "bold",
        color: "#3f2818",
        backgroundColor: "#fffaf0e8",
        padding: { x: 5, y: 2 },
      })
      .setOrigin(0.5, 0.5)
      .setResolution(2)
      .setDepth(spot.y + 8);
  }

  private handleScaleResize = (): void => {
    if (!this.scene.isActive("InteriorScene")) return;
    const roomW = this.room.width * TILE_SIZE;
    const roomH = this.room.height * TILE_SIZE;
    this.cameras.main.setZoom(this.logicalZoom * this.getDpr());
    this.cameras.main.centerOn(roomW / 2, roomH / 2);
  };

  constructor() {
    super({ key: "InteriorScene" });
  }

  init(data: InteriorSceneInitData): void {
    const baseRoom = ROOMS[data.roomId];
    if (data.visitTarget) {
      const v = data.visitTarget;
      this.room = {
        ...baseRoom,
        name: v.title,
        subtitle: `${v.ownerName}의 집 방문 중 (${v.width}×${v.height}) · 방명록 남기기`,
        width: v.width,
        height: v.height,
        spaceId: v.spaceId,
        door: { tx: Math.floor(v.width / 2), ty: v.height - 1 },
        decorate: false,
        furniture: [],
      };
    } else if (baseRoom.id === "interior_my_home") {
      const saved = this.registry.get("homeLayout") as
        | { tier: number; width: number; height: number }
        | undefined;
      const width = saved?.width ?? HOME_TIER_SPECS[1].width;
      const height = saved?.height ?? HOME_TIER_SPECS[1].height;
      const tier = saved?.tier ?? 1;
      this.room = {
        ...baseRoom,
        width,
        height,
        door: { tx: Math.floor(width / 2), ty: height - 1 },
        subtitle: `${tier}단계 (${width}×${height}) · 꾸미기 & 확장`,
      };
    } else {
      this.room = baseRoom;
    }
    this.returnTo = data.returnTo;
    this.resolvedSpaceId = this.room.spaceId;
    this.isTransitioning = false;
    this.exitCooldownMs = EXIT_COOLDOWN_MS;
    this.decorateMode = false;
    this.movingItemId = null;
  }

  private getDpr(): number {
    return (this.registry.get("dpr") as number | undefined) ?? 1;
  }

  private tileKey(tx: number, ty: number): string {
    return `${tx},${ty}`;
  }

  private getItemFootprint(asset: string, frameKey: string): { w: number; h: number } {
    if (asset) {
      return getFacilityFootprint(asset);
    }
    const anchor = WORLD2D_FRAMES[frameKey];
    return { w: anchor?.footprint?.w ?? 1, h: anchor?.footprint?.h ?? 1 };
  }

  private isWalkable = (tx: number, ty: number): boolean => {
    if (tx < 0 || ty < 1 || tx >= this.room.width || ty >= this.room.height) {
      return false;
    }
    return !this.blockedTiles.has(this.tileKey(tx, ty));
  };

  private canPlaceOnTile(
    tx: number,
    ty: number,
    asset: string,
    frameKey: string
  ): boolean {
    const { w: fpW, h: fpH } = this.getItemFootprint(asset, frameKey);

    for (let dy = 0; dy < fpH; dy++) {
      for (let dx = 0; dx < fpW; dx++) {
        const cx = tx + dx;
        const cy = ty + dy;
        // Keep row 0 (wall) and exit door mat clear
        if (cx < 0 || cy < 1 || cx >= this.room.width || cy >= this.room.height) {
          return false;
        }
        if (cx === this.room.door.tx && cy === this.room.door.ty) {
          return false;
        }
        if (this.blockedTiles.has(this.tileKey(cx, cy))) {
          return false;
        }
      }
    }
    return true;
  }

  create(): void {
    this.bridge = this.registry.get("bridge") as WorldEventBridge | undefined;

    this.buildRoomTilemap();
    this.buildInitialFurniture();
    this.buildPlayerAndFx();
    this.setupCamera();
    this.setupInput();

    if (this.bridge) {
      this.unsubscribeCommand = this.bridge.onCommand((cmd) => {
        if (!this.scene.isActive("InteriorScene")) return;
        this.handleCommand(cmd);
      });
      this.bridge.emitInteraction({
        kind: "roomEntered",
        roomId: this.room.id,
        spaceId: this.room.spaceId,
      });
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off("resize", this.handleScaleResize);
      this.unsubscribeCommand?.();
    });

    this.cameras.main.fadeIn(FADE_MS, 243, 234, 216);
    this.emitTelemetry(16.67);
  }

  private buildRoomTilemap(): void {
    const floorIdx = TILE_INDEX[this.room.floor];
    const wallIdx = TILE_INDEX.tile_indoor_wall;
    const grid: number[][] = [];

    for (let ty = 0; ty < this.room.height; ty++) {
      const row: number[] = [];
      for (let tx = 0; tx < this.room.width; tx++) {
        row.push(ty === 0 ? wallIdx : floorIdx);
      }
      grid.push(row);
    }

    const tilemap = this.make.tilemap({
      data: grid,
      tileWidth: ATLAS_TILE_PX,
      tileHeight: ATLAS_TILE_PX,
    });
    const tileset = tilemap.addTilesetImage(
      TILESET_KEY,
      TILESET_KEY,
      ATLAS_TILE_PX,
      ATLAS_TILE_PX,
      0,
      0
    );
    if (tileset) {
      const layer = tilemap.createLayer(0, tileset, 0, 0);
      layer?.setScale(ATLAS_DISPLAY_SCALE).setDepth(LAYER_TILEMAP);
    }

    // Draw transparent door mat overlay on top of floor at exit tile
    const doorCenter = tileToWorldCenter(this.room.door.tx, this.room.door.ty);
    this.add
      .image(doorCenter.x, doorCenter.y, WORLD_ATLAS_KEY, "tile_door_mat")
      .setOrigin(0.5, 0.5)
      .setScale(ATLAS_DISPLAY_SCALE)
      .setDepth(LAYER_GROUND);
    this.labelsByTile.set(
      this.tileKey(this.room.door.tx, this.room.door.ty),
      "출구 매트 (밟으면 야외로 복귀)"
    );
  }

  private rebuildOccupancy(): void {
    this.blockedTiles.clear();
    this.facilityByTile.clear();
    this.labelsByTile.clear();
    this.labelsByTile.set(
      this.tileKey(this.room.door.tx, this.room.door.ty),
      "출구 매트 (밟으면 야외로 복귀)"
    );

    for (const item of this.placedItems) {
      const anchor = WORLD2D_FRAMES[item.frameKey];
      const { w: fpW, h: fpH } = this.getItemFootprint(item.asset, item.frameKey);
      for (let dy = 0; dy < fpH; dy++) {
        for (let dx = 0; dx < fpW; dx++) {
          const key = this.tileKey(item.tx + dx, item.ty + dy);
          if (anchor?.collides !== false) {
            this.blockedTiles.add(key);
          }
          this.facilityByTile.set(key, item.frameKey);
          this.labelsByTile.set(key, item.frameKey);
        }
      }
    }
  }

  private addFurnitureSprite(
    id: string,
    asset: string,
    frameKey: string,
    tx: number,
    ty: number,
    isSeed = false
  ): void {
    const anchor = WORLD2D_FRAMES[frameKey];
    if (!anchor) return;
    const { w: fpW, h: fpH } = this.getItemFootprint(asset, frameKey);
    const foot = footprintToFootPos(tx, ty, fpW, fpH);
    const depth = computeOrthoDepth(anchor.layer, foot.y);

    let shadow: Phaser.GameObjects.Image | undefined;
    if (anchor.layer === "object") {
      const sx =
        (fpW * TILE_SIZE * 0.85) / (WORLD2D_FRAMES.fx_soft_shadow.logicalW * 3);
      shadow = this.add
        .image(foot.x, foot.y - 2, WORLD_ATLAS_KEY, "fx_soft_shadow")
        .setOrigin(0.5, 0.5)
        .setScale(sx, ATLAS_DISPLAY_SCALE * 0.65)
        .setAlpha(0.28)
        .setDepth(depth - 0.5);
    }

    const sprite = this.add
      .image(foot.x, foot.y, WORLD_ATLAS_KEY, frameKey)
      .setOrigin(anchor.originX, anchor.originY)
      .setScale(ATLAS_DISPLAY_SCALE)
      .setDepth(depth);

    this.placedItems.push({ id, asset, frameKey, tx, ty, sprite, shadow, isSeed });
    this.rebuildOccupancy();
  }

  private clearFurnitureSprites(): void {
    for (const item of this.placedItems) {
      item.sprite.destroy();
      item.shadow?.destroy();
    }
    this.placedItems = [];
    this.rebuildOccupancy();
  }

  private buildInitialFurniture(): void {
    this.placedItems = [];
    this.room.furniture.forEach((f, idx) => {
      this.addFurnitureSprite(`seed-${idx}`, f.asset, f.frameKey, f.tx, f.ty, true);
    });
  }

  private buildPlayerAndFx(): void {
    // Spawn 1 tile above the exit door facing char_up per GEMINI-2D-GUIDE.md
    this.player = new PlayerActor2D(
      this,
      this.room.door.tx,
      Math.max(1, this.room.door.ty - 1),
      "char_up"
    );
    const savedAppearance = this.registry.get("appearance") as
      | { tintHex: string | null; hatEmoji: string | null; titleBadge: string | null }
      | undefined;
    if (savedAppearance) {
      this.player.setAppearance(savedAppearance);
    }

    this.renderMyHomeLanternKeepsake();

    this.hoverCursor = this.add
      .image(0, 0, WORLD_ATLAS_KEY, "ui_tile_cursor")
      .setOrigin(0.5, 0.5)
      .setScale(ATLAS_DISPLAY_SCALE)
      .setDepth(LAYER_DECAL)
      .setAlpha(0.8)
      .setVisible(false);

    this.sparkleEmitter = this.add.particles(0, 0, WORLD_ATLAS_KEY, {
      frame: "fx_sparkle",
      speed: { min: 14, max: 36 },
      angle: { min: 220, max: 320 },
      scale: { start: 0.7 * ATLAS_DISPLAY_SCALE, end: 0 },
      alpha: { start: 0.9, end: 0 },
      lifespan: 360,
      maxAliveParticles: MAX_ACTIVE_PARTICLES,
      emitting: false,
    });
    this.sparkleEmitter.setDepth(99999);
  }

  private setupCamera(): void {
    const cam = this.cameras.main;
    const roomW = this.room.width * TILE_SIZE;
    const roomH = this.room.height * TILE_SIZE;

    cam.roundPixels = false;
    cam.setBackgroundColor("#2c231c");
    cam.setZoom(this.logicalZoom * this.getDpr());
    cam.centerOn(roomW / 2, roomH / 2);

    this.scale.on("resize", this.handleScaleResize);
  }

  private setupInput(): void {
    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      this.wasd = {
        W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W, false),
        A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A, false),
        S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S, false),
        D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D, false),
      };
      this.spaceKey = this.input.keyboard.addKey(
        Phaser.Input.Keyboard.KeyCodes.SPACE,
        false
      );
    }

    this.input.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      const tile = worldToTile(worldPoint.x, worldPoint.y);

      if (
        tile.tx >= 0 &&
        tile.ty >= 0 &&
        tile.tx < this.room.width &&
        tile.ty < this.room.height
      ) {
        const center = tileToWorldCenter(tile.tx, tile.ty);
        this.hoverCursor.setPosition(center.x, center.y).setVisible(true);

        if (this.decorateMode) {
          const movingItem = this.movingItemId
            ? this.placedItems.find((i) => i.id === this.movingItemId)
            : undefined;
          const asset = movingItem?.asset ?? this.selectedDecorateAsset;
          const frameKey =
            movingItem?.frameKey ??
            FURNITURE_ASSET_TO_FRAME[this.selectedDecorateAsset] ??
            "prop_dining_table";
          const ok = this.canPlaceOnTile(tile.tx, tile.ty, asset, frameKey);
          this.hoverCursor.setTint(ok ? 0x4ade80 : 0xf87171);
          this.hoveredLabel = ok
            ? this.movingItemId
              ? "클릭하여 선택한 가구 이동"
              : `클릭하여 배치 (${this.selectedDecorateAsset})`
            : "배치할 수 없는 타일입니다";
        } else {
          this.hoverCursor.clearTint();
          this.hoveredLabel =
            this.labelsByTile.get(this.tileKey(tile.tx, tile.ty)) ?? null;
        }
      } else {
        this.hoverCursor.setVisible(false);
        this.hoveredLabel = null;
      }
    });

    this.input.on("pointerup", (pointer: Phaser.Input.Pointer) => {
      if (this.isTransitioning) return;

      const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      const goal = worldToTile(worldPoint.x, worldPoint.y);
      const key = this.tileKey(goal.tx, goal.ty);

      // Decorate mode in My Home: move existing furniture or place new item via placeItem
      if (this.decorateMode && this.room.decorate) {
        if (this.movingItemId) {
          const moving = this.placedItems.find((i) => i.id === this.movingItemId);
          if (
            moving &&
            this.canPlaceOnTile(goal.tx, goal.ty, moving.asset, moving.frameKey)
          ) {
            const anchor = WORLD2D_FRAMES[moving.frameKey];
            const { w: fpW, h: fpH } = this.getItemFootprint(
              moving.asset,
              moving.frameKey
            );
            const foot = footprintToFootPos(goal.tx, goal.ty, fpW, fpH);
            const depth = computeOrthoDepth(anchor?.layer, foot.y);

            moving.tx = goal.tx;
            moving.ty = goal.ty;
            moving.sprite.setPosition(foot.x, foot.y).setDepth(depth).setAlpha(1);
            moving.shadow?.setPosition(foot.x, foot.y - 2).setDepth(depth - 0.5);
            this.movingItemId = null;
            this.rebuildOccupancy();
            this.sparkleEmitter.emitParticleAt(foot.x, foot.y - 12, 4);
          }
          return;
        }

        // Check if clicking an existing furniture piece to pick up & move
        const clickedExisting = this.placedItems.find((item) => {
          const { w: fpW, h: fpH } = this.getItemFootprint(
            item.asset,
            item.frameKey
          );
          return (
            goal.tx >= item.tx &&
            goal.tx < item.tx + fpW &&
            goal.ty >= item.ty &&
            goal.ty < item.ty + fpH
          );
        });
        if (clickedExisting) {
          this.movingItemId = clickedExisting.id;
          clickedExisting.sprite.setAlpha(0.6);
          return;
        }

        const frameKey =
          FURNITURE_ASSET_TO_FRAME[this.selectedDecorateAsset] ??
          "prop_dining_table";
        if (
          this.resolvedSpaceId &&
          this.canPlaceOnTile(
            goal.tx,
            goal.ty,
            this.selectedDecorateAsset,
            frameKey
          ) &&
          this.bridge
        ) {
          this.bridge.emitInteraction({
            kind: "placeFurniture",
            roomId: this.room.id,
            spaceId: this.resolvedSpaceId,
            asset: this.selectedDecorateAsset,
            tx: goal.tx,
            ty: goal.ty,
          });
        }
        return;
      }

      // Clicking interior facilities opens their corresponding modal
      const clickedFacility = this.facilityByTile.get(key);
      if (clickedFacility && this.bridge) {
        const activity = this.mapFacilityToActivity(clickedFacility);
        if (activity) {
          const center = tileToWorldCenter(goal.tx, goal.ty);
          this.sparkleEmitter.emitParticleAt(center.x, center.y - 6, 4);
          this.bridge.emitInteraction({
            kind: "activity",
            activity,
            spaceId: this.resolvedSpaceId ?? undefined,
          });
          return;
        }
      }

      // Normal click-to-move inside room
      const path = findOrthoPath(
        this.player.getTile(),
        goal,
        this.room.width,
        this.room.height,
        this.isWalkable
      );
      if (path.length > 0) {
        this.player.setPath(path);
      }
    });
  }

  private mapFacilityToActivity(frameKey: string): ActivityModalTarget | null {
    if (frameKey === "furn_workbench") return "workshop";
    if (frameKey === "furn_stove") return "cook";
    if (frameKey === "prop_dining_table") return "kitchen-dining";
    return null;
  }

  private exitToOutdoor(): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    this.player.clearPath();
    this.emitTelemetry(16.67);

    const cam = this.cameras.main;
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      const target = this.returnTo;
      this.scene.stop("InteriorScene");
      this.scene.wake(target.sceneKey, {
        returnTo: { tx: target.tx, ty: target.ty },
      });
    });
    cam.fadeOut(FADE_MS, 243, 234, 216);
  }

  private handleCommand(cmd: WorldCommand): void {
    if (cmd.type === "zoom") {
      this.logicalZoom = Phaser.Math.Clamp(
        this.logicalZoom + cmd.delta,
        MIN_ZOOM,
        MAX_ZOOM
      );
      this.cameras.main.setZoom(this.logicalZoom * this.getDpr());
    } else if (cmd.type === "resetCamera") {
      this.logicalZoom = BASE_ZOOM;
      this.cameras.main.setZoom(this.logicalZoom * this.getDpr());
    } else if (cmd.type === "exitRoom") {
      this.exitToOutdoor();
    } else if (cmd.type === "setDecorateMode") {
      if (!this.room.decorate) return;
      this.decorateMode = cmd.enabled;
      if (cmd.asset) this.selectedDecorateAsset = cmd.asset;
      if (!cmd.enabled && this.movingItemId) {
        const prev = this.placedItems.find((i) => i.id === this.movingItemId);
        prev?.sprite.setAlpha(1);
        this.movingItemId = null;
      }
      this.emitTelemetry(16.67);
    } else if (cmd.type === "syncRoomPlacements") {
      if (cmd.roomId !== this.room.id) return;
      this.resolvedSpaceId = cmd.spaceId;
      this.clearFurnitureSprites();

      // Render persisted backend/mock placements first
      const occupiedByServer = new Set<string>();
      for (const p of cmd.placements) {
        const frameKey =
          FURNITURE_ASSET_TO_FRAME[p.asset] ?? "prop_dining_table";
        this.addFurnitureSprite(p.id, p.asset, frameKey, p.tx, p.ty, false);
        const { w, h } = this.getItemFootprint(p.asset, frameKey);
        for (let dy = 0; dy < h; dy++) {
          for (let dx = 0; dx < w; dx++) {
            occupiedByServer.add(this.tileKey(p.tx + dx, p.ty + dy));
          }
        }
      }

      // Keep visual room seed fixtures that do not overlap persisted placements
      this.room.furniture.forEach((f, idx) => {
        const { w, h } = this.getItemFootprint(f.asset, f.frameKey);
        let overlaps = false;
        for (let dy = 0; dy < h && !overlaps; dy++) {
          for (let dx = 0; dx < w && !overlaps; dx++) {
            if (occupiedByServer.has(this.tileKey(f.tx + dx, f.ty + dy))) {
              overlaps = true;
            }
          }
        }
        if (!overlaps) {
          this.addFurnitureSprite(
            `seed-${idx}`,
            f.asset,
            f.frameKey,
            f.tx,
            f.ty,
            true
          );
        }
      });

      this.emitTelemetry(16.67);
    } else if (cmd.type === "setHomeLayout") {
      this.registry.set("homeLayout", {
        tier: cmd.tier,
        width: cmd.width,
        height: cmd.height,
      });
      if (
        this.room.id === "interior_my_home" &&
        !this.isTransitioning &&
        (this.room.width !== cmd.width || this.room.height !== cmd.height)
      ) {
        this.scene.restart({
          roomId: this.room.id,
          returnTo: this.returnTo,
        });
      }
    } else if (cmd.type === "playCelebration") {
      const p = this.player.getPosition();
      this.sparkleEmitter.emitParticleAt(p.x, p.y - 18, 8);
    } else if (cmd.type === "setInputBlocked") {
      this.inputBlocked = cmd.blocked;
      this.registry.set("inputBlocked", cmd.blocked);
    } else if (cmd.type === "setAppearance") {
      const appearance = {
        tintHex: cmd.tintHex,
        hatEmoji: cmd.hatEmoji,
        titleBadge: cmd.titleBadge,
      };
      this.registry.set("appearance", appearance);
      this.player.setAppearance(appearance);
    } else if (cmd.type === "setLanternStoryState") {
      this.registry.set("lanternStory", {
        step: cmd.step,
        lanternColor: cmd.lanternColor,
      });
      this.renderMyHomeLanternKeepsake();
    } else if (cmd.type === "triggerJump") {
      if (!this.isTransitioning && !this.decorateMode && !this.inputBlocked) {
        if (this.player.jump()) {
          soundEngine.playJump();
        }
      }
    } else if (cmd.type === "furniturePlaced") {
      if (!this.resolvedSpaceId || cmd.spaceId !== this.resolvedSpaceId) return;
      if (this.placedItems.some((item) => item.id === cmd.placement.id)) return;
      const frameKey =
        FURNITURE_ASSET_TO_FRAME[cmd.placement.asset] ?? "prop_dining_table";
      this.addFurnitureSprite(
        cmd.placement.id,
        cmd.placement.asset,
        frameKey,
        cmd.placement.tx,
        cmd.placement.ty,
        false
      );
      const center = tileToWorldCenter(cmd.placement.tx, cmd.placement.ty);
      this.sparkleEmitter.emitParticleAt(center.x, center.y - 10, 5);
      this.emitTelemetry(16.67);
    }
  }

  private isDomInputFocused(): boolean {
    if (typeof document === "undefined") return false;
    const tag = document.activeElement?.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  }

  private readKeyboardDir(): { dx: number; dy: number } {
    if (this.inputBlocked || this.isDomInputFocused()) {
      return { dx: 0, dy: 0 };
    }
    let dx = 0;
    let dy = 0;
    if (this.cursors?.left.isDown || this.wasd?.A.isDown) dx -= 1;
    if (this.cursors?.right.isDown || this.wasd?.D.isDown) dx += 1;
    if (this.cursors?.up.isDown || this.wasd?.W.isDown) dy -= 1;
    if (this.cursors?.down.isDown || this.wasd?.S.isDown) dy += 1;
    return { dx, dy };
  }

  private emitTelemetry(deltaMs: number): void {
    if (!this.bridge) return;
    this.bridge.emitTelemetry({
      locationKind: "interior",
      locationId: this.room.id,
      activeInteriorSpaceId: this.resolvedSpaceId,
      locationName: this.room.name,
      locationSubtitle: this.room.subtitle,
      canDecorate: Boolean(this.room.decorate),
      decorateMode: this.decorateMode,
      isTransitioning: this.isTransitioning,
      fps: Math.round(this.game.loop.actualFps),
      frameTimeMs: Number(deltaMs.toFixed(1)),
      visibleProps: this.placedItems.length,
      totalProps: this.placedItems.length,
      activeParticles: this.sparkleEmitter.getAliveParticleCount(),
      playerTile: this.player.getTile(),
      playerDepth: Math.round(this.player.getDepth()),
      zoom: Number(this.logicalZoom.toFixed(2)),
      cameraFollow: false,
      hoveredLabel: this.hoveredLabel,
    });
  }

  update(_time: number, delta: number): void {
    if (this.exitCooldownMs > 0) {
      this.exitCooldownMs = Math.max(0, this.exitCooldownMs - delta);
    }

    if (!this.isTransitioning && !this.decorateMode) {
      if (
        !this.inputBlocked &&
        !this.isDomInputFocused() &&
        this.spaceKey &&
        Phaser.Input.Keyboard.JustDown(this.spaceKey)
      ) {
        if (this.player.jump()) {
          soundEngine.playJump();
        }
      }

      const dir = this.readKeyboardDir();
      this.player.update(delta, dir, this.isWalkable, () => {
        const p = this.player.getPosition();
        this.sparkleEmitter.emitParticleAt(p.x, p.y - 2, 3);
        soundEngine.playLand();
      });

      if (this.exitCooldownMs <= 0) {
        const cur = this.player.getTile();
        if (cur.tx === this.room.door.tx && cur.ty === this.room.door.ty) {
          this.exitToOutdoor();
        }
      }
    }

    this.telemetryTimerMs += delta;
    if (this.telemetryTimerMs >= TELEMETRY_EMIT_INTERVAL_MS) {
      this.telemetryTimerMs = 0;
      this.emitTelemetry(delta);
    }
  }
}
