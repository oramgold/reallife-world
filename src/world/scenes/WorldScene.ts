import * as Phaser from "phaser";
import {
  isTileIndexWalkable,
  WORLD2D_FRAMES,
} from "../assets/worldAtlas2d";
import type {
  ActivityModalTarget,
  FieldActionKind,
  WorldCommand,
  WorldEventBridge,
} from "../bridge/worldEvents";
import { getPhotoSpotForZone } from "../systems/photoSpots";
import {
  ensureCharacterRosterTextures,
  type CharacterId,
} from "../assets/characterSprites";
import {
  ATLAS_DISPLAY_SCALE,
  ATLAS_TILE_PX,
  BASE_ZOOM,
  LAYER_DECAL,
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
  createPaddedViewport,
  findOrthoPath,
  footprintToFootPos,
  isWithinViewport,
  tileToWorldCenter,
  worldToTile,
  type CullableBounds,
} from "../engine/orthoMath";
import {
  PlayerActor2D,
  VillageDog2D,
  VillageNpc2D,
  type VillageNpcConfig,
} from "../entities/Actor2D";
import type { RoomId } from "../maps/interiors";
import {
  HAEDEUN_VILLAGE_2D,
  OUTDOOR_ZONES,
  type MapObjectPlacement,
  type OutdoorMap2D,
  type OutdoorZoneId,
  type PortalPlacement,
} from "../maps/villageMap";
import {
  getAtmosphereVisuals,
  resolveRealtimeTimeOfDay,
  type TimeOfDay,
  type WeatherKind,
} from "../systems/atmosphere";
import {
  getFirstTenActiveSpec,
  type FirstTenState,
} from "../systems/firstTenMin";
import {
  LANTERN_COLORS,
  type LanternColorKey,
  type LanternStoryStep,
} from "../systems/lanternStory";
import { soundEngine } from "../systems/soundEngine";

interface RenderedProp2D {
  placement: MapObjectPlacement;
  sprite: Phaser.GameObjects.Image;
  shadow?: Phaser.GameObjects.Image;
  bounds: CullableBounds;
}

interface DoorTrigger {
  roomId: RoomId;
  tx: number;
  ty: number;
  returnTx: number;
  returnTy: number;
}

export interface WorldSceneInitData {
  zoneId?: OutdoorZoneId;
  spawn?: { tx: number; ty: number };
}

const DRAG_THRESHOLD_PX = 8;
const FADE_MS = 180;
const DOOR_COOLDOWN_MS = 700;

const ZONE_LIVING_CAST: Record<OutdoorZoneId, VillageNpcConfig[]> = {
  "haedeun-town-2d": [
    {
      key: "npc.doyun",
      name: "도윤",
      role: "목공방 장인",
      characterId: "doyun",
      tx: 10,
      ty: 6,
      facing: "char_down",
      patrolRadius: 3,
      chatterLines: [
        "오늘 나무결이 참 곱네~",
        "공방 대패 소리가 제일 좋아",
        "원목 식탁 하나 깎아볼까?",
      ],
    },
    {
      key: "npc.sora",
      name: "소라",
      role: "베이커리 & 카페 사장",
      characterId: "sora",
      tx: 17,
      ty: 6,
      facing: "char_down",
      patrolRadius: 3,
      chatterLines: [
        "방금 구운 빵 냄새 좋다~ 🥐",
        "따뜻한 라떼 한 잔 어때요?",
        "비 오는 날엔 버섯 수프지!",
      ],
    },
    {
      key: "npc.minjae",
      name: "민재",
      role: "버거 골목 셰프",
      characterId: "minjae",
      tx: 10,
      ty: 12,
      facing: "char_up",
      patrolRadius: 3,
      chatterLines: [
        "지글지글~ 패티 굽는 중! 🍔",
        "공동 식탁에서 같이 먹어야 꿀맛!",
        "오늘 낚시터 생선이 싱싱하대",
      ],
    },
    {
      key: "npc.haneul",
      name: "하늘",
      role: "광장 & 해변 안내인",
      characterId: "haneul",
      tx: 17,
      ty: 12,
      facing: "char_up",
      patrolRadius: 3,
      chatterLines: [
        "해변 바람이 참 시원해~ 🌊",
        "주말 마켓 축제 기대된다!",
        "Space로 깡총 뛰어보세요!",
      ],
    },
    {
      key: "npc.sora",
      name: "지수",
      role: "접속 중인 이웃",
      characterId: "jisu",
      isOnlineVisitor: true,
      tx: 13,
      ty: 11,
      facing: "char_right",
      patrolRadius: 4,
      chatterLines: [
        "광장 모닥불 마시멜로 굽고 왔어! 🔥",
        "오늘 우체통 편지 너무 따뜻하다 💌",
        "풍경첩 다섯 군데 다 찍어볼래요!",
      ],
    },
    {
      key: "npc.haneul",
      name: "민서",
      role: "접속 중인 이웃",
      characterId: "minseo",
      isOnlineVisitor: true,
      tx: 15,
      ty: 8,
      facing: "char_left",
      patrolRadius: 4,
      chatterLines: [
        "안녕하세요! 오늘 광장 분위기 좋다 ✨",
        "강변 시장 들렀다가 솔숲 가는 길이에요~",
        "캐릭터 새로 바꿨는데 어때요? 🌻",
      ],
    },
  ],
  "riverside-market-2d": [
    {
      key: "npc.sora",
      name: "소라",
      role: "강변 시장 장보기",
      characterId: "sora",
      tx: 10,
      ty: 10,
      facing: "char_down",
      patrolRadius: 3,
      chatterLines: [
        "제철 허브가 아주 싱싱해요! 🌿",
        "강변 바람 맞으며 장보니까 기분 좋다~",
      ],
    },
    {
      key: "npc.haneul",
      name: "유나",
      role: "접속 중인 이웃",
      characterId: "yuna",
      isOnlineVisitor: true,
      tx: 14,
      ty: 9,
      facing: "char_left",
      patrolRadius: 4,
      chatterLines: [
        "강변 등불 노점 사진 찍었어요! 📸",
        "플리마켓 구경 중이에요~ 🌙",
      ],
    },
  ],
  "pine-forest-2d": [
    {
      key: "npc.sora",
      name: "연우",
      role: "솔숲 자연 도감지기",
      characterId: "yeonwoo",
      tx: 10,
      ty: 10,
      facing: "char_down",
      patrolRadius: 3,
      chatterLines: [
        "솔숲 이끼 향기가 참 편안하죠? 🌲",
        "오늘은 황금 버섯이 잘 자랐어요 🍄",
      ],
    },
    {
      key: "npc.doyun",
      name: "태호",
      role: "접속 중인 이웃",
      characterId: "taeho",
      isOnlineVisitor: true,
      tx: 14,
      ty: 11,
      facing: "char_right",
      patrolRadius: 4,
      chatterLines: [
        "솔숲 산책하고 낚시터 갈 거예요! 🎣",
        "조용하고 힐링된다~",
      ],
    },
  ],
  "coastal-walk-2d": [
    {
      key: "npc.haneul",
      name: "하늘",
      role: "해변 산책로 안내인",
      characterId: "haneul",
      tx: 12,
      ty: 10,
      facing: "char_down",
      patrolRadius: 3,
      chatterLines: [
        "파도 소리 들으며 천천히 걸어보세요 🌊",
        "조개껍데기가 햇살에 반짝여요 🐚",
      ],
    },
    {
      key: "npc.sora",
      name: "민서",
      role: "접속 중인 이웃",
      characterId: "minseo",
      isOnlineVisitor: true,
      tx: 16,
      ty: 9,
      facing: "char_left",
      patrolRadius: 4,
      chatterLines: [
        "바닷바람이 너무 시원해요! 🌻",
        "여기서 찍은 사진이 제일 예쁘다 📸",
      ],
    },
  ],
  "moonlight-hill-2d": [
    {
      key: "npc.doyun",
      name: "촌장 해든",
      role: "해든 마을 촌장",
      characterId: "haedeun",
      tx: 11,
      ty: 9,
      facing: "char_down",
      patrolRadius: 3,
      chatterLines: [
        "달빛 언덕에서 보는 마을이 참 평화롭죠 🏡",
        "이웃들이 많아지니 마을에 생기가 돕니다!",
      ],
    },
    {
      key: "npc.haneul",
      name: "유나",
      role: "접속 중인 이웃",
      characterId: "yuna",
      isOnlineVisitor: true,
      tx: 14,
      ty: 10,
      facing: "char_right",
      patrolRadius: 4,
      chatterLines: [
        "밤하늘 별빛 구경하러 왔어요 ✨🌙",
        "달빛 언덕 바람이 포근하네~",
      ],
    },
  ],
  "sakura-onsen-2d": [
    {
      key: "npc.sora",
      name: "하나",
      role: "벚꽃 온천 여관 주인",
      characterId: "jisu",
      tx: 16,
      ty: 11,
      facing: "char_left",
      patrolRadius: 3,
      chatterLines: [
        "어머, 해든 마을에서 놀러 오셨네요! ♨️",
        "따뜻한 벚꽃 온천에 발 담그고 쉬어가세요 🌸",
        "유자차랑 온천 달걀도 준비돼 있어요!",
      ],
    },
    {
      key: "npc.haneul",
      name: "유나",
      role: "접속 중인 이웃",
      characterId: "yuna",
      isOnlineVisitor: true,
      tx: 8,
      ty: 8,
      facing: "char_right",
      patrolRadius: 3,
      chatterLines: [
        "옆 동네 온천 김이 모락모락~ 힐링된다 ♨️",
        "벚꽃 잎 날리는 풍경 너무 예뻐요! 🌸",
      ],
    },
    {
      key: "npc.doyun",
      name: "태호",
      role: "접속 중인 이웃",
      characterId: "taeho",
      isOnlineVisitor: true,
      tx: 15,
      ty: 5,
      facing: "char_down",
      patrolRadius: 3,
      chatterLines: [
        "달빛 언덕 넘어서 옆 동네까지 걸어왔어!",
        "낚시하고 온천 들르니까 피로가 싹 풀리네 ♨️",
      ],
    },
  ],
  "starlight-station-2d": [
    {
      key: "npc.doyun",
      name: "역장 민수",
      role: "별빛 기차역 역장",
      characterId: "haedeun",
      tx: 12,
      ty: 6,
      facing: "char_down",
      patrolRadius: 3,
      chatterLines: [
        "해든-별빛 꼬마열차 출발 준비 완료! 🚂",
        "오늘의 별빛 포춘쿠키 뽑고 가세요 🔮",
        "야시장 호떡 냄새가 플랫폼까지 나네요!",
      ],
    },
    {
      key: "npc.sora",
      name: "지수",
      role: "접속 중인 이웃",
      characterId: "jisu",
      isOnlineVisitor: true,
      tx: 8,
      ty: 9,
      facing: "char_right",
      patrolRadius: 4,
      chatterLines: [
        "별빛 기차역 야시장 너무 낭만적이다~ 🚂✨",
        "포춘쿠키에서 행운 문구 나왔어요! 🔮",
      ],
    },
    {
      key: "npc.haneul",
      name: "민서",
      role: "접속 중인 이웃",
      characterId: "minseo",
      isOnlineVisitor: true,
      tx: 16,
      ty: 9,
      facing: "char_left",
      patrolRadius: 4,
      chatterLines: [
        "꼬마열차 앞에서 사진 찍고 가야지 📸",
        "어묵 꼬치 먹고 해든 광장 갈래요! 🍢",
      ],
    },
  ],
};

