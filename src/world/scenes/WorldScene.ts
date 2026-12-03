import * as Phaser from "phaser";
import { ATLAS_DISPLAY_SCALE } from "../assets/proceduralAtlas";
import type { WorldCommand, WorldEventBridge } from "../bridge/worldEvents";
import {
  DEPTH_DECAL_BASE,
  ISO_HALF_H,
  ISO_HALF_W,
  MAX_ACTIVE_PARTICLES,
  TELEMETRY_EMIT_INTERVAL_MS,
  WORLD_ATLAS_KEY,
} from "../config/isoConstants";
import { PlayerAvatar } from "../entities/PlayerAvatar";
import { WorldProp } from "../entities/WorldProp";
import { gridToScreen, screenToTile } from "../iso/isoMath";
import { findGridPath } from "../iso/pathfinding";
import {
  createPaddedViewport,
  isWithinViewport,
  type CullableBounds,
} from "../iso/viewportCuller";
import { computeGroundDepth } from "../iso/ySort";
import {
  canTriggerPortal,
  DEFAULT_MAP_ID,
  findPortalAtTile,
  getWorldMap,
  PORTAL_COOLDOWN_MS,
} from "../maps";
import {
  isTileKindWalkable,
  type IsoMapDefinition,
  type MapId,
  type MapPropPlacement,
  type PropKind,
  type TileKind,
} from "../maps/types";

interface TileInstance {
  sprite: Phaser.GameObjects.Image;
  bounds: CullableBounds;
}

const TILE_FRAME_MAP: Record<TileKind, string> = {
  road: "tile_road",
  sidewalk: "tile_sidewalk",
  plaza: "tile_plaza",
  grass: "tile_grass",
  crosswalk: "tile_crosswalk",
  portal: "tile_portal",
  dirt_path: "tile_dirt_path",
  water: "tile_water",
  garden_soil: "tile_garden_soil",
};

const INTERACTIVE_PROP_KINDS: ReadonlySet<PropKind> = new Set<PropKind>([
  "prop_quest_board",
  "bldg_workshop",
  "bldg_community_kitchen",
  "prop_dining_table",
  "prop_garden_bed",
]);

const DEFAULT_ZOOM = 1.25;
const MIN_ZOOM = 0.75;
const MAX_ZOOM = 2.0;
const DRAG_THRESHOLD_PX = 8;
const FADE_OUT_MS = 150;
const FADE_IN_MS = 180;
const FADE_COLOR_RGB = { r: 243, g: 234, b: 216 };

export class WorldScene extends Phaser.Scene {
  private mapDef: IsoMapDefinition = getWorldMap(DEFAULT_MAP_ID);
  private readonly originX = 0;
  private readonly originY = 0;

  private tiles: TileInstance[] = [];
  private props: WorldProp[] = [];
  private blockedTiles = new Set<string>();
  private propLabelsByTile = new Map<string, string>();
  private interactivePropsByTile = new Map<string, MapPropPlacement>();