interface FireflyDot {
  dot: Phaser.GameObjects.Arc;
  baseX: number;
  baseY: number;
  phase: number;
  speed: number;
  radius: number;
}

interface NearbyInteractable {
  label: string;
  x: number;
  y: number;
  trigger: () => void;
}

interface ActiveFieldAction {
  actionKind: FieldActionKind;
  label: string;
  elapsedMs: number;
  durationMs: number;
  pulseAccumMs: number;
  biteShown: boolean;
}

interface PendingWalkAction {
  tx: number;
  ty: number;
  onArrive:
    | { mode: "fieldAction"; actionKind: FieldActionKind; durationMs: number; label: string }
    | { mode: "modal"; activity: ActivityModalTarget };
}

export class WorldScene extends Phaser.Scene {
  private mapDef: OutdoorMap2D = HAEDEUN_VILLAGE_2D;
  private spawnOverride?: { tx: number; ty: number };

  private props: RenderedProp2D[] = [];
  private blockedTiles = new Set<string>();
  private walkableOverrideTiles = new Set<string>();
  private labelsByTile = new Map<string, string>();
  private interactiveByTile = new Map<string, MapObjectPlacement>();
  private doorTriggers = new Map<string, DoorTrigger>();
  private portalTriggers = new Map<string, PortalPlacement>();