  private player!: PlayerAvatar;
  private hoverCursor!: Phaser.GameObjects.Image;
  private targetCursor!: Phaser.GameObjects.Image;
  private tapEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;

  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd?: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };

  private bridge?: WorldEventBridge;
  private unsubscribeCommand?: () => void;

  private logicalZoom = DEFAULT_ZOOM;
  private cameraFollow = true;
  private isDragging = false;
  private pointerDownPos = { x: 0, y: 0 };
  private cameraDragStart = { x: 0, y: 0 };
  private hoveredLabel: string | null = null;

  private isTransitioning = false;
  private portalCooldownMs = 0;

  private visibleTiles = 0;
  private visibleProps = 0;
  private telemetryTimerMs = 0;

  constructor() {
    super({ key: "WorldScene" });
  }

  create(): void {
    this.bridge = this.registry.get("bridge") as WorldEventBridge | undefined;

    this.buildTilemap();
    this.buildProps();
    this.buildPlayer();
    this.buildCursorsAndFx();
    this.setupCamera();
    this.setupInput();

    if (this.bridge) {
      this.unsubscribeCommand = this.bridge.onCommand((cmd) =>
        this.handleCommand(cmd)
      );
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubscribeCommand?.();
    });

    // Initial culling & telemetry emission
    this.runViewportCulling();
    this.emitTelemetry(16.67);
  }

  private tileKey(gx: number, gy: number): string {
    return `${gx},${gy}`;
  }

  private isWalkable = (gx: number, gy: number): boolean => {
    if (gx < 0 || gy < 0 || gx >= this.mapDef.width || gy >= this.mapDef.height) {
      return false;
    }
    if (!isTileKindWalkable(this.mapDef.tiles[gy][gx])) {
      return false;
    }
    return !this.blockedTiles.has(this.tileKey(gx, gy));
  };

  private getDpr(): number {
    return (this.registry.get("dpr") as number | undefined) ?? 1;
  }

  private clearMapSprites(): void {
    for (let i = 0; i < this.tiles.length; i++) {
      this.tiles[i].sprite.destroy();
    }
    this.tiles = [];

    for (let i = 0; i < this.props.length; i++) {
      this.props[i].destroy();
    }
    this.props = [];
    this.blockedTiles.clear();
    this.propLabelsByTile.clear();
    this.interactivePropsByTile.clear();
  }

  private buildTilemap(): void {
    this.tiles = [];
    for (let gy = 0; gy < this.mapDef.height; gy++) {
      for (let gx = 0; gx < this.mapDef.width; gx++) {
        const kind = this.mapDef.tiles[gy][gx];
        const pos = gridToScreen(gx, gy, this.originX, this.originY);
        const sprite = this.add.image(
          pos.x,
          pos.y,
          WORLD_ATLAS_KEY,
          TILE_FRAME_MAP[kind]
        );
        sprite.setOrigin(0.5, 0.5);
        sprite.setScale(ATLAS_DISPLAY_SCALE);
        sprite.setDepth(computeGroundDepth(gx, gy));

        this.tiles.push({
          sprite,
          bounds: {
            x: pos.x,
            y: pos.y,
            halfWidth: ISO_HALF_W,
            halfHeight: ISO_HALF_H,
          },
        });
      }
    }
  }

  private buildProps(): void {
    this.props = [];
    this.blockedTiles.clear();
    this.propLabelsByTile.clear();
    this.interactivePropsByTile.clear();

    for (const placement of this.mapDef.props) {
      const entity = new WorldProp(this, placement, this.originX, this.originY);
      this.props.push(entity);
      const isInteractive = INTERACTIVE_PROP_KINDS.has(placement.kind);

      for (let dy = 0; dy < placement.footprintY; dy++) {
        for (let dx = 0; dx < placement.footprintX; dx++) {
          const key = this.tileKey(placement.gx + dx, placement.gy + dy);
          if (placement.solid !== false) {
            this.blockedTiles.add(key);
          }
          if (placement.label) {
            this.propLabelsByTile.set(
              key,
              isInteractive ? `${placement.label} · 클릭하여 열기` : placement.label
            );
          }
          if (isInteractive) {
            this.interactivePropsByTile.set(key, placement);
          }
        }
      }
    }

    for (const portal of this.mapDef.portals) {
      for (const tile of portal.tiles) {
        const key = this.tileKey(tile.gx, tile.gy);
        if (!this.propLabelsByTile.has(key)) {
          this.propLabelsByTile.set(key, portal.label);
        }
      }
    }
  }

  private buildPlayer(): void {
    this.player = new PlayerAvatar(
      this,
      this.mapDef.spawn.gx,
      this.mapDef.spawn.gy,
      this.originX,
      this.originY
    );
  }

  private buildCursorsAndFx(): void {
    this.hoverCursor = this.add
      .image(0, 0, WORLD_ATLAS_KEY, "ui_tile_cursor")
      .setOrigin(0.5, 0.5)
      .setScale(ATLAS_DISPLAY_SCALE)
      .setDepth(DEPTH_DECAL_BASE)
      .setAlpha(0.75)
      .setVisible(false);

    this.targetCursor = this.add
      .image(0, 0, WORLD_ATLAS_KEY, "ui_tile_cursor")
      .setOrigin(0.5, 0.5)
      .setScale(ATLAS_DISPLAY_SCALE)
      .setDepth(DEPTH_DECAL_BASE + 1)
      .setTint(0x6be0b8)
      .setVisible(false);

    // Strictly capped lightweight particle emitter sharing the exact same v2 atlas texture
    this.tapEmitter = this.add.particles(0, 0, WORLD_ATLAS_KEY, {
      frame: "fx_sparkle",
      speed: { min: 14, max: 38 },
      angle: { min: 220, max: 320 },
      scale: { start: 0.75 * ATLAS_DISPLAY_SCALE, end: 0 },
      alpha: { start: 0.9, end: 0 },
      lifespan: 360,
      maxAliveParticles: MAX_ACTIVE_PARTICLES,
      emitting: false,
    });
    this.tapEmitter.setDepth(DEPTH_DECAL_BASE + 2);
  }

  private setupCamera(): void {
    const cam = this.cameras.main;
    cam.setZoom(this.logicalZoom * this.getDpr());
    cam.startFollow(this.player.sprite, true, 0.14, 0.14);

    this.scale.on("resize", () => {
      this.cameras.main.setZoom(this.logicalZoom * this.getDpr());
      this.runViewportCulling();
    });
  }

  private setupInput(): void {
    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      this.wasd = {
        W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      };
    }

    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      this.isDragging = false;
      this.pointerDownPos = { x: pointer.x, y: pointer.y };
      const cam = this.cameras.main;
      this.cameraDragStart = { x: cam.scrollX, y: cam.scrollY };
    });

    this.input.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      const tile = screenToTile(
        worldPoint.x,
        worldPoint.y,
        this.originX,
        this.originY
      );

      if (
        tile.gx >= 0 &&
        tile.gy >= 0 &&
        tile.gx < this.mapDef.width &&
        tile.gy < this.mapDef.height
      ) {
        const snap = gridToScreen(tile.gx, tile.gy, this.originX, this.originY);
        this.hoverCursor.setPosition(snap.x, snap.y).setVisible(true);
        this.hoveredLabel =
          this.propLabelsByTile.get(this.tileKey(tile.gx, tile.gy)) ?? null;
      } else {
        this.hoverCursor.setVisible(false);
        this.hoveredLabel = null;
      }

      if (!pointer.isDown) return;

      const dx = pointer.x - this.pointerDownPos.x;
      const dy = pointer.y - this.pointerDownPos.y;
      if (
        !this.isDragging &&
        Math.hypot(dx, dy) > DRAG_THRESHOLD_PX * this.getDpr()
      ) {
        this.isDragging = true;
        this.setCameraFollow(false);
      }

      if (this.isDragging) {
        const cam = this.cameras.main;
        cam.scrollX = this.cameraDragStart.x - dx / cam.zoom;
        cam.scrollY = this.cameraDragStart.y - dy / cam.zoom;
      }
    });

    this.input.on("pointerup", (pointer: Phaser.Input.Pointer) => {
      if (this.isTransitioning) {
        this.isDragging = false;
        return;
      }

      if (this.isDragging) {
        this.isDragging = false;
        return;
      }

      const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      const goal = screenToTile(
        worldPoint.x,
        worldPoint.y,
        this.originX,
        this.originY
      );

      const interactiveProp = this.interactivePropsByTile.get(
        this.tileKey(goal.gx, goal.gy)
      );
      if (interactiveProp && this.bridge) {
        const dest = gridToScreen(goal.gx, goal.gy, this.originX, this.originY);
        this.tapEmitter.emitParticleAt(dest.x, dest.y - 8, 4);
        this.bridge.emitInteraction({
          mapId: this.mapDef.id,
          propId: interactiveProp.id,
          propKind: interactiveProp.kind,
          label: interactiveProp.label ?? interactiveProp.kind,
        });
        return;
      }

      const path = findGridPath(
        this.player.getTile(),
        goal,
        this.mapDef.width,
        this.mapDef.height,
        this.isWalkable
      );

      if (path.length > 0) {
        this.player.setPath(path);
        const dest = gridToScreen(goal.gx, goal.gy, this.originX, this.originY);
        this.targetCursor.setPosition(dest.x, dest.y).setVisible(true);
        // Cap burst at 4 particles (respects global MAX_ACTIVE_PARTICLES = 16)
        this.tapEmitter.emitParticleAt(dest.x, dest.y - 4, 4);
      }
    });

    this.input.on(
      "wheel",
      (
        _pointer: Phaser.Input.Pointer,
        _currentlyOver: Phaser.GameObjects.GameObject[],
        _deltaX: number,
        deltaY: number
      ) => {
        const step = deltaY > 0 ? -0.12 : 0.12;
        this.adjustZoom(step);
      }
    );
  }

  private transitionToMap(
    targetMapId: MapId,
    spawnOverride?: { gx: number; gy: number }
  ): void {
    if (this.isTransitioning) return;

    const nextMap = getWorldMap(targetMapId);
    const arrival = spawnOverride ?? nextMap.spawn;

    this.isTransitioning = true;
    this.player.clearPath();
    this.targetCursor.setVisible(false);
    this.hoverCursor.setVisible(false);
    this.hoveredLabel = null;
    this.emitTelemetry(16.67);

    const cam = this.cameras.main;
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.clearMapSprites();
      this.mapDef = nextMap;
      this.buildTilemap();
      this.buildProps();
      this.player.setTilePosition(arrival.gx, arrival.gy);

      // Snap camera onto player immediately so there is no jarring pan after fade-in
      cam.centerOn(this.player.sprite.x, this.player.sprite.y);
      this.setCameraFollow(true);
      this.runViewportCulling();

      // Anti-retrigger cooldown after arrival
      this.portalCooldownMs = PORTAL_COOLDOWN_MS;
      this.emitTelemetry(16.67);

      cam.once(Phaser.Cameras.Scene2D.Events.FADE_IN_COMPLETE, () => {
        this.isTransitioning = false;
        this.emitTelemetry(16.67);
      });
      cam.fadeIn(
        FADE_IN_MS,
        FADE_COLOR_RGB.r,
        FADE_COLOR_RGB.g,
        FADE_COLOR_RGB.b
      );
    });

    cam.fadeOut(
      FADE_OUT_MS,
      FADE_COLOR_RGB.r,
      FADE_COLOR_RGB.g,
      FADE_COLOR_RGB.b
    );
  }

  private setCameraFollow(enabled: boolean): void {
    this.cameraFollow = enabled;
    const cam = this.cameras.main;
    if (enabled) {
      cam.startFollow(this.player.sprite, true, 0.14, 0.14);
    } else {
      cam.stopFollow();
    }
  }

  private adjustZoom(delta: number): void {
    this.logicalZoom = Phaser.Math.Clamp(
      this.logicalZoom + delta,
      MIN_ZOOM,
      MAX_ZOOM
    );
    this.cameras.main.setZoom(this.logicalZoom * this.getDpr());
  }

  private handleCommand(cmd: WorldCommand): void {
    if (cmd.type === "zoom") {
      this.adjustZoom(cmd.delta);
    } else if (cmd.type === "resetCamera") {
      this.logicalZoom = DEFAULT_ZOOM;
      this.cameras.main.setZoom(this.logicalZoom * this.getDpr());
      this.setCameraFollow(true);
    } else if (cmd.type === "toggleFollow") {
      this.setCameraFollow(!this.cameraFollow);
    } else if (cmd.type === "travelToMap") {
      if (cmd.mapId !== this.mapDef.id) {
        this.transitionToMap(cmd.mapId);
      }
    }
  }

  private readKeyboardDir(): { dx: number; dy: number } {
    let dx = 0;
    let dy = 0;
    if (this.cursors?.left.isDown || this.wasd?.A.isDown) dx -= 1;
    if (this.cursors?.right.isDown || this.wasd?.D.isDown) dx += 1;
    if (this.cursors?.up.isDown || this.wasd?.W.isDown) dy -= 1;
    if (this.cursors?.down.isDown || this.wasd?.S.isDown) dy += 1;
    return { dx, dy };
  }

  private runViewportCulling(): void {
    const view = this.cameras.main.worldView;
    const padded = createPaddedViewport(view.x, view.y, view.width, view.height);

    let visTiles = 0;
    for (let i = 0; i < this.tiles.length; i++) {
      const tile = this.tiles[i];
      const visible = isWithinViewport(tile.bounds, padded);
      if (tile.sprite.visible !== visible) {
        tile.sprite.setVisible(visible);
      }
      if (visible) visTiles++;
    }

    let visProps = 0;
    for (let i = 0; i < this.props.length; i++) {
      const prop = this.props[i];
      const visible = isWithinViewport(prop.bounds, padded);
      prop.setVisible(visible);
      if (visible) visProps++;
    }

    this.visibleTiles = visTiles;
    this.visibleProps = visProps;
  }

  private emitTelemetry(deltaMs: number): void {
    if (!this.bridge) return;
    this.bridge.emitTelemetry({
      mapId: this.mapDef.id,
      mapName: this.mapDef.name,
      mapSubtitle: this.mapDef.subtitle,
      isTransitioning: this.isTransitioning,
      fps: Math.round(this.game.loop.actualFps),
      frameTimeMs: Number(deltaMs.toFixed(1)),
      visibleTiles: this.visibleTiles,
      totalTiles: this.tiles.length,
      visibleProps: this.visibleProps,
      totalProps: this.props.length,
      activeParticles: this.tapEmitter.getAliveParticleCount(),
      playerTile: this.player.getTile(),
      playerDepth: Math.round(this.player.getDepth()),
      zoom: Number(this.logicalZoom.toFixed(2)),
      cameraFollow: this.cameraFollow,
      hoveredLabel: this.hoveredLabel,
    });
  }

  update(_time: number, delta: number): void {
    if (this.portalCooldownMs > 0) {
      this.portalCooldownMs = Math.max(0, this.portalCooldownMs - delta);
    }

    if (!this.isTransitioning) {
      const dir = this.readKeyboardDir();
      this.player.update(delta, dir, this.isWalkable);

      if (
        this.targetCursor.visible &&
        Math.hypot(
          this.player.sprite.x - this.targetCursor.x,
          this.player.sprite.y - this.targetCursor.y
        ) < 4
      ) {
        this.targetCursor.setVisible(false);
      }

      if (canTriggerPortal(this.isTransitioning, this.portalCooldownMs)) {
        const currentTile = this.player.getTile();
        const portal = findPortalAtTile(
          this.mapDef,
          currentTile.gx,
          currentTile.gy
        );
        if (portal) {
          this.transitionToMap(portal.targetMapId, portal.targetSpawn);
        }
      }
    }

    this.runViewportCulling();

    this.telemetryTimerMs += delta;
    if (this.telemetryTimerMs >= TELEMETRY_EMIT_INTERVAL_MS) {
      this.telemetryTimerMs = 0;
      this.emitTelemetry(delta);
    }
  }
}