  private player!: PlayerActor2D;
  private dog!: VillageDog2D;
  private npcs: VillageNpc2D[] = [];
  private hoverCursor!: Phaser.GameObjects.Image;
  private targetCursor!: Phaser.GameObjects.Image;
  private sparkleEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private weatherEmitter?: Phaser.GameObjects.Particles.ParticleEmitter;
  private atmosphereOverlay?: Phaser.GameObjects.Rectangle;
  private lampGlows: Phaser.GameObjects.Arc[] = [];
  private fireflies: FireflyDot[] = [];
  private interactPrompt?: Phaser.GameObjects.Text;
  private nearbyInteract: NearbyInteractable | null = null;
  private actionGraphics?: Phaser.GameObjects.Graphics;
  private actionProgressText?: Phaser.GameObjects.Text;
  private activeFieldAction: ActiveFieldAction | null = null;
  private pendingWalk: PendingWalkAction | null = null;
  private farmCropLabels: Phaser.GameObjects.Text[] = [];
  private farmStatusLabel?: Phaser.GameObjects.Text;
  private storyBeacon?: {
    x: number;
    y: number;
    label: string;
    glow: Phaser.GameObjects.Arc;
    icon: Phaser.GameObjects.Text;
  };
  private plazaFestivalLanterns: Array<{
    glow: Phaser.GameObjects.Arc;
    icon: Phaser.GameObjects.Text;
  }> = [];
  private firstTenBeacons: Array<{
    x: number;
    y: number;
    target: "choose_feast" | "choose_lantern" | "advance";
    glow: Phaser.GameObjects.Arc;
    icon: Phaser.GameObjects.Text;
  }> = [];
  private firstTenProps: Phaser.GameObjects.GameObject[] = [];
  private postboxProps: Phaser.GameObjects.GameObject[] = [];
  private postboxHitPoint: { x: number; y: number } | null = null;
  private cozyExtrasProps: Phaser.GameObjects.GameObject[] = [];
  private photoSpotHit: { x: number; y: number; spotId: string } | null = null;
  private campfireHit: { x: number; y: number } | null = null;
  private beachBottleProps: Phaser.GameObjects.GameObject[] = [];
  private beachBottleHit: { x: number; y: number } | null = null;
  private currentTimeOfDay: TimeOfDay = resolveRealtimeTimeOfDay();
  private currentWeather: WeatherKind = "clear";
  private weatherEmitAccumMs = 0;

  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd?: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };
  private spaceKey?: Phaser.Input.Keyboard.Key;
  private eKey?: Phaser.Input.Keyboard.Key;
  private inputBlocked = false;

  private bridge?: WorldEventBridge;
  private unsubscribeCommand?: () => void;

  private logicalZoom = BASE_ZOOM;
  private cameraFollow = true;
  private isDragging = false;
  private pointerDownPos = { x: 0, y: 0 };
  private cameraDragStart = { x: 0, y: 0 };
  private hoveredLabel: string | null = null;

  private isTransitioning = false;
  private doorCooldownMs = 0;
  private visibleProps = 0;
  private telemetryTimerMs = 0;

  constructor() {
    super({ key: "WorldScene" });
  }

  init(data?: WorldSceneInitData): void {
    const zoneId: OutdoorZoneId = data?.zoneId ?? "haedeun-town-2d";
    this.mapDef = OUTDOOR_ZONES[zoneId] ?? HAEDEUN_VILLAGE_2D;
    this.spawnOverride = data?.spawn;
    this.isTransitioning = false;
    this.doorCooldownMs = DOOR_COOLDOWN_MS;
    this.hoveredLabel = null;
  }

  private getDpr(): number {
    return (this.registry.get("dpr") as number | undefined) ?? 1;
  }

  private isPetAdopted(): boolean {
    return Boolean(this.registry.get("petAdopted"));
  }

  private tileKey(tx: number, ty: number): string {
    return `${tx},${ty}`;
  }

  private isWalkable = (tx: number, ty: number): boolean => {
    if (tx < 0 || ty < 0 || tx >= this.mapDef.width || ty >= this.mapDef.height) {
      return false;
    }
    const key = this.tileKey(tx, ty);
    if (this.blockedTiles.has(key)) return false;
    if (this.walkableOverrideTiles.has(key)) return true;
    return isTileIndexWalkable(this.mapDef.ground[ty][tx]);
  };

  create(): void {
    this.bridge = this.registry.get("bridge") as WorldEventBridge | undefined;

    this.buildGroundTilemap();
    this.buildObjects();
    this.buildActors();
    this.buildCursorsAndFx();
    this.setupCamera();
    this.setupInput();

    if (this.bridge) {
      this.unsubscribeCommand = this.bridge.onCommand((cmd) => {
        if (!this.scene.isActive("WorldScene")) return;
        this.handleCommand(cmd);
      });
    }

    // Handle returning from InteriorScene via scene.wake("WorldScene", { returnTo })
    this.events.on(
      Phaser.Scenes.Events.WAKE,
      (
        _sys: Phaser.Scenes.Systems,
        data?: { returnTo?: { tx: number; ty: number } }
      ) => {
        this.isTransitioning = false;
        this.doorCooldownMs = DOOR_COOLDOWN_MS;
        if (data?.returnTo) {
          this.player.setTile(data.returnTo.tx, data.returnTo.ty, "char_down");
        }
        this.dog.setFollowMode(this.isPetAdopted());
        const cam = this.cameras.main;
        cam.setZoom(this.logicalZoom * this.getDpr());
        cam.centerOn(this.player.sprite.x, this.player.sprite.y);
        cam.fadeIn(FADE_MS, 243, 234, 216);
        this.runViewportCulling();
        this.emitTelemetry(16.67);
      }
    );

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubscribeCommand?.();
      this.scale.off("resize", this.handleScaleResize);
    });

    this.cameras.main.fadeIn(FADE_MS, 243, 234, 216);
    this.runViewportCulling();
    this.emitTelemetry(16.67);
  }

  private buildGroundTilemap(): void {
    const tilemap = this.make.tilemap({
      data: this.mapDef.ground,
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
  }

  private buildObjects(): void {
    this.props = [];
    this.blockedTiles.clear();
    this.walkableOverrideTiles.clear();
    this.labelsByTile.clear();
    this.interactiveByTile.clear();
    this.doorTriggers.clear();
    this.portalTriggers.clear();

    for (const portal of this.mapDef.portals) {
      const pKey = this.tileKey(portal.tx, portal.ty);
      this.portalTriggers.set(pKey, portal);
      this.labelsByTile.set(pKey, portal.label);
    }

    for (const placement of this.mapDef.objects) {
      const anchor = WORLD2D_FRAMES[placement.frameKey];
      if (!anchor) continue;

      const fpW = anchor.footprint?.w ?? 1;
      const fpH = anchor.footprint?.h ?? 1;
      const foot = footprintToFootPos(placement.tx, placement.ty, fpW, fpH);
      const depth = computeOrthoDepth(anchor.layer, foot.y);

      let shadow: Phaser.GameObjects.Image | undefined;
      if (anchor.layer === "object") {
        const shadowScaleX = (fpW * TILE_SIZE * 0.9) / (WORLD2D_FRAMES.fx_soft_shadow.logicalW * 3);
        const shadowScaleY = ATLAS_DISPLAY_SCALE * (fpW >= 4 ? 1.15 : 0.65);
        shadow = this.add
          .image(foot.x, foot.y - 2, WORLD_ATLAS_KEY, "fx_soft_shadow")
          .setOrigin(0.5, 0.5)
          .setScale(shadowScaleX, shadowScaleY)
          .setAlpha(fpW >= 4 ? 0.32 : 0.28)
          .setDepth(depth - 0.5);
      }

      const sprite = this.add
        .image(foot.x, foot.y, WORLD_ATLAS_KEY, placement.frameKey)
        .setOrigin(anchor.originX, anchor.originY)
        .setScale(ATLAS_DISPLAY_SCALE)
        .setDepth(depth);

      const bounds: CullableBounds = {
        x: foot.x + (0.5 - anchor.originX) * anchor.logicalW,
        y: foot.y + (0.5 - anchor.originY) * anchor.logicalH,
        halfWidth: anchor.logicalW * 0.5,
        halfHeight: anchor.logicalH * 0.5,
      };

      this.props.push({ placement, sprite, shadow, bounds });

      // Mark footprint tiles for collision, walkability override (pier), and click interaction
      for (let dy = 0; dy < fpH; dy++) {
        for (let dx = 0; dx < fpW; dx++) {
          const tx = placement.tx + dx;
          const ty = placement.ty + dy;
          const key = this.tileKey(tx, ty);

          if (anchor.collides) {
            this.blockedTiles.add(key);
          } else if (placement.frameKey === "prop_fishing_pier") {
            // Fishing pier extends over river water and is walkable
            this.walkableOverrideTiles.add(key);
          }

          if (placement.label) {
            this.labelsByTile.set(key, placement.label);
          }
          if (placement.activity || placement.interior) {
            this.interactiveByTile.set(key, placement);
          }
        }
      }

      // Register building door entrance tile right below doorTile (tx + doorTile.x, ty + fpH)
      if (placement.interior && anchor.doorTile) {
        const doorTx = placement.tx + anchor.doorTile.x;
        const doorTy = placement.ty + fpH;
        const doorKey = this.tileKey(doorTx, doorTy);
        this.doorTriggers.set(doorKey, {
          roomId: placement.interior,
          tx: doorTx,
          ty: doorTy,
          returnTx: doorTx,
          returnTy: doorTy + 1,
        });
        this.labelsByTile.set(
          doorKey,
          placement.label ?? `${placement.interior} 입장`
        );
      }
    }
  }

  private buildActors(): void {
    ensureCharacterRosterTextures(this);
    const spawn = this.spawnOverride ?? this.mapDef.spawn;
    this.player = new PlayerActor2D(this, spawn.tx, spawn.ty, "char_down");
    const savedCharId =
      (this.registry.get("playerCharacterId") as CharacterId | undefined) ??
      "sora";
    this.player.setCharacterId(savedCharId);
    const savedAppearance = this.registry.get("appearance") as
      | { tintHex: string | null; hatEmoji: string | null; titleBadge: string | null }
      | undefined;
    if (savedAppearance) {
      this.player.setAppearance(savedAppearance);
    }
    const adopted = this.isPetAdopted();
    const petSpecies =
      (this.registry.get("petSpecies") as "dog" | "cat" | undefined) ?? "dog";
    const dogTx = adopted ? Math.max(1, spawn.tx - 1) : this.mapDef.dogSpawn.tx;
    const dogTy = adopted ? spawn.ty : this.mapDef.dogSpawn.ty;
    this.dog = new VillageDog2D(this, dogTx, dogTy, adopted, petSpecies);

    this.npcs = [];
    const cast = ZONE_LIVING_CAST[this.mapDef.id] ?? [];
    for (const cfg of cast) {
      this.npcs.push(new VillageNpc2D(this, cfg));
    }
  }

  private buildCursorsAndFx(): void {
    this.hoverCursor = this.add
      .image(0, 0, WORLD_ATLAS_KEY, "ui_tile_cursor")
      .setOrigin(0.5, 0.5)
      .setScale(ATLAS_DISPLAY_SCALE)
      .setDepth(LAYER_DECAL)
      .setAlpha(0.75)
      .setVisible(false);

    this.targetCursor = this.add
      .image(0, 0, WORLD_ATLAS_KEY, "ui_tile_cursor")
      .setOrigin(0.5, 0.5)
      .setScale(ATLAS_DISPLAY_SCALE)
      .setDepth(LAYER_DECAL + 0.1)
      .setTint(0x6be0b8)
      .setVisible(false);

    this.sparkleEmitter = this.add.particles(0, 0, WORLD_ATLAS_KEY, {
      frame: "fx_sparkle",
      speed: { min: 14, max: 40 },
      angle: { min: 220, max: 320 },
      scale: { start: 0.7 * ATLAS_DISPLAY_SCALE, end: 0 },
      alpha: { start: 0.9, end: 0 },
      lifespan: 360,
      maxAliveParticles: MAX_ACTIVE_PARTICLES,
      emitting: false,
    });
    this.sparkleEmitter.setDepth(99999);

    // Lightweight Day/Night & Weather ambience (0 extra atlas swaps, capped particles)
    this.weatherEmitter = this.add.particles(0, 0, WORLD_ATLAS_KEY, {
      frame: "fx_sparkle",
      speedX: { min: -24, max: -10 },
      speedY: { min: 65, max: 115 },
      scale: { start: 0.35 * ATLAS_DISPLAY_SCALE, end: 0.15 * ATLAS_DISPLAY_SCALE },
      alpha: { start: 0.7, end: 0 },
      lifespan: 750,
      maxAliveParticles: 10,
      emitting: false,
    });
    this.weatherEmitter.setDepth(91000);

    // Warm plaza lanterns / building window glow circles (visible at sunset & night)
    this.lampGlows = [];
    const lampTiles =
      this.mapDef.id === "haedeun-town-2d"
        ? [
            { tx: 9, ty: 6 },
            { tx: 18, ty: 6 },
            { tx: 9, ty: 12 },
            { tx: 18, ty: 12 },
            { tx: 13, ty: 9 },
          ]
        : [{ tx: this.mapDef.spawn.tx, ty: this.mapDef.spawn.ty }];
    for (const lt of lampTiles) {
      const c = tileToWorldCenter(lt.tx, lt.ty);
      const halo = this.add
        .circle(c.x, c.y - 10, 58, 0xffd27d, 0)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(89500);
      this.lampGlows.push(halo);
    }

    const cam = this.cameras.main;
    this.atmosphereOverlay = this.add
      .rectangle(cam.width / 2, cam.height / 2, cam.width * 2, cam.height * 2, 0xffffff, 0)
      .setScrollFactor(0)
      .setDepth(90000);

    // Cozy nighttime fireflies (8 warm glowing dots, BlendModes.ADD, 0 texture swaps)
    this.fireflies = [];
    const worldW = this.mapDef.width * TILE_SIZE;
    const worldH = this.mapDef.height * TILE_SIZE;
    for (let i = 0; i < 8; i++) {
      const bx = 96 + Math.random() * Math.max(120, worldW - 192);
      const by = 96 + Math.random() * Math.max(120, worldH - 192);
      const dot = this.add
        .circle(bx, by, 3, 0xffe882, 0)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(90500);
      this.fireflies.push({
        dot,
        baseX: bx,
        baseY: by,
        phase: Math.random() * Math.PI * 2,
        speed: 1.2 + Math.random() * 1.1,
        radius: 16 + Math.random() * 20,
      });
    }

    // Floating [E] proximity interaction prompt
    this.interactPrompt = this.add
      .text(0, 0, "", {
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: "11px",
        fontStyle: "bold",
        color: "#fffaf0",
        backgroundColor: "#3f2818e8",
        padding: { x: 8, y: 4 },
      })
      .setOrigin(0.5, 1)
      .setResolution(2)
      .setDepth(92000)
      .setVisible(false);

    // Live field action graphics (fishing rod, bobber, progress bar)
    this.actionGraphics = this.add.graphics().setDepth(91500);
    this.actionProgressText = this.add
      .text(0, 0, "", {
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: "11px",
        fontStyle: "bold",
        color: "#fffaf0",
        backgroundColor: "#3f2818eb",
        padding: { x: 7, y: 3 },
      })
      .setOrigin(0.5, 1)
      .setResolution(2)
      .setDepth(92500)
      .setVisible(false);

    this.buildLandmarkSigns();
    this.buildFarmPlotVisuals();
    this.buildStoryVisuals();

    // Resume cross-zone auto-walk if queued before zone switch
    const queuedWalk = this.registry.get("pendingCrossZoneWalk") as
      | (PendingWalkAction & { zoneId: OutdoorZoneId })
      | undefined;
    if (queuedWalk && queuedWalk.zoneId === this.mapDef.id) {
      this.registry.remove("pendingCrossZoneWalk");
      this.time.delayedCall(120, () => {
        this.beginWalkToAndAct(queuedWalk);
      });
    }

    const savedAtmo = this.registry.get("atmosphere") as
      | { timeOfDay: TimeOfDay; weather: WeatherKind }
      | undefined;
    if (savedAtmo) {
      this.currentTimeOfDay = savedAtmo.timeOfDay;
      this.currentWeather = savedAtmo.weather;
    }
    this.applyAtmosphereVisuals();
  }

  private buildLandmarkSigns(): void {
    const signs: Array<{ tx: number; ty: number; text: string }> =
      this.mapDef.id === "haedeun-town-2d"
        ? [
            { tx: 5, ty: 7, text: "🥕 해든 텃밭" },
            { tx: 20, ty: 17, text: "🎣 강변 낚시터" },
            { tx: 20, ty: 4, text: "🔨 해든 공방" },
            { tx: 14, ty: 7, text: "📋 의뢰 게시판" },
            { tx: 13, ty: 12, text: "🏪 주말 마켓" },
            { tx: 13, ty: 2, text: "🏕️ 달빛 언덕 ↑" },
            { tx: 2, ty: 9, text: "← 🏮 강변 시장" },
            { tx: 25, ty: 9, text: "🌲 솔숲 →" },
            { tx: 13, ty: 17, text: "🐚 해변 ↓" },
          ]
        : this.mapDef.id === "pine-forest-2d"
          ? [
              { tx: 11, ty: 7, text: "🍄 솔숲 채집터" },
              { tx: 2, ty: 9, text: "← 🏘️ 마을 광장" },
            ]
          : this.mapDef.id === "coastal-walk-2d"
            ? [
                { tx: 11, ty: 10, text: "🐚 조개 해변" },
                { tx: 11, ty: 2, text: "↑ 🏘️ 마을 광장" },
              ]
            : this.mapDef.id === "moonlight-hill-2d"
              ? [
                  { tx: 11, ty: 5, text: "🌍 현실 미션 게시판" },
                  { tx: 11, ty: 9, text: "🔥 달빛 캠프파이어" },
                  { tx: 11, ty: 16, text: "↓ 🏘️ 마을 광장" },
                ]
              : [
                  { tx: 11, ty: 5, text: "🌍 O2O 미션 팝업 부스" },
                  { tx: 12, ty: 13, text: "🎣 강변 낚시 부두" },
                  { tx: 24, ty: 8, text: "🏘️ 마을 광장 →" },
                ];

    for (const s of signs) {
      const c = tileToWorldCenter(s.tx, s.ty);
      this.add
        .text(c.x, c.y - 26, s.text, {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "10px",
          fontStyle: "bold",
          color: "#4a3220",
          backgroundColor: "#fff8e8d9",
          padding: { x: 5, y: 2 },
        })
        .setOrigin(0.5, 1)
        .setResolution(2)
        .setDepth(85000);
    }
  }

  private buildFarmPlotVisuals(): void {
    this.farmCropLabels = [];
    this.farmStatusLabel = undefined;
    if (this.mapDef.id !== "haedeun-town-2d") return;

    const spots = [
      { tx: 4, ty: 7 },
      { tx: 5, ty: 8 },
      { tx: 6, ty: 7 },
    ];
    for (const spot of spots) {
      const c = tileToWorldCenter(spot.tx, spot.ty);
      const t = this.add
        .text(c.x, c.y, "", { fontSize: "16px" })
        .setOrigin(0.5, 0.5)
        .setResolution(2)
        .setDepth(c.y + 5)
        .setVisible(false);
      this.farmCropLabels.push(t);
    }

    const center = tileToWorldCenter(5, 8);
    this.farmStatusLabel = this.add
      .text(center.x, center.y + 20, "", {
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: "10px",
        fontStyle: "bold",
        color: "#1e5631",
        backgroundColor: "#e9f9eeeb",
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5, 0)
      .setResolution(2)
      .setDepth(86000)
      .setVisible(false);

    const savedFarm = this.registry.get("farmPlotState") as
      | { status: "empty" | "growing" | "ready"; remainingSec?: number }
      | undefined;
    if (savedFarm) {
      this.applyFarmPlotVisuals(savedFarm.status, savedFarm.remainingSec);
    }
  }

  private applyFarmPlotVisuals(
    status: "empty" | "growing" | "ready",
    remainingSec?: number
  ): void {
    if (this.farmCropLabels.length === 0) return;
    if (status === "empty") {
      for (const lbl of this.farmCropLabels) lbl.setVisible(false);
      this.farmStatusLabel?.setVisible(false);
    } else if (status === "growing") {
      for (const lbl of this.farmCropLabels) {
        lbl.setText("🌱").setVisible(true);
      }
      this.farmStatusLabel
        ?.setText(`🌱 당근 자라는 중 (${remainingSec ?? 0}초)`)
        .setVisible(true);
    } else {
      for (const lbl of this.farmCropLabels) {
        lbl.setText("🥕").setVisible(true);
      }
      this.farmStatusLabel
        ?.setText("🥕 수확 가능! (클릭/E)")
        .setVisible(true);
    }
  }

  private buildStoryVisuals(): void {
    if (this.storyBeacon) {
      this.storyBeacon.glow.destroy();
      this.storyBeacon.icon.destroy();
      this.storyBeacon = undefined;
    }
    for (const fl of this.plazaFestivalLanterns) {
      fl.glow.destroy();
      fl.icon.destroy();
    }
    this.plazaFestivalLanterns = [];

    const saved = this.registry.get("lanternStory") as
      | { step: LanternStoryStep; lanternColor: LanternColorKey | null }
      | undefined;
    const step: LanternStoryStep = saved?.step ?? "not_started";
    const colorKey: LanternColorKey | null = saved?.lanternColor ?? null;

    // 1. Riverside Market: Mysterious Bottle Letter
    if (this.mapDef.id === "riverside-market-2d" && step === "not_started") {
      const c = tileToWorldCenter(14, 9);
      const glow = this.add
        .circle(c.x, c.y - 6, 30, 0xffd27d, 0.36)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(c.y + 4);
      const icon = this.add
        .text(c.x, c.y - 10, "💌 수수께끼 편지", {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "11px",
          fontStyle: "bold",
          color: "#4a3220",
          backgroundColor: "#fff4d6f2",
          padding: { x: 6, y: 3 },
        })
        .setOrigin(0.5, 0.5)
        .setResolution(2)
        .setDepth(c.y + 8);
      this.storyBeacon = { x: c.x, y: c.y, label: "수수께끼 편지 읽기", glow, icon };
    }

    // 2. Pine Forest: Lantern Keeper Yeonwoo clue beacon
    if (this.mapDef.id === "pine-forest-2d" && step === "found_letter") {
      const c = tileToWorldCenter(12, 8);
      const glow = this.add
        .circle(c.x, c.y - 10, 34, 0x8ef0b8, 0.34)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(c.y + 4);
      const icon = this.add
        .text(c.x, c.y - 12, "🧙 연우 (등불지기)", {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "11px",
          fontStyle: "bold",
          color: "#1e5631",
          backgroundColor: "#e9f9eef2",
          padding: { x: 6, y: 3 },
        })
        .setOrigin(0.5, 0.5)
        .setResolution(2)
        .setDepth(c.y + 8);
      this.storyBeacon = { x: c.x, y: c.y, label: "등불지기 연우와 대화", glow, icon };
    }

    // 3. Moonlight Hill: Lost Haedeun Lantern by the pond
    if (this.mapDef.id === "moonlight-hill-2d" && step === "met_yeonwoo") {
      const c = tileToWorldCenter(15, 6);
      const glow = this.add
        .circle(c.x, c.y - 8, 36, 0xffb84d, 0.42)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(c.y + 4);
      const icon = this.add
        .text(c.x, c.y - 12, "🏮 잃어버린 등불", {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "11px",
          fontStyle: "bold",
          color: "#4a3220",
          backgroundColor: "#ffeec2f5",
          padding: { x: 6, y: 3 },
        })
        .setOrigin(0.5, 0.5)
        .setResolution(2)
        .setDepth(c.y + 8);
      this.storyBeacon = { x: c.x, y: c.y, label: "해든 등불 점화하기", glow, icon };
    }

    // 4. Haedeun Town Plaza: Permanent Lit Festival Lanterns in player's chosen wish color!
    if (
      this.mapDef.id === "haedeun-town-2d" &&
      step === "lit_lantern" &&
      colorKey
    ) {
      const spec = LANTERN_COLORS[colorKey];
      const spots = [
        { tx: 9, ty: 6 },
        { tx: 18, ty: 6 },
        { tx: 9, ty: 12 },
        { tx: 18, ty: 12 },
        { tx: 13, ty: 9 },
      ];
      for (const s of spots) {
        const c = tileToWorldCenter(s.tx, s.ty);
        const glow = this.add
          .circle(c.x, c.y - 16, 48, spec.phaserColor, 0.34)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(89600);
        const icon = this.add
          .text(c.x, c.y - 26, `🏮${spec.emoji}`, {
            fontSize: "13px",
          })
          .setOrigin(0.5, 0.5)
          .setResolution(2)
          .setDepth(89700);
        this.plazaFestivalLanterns.push({ glow, icon });
      }
    }

    this.buildFirstTenVisuals();
    this.buildPostboxVisuals();
    this.buildCozyExtrasVisuals();
  }

  private buildFirstTenVisuals(): void {
    for (const b of this.firstTenBeacons) {
      b.glow.destroy();
      b.icon.destroy();
    }
    this.firstTenBeacons = [];
    for (const obj of this.firstTenProps) {
      obj.destroy();
    }
    this.firstTenProps = [];

    const saved = this.registry.get("firstTen") as
      | { state: FirstTenState; todayKst: string }
      | undefined;
    if (!saved) return;
    const { state, todayKst } = saved;

    // 1. Intro: two diegetic villager speech bubbles right at Plaza entrance (no modal needed)
    if (this.mapDef.id === "haedeun-town-2d" && state.step === "intro") {
      const choices: Array<{
        tx: number;
        ty: number;
        target: "choose_feast" | "choose_lantern";
        label: string;
        glowColor: number;
        bg: string;
        fg: string;
      }> = [
        {
          tx: 11,
          ty: 10,
          target: "choose_feast",
          label: "💬 소라: 첫 잔치상 도와줄래?",
          glowColor: 0xffb366,
          bg: "#fff3e0f2",
          fg: "#6b3410",
        },
        {
          tx: 16,
          ty: 10,
          target: "choose_lantern",
          label: "💬 도윤: 첫 등불길 같이 켤까?",
          glowColor: 0xffe066,
          bg: "#fef9dcf2",
          fg: "#4a3210",
        },
      ];
      for (const ch of choices) {
        const c = tileToWorldCenter(ch.tx, ch.ty);
        const glow = this.add
          .circle(c.x, c.y - 10, 32, ch.glowColor, 0.34)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(c.y + 4);
        const icon = this.add
          .text(c.x, c.y - 16, ch.label, {
            fontFamily: "system-ui, -apple-system, sans-serif",
            fontSize: "11px",
            fontStyle: "bold",
            color: ch.fg,
            backgroundColor: ch.bg,
            padding: { x: 6, y: 3 },
          })
          .setOrigin(0.5, 0.5)
          .setResolution(2)
          .setDepth(c.y + 12);
        this.tweens.add({
          targets: icon,
          y: icon.y - 4,
          duration: 950,
          yoyo: true,
          repeat: -1,
          ease: "Sine.easeInOut",
        });
        this.firstTenBeacons.push({
          x: c.x,
          y: c.y - 10,
          target: ch.target,
          glow,
          icon,
        });
      }
      return;
    }

    // 2. Active step beacon in its target zone (clue_1, clue_2, deliver, or Day 2 follow-up)
    const spec = getFirstTenActiveSpec(state, todayKst);
    if (spec && this.mapDef.id === spec.zoneId) {
      const c = tileToWorldCenter(spec.tx, spec.ty);
      const glow = this.add
        .circle(
          c.x,
          c.y - 8,
          34,
          state.branch === "feast" ? 0xffa94d : 0xffe066,
          0.38
        )
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(c.y + 4);
      const icon = this.add
        .text(c.x, c.y - 14, `${spec.objectLabel} (탭)`, {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "11px",
          fontStyle: "bold",
          color: "#3f2818",
          backgroundColor: "#fff8e1f5",
          padding: { x: 6, y: 3 },
        })
        .setOrigin(0.5, 0.5)
        .setResolution(2)
        .setDepth(c.y + 12);
      this.tweens.add({
        targets: icon,
        y: icon.y - 4,
        duration: 850,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
      this.firstTenBeacons.push({
        x: c.x,
        y: c.y - 8,
        target: "advance",
        glow,
        icon,
      });
    }

    // 3. Permanent visible Plaza world changes + ambient villager reactions after Day 1 & Day 2!
    const showFeastDay1 =
      (state.branch === "feast" &&
        (state.step === "day1_done" || state.step === "day2_done")) ||
      state.completedBranches.includes("feast");
    const showFeastDay2 =
      (state.branch === "feast" && state.step === "day2_done") ||
      state.completedBranches.includes("feast");
    const showLanternDay1 =
      (state.branch === "lantern_path" &&
        (state.step === "day1_done" || state.step === "day2_done")) ||
      state.completedBranches.includes("lantern_path");
    const showLanternDay2 =
      (state.branch === "lantern_path" && state.step === "day2_done") ||
      state.completedBranches.includes("lantern_path");

    if (this.mapDef.id === "haedeun-town-2d" && (showFeastDay1 || showLanternDay1)) {
      if (showFeastDay1) {
        const c = tileToWorldCenter(12, 10);
        const glow = this.add
          .circle(c.x, c.y - 10, 44, 0xffa94d, 0.32)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(89550);
        const prop = this.add
          .text(c.x, c.y - 16, "🍲 소라의 첫 잔치상", {
            fontFamily: "system-ui, -apple-system, sans-serif",
            fontSize: "11px",
            fontStyle: "bold",
            color: "#6b3410",
            backgroundColor: "#fff3e0f2",
            padding: { x: 6, y: 3 },
          })
          .setOrigin(0.5, 0.5)
          .setResolution(2)
          .setDepth(89620);
        const cheer = this.add
          .text(
            c.x,
            c.y - 36,
            showFeastDay2
              ? "💬 주민: 다과회까지 열리니 광장이 북적여!"
              : "💬 주민: 와, 잔치상 냄새 너무 좋다!",
            {
              fontFamily: "system-ui, -apple-system, sans-serif",
              fontSize: "10px",
              fontStyle: "bold",
              color: "#5c3416",
              backgroundColor: "#fffaf0eb",
              padding: { x: 5, y: 2 },
            }
          )
          .setOrigin(0.5, 0.5)
          .setResolution(2)
          .setDepth(89630);
        this.firstTenProps.push(glow, prop, cheer);

        if (showFeastDay2) {
          const c2 = tileToWorldCenter(13, 11);
          const g2 = this.add
            .circle(c2.x, c2.y - 8, 36, 0x8ef0b8, 0.3)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setDepth(89550);
          const p2 = this.add
            .text(c2.x, c2.y - 14, "☕ 달빛 다과 테이블", {
              fontFamily: "system-ui, -apple-system, sans-serif",
              fontSize: "11px",
              fontStyle: "bold",
              color: "#1e5631",
              backgroundColor: "#e9f9eef2",
              padding: { x: 6, y: 3 },
            })
            .setOrigin(0.5, 0.5)
            .setResolution(2)
            .setDepth(89620);
          this.firstTenProps.push(g2, p2);
        }
      }
      if (showLanternDay1) {
        const c = tileToWorldCenter(15, 10);
        const glow = this.add
          .circle(c.x, c.y - 10, 46, 0xffe066, 0.36)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(89550);
        const prop = this.add
          .text(c.x, c.y - 16, "✨ 도윤의 첫 등불길", {
            fontFamily: "system-ui, -apple-system, sans-serif",
            fontSize: "11px",
            fontStyle: "bold",
            color: "#4a3210",
            backgroundColor: "#fef9dcf2",
            padding: { x: 6, y: 3 },
          })
          .setOrigin(0.5, 0.5)
          .setResolution(2)
          .setDepth(89620);
        const cheer = this.add
          .text(
            c.x,
            c.y - 36,
            showLanternDay2
              ? "💬 주민: 풍향계가 별빛을 반짝이고 있어!"
              : "💬 주민: 등불길 덕분에 광장이 환해졌어!",
            {
              fontFamily: "system-ui, -apple-system, sans-serif",
              fontSize: "10px",
              fontStyle: "bold",
              color: "#4a3210",
              backgroundColor: "#fffaf0eb",
              padding: { x: 5, y: 2 },
            }
          )
          .setOrigin(0.5, 0.5)
          .setResolution(2)
          .setDepth(89630);
        this.firstTenProps.push(glow, prop, cheer);

        if (showLanternDay2) {
          const c2 = tileToWorldCenter(16, 11);
          const g2 = this.add
            .circle(c2.x, c2.y - 8, 36, 0x93c5fd, 0.32)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setDepth(89550);
          const p2 = this.add
            .text(c2.x, c2.y - 14, "🎐 별빛 풍향계", {
              fontFamily: "system-ui, -apple-system, sans-serif",
              fontSize: "11px",
              fontStyle: "bold",
              color: "#1e3a8a",
              backgroundColor: "#eff6fff2",
              padding: { x: 6, y: 3 },
            })
            .setOrigin(0.5, 0.5)
            .setResolution(2)
            .setDepth(89620);
          this.firstTenProps.push(g2, p2);
        }
      }
    }
  }

  private buildPostboxVisuals(): void {
    for (const obj of this.postboxProps) {
      obj.destroy();
    }
    this.postboxProps = [];
    this.postboxHitPoint = null;

    if (this.mapDef.id !== "haedeun-town-2d") return;

    const saved = (this.registry.get("postbox") as
      | { hasUnread: boolean; hasGarland: boolean }
      | undefined) ?? { hasUnread: false, hasGarland: false };

    const c = tileToWorldCenter(14, 12);
    this.postboxHitPoint = { x: c.x, y: c.y - 8 };

    const glow = this.add
      .circle(
        c.x,
        c.y - 8,
        saved.hasUnread ? 30 : 22,
        saved.hasUnread ? 0xffb366 : 0xe9d8a6,
        saved.hasUnread ? 0.36 : 0.2
      )
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(c.y + 4);
    const label = this.add
      .text(
        c.x,
        c.y - 14,
        saved.hasUnread ? "📮 우체통 · 💌 새 편지!" : "📮 해든 우체통",
        {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "10px",
          fontStyle: "bold",
          color: saved.hasUnread ? "#6b3410" : "#5c4028",
          backgroundColor: saved.hasUnread ? "#fff3e0f5" : "#fffaf0eb",
          padding: { x: 6, y: 2 },
        }
      )
      .setOrigin(0.5, 0.5)
      .setResolution(2)
      .setDepth(c.y + 12);

    if (saved.hasUnread) {
      this.tweens.add({
        targets: label,
        y: label.y - 4,
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
    }
    this.postboxProps.push(glow, label);

    if (saved.hasGarland) {
      const cg = tileToWorldCenter(14, 8);
      const gg = this.add
        .circle(cg.x, cg.y - 10, 48, 0xfde047, 0.28)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(89540);
      const garland = this.add
        .text(cg.x, cg.y - 18, "🎐✨ 해든 우정 가랜드 ✨🎐", {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "11px",
          fontStyle: "bold",
          color: "#4a3210",
          backgroundColor: "#fef9dcf2",
          padding: { x: 7, y: 3 },
        })
        .setOrigin(0.5, 0.5)
        .setResolution(2)
        .setDepth(89625);
      this.postboxProps.push(gg, garland);
    }
  }

  private buildCozyExtrasVisuals(): void {
    for (const obj of this.cozyExtrasProps) {
      obj.destroy();
    }
    this.cozyExtrasProps = [];
    this.photoSpotHit = null;
    this.campfireHit = null;

    const saved = (this.registry.get("cozyExtras") as
      | { capturedSpotIds: string[]; hasGalleryBoard: boolean }
      | undefined) ?? { capturedSpotIds: [], hasGalleryBoard: false };
    const capturedSet = new Set(saved.capturedSpotIds);

    // 1. Per-zone scenic photo spot beacon
    const spot = getPhotoSpotForZone(this.mapDef.id);
    if (spot) {
      const c = tileToWorldCenter(spot.tx, spot.ty);
      const isCaptured = capturedSet.has(spot.id);
      this.photoSpotHit = { x: c.x, y: c.y - 8, spotId: spot.id };

      const glow = this.add
        .circle(
          c.x,
          c.y - 8,
          isCaptured ? 20 : 28,
          isCaptured ? 0x8ef0b8 : 0x7dd3fc,
          isCaptured ? 0.2 : 0.36
        )
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(c.y + 4);
      const label = this.add
        .text(
          c.x,
          c.y - 14,
          isCaptured ? `📸 ${spot.title} ✓` : `📸 풍경 스팟: ${spot.title} (탭)`,
          {
            fontFamily: "system-ui, -apple-system, sans-serif",
            fontSize: "10px",
            fontStyle: "bold",
            color: isCaptured ? "#1e5631" : "#0c4a6e",
            backgroundColor: isCaptured ? "#e9f9eeeb" : "#f0f9fff5",
            padding: { x: 6, y: 2 },
          }
        )
        .setOrigin(0.5, 0.5)
        .setResolution(2)
        .setDepth(c.y + 12);

      if (!isCaptured) {
        this.tweens.add({
          targets: label,
          y: label.y - 4,
          duration: 920,
          yoyo: true,
          repeat: -1,
          ease: "Sine.easeInOut",
        });
      }
      this.cozyExtrasProps.push(glow, label);
    }

    // 2. Plaza Campfire & 5-photo Gallery Board
    if (this.mapDef.id === "haedeun-town-2d") {
      const cf = tileToWorldCenter(10, 12);
      this.campfireHit = { x: cf.x, y: cf.y - 8 };
      const cfGlow = this.add
        .circle(cf.x, cf.y - 8, 28, 0xf97316, 0.34)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(cf.y + 4);
      const cfLabel = this.add
        .text(cf.x, cf.y - 14, "🔥 모닥불 마시멜로 (탭)", {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "10px",
          fontStyle: "bold",
          color: "#7c2d12",
          backgroundColor: "#ffedd5f5",
          padding: { x: 6, y: 2 },
        })
        .setOrigin(0.5, 0.5)
        .setResolution(2)
        .setDepth(cf.y + 12);
      this.cozyExtrasProps.push(cfGlow, cfLabel);

      if (saved.hasGalleryBoard) {
        const gb = tileToWorldCenter(12, 7);
        const gbGlow = this.add
          .circle(gb.x, gb.y - 10, 38, 0x38bdf8, 0.28)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(89545);
        const gbLabel = this.add
          .text(gb.x, gb.y - 16, "🖼️ 해든 5구역 풍경 전시판", {
            fontFamily: "system-ui, -apple-system, sans-serif",
            fontSize: "10px",
            fontStyle: "bold",
            color: "#0c4a6e",
            backgroundColor: "#f0f9fff2",
            padding: { x: 6, y: 3 },
          })
          .setOrigin(0.5, 0.5)
          .setResolution(2)
          .setDepth(89622);
        this.cozyExtrasProps.push(gbGlow, gbLabel);
      }
    }
    if (this.mapDef.id === "sakura-onsen-2d") {
      const pool = tileToWorldCenter(11.5, 8);
      const steamGlow = this.add
        .circle(pool.x, pool.y - 6, 56, 0xf9a8d4, 0.28)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(pool.y + 4);
      const poolLabel = this.add
        .text(pool.x, pool.y - 12, "♨️🌸 벚꽃 노천 온천탕 🌸♨️", {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "11px",
          fontStyle: "bold",
          color: "#831843",
          backgroundColor: "#fdf2f8f2",
          padding: { x: 7, y: 3 },
        })
        .setOrigin(0.5, 0.5)
        .setResolution(2)
        .setDepth(pool.y + 12);
      this.tweens.add({
        targets: poolLabel,
        y: poolLabel.y - 4,
        duration: 1200,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
      this.cozyExtrasProps.push(steamGlow, poolLabel);
    }
    if (this.mapDef.id === "starlight-station-2d") {
      const plat = tileToWorldCenter(12, 3.5);
      const trainGlow = this.add
        .circle(plat.x, plat.y - 6, 58, 0xa78bfa, 0.3)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(plat.y + 4);
      const trainLabel = this.add
        .text(plat.x, plat.y - 12, "🚂✨ 해든-별빛 꼬마열차 승강장 ✨🚂", {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "11px",
          fontStyle: "bold",
          color: "#312e81",
          backgroundColor: "#eef2fff5",
          padding: { x: 7, y: 3 },
        })
        .setOrigin(0.5, 0.5)
        .setResolution(2)
        .setDepth(plat.y + 12);
      this.cozyExtrasProps.push(trainGlow, trainLabel);
    }

    this.buildBeachBottleVisuals();
  }

  private buildBeachBottleVisuals(): void {
    for (const obj of this.beachBottleProps) {
      obj.destroy();
    }
    this.beachBottleProps = [];
    this.beachBottleHit = null;

    if (this.mapDef.id !== "coastal-walk-2d") return;
    const visible = Boolean(this.registry.get("beachBottleVisible"));
    if (!visible) return;

    const c = tileToWorldCenter(11, 11);
    this.beachBottleHit = { x: c.x, y: c.y - 8 };
    const glow = this.add
      .circle(c.x, c.y - 8, 28, 0x38bdf8, 0.38)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(c.y + 4);
    const label = this.add
      .text(c.x, c.y - 14, "🍾 파도 유리병 쪽지 (탭)", {
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: "10px",
        fontStyle: "bold",
        color: "#0c4a6e",
        backgroundColor: "#e0f2fef5",
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5, 0.5)
      .setResolution(2)
      .setDepth(c.y + 12);
    this.tweens.add({
      targets: label,
      y: label.y - 4,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
    this.beachBottleProps.push(glow, label);
  }

  private beginWalkToAndAct(target: PendingWalkAction): void {
    this.activeFieldAction = null;
    this.actionGraphics?.clear();
    this.actionProgressText?.setVisible(false);

    const start = this.player.getTile();
    let goal = { tx: target.tx, ty: target.ty };
    if (!this.isWalkable(goal.tx, goal.ty)) {
      const candidates = [
        { tx: target.tx, ty: target.ty - 1 },
        { tx: target.tx, ty: target.ty + 1 },
        { tx: target.tx - 1, ty: target.ty },
        { tx: target.tx + 1, ty: target.ty },
      ];
      const walkable = candidates.find((c) => this.isWalkable(c.tx, c.ty));
      if (walkable) goal = walkable;
    }

    if (start.tx === goal.tx && start.ty === goal.ty) {
      this.executeArrivalAction(target.onArrive);
      return;
    }

    const path = findOrthoPath(
      start,
      goal,
      this.mapDef.width,
      this.mapDef.height,
      this.isWalkable
    );
    if (path.length > 0) {
      this.pendingWalk = { ...target, tx: goal.tx, ty: goal.ty };
      this.player.setPath(path);
      const dest = tileToWorldCenter(goal.tx, goal.ty);
      this.targetCursor.setPosition(dest.x, dest.y).setVisible(true);
      this.setCameraFollow(true);
    } else {
      this.executeArrivalAction(target.onArrive);
    }
  }

  private executeArrivalAction(onArrive: PendingWalkAction["onArrive"]): void {
    this.pendingWalk = null;
    if (onArrive.mode === "fieldAction") {
      this.startFieldAction(
        onArrive.actionKind,
        onArrive.durationMs,
        onArrive.label
      );
    } else if (this.bridge) {
      this.bridge.emitInteraction({
        kind: "activity",
        activity: onArrive.activity,
      });
    }
  }

  private startFieldAction(
    actionKind: FieldActionKind,
    durationMs: number,
    label: string
  ): void {
    this.player.clearPath();
    this.targetCursor.setVisible(false);
    if (actionKind === "fish") {
      this.player.setFacing("char_down");
    }
    this.player.playWorkPulse();
    soundEngine.playClick();
    this.activeFieldAction = {
      actionKind,
      label,
      elapsedMs: 0,
      durationMs: Math.max(800, durationMs),
      pulseAccumMs: 0,
      biteShown: false,
    };
  }

  private spawnFloatingText(text: string, color = "#ffe58f"): void {
    const p = this.player.getPosition();
    const label = this.add
      .text(p.x, p.y - 64, text, {
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: "12px",
        fontStyle: "bold",
        color,
        stroke: "#3f2818",
        strokeThickness: 3,
      })
      .setOrigin(0.5, 1)
      .setResolution(2)
      .setDepth(95000);

    this.tweens.add({
      targets: label,
      y: p.y - 108,
      alpha: 0,
      duration: 1350,
      ease: "Cubic.easeOut",
      onComplete: () => label.destroy(),
    });
  }

  private applyAtmosphereVisuals(): void {
    const vis = getAtmosphereVisuals(this.currentTimeOfDay, this.currentWeather);
    if (this.atmosphereOverlay) {
      this.atmosphereOverlay.setFillStyle(vis.tintColor, vis.tintAlpha);
    }
    for (const halo of this.lampGlows) {
      halo.setAlpha(vis.lampAlpha * 0.32);
    }
    const showFireflies =
      this.currentTimeOfDay === "night" || this.currentTimeOfDay === "sunset";
    for (const ff of this.fireflies) {
      ff.dot.setVisible(showFireflies);
    }
    if (this.weatherEmitter) {
      if (vis.ambientKind === "rain") {
        this.weatherEmitter.setParticleTint(0x9bd3ff);
      } else if (vis.ambientKind === "petals") {
        this.weatherEmitter.setParticleTint(0xffcfe0);
      }
    }
  }

  private handleScaleResize = (): void => {
    if (!this.scene.isActive("WorldScene")) return;
    const cam = this.cameras.main;
    cam.setZoom(this.logicalZoom * this.getDpr());
    if (this.atmosphereOverlay) {
      this.atmosphereOverlay.setPosition(cam.width / 2, cam.height / 2);
      this.atmosphereOverlay.setSize(cam.width * 2, cam.height * 2);
    }
    this.runViewportCulling();
  };

  private setupCamera(): void {
    const cam = this.cameras.main;
    const worldW = this.mapDef.width * TILE_SIZE;
    const worldH = this.mapDef.height * TILE_SIZE;

    cam.roundPixels = false;
    cam.setBounds(0, 0, worldW, worldH);
    cam.setZoom(this.logicalZoom * this.getDpr());
    cam.startFollow(this.player.sprite, false, 0.12, 0.12);

    this.scale.on("resize", this.handleScaleResize);
  }

  private isDomInputFocused(): boolean {
    if (typeof document === "undefined") return false;
    const tag = document.activeElement?.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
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
      this.eKey = this.input.keyboard.addKey(
        Phaser.Input.Keyboard.KeyCodes.E,
        false
      );
    }

    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      this.isDragging = false;
      this.pointerDownPos = { x: pointer.x, y: pointer.y };
      const cam = this.cameras.main;
      this.cameraDragStart = { x: cam.scrollX, y: cam.scrollY };
    });

    this.input.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      const tile = worldToTile(worldPoint.x, worldPoint.y);

      const hoveredNpc = this.npcs.find((n) =>
        n.hitTest(worldPoint.x, worldPoint.y)
      );
      if (hoveredNpc) {
        this.hoveredLabel = `💬 ${hoveredNpc.name} (${hoveredNpc.role}) — 클릭해서 대화/선물`;
      } else if (this.dog.hitTest(worldPoint.x, worldPoint.y)) {
        const isCat = this.dog.getSpecies() === "cat";
        this.hoveredLabel = this.isPetAdopted()
          ? isCat
            ? "🐱 반려묘 (클릭하여 밥 주기 · 산책)"
            : "🐶 반려견 (클릭하여 밥 주기 · 산책)"
          : "🐾 마을 반려동물 (클릭하여 강아지/고양이 입양)";
      } else if (
        tile.tx >= 0 &&
        tile.ty >= 0 &&
        tile.tx < this.mapDef.width &&
        tile.ty < this.mapDef.height
      ) {
        const center = tileToWorldCenter(tile.tx, tile.ty);
        this.hoverCursor.setPosition(center.x, center.y).setVisible(true);
        this.hoveredLabel =
          this.labelsByTile.get(this.tileKey(tile.tx, tile.ty)) ?? null;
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

      // Clicking a diegetic First-10-Min villager bubble or clue object advances directly
      const hitFirstTen = this.firstTenBeacons.find(
        (b) => Math.hypot(worldPoint.x - b.x, worldPoint.y - b.y) <= 44
      );
      if (hitFirstTen && this.bridge) {
        soundEngine.playClick();
        this.sparkleEmitter.emitParticleAt(hitFirstTen.x, hitFirstTen.y - 8, 7);
        this.bridge.emitInteraction({
          kind: "firstTenObjectTap",
          target: hitFirstTen.target,
        });
        return;
      }

      if (
        this.postboxHitPoint &&
        this.bridge &&
        Math.hypot(
          worldPoint.x - this.postboxHitPoint.x,
          worldPoint.y - this.postboxHitPoint.y
        ) <= 44
      ) {
        soundEngine.playClick();
        this.sparkleEmitter.emitParticleAt(
          this.postboxHitPoint.x,
          this.postboxHitPoint.y - 8,
          8
        );
        this.bridge.emitInteraction({ kind: "openPostbox" });
        return;
      }

      if (
        this.photoSpotHit &&
        this.bridge &&
        Math.hypot(
          worldPoint.x - this.photoSpotHit.x,
          worldPoint.y - this.photoSpotHit.y
        ) <= 44
      ) {
        soundEngine.playClick();
        this.cameras.main.flash(180, 255, 255, 255);
        this.sparkleEmitter.emitParticleAt(
          this.photoSpotHit.x,
          this.photoSpotHit.y - 8,
          12
        );
        this.bridge.emitInteraction({
          kind: "capturePhotoSpot",
          spotId: this.photoSpotHit.spotId,
        });
        return;
      }

      if (
        this.campfireHit &&
        this.bridge &&
        Math.hypot(
          worldPoint.x - this.campfireHit.x,
          worldPoint.y - this.campfireHit.y
        ) <= 44
      ) {
        soundEngine.playClick();
        this.sparkleEmitter.emitParticleAt(
          this.campfireHit.x,
          this.campfireHit.y - 8,
          8
        );
        this.bridge.emitInteraction({ kind: "openCampfire" });
        return;
      }

      if (
        this.beachBottleHit &&
        this.bridge &&
        Math.hypot(
          worldPoint.x - this.beachBottleHit.x,
          worldPoint.y - this.beachBottleHit.y
        ) <= 44
      ) {
        soundEngine.playClick();
        this.sparkleEmitter.emitParticleAt(
          this.beachBottleHit.x,
          this.beachBottleHit.y - 8,
          12
        );
        this.bridge.emitInteraction({ kind: "pickupBeachBottle" });
        return;
      }

      // Clicking a glowing cross-zone story beacon opens the Lantern Story modal
      if (
        this.storyBeacon &&
        Math.hypot(
          worldPoint.x - this.storyBeacon.x,
          worldPoint.y - this.storyBeacon.y
        ) <= 36 &&
        this.bridge
      ) {
        soundEngine.playClick();
        this.sparkleEmitter.emitParticleAt(
          this.storyBeacon.x,
          this.storyBeacon.y - 10,
          6
        );
        this.bridge.emitInteraction({
          kind: "activity",
          activity: "lantern-story",
          label: this.storyBeacon.label,
        });
        return;
      }

      // Clicking a village NPC opens the NPC Affinity & Story modal
      const clickedNpc = this.npcs.find((n) =>
        n.hitTest(worldPoint.x, worldPoint.y)
      );
      if (clickedNpc && this.bridge) {
        const pos = clickedNpc.getPosition();
        this.sparkleEmitter.emitParticleAt(pos.x, pos.y - 24, 5);
        this.bridge.emitInteraction({
          kind: "activity",
          activity: "npc",
          npcKey: clickedNpc.key,
          label: clickedNpc.name,
        });
        return;
      }

      // Clicking the village dog opens the Pet Companion modal
      if (this.dog.hitTest(worldPoint.x, worldPoint.y) && this.bridge) {
        const pos = this.dog.getPosition();
        this.sparkleEmitter.emitParticleAt(pos.x, pos.y - 12, 6);
        this.bridge.emitInteraction({
          kind: "activity",
          activity: "pet",
          label: "반려견 돌보기",
        });
        return;
      }

      const goal = worldToTile(worldPoint.x, worldPoint.y);
      const key = this.tileKey(goal.tx, goal.ty);

      // Clicking a building or door tile enters its interior directly
      const clickedObj = this.interactiveByTile.get(key);
      if (clickedObj?.interior) {
        const doorEntry = Array.from(this.doorTriggers.values()).find(
          (d) => d.roomId === clickedObj.interior
        );
        this.enterInterior(
          clickedObj.interior,
          doorEntry
            ? { tx: doorEntry.returnTx, ty: doorEntry.returnTy }
            : this.player.getTile()
        );
        return;
      }

      // Clicking an activity hotspot opens its modal + plays sparkle
      if (clickedObj?.activity && this.bridge) {
        const center = tileToWorldCenter(goal.tx, goal.ty);
        this.sparkleEmitter.emitParticleAt(center.x, center.y - 6, 4);
        this.bridge.emitInteraction({
          kind: "activity",
          activity: clickedObj.activity as ActivityModalTarget,
          label: clickedObj.label,
        });
        return;
      }

      // Normal click-to-move 4-way BFS pathfinding
      const path = findOrthoPath(
        this.player.getTile(),
        goal,
        this.mapDef.width,
        this.mapDef.height,
        this.isWalkable
      );
      if (path.length > 0) {
        this.player.setPath(path);
        const dest = tileToWorldCenter(goal.tx, goal.ty);
        this.targetCursor.setPosition(dest.x, dest.y).setVisible(true);
        this.sparkleEmitter.emitParticleAt(dest.x, dest.y - 4, 4);
      }
    });

    this.input.on(
      "wheel",
      (
        _pointer: Phaser.Input.Pointer,
        _over: Phaser.GameObjects.GameObject[],
        _deltaX: number,
        deltaY: number
      ) => {
        this.adjustZoom(deltaY > 0 ? -0.15 : 0.15);
      }
    );
  }

  private switchZone(
    targetZone: OutdoorZoneId,
    spawn?: { tx: number; ty: number }
  ): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    this.player.clearPath();
    this.targetCursor.setVisible(false);
    this.hoverCursor.setVisible(false);
    this.emitTelemetry(16.67);

    const cam = this.cameras.main;
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.restart({ zoneId: targetZone, spawn });
    });
    cam.fadeOut(FADE_MS, 243, 234, 216);
  }

  private enterInterior(
    roomId: RoomId,
    returnTo: { tx: number; ty: number },
    visitTarget?: import("../bridge/worldEvents").VisitHomeTarget
  ): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    this.player.clearPath();
    this.targetCursor.setVisible(false);
    this.hoverCursor.setVisible(false);
    this.emitTelemetry(16.67);

    const cam = this.cameras.main;
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.sleep("WorldScene");
      this.scene.launch("InteriorScene", {
        roomId,
        returnTo: { sceneKey: "WorldScene", tx: returnTo.tx, ty: returnTo.ty },
        visitTarget,
      });
    });
    cam.fadeOut(FADE_MS, 243, 234, 216);
  }

  private setCameraFollow(enabled: boolean): void {
    this.cameraFollow = enabled;
    const cam = this.cameras.main;
    if (enabled) {
      cam.startFollow(this.player.sprite, false, 0.12, 0.12);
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
      this.logicalZoom = BASE_ZOOM;
      this.cameras.main.setZoom(this.logicalZoom * this.getDpr());
      this.setCameraFollow(true);
    } else if (cmd.type === "toggleFollow") {
      this.setCameraFollow(!this.cameraFollow);
    } else if (cmd.type === "switchZone") {
      if (cmd.zoneId !== this.mapDef.id) {
        this.switchZone(cmd.zoneId);
      }
    } else if (cmd.type === "setPetAdopted") {
      this.registry.set("petAdopted", cmd.adopted);
      if (cmd.species) {
        this.registry.set("petSpecies", cmd.species);
        this.dog.setSpecies(cmd.species);
      }
      this.dog.setFollowMode(cmd.adopted);
      const pos = this.dog.getPosition();
      this.sparkleEmitter.emitParticleAt(pos.x, pos.y - 12, 6);
    } else if (cmd.type === "setHomeLayout") {
      this.registry.set("homeLayout", {
        tier: cmd.tier,
        width: cmd.width,
        height: cmd.height,
      });
    } else if (cmd.type === "setAtmosphere") {
      this.currentTimeOfDay = cmd.timeOfDay;
      this.currentWeather = cmd.weather;
      this.registry.set("atmosphere", {
        timeOfDay: cmd.timeOfDay,
        weather: cmd.weather,
      });
      this.applyAtmosphereVisuals();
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
    } else if (cmd.type === "showFloatingText") {
      this.spawnFloatingText(cmd.text, cmd.color);
    } else if (cmd.type === "triggerJump") {
      if (!this.isTransitioning && !this.inputBlocked) {
        if (this.player.jump()) {
          soundEngine.playJump();
        }
      }
    } else if (cmd.type === "triggerInteract") {
      if (!this.isTransitioning && !this.inputBlocked && this.nearbyInteract) {
        this.nearbyInteract.trigger();
      }
    } else if (cmd.type === "walkToAndAct") {
      if (cmd.zoneId !== this.mapDef.id) {
        this.registry.set("pendingCrossZoneWalk", cmd);
        this.switchZone(cmd.zoneId);
      } else {
        this.beginWalkToAndAct({
          tx: cmd.tx,
          ty: cmd.ty,
          onArrive: cmd.onArrive,
        });
      }
    } else if (cmd.type === "startFieldAction") {
      this.startFieldAction(cmd.actionKind, cmd.durationMs, cmd.label);
    } else if (cmd.type === "setFarmPlotState") {
      this.registry.set("farmPlotState", {
        status: cmd.status,
        remainingSec: cmd.remainingSec,
      });
      this.applyFarmPlotVisuals(cmd.status, cmd.remainingSec);
    } else if (cmd.type === "setLanternStoryState") {
      this.registry.set("lanternStory", {
        step: cmd.step,
        lanternColor: cmd.lanternColor,
      });
      this.buildStoryVisuals();
    } else if (cmd.type === "setFirstTenState") {
      this.registry.set("firstTen", {
        state: cmd.state,
        todayKst: cmd.todayKst,
      });
      this.buildFirstTenVisuals();
    } else if (cmd.type === "walkToFirstTenBeacon") {
      const start = this.player.getTile();
      let goal = { tx: cmd.tx, ty: cmd.ty };
      if (!this.isWalkable(goal.tx, goal.ty)) {
        const adj = [
          { tx: cmd.tx, ty: cmd.ty + 1 },
          { tx: cmd.tx, ty: cmd.ty - 1 },
          { tx: cmd.tx - 1, ty: cmd.ty },
          { tx: cmd.tx + 1, ty: cmd.ty },
        ].find((c) => this.isWalkable(c.tx, c.ty));
        if (adj) goal = adj;
      }
      const path = findOrthoPath(
        start,
        goal,
        this.mapDef.width,
        this.mapDef.height,
        this.isWalkable
      );
      if (path.length > 0) {
        this.player.setPath(path);
        this.setCameraFollow(true);
      }
      this.player.playWorkPulse();
      const dest = tileToWorldCenter(cmd.tx, cmd.ty);
      this.sparkleEmitter.emitParticleAt(dest.x, dest.y - 12, 14);
      const pop = this.add
        .text(dest.x, dest.y - 26, `✨ ${cmd.label}`, {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "12px",
          fontStyle: "bold",
          color: "#6b3410",
          backgroundColor: "#fff8e1f5",
          padding: { x: 6, y: 3 },
        })
        .setOrigin(0.5, 0.5)
        .setResolution(2)
        .setDepth(90000);
      this.tweens.add({
        targets: pop,
        y: pop.y - 30,
        alpha: 0,
        duration: 950,
        ease: "Cubic.easeOut",
        onComplete: () => pop.destroy(),
      });
    } else if (cmd.type === "setPostboxState") {
      this.registry.set("postbox", {
        hasUnread: cmd.hasUnread,
        hasGarland: cmd.hasGarland,
      });
      this.buildPostboxVisuals();
    } else if (cmd.type === "setCozyExtrasState") {
      this.registry.set("cozyExtras", {
        capturedSpotIds: cmd.capturedSpotIds,
        hasGalleryBoard: cmd.hasGalleryBoard,
      });
      this.buildCozyExtrasVisuals();
    } else if (cmd.type === "setPlayerCharacter") {
      this.registry.set("playerCharacterId", cmd.characterId);
      ensureCharacterRosterTextures(this);
      this.player.setCharacterId(cmd.characterId);
      const p = this.player.getPosition();
      this.sparkleEmitter.emitParticleAt(p.x, p.y - 18, 10);
    } else if (cmd.type === "triggerPlayerEmote") {
      const p = this.player.getPosition();
      this.player.playWorkPulse();
      this.sparkleEmitter.emitParticleAt(p.x, p.y - 24, 10);
      const bubble = this.add
        .text(p.x, p.y - 66, cmd.emoji, {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "20px",
          backgroundColor: "#fffaf0f2",
          padding: { x: 6, y: 2 },
        })
        .setOrigin(0.5, 0.5)
        .setResolution(2)
        .setDepth(90020);
      this.tweens.add({
        targets: bubble,
        y: bubble.y - 26,
        alpha: 0,
        duration: 1200,
        ease: "Cubic.easeOut",
        onComplete: () => bubble.destroy(),
      });
      // Nearby villagers & online neighbors wave back immediately!
      for (const npc of this.npcs) {
        const np = npc.getPosition();
        if (Math.hypot(np.x - p.x, np.y - p.y) <= 240) {
          npc.reactToEmote(p, cmd.npcReplyEmoji, cmd.npcReplyLine);
          this.sparkleEmitter.emitParticleAt(np.x, np.y - 20, 6);
        }
      }
    } else if (cmd.type === "setBeachBottleVisible") {
      this.registry.set("beachBottleVisible", cmd.visible);
      this.buildBeachBottleVisuals();
    } else if (cmd.type === "playMeteorWish") {
      const p = this.player.getPosition();
      const startX = p.x - 160;
      const startY = p.y - 180;
      const meteor = this.add
        .text(startX, startY, "🌠✨", {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "26px",
        })
        .setOrigin(0.5, 0.5)
        .setDepth(90050);
      this.sparkleEmitter.emitParticleAt(p.x, p.y - 24, 16);
      this.tweens.add({
        targets: meteor,
        x: p.x + 220,
        y: p.y - 20,
        alpha: 0,
        duration: 1050,
        ease: "Cubic.easeIn",
        onComplete: () => meteor.destroy(),
      });
    } else if (cmd.type === "triggerPetReaction") {
      const petSprite = this.dog?.sprite;
      const pos = petSprite
        ? { x: petSprite.x, y: petSprite.y }
        : this.player.getPosition();
      this.sparkleEmitter.emitParticleAt(pos.x, pos.y - 16, 12);
      if (petSprite) {
        this.tweens.add({
          targets: petSprite,
          y: petSprite.y - 12,
          duration: 140,
          yoyo: true,
          repeat: 1,
          ease: "Quad.easeOut",
        });
      }
      const bubble = this.add
        .text(pos.x, pos.y - 44, `${cmd.emoji} ${cmd.line}`, {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "10px",
          fontStyle: "bold",
          color: "#5c3416",
          backgroundColor: "#fffaf0f5",
          padding: { x: 6, y: 2 },
        })
        .setOrigin(0.5, 0.5)
        .setResolution(2)
        .setDepth(90030);
      this.tweens.add({
        targets: bubble,
        y: bubble.y - 24,
        alpha: 0,
        duration: 1400,
        ease: "Cubic.easeOut",
        onComplete: () => bubble.destroy(),
      });
    } else if (cmd.type === "playCelebration") {
      const p = this.player.getPosition();
      this.sparkleEmitter.emitParticleAt(p.x, p.y - 18, 8);
    } else if (cmd.type === "enterRoom") {
      soundEngine.playDoor();
      const doorEntry = Array.from(this.doorTriggers.values()).find(
        (d) => d.roomId === cmd.roomId
      );
      this.enterInterior(
        cmd.roomId,
        doorEntry
          ? { tx: doorEntry.returnTx, ty: doorEntry.returnTy }
          : this.player.getTile(),
        cmd.visitTarget
      );
    }
  }

  private updateFieldAction(time: number, delta: number): void {
    const g = this.actionGraphics;
    const txt = this.actionProgressText;
    if (!g || !txt) return;

    if (!this.activeFieldAction) {
      g.clear();
      txt.setVisible(false);
      return;
    }

    const act = this.activeFieldAction;
    act.elapsedMs += delta;
    act.pulseAccumMs += delta;

    const progress = Math.min(1, act.elapsedMs / act.durationMs);
    const remainingSec = Math.max(
      0,
      (act.durationMs - act.elapsedMs) / 1000
    ).toFixed(1);
    const p = this.player.getPosition();

    g.clear();

    // Fishing rod + line + bobbing red-white float on the water!
    if (act.actionKind === "fish") {
      const rodStartX = p.x + 8;
      const rodStartY = p.y - 26;
      const rodTipX = p.x + 26;
      const rodTipY = p.y - 38;
      const bobberY = p.y + 30 + Math.sin(time * 0.008) * 3.5;
      const bobberX = p.x + 28;

      // Wooden fishing rod
      g.lineStyle(3, 0x8b5a2b, 1);
      g.lineBetween(rodStartX, rodStartY, rodTipX, rodTipY);

      // Fishing line
      g.lineStyle(1.5, 0xf5f5f5, 0.85);
      g.lineBetween(rodTipX, rodTipY, bobberX, bobberY);

      // Water ripple ring around bobber
      const rippleR = 6 + ((time * 0.025) % 10);
      g.lineStyle(1.5, 0xffffff, Math.max(0.1, 0.65 - rippleR / 22));
      g.strokeEllipse(bobberX, bobberY + 2, rippleR * 2, rippleR * 0.9);

      // Red-white bobber
      g.fillStyle(0xe35d49, 1);
      g.fillCircle(bobberX, bobberY - 2, 4);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(bobberX, bobberY + 1, 3);

      // Dramatic bite alert at 75%!
      if (progress >= 0.75 && !act.biteShown) {
        act.biteShown = true;
        this.player.playWorkPulse();
        soundEngine.playJump();
        this.sparkleEmitter.emitParticleAt(bobberX, bobberY, 6);
        this.spawnFloatingText("❗ 입질 왔다!", "#ff9f43");
      }
    } else if (act.pulseAccumMs >= 580) {
      // Rhythmic chopping / foraging / planting work pulse + sparkles
      act.pulseAccumMs = 0;
      this.player.playWorkPulse();
      soundEngine.playLand();
      this.sparkleEmitter.emitParticleAt(p.x, p.y - 14, 3);
    }

    // Overhead progress bar
    const barW = 74;
    const barH = 7;
    const barX = p.x - barW / 2;
    const barY = p.y - 72;
    g.fillStyle(0x3f2818, 0.88);
    g.fillRoundedRect(barX - 1, barY - 1, barW + 2, barH + 2, 4);
    g.fillStyle(0x52c48a, 1);
    g.fillRoundedRect(barX, barY, Math.max(4, barW * progress), barH, 3);

    txt
      .setText(`${act.label} (${remainingSec}s)`)
      .setPosition(p.x, barY - 4)
      .setVisible(true);

    if (act.elapsedMs >= act.durationMs) {
      const completedKind = act.actionKind;
      this.activeFieldAction = null;
      g.clear();
      txt.setVisible(false);
      this.sparkleEmitter.emitParticleAt(p.x, p.y - 20, 8);
      this.bridge?.emitInteraction({
        kind: "fieldActionComplete",
        actionKind: completedKind,
      });
    }
  }

  private findNearbyInteractable(): NearbyInteractable | null {
    const p = this.player.getPosition();
    let best: NearbyInteractable | null = null;
    let bestDist = 76;

    // 0. Nearby Cross-Zone Story Beacon
    if (this.storyBeacon) {
      const sb = this.storyBeacon;
      const d = Math.hypot(sb.x - p.x, sb.y - p.y);
      if (d < 92) {
        bestDist = d;
        best = {
          label: `[E] ${sb.label}`,
          x: sb.x,
          y: sb.y - 32,
          trigger: () => {
            if (!this.bridge) return;
            soundEngine.playClick();
            this.sparkleEmitter.emitParticleAt(sb.x, sb.y - 10, 6);
            this.bridge.emitInteraction({
              kind: "activity",
              activity: "lantern-story",
              label: sb.label,
            });
          },
        };
      }
    }

    // 1. Nearby Village NPCs
    for (const npc of this.npcs) {
      const pos = npc.getPosition();
      const d = Math.hypot(pos.x - p.x, pos.y - p.y);
      if (d < bestDist) {
        bestDist = d;
        best = {
          label: `[E] ${npc.name}과 대화하기`,
          x: pos.x,
          y: pos.y - 74,
          trigger: () => {
            if (!this.bridge) return;
            soundEngine.playClick();
            this.sparkleEmitter.emitParticleAt(pos.x, pos.y - 24, 5);
            this.bridge.emitInteraction({
              kind: "activity",
              activity: "npc",
              npcKey: npc.key,
              label: npc.name,
            });
          },
        };
      }
    }

    // 2. Nearby Companion Pet
    const dogPos = this.dog.getPosition();
    const dogDist = Math.hypot(dogPos.x - p.x, dogPos.y - p.y);
    if (dogDist < Math.min(bestDist, 64)) {
      bestDist = dogDist;
      const isCat = this.dog.getSpecies() === "cat";
      best = {
        label: this.isPetAdopted()
          ? isCat
            ? "[E] 반려묘 돌보기"
            : "[E] 반려견 돌보기"
          : "[E] 반려동물 입양하기",
        x: dogPos.x,
        y: dogPos.y - 38,
        trigger: () => {
          if (!this.bridge) return;
          soundEngine.playClick();
          this.sparkleEmitter.emitParticleAt(dogPos.x, dogPos.y - 12, 6);
          this.bridge.emitInteraction({
            kind: "activity",
            activity: "pet",
            label: "반려동물 돌보기",
          });
        },
      };
    }

    // 3. Nearby Activity Props (farm, pier, stall, workshop, board, forest, beach)
    const curTile = this.player.getTile();
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const obj = this.interactiveByTile.get(
          this.tileKey(curTile.tx + dx, curTile.ty + dy)
        );
        if (obj?.activity) {
          const center = tileToWorldCenter(curTile.tx + dx, curTile.ty + dy);
          const d = Math.hypot(center.x - p.x, center.y - p.y);
          if (d < bestDist) {
            bestDist = d;
            const shortName = (obj.label ?? obj.activity).split("(")[0].trim();
            best = {
              label: `[E] ${shortName}`,
              x: center.x,
              y: center.y - 34,
              trigger: () => {
                if (!this.bridge) return;
                soundEngine.playClick();
                this.sparkleEmitter.emitParticleAt(center.x, center.y - 6, 4);
                this.bridge.emitInteraction({
                  kind: "activity",
                  activity: obj.activity as ActivityModalTarget,
                  label: obj.label,
                });
              },
            };
          }
        }
      }
    }

    return best;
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

  private runViewportCulling(): void {
    const view = this.cameras.main.worldView;
    const padded = createPaddedViewport(view.x, view.y, view.width, view.height);

    let visibleCount = 0;
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      const vis = isWithinViewport(p.bounds, padded);
      if (p.sprite.visible !== vis) p.sprite.setVisible(vis);
      if (p.shadow && p.shadow.visible !== vis) p.shadow.setVisible(vis);
      if (vis) visibleCount++;
    }
    this.visibleProps = visibleCount;
  }

  private emitTelemetry(deltaMs: number): void {
    if (!this.bridge) return;
    const weatherAlive = this.weatherEmitter?.getAliveParticleCount() ?? 0;
    this.bridge.emitTelemetry({
      locationKind: "outdoor",
      locationId: this.mapDef.id,
      zoneId: this.mapDef.id,
      locationName: this.mapDef.name,
      locationSubtitle: this.mapDef.subtitle,
      canDecorate: false,
      decorateMode: false,
      isTransitioning: this.isTransitioning,
      fps: Math.round(this.game.loop.actualFps),
      frameTimeMs: Number(deltaMs.toFixed(1)),
      visibleProps: this.visibleProps,
      totalProps: this.props.length,
      activeParticles:
        this.sparkleEmitter.getAliveParticleCount() + weatherAlive,
      playerTile: this.player.getTile(),
      playerDepth: Math.round(this.player.getDepth()),
      zoom: Number(this.logicalZoom.toFixed(2)),
      cameraFollow: this.cameraFollow,
      hoveredLabel: this.hoveredLabel,
      nearbyPromptLabel: this.nearbyInteract
        ? this.nearbyInteract.label.replace(/^\[E\]\s*/, "")
        : null,
      activeFieldActionLabel: this.activeFieldAction?.label ?? null,
    });
  }

  update(time: number, delta: number): void {
    if (this.doorCooldownMs > 0) {
      this.doorCooldownMs = Math.max(0, this.doorCooldownMs - delta);
    }

    if (!this.isTransitioning) {
      const canKeyAct = !this.inputBlocked && !this.isDomInputFocused();
      if (
        canKeyAct &&
        this.spaceKey &&
        Phaser.Input.Keyboard.JustDown(this.spaceKey)
      ) {
        if (this.player.jump()) {
          soundEngine.playJump();
        }
      }

      const dir = this.readKeyboardDir();
      if ((dir.dx !== 0 || dir.dy !== 0) && this.activeFieldAction) {
        // Moving cancels the current live field action cleanly
        this.activeFieldAction = null;
        this.actionGraphics?.clear();
        this.actionProgressText?.setVisible(false);
      }
      if (dir.dx !== 0 || dir.dy !== 0) {
        this.pendingWalk = null;
      }

      this.player.update(delta, dir, this.isWalkable, () => {
        const p = this.player.getPosition();
        this.sparkleEmitter.emitParticleAt(p.x, p.y - 2, 3);
        soundEngine.playLand();
      });

      // Check auto-walk arrival
      if (this.pendingWalk && !this.player.hasActivePath()) {
        const arrived = this.pendingWalk;
        this.pendingWalk = null;
        this.targetCursor.setVisible(false);
        this.executeArrivalAction(arrived.onArrive);
      }

      // Live field action visual & timer update
      this.updateFieldAction(time, delta);

      const playerPos = this.player.getPosition();
      this.dog.update(delta, this.isWalkable, playerPos);
      for (let i = 0; i < this.npcs.length; i++) {
        this.npcs[i].update(delta, this.isWalkable, playerPos);
      }

      // Proximity [E] prompt (hidden while doing a live field action)
      this.nearbyInteract =
        this.inputBlocked || this.activeFieldAction
          ? null
          : this.findNearbyInteractable();
      if (this.interactPrompt) {
        if (this.nearbyInteract) {
          const floatOffset = Math.sin(time * 0.005) * 2.5;
          this.interactPrompt
            .setText(this.nearbyInteract.label)
            .setPosition(
              this.nearbyInteract.x,
              this.nearbyInteract.y + floatOffset
            )
            .setVisible(true);
        } else {
          this.interactPrompt.setVisible(false);
        }
      }

      if (
        canKeyAct &&
        this.nearbyInteract &&
        this.eKey &&
        Phaser.Input.Keyboard.JustDown(this.eKey)
      ) {
        this.nearbyInteract.trigger();
      }

      if (this.targetCursor.visible) {
        if (
          Math.hypot(
            playerPos.x - this.targetCursor.x,
            playerPos.y - this.targetCursor.y
          ) < 10
        ) {
          this.targetCursor.setVisible(false);
        }
      }

      // Check portal & building door entrance triggers
      if (this.doorCooldownMs <= 0) {
        const curTile = this.player.getTile();
        const key = this.tileKey(curTile.tx, curTile.ty);
        const portal = this.portalTriggers.get(key);
        if (portal) {
          this.switchZone(portal.targetZone, portal.targetSpawn);
        } else {
          const trigger = this.doorTriggers.get(key);
          if (trigger) {
            soundEngine.playDoor();
            this.enterInterior(trigger.roomId, {
              tx: trigger.returnTx,
              ty: trigger.returnTy,
            });
          }
        }
      }
    }

    // Animate cozy nighttime fireflies
    if (
      this.currentTimeOfDay === "night" ||
      this.currentTimeOfDay === "sunset"
    ) {
      const sec = time / 1000;
      const baseAlpha = this.currentTimeOfDay === "night" ? 0.72 : 0.35;
      for (let i = 0; i < this.fireflies.length; i++) {
        const ff = this.fireflies[i];
        ff.dot.setPosition(
          ff.baseX + Math.cos(sec * ff.speed + ff.phase) * ff.radius,
          ff.baseY + Math.sin(sec * ff.speed * 0.8 + ff.phase) * (ff.radius * 0.65)
        );
        ff.dot.setAlpha(
          baseAlpha * (0.45 + 0.55 * Math.abs(Math.sin(sec * 2.1 + ff.phase)))
        );
      }
    }

    // Lightweight ambient weather particles (rain / breeze petals)
    if (this.weatherEmitter && this.currentWeather !== "clear") {
      const intervalMs = this.currentWeather === "rain" ? 110 : 280;
      this.weatherEmitAccumMs += delta;
      if (this.weatherEmitAccumMs >= intervalMs) {
        this.weatherEmitAccumMs = 0;
        const view = this.cameras.main.worldView;
        const rx = view.x + Math.random() * view.width;
        const ry = view.y + Math.random() * (view.height * 0.45);
        this.weatherEmitter.emitParticleAt(rx, ry, 1);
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
