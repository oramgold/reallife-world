import * as Phaser from "phaser";
import type {
  ActivityModalTarget,
  HomeActionKind,
  VisitHomeTarget,
  WorldCommand,
  WorldEventBridge,
} from "../bridge/worldEvents";
import { TELEMETRY_EMIT_INTERVAL_MS } from "../config/worldConstants";
import type { RoomId } from "../maps/interiors";
import { HOME_LIGHTING_META, type HomeLightingId } from "../systems/homeLiving";
import { soundEngine } from "../systems/soundEngine";
import {
  DIORAMA_ACTORS_KEY,
  DIORAMA_HEIGHT,
  DIORAMA_WIDTH,
} from "./DioramaScene";

type BoyFacing = "boy_down" | "boy_up" | "boy_left" | "boy_right";
type PetSpecies = "dog" | "cat";
type RoomAssetId = "room-home" | "room-cafe" | "room-workshop";

interface InteriorInitData {
  roomId: RoomId;
  returnTo: { sceneKey: string; tx: number; ty: number };
  visitTarget?: VisitHomeTarget;
}

interface RoomHotspot {
  id: string;
  label: string;
  nx: number;
  ny: number;
  radiusPx: number;
  action:
    | { kind: "exit" }
    | { kind: "activity"; activity: ActivityModalTarget; npcKey?: string }
    | { kind: "homeRest" };
}

interface RoomNpcSpec {
  frame: "npc_grandma" | "npc_baker" | "npc_chef" | "npc_craftsman";
  name: string;
  npcKey: string;
  nx: number;
  ny: number;
  lines: string[];
}

interface DioramaRoomConfig {
  roomId: RoomId;
  assetId: RoomAssetId;
  name: string;
  subtitle: string;
  defaultSpaceId: string | null;
  spawn: { nx: number; ny: number };
  diningTablePos?: { nx: number; ny: number };
  walkablePolygon: ReadonlyArray<readonly [number, number]>;
  hotspots: RoomHotspot[];
  npc?: RoomNpcSpec;
}

const FURNITURE_BADGE_MAP: Record<string, { emoji: string; label: string }> = {
  ITEM_TABLE: { emoji: "🪑", label: "원목 식탁" },
  ITEM_CHAIR: { emoji: "🪵", label: "원목 의자" },
  ITEM_LAMP: { emoji: "🏮", label: "무드등" },
  ITEM_PLANT: { emoji: "🪴", label: "화분" },
  ITEM_RUG: { emoji: "🧶", label: "러그" },
  ITEM_BOOKSHELF: { emoji: "📚", label: "책장" },
};

const HOME_WALKABLE: ReadonlyArray<readonly [number, number]> = [
  [0.34, 0.57],
  [0.54, 0.46],
  [0.68, 0.54],
  [0.61, 0.70],
  [0.48, 0.80],
  [0.35, 0.68],
];

const CAFE_WALKABLE: ReadonlyArray<readonly [number, number]> = [
  [0.43, 0.57],
  [0.57, 0.56],
  [0.67, 0.65],
  [0.48, 0.82],
  [0.35, 0.72],
];

const WORKSHOP_WALKABLE: ReadonlyArray<readonly [number, number]> = [
  [0.44, 0.54],
  [0.64, 0.62],
  [0.60, 0.82],
  [0.45, 0.78],
  [0.33, 0.66],
];

const DIORAMA_ROOMS: Record<RoomId, DioramaRoomConfig> = {
  interior_my_home: {
    roomId: "interior_my_home",
    assetId: "room-home",
    name: "우리 집 옥탑방",
    subtitle: "침대 휴식 · 책상 독서 · 부엌 요리 · 가구 꾸미기",
    defaultSpaceId: null,
    spawn: { nx: 0.48, ny: 0.72 },
    diningTablePos: { nx: 0.635, ny: 0.595 },
    walkablePolygon: HOME_WALKABLE,
    hotspots: [
      {
        id: "home-bed",
        label: "🛏️ 침대에서 꿀잠 휴식",
        nx: 0.30,
        ny: 0.50,
        radiusPx: 140,
        action: { kind: "homeRest" },
      },
      {
        id: "home-desk",
        label: "📚 책상에서 독서하기",
        nx: 0.47,
        ny: 0.45,
        radiusPx: 135,
        action: { kind: "activity", activity: "home-study" },
      },
      {
        id: "home-kitchen",
        label: "🍳 부엌에서 요리하기",
        nx: 0.70,
        ny: 0.46,
        radiusPx: 145,
        action: { kind: "activity", activity: "home-kitchen" },
      },
      {
        id: "home-exit",
        label: "🚪 골목으로 나가기",
        nx: 0.48,
        ny: 0.81,
        radiusPx: 110,
        action: { kind: "exit" },
      },
    ],
  },

  interior_neighbor_house: {
    roomId: "interior_neighbor_house",
    assetId: "room-home",
    name: "이웃 주민의 옥탑방",
    subtitle: "따뜻한 이웃집 방문 중 (방명록을 남길 수 있어요)",
    defaultSpaceId: null,
    spawn: { nx: 0.48, ny: 0.72 },
    diningTablePos: { nx: 0.635, ny: 0.595 },
    walkablePolygon: HOME_WALKABLE,
    npc: {
      frame: "npc_grandma",
      name: "이웃 할머니",
      npcKey: "npc.sora",
      nx: 0.56,
      ny: 0.58,
      lines: [
        "어서 오렴~ 차 한 잔 마시고 쉬다 가거라!",
        "우리 집 화분들이 오늘따라 싱싱하지?",
      ],
    },
    hotspots: [
      {
        id: "neighbor-exit",
        label: "🚪 골목으로 나가기",
        nx: 0.48,
        ny: 0.81,
        radiusPx: 115,
        action: { kind: "exit" },
      },
    ],
  },

  interior_cafe: {
    roomId: "interior_cafe",
    assetId: "room-cafe",
    name: "동네 로스트 카페",
    subtitle: "갓 내린 핸드드립 커피 · 따뜻한 담소와 간식",
    defaultSpaceId: "cafe-roastery",
    spawn: { nx: 0.46, ny: 0.75 },
    walkablePolygon: CAFE_WALKABLE,
    npc: {
      frame: "npc_baker",
      name: "카페 바리스타",
      npcKey: "npc.yeonwoo",
      nx: 0.58,
      ny: 0.54,
      lines: [
        "갓 볶은 원두 향이 참 좋죠? 어떤 메뉴로 드릴까요?",
        "창가 자리에 앉으면 하천 바람이 솔솔 들어와요.",
      ],
    },
    hotspots: [
      {
        id: "cafe-counter",
        label: "☕ 음료·요리 주문 및 공동부엌",
        nx: 0.58,
        ny: 0.52,
        radiusPx: 155,
        action: { kind: "activity", activity: "kitchen-dining" },
      },
      {
        id: "cafe-exit",
        label: "🚪 밖으로 나가기",
        nx: 0.41,
        ny: 0.81,
        radiusPx: 110,
        action: { kind: "exit" },
      },
    ],
  },

  interior_bakery: {
    roomId: "interior_bakery",
    assetId: "room-cafe",
    name: "동네 수제 빵집",
    subtitle: "바삭한 크루아상 · 단팥빵 · 직접 빵 굽기",
    defaultSpaceId: "haedeun-bakery",
    spawn: { nx: 0.46, ny: 0.75 },
    walkablePolygon: CAFE_WALKABLE,
    npc: {
      frame: "npc_baker",
      name: "제빵사 미나",
      npcKey: "npc.mina",
      nx: 0.44,
      ny: 0.54,
      lines: [
        "방금 오븐에서 꺼낸 따끈한 식빵이에요!",
        "당근이랑 밀가루만 있으면 근사한 빵을 구울 수 있어요.",
      ],
    },
    hotspots: [
      {
        id: "bakery-oven",
        label: "🥐 빵 굽기 & 요리하기",
        nx: 0.44,
        ny: 0.52,
        radiusPx: 160,
        action: { kind: "activity", activity: "cook" },
      },
      {
        id: "bakery-exit",
        label: "🚪 밖으로 나가기",
        nx: 0.41,
        ny: 0.81,
        radiusPx: 110,
        action: { kind: "exit" },
      },
    ],
  },

  interior_burger_shop: {
    roomId: "interior_burger_shop",
    assetId: "room-cafe",
    name: "동네 분식·간식집",
    subtitle: "따끈한 어묵 국물 · 떡볶이 · 함께 식사 모임",
    defaultSpaceId: "haedeun-burger-shop",
    spawn: { nx: 0.46, ny: 0.75 },
    walkablePolygon: CAFE_WALKABLE,
    npc: {
      frame: "npc_chef",
      name: "분식집 사장님",
      npcKey: "npc.minjae",
      nx: 0.52,
      ny: 0.54,
      lines: [
        "어서 와! 오늘 떡볶이 양념이 기가 막히게 됐어!",
        "이웃들이랑 같이 나눠 먹으면 더 맛있지~",
      ],
    },
    hotspots: [
      {
        id: "burger-counter",
        label: "🍢 분식·식사 모임 열기",
        nx: 0.52,
        ny: 0.52,
        radiusPx: 160,
        action: { kind: "activity", activity: "kitchen-dining" },
      },
      {
        id: "burger-exit",
        label: "🚪 밖으로 나가기",
        nx: 0.41,
        ny: 0.81,
        radiusPx: 110,
        action: { kind: "exit" },
      },
    ],
  },

  interior_workshop: {
    roomId: "interior_workshop",
    assetId: "room-workshop",
    name: "동네 목공·문방구 공방",
    subtitle: "원목 가구 제작 · 종이 공예 · 마을 의뢰 제작",
    defaultSpaceId: "haedeun-workshop",
    spawn: { nx: 0.52, ny: 0.75 },
    walkablePolygon: WORKSHOP_WALKABLE,
    npc: {
      frame: "npc_craftsman",
      name: "도윤 장인",
      npcKey: "npc.doyun",
      nx: 0.41,
      ny: 0.54,
      lines: [
        "나무 결을 잘 살려서 다듬어야 튼튼한 가구가 나오지.",
        "목재가 모이면 마이홈에 놓을 식탁을 만들어 보게!",
      ],
    },
    hotspots: [
      {
        id: "workshop-bench",
        label: "🪚 목공 작업대 (제작하기)",
        nx: 0.40,
        ny: 0.53,
        radiusPx: 165,
        action: { kind: "activity", activity: "workshop" },
      },
      {
        id: "workshop-shelf",
        label: "📋 마을 의뢰 게시판",
        nx: 0.62,
        ny: 0.52,
        radiusPx: 145,
        action: { kind: "activity", activity: "order-board" },
      },
      {
        id: "workshop-exit",
        label: "🚪 밖으로 나가기",
        nx: 0.56,
        ny: 0.83,
        radiusPx: 115,
        action: { kind: "exit" },
      },
    ],
  },
};

function isPointInPolygon(
  x: number,
  y: number,
  poly: ReadonlyArray<readonly [number, number]>
): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function closestPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { x: number; y: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return { x: ax, y: ay };
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return { x: ax + t * dx, y: ay + t * dy };
}

function clampToWalkable(
  nx: number,
  ny: number,
  poly: ReadonlyArray<readonly [number, number]>,
  centerNx: number,
  centerNy: number
): { nx: number; ny: number } {
  if (isPointInPolygon(nx, ny, poly)) return { nx, ny };
  let best = { x: poly[0][0], y: poly[0][1] };
  let bestDistSq = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const pt = closestPointOnSegment(nx, ny, a[0], a[1], b[0], b[1]);
    const dSq = (pt.x - nx) ** 2 + (pt.y - ny) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = pt;
    }
  }
  return {
    nx: best.x + (centerNx - best.x) * 0.04,
    ny: best.y + (centerNy - best.y) * 0.04,
  };
}

export class DioramaInteriorScene extends Phaser.Scene {
  private room: DioramaRoomConfig = DIORAMA_ROOMS.interior_my_home;
  private returnTo: { sceneKey: string; tx: number; ty: number } = {
    sceneKey: "DioramaScene",
    tx: 13,
    ty: 9,
  };
  private visitTarget?: VisitHomeTarget;
  private activeSpaceId: string | null = null;

  private boy!: Phaser.GameObjects.Image;
  private boyShadow!: Phaser.GameObjects.Ellipse;
  private pet!: Phaser.GameObjects.Image;
  private petShadow!: Phaser.GameObjects.Ellipse;
  private npcSprite?: Phaser.GameObjects.Image;
  private npcBubble?: Phaser.GameObjects.Text;
  private clickMarker!: Phaser.GameObjects.Arc;
  private promptText!: Phaser.GameObjects.Text;
  private lightingOverlay?: Phaser.GameObjects.Rectangle;
  private platedDishBadge?: Phaser.GameObjects.Text;
  private placementContainer?: Phaser.GameObjects.Container;

  private boyX = DIORAMA_WIDTH * 0.48;
  private boyY = DIORAMA_HEIGHT * 0.72;
  private boyFacing: BoyFacing = "boy_up";
  private walkTarget: { x: number; y: number } | null = null;
  private walkPhase = 0;
  private jumpZ = 0;
  private jumpVz = 0;

  private petSpecies: PetSpecies = "dog";
  private petX = DIORAMA_WIDTH * 0.54;
  private petY = DIORAMA_HEIGHT * 0.74;
  private petFacingRight = false;
  private petPhase = 0;

  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd?: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };
  private spaceKey?: Phaser.Input.Keyboard.Key;
  private eKey?: Phaser.Input.Keyboard.Key;
  private escKey?: Phaser.Input.Keyboard.Key;

  private bridge?: WorldEventBridge;
  private unsubscribeCommand?: () => void;
  private inputBlocked = false;
  private isTransitioning = false;
  private decorateMode = false;
  private decorateAsset = "ITEM_TABLE";
  private placements: Array<{ id: string; asset: string; tx: number; ty: number }> = [];

  private activeHomeAction: {
    actionKind: HomeActionKind;
    label: string;
    metaKey?: string;
    elapsedMs: number;
    durationMs: number;
    barBg: Phaser.GameObjects.Rectangle;
    barFill: Phaser.GameObjects.Rectangle;
    barLabel: Phaser.GameObjects.Text;
  } | null = null;

  private userZoomMult = 1.0;
  private hoveredLabel: string | null = null;
  private nearbyHotspot: RoomHotspot | null = null;
  private telemetryTimerMs = 0;
  private npcChatterTimerMs = 0;

  constructor() {
    super({ key: "InteriorScene" });
  }

  init(data: InteriorInitData): void {
    this.room = DIORAMA_ROOMS[data.roomId] ?? DIORAMA_ROOMS.interior_my_home;
    this.returnTo = data.returnTo ?? { sceneKey: "DioramaScene", tx: 13, ty: 9 };
    this.visitTarget = data.visitTarget;
    this.activeSpaceId =
      data.visitTarget?.spaceId ?? this.room.defaultSpaceId ?? null;
    this.isTransitioning = false;
    this.decorateMode = false;
    this.walkTarget = null;
    this.hoveredLabel = null;
    this.placements = [];
    this.activeHomeAction = null;
  }

  preload(): void {
    const bgKey = `diorama_${this.room.assetId}_bg`;
    if (!this.textures.exists(bgKey)) {
      this.load.image(bgKey, `/assets/diorama/${this.room.assetId}-bg.jpg`);
    }
    if (!this.textures.exists(DIORAMA_ACTORS_KEY)) {
      this.load.atlas(
        DIORAMA_ACTORS_KEY,
        "/assets/diorama/diorama-actors.png",
        "/assets/diorama/diorama-actors.json"
      );
    }
  }

  create(): void {
    this.bridge = this.registry.get("bridge") as WorldEventBridge | undefined;
    this.inputBlocked = Boolean(this.registry.get("inputBlocked"));
    const savedSpecies = this.registry.get("petSpecies") as PetSpecies | undefined;
    if (savedSpecies === "cat" || savedSpecies === "dog") {
      this.petSpecies = savedSpecies;
    }

    this.boyX = this.room.spawn.nx * DIORAMA_WIDTH;
    this.boyY = this.room.spawn.ny * DIORAMA_HEIGHT;
    this.petX = Math.min(DIORAMA_WIDTH * 0.85, this.boyX + 86);
    this.petY = Math.min(DIORAMA_HEIGHT * 0.88, this.boyY + 14);

    // 1. Cutaway paper-cutout room background
    const bgKey = `diorama_${this.room.assetId}_bg`;
    if (this.textures.exists(bgKey)) {
      this.add
        .image(DIORAMA_WIDTH / 2, DIORAMA_HEIGHT / 2, bgKey)
        .setDisplaySize(DIORAMA_WIDTH, DIORAMA_HEIGHT)
        .setDepth(0);
    } else {
      this.add
        .rectangle(
          DIORAMA_WIDTH / 2,
          DIORAMA_HEIGHT / 2,
          DIORAMA_WIDTH,
          DIORAMA_HEIGHT,
          0xf3e7d3
        )
        .setDepth(0);
    }

    // 2. Placed furniture badge container
    this.placementContainer = this.add.container(0, 0).setDepth(320);

    // 3. Optional room shopkeeper / neighbor NPC
    if (this.room.npc) {
      const npc = this.room.npc;
      const nx = npc.nx * DIORAMA_WIDTH;
      const ny = npc.ny * DIORAMA_HEIGHT;
      const hasNpcFrame =
        this.textures.exists(DIORAMA_ACTORS_KEY) &&
        this.textures.get(DIORAMA_ACTORS_KEY).has(npc.frame);
      if (hasNpcFrame) {
        this.add
          .ellipse(nx, ny - 4, 82, 24, 0x4a2f1d, 0.24)
          .setDepth(ny - 1);
        this.npcSprite = this.add
          .image(nx, ny, DIORAMA_ACTORS_KEY, npc.frame)
          .setOrigin(0.5, 0.98)
          .setScale(0.92)
          .setDepth(ny)
          .setInteractive({ useHandCursor: true });
        this.npcSprite.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
          pointer.event.stopPropagation();
          soundEngine.playClick();
          this.bridge?.emitInteraction({
            kind: "activity",
            activity: "npc",
            npcKey: npc.npcKey,
            label: npc.name,
          });
        });

        this.npcBubble = this.add
          .text(nx, ny - 195, npc.lines[0], {
            fontFamily: "system-ui, -apple-system, sans-serif",
            fontSize: "19px",
            fontStyle: "bold",
            color: "#4a2f1d",
            backgroundColor: "#fffaf0f2",
            padding: { x: 12, y: 6 },
          })
          .setOrigin(0.5, 1)
          .setDepth(9000);
      }
    }

    // 4. Hotspot pills (subtle warm paper badges so indoor actions are effortless to discover)
    for (const h of this.room.hotspots) {
      const hx = h.nx * DIORAMA_WIDTH;
      const hy = h.ny * DIORAMA_HEIGHT;
      const badge = this.add
        .text(hx, hy, h.label, {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "18px",
          fontStyle: "bold",
          color: "#4a2f1d",
          backgroundColor: "#fbf6eee8",
          padding: { x: 10, y: 5 },
        })
        .setOrigin(0.5, 0.5)
        .setDepth(8200)
        .setInteractive({ useHandCursor: true });

      badge.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        if (this.decorateMode) return;
        soundEngine.playClick();
        this.triggerHotspot(h);
      });
    }

    // 5. Destination marker + Boy + Companion Pet
    this.clickMarker = this.add
      .circle(this.boyX, this.boyY, 18, 0xf6ebd9, 0)
      .setStrokeStyle(3, 0x5b3a29, 0.72)
      .setDepth(15)
      .setVisible(false);

    this.boyShadow = this.add
      .ellipse(this.boyX, this.boyY - 4, 92, 28, 0x4a2f1d, 0.28)
      .setDepth(this.boyY - 1);

    this.boy = this.add
      .image(this.boyX, this.boyY, DIORAMA_ACTORS_KEY, this.boyFacing)
      .setOrigin(0.5, 0.98)
      .setDepth(this.boyY);

    this.petShadow = this.add
      .ellipse(this.petX, this.petY - 3, 68, 20, 0x4a2f1d, 0.24)
      .setDepth(this.petY - 1);

    this.pet = this.add
      .image(this.petX, this.petY, DIORAMA_ACTORS_KEY, this.resolvePetFrame())
      .setOrigin(0.5, 0.98)
      .setDepth(this.petY)
      .setInteractive({ useHandCursor: true });
    this.pet.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      soundEngine.playClick();
      this.bridge?.emitInteraction({
        kind: "activity",
        activity: "pet",
        label: this.petSpecies === "cat" ? "반려 고양이" : "반려 강아지",
      });
    });

    // 6. Floating [E] prompt & Lighting overlay
    this.promptText = this.add
      .text(0, 0, "", {
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: "21px",
        fontStyle: "bold",
        color: "#4a2f1d",
        backgroundColor: "#fbf6eef2",
        padding: { x: 14, y: 7 },
      })
      .setOrigin(0.5, 1)
      .setDepth(9200)
      .setVisible(false);

    this.lightingOverlay = this.add
      .rectangle(
        DIORAMA_WIDTH / 2,
        DIORAMA_HEIGHT / 2,
        DIORAMA_WIDTH * 2,
        DIORAMA_HEIGHT * 2,
        0xffb86b,
        0.06
      )
      .setDepth(8700);

    this.setupCamera();
    this.setupInput();
    this.setupBridge();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubscribeCommand?.();
      this.scale.off("resize", this.handleScaleResize);
    });

    this.syncActorVisuals(0, 0, 0);
    this.cameras.main.fadeIn(180, 243, 231, 211);

    this.bridge?.emitInteraction({
      kind: "roomEntered",
      roomId: this.room.roomId,
      spaceId: this.activeSpaceId,
    });
    this.emitTelemetry(16.67);
  }

  private resolvePetFrame(): string {
    const dir = this.petFacingRight ? "right" : "left";
    const desired = `${this.petSpecies}_${dir}`;
    if (
      this.textures.exists(DIORAMA_ACTORS_KEY) &&
      this.textures.get(DIORAMA_ACTORS_KEY).has(desired)
    ) {
      return desired;
    }
    return `dog_${dir}`;
  }

  private setupCamera(): void {
    const cam = this.cameras.main;
    cam.setBackgroundColor("#f3e7d3");
    cam.setBounds(0, 0, DIORAMA_WIDTH, DIORAMA_HEIGHT);
    this.fitCamera();
    this.scale.on("resize", this.handleScaleResize);
  }

  private handleScaleResize = (): void => {
    if (!this.scene.isActive("InteriorScene")) return;
    this.fitCamera();
  };

  private fitCamera(): void {
    const cam = this.cameras.main;
    const baseFit = Math.min(
      cam.width / DIORAMA_WIDTH,
      cam.height / DIORAMA_HEIGHT
    );
    cam.setZoom(baseFit * this.userZoomMult);
    cam.centerOn(DIORAMA_WIDTH / 2, DIORAMA_HEIGHT / 2);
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
      this.escKey = this.input.keyboard.addKey(
        Phaser.Input.Keyboard.KeyCodes.ESC,
        false
      );
    }

    this.input.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      if (this.decorateMode) {
        const badge = FURNITURE_BADGE_MAP[this.decorateAsset] ?? {
          emoji: "🪑",
          label: this.decorateAsset,
        };
        this.hoveredLabel = `${badge.emoji} ${badge.label} — 바닥을 클릭해 배치`;
        return;
      }
      const hovered = this.room.hotspots.find((h) => {
        return (
          Math.hypot(wp.x - h.nx * DIORAMA_WIDTH, wp.y - h.ny * DIORAMA_HEIGHT) <=
          h.radiusPx * 0.72
        );
      });
      this.hoveredLabel = hovered ? hovered.label : null;
    });

    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (this.isTransitioning || this.inputBlocked) return;
      const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);

      if (
        this.decorateMode &&
        this.room.roomId === "interior_my_home" &&
        !this.visitTarget &&
        this.activeSpaceId
      ) {
        const clamped = clampToWalkable(
          wp.x / DIORAMA_WIDTH,
          wp.y / DIORAMA_HEIGHT,
          this.room.walkablePolygon,
          this.room.spawn.nx,
          this.room.spawn.ny
        );
        const tx = Math.max(1, Math.min(10, Math.round(clamped.nx * 12)));
        const ty = Math.max(1, Math.min(8, Math.round(clamped.ny * 10)));
        soundEngine.playClick();
        this.bridge?.emitInteraction({
          kind: "placeFurniture",
          roomId: this.room.roomId,
          spaceId: this.activeSpaceId,
          asset: this.decorateAsset,
          tx,
          ty,
        });
        return;
      }

      const clamped = clampToWalkable(
        wp.x / DIORAMA_WIDTH,
        wp.y / DIORAMA_HEIGHT,
        this.room.walkablePolygon,
        this.room.spawn.nx,
        this.room.spawn.ny
      );
      this.walkTarget = {
        x: clamped.nx * DIORAMA_WIDTH,
        y: clamped.ny * DIORAMA_HEIGHT,
      };
      this.clickMarker
        .setPosition(this.walkTarget.x, this.walkTarget.y)
        .setVisible(true);
    });
  }

  private setupBridge(): void {
    if (!this.bridge) return;
    this.unsubscribeCommand = this.bridge.onCommand((cmd: WorldCommand) => {
      if (!this.scene.isActive("InteriorScene")) return;
      if (cmd.type === "exitRoom") {
        this.exitToOutdoor();
      } else if (cmd.type === "setInputBlocked") {
        this.inputBlocked = cmd.blocked;
        this.registry.set("inputBlocked", cmd.blocked);
      } else if (cmd.type === "setDecorateMode") {
        this.decorateMode =
          cmd.enabled &&
          this.room.roomId === "interior_my_home" &&
          !this.visitTarget;
        if (cmd.asset) this.decorateAsset = cmd.asset;
        this.emitTelemetry(16.67);
      } else if (cmd.type === "syncRoomPlacements") {
        if (cmd.roomId === this.room.roomId) {
          this.activeSpaceId = cmd.spaceId;
          this.placements = cmd.placements;
          this.renderPlacements();
          this.emitTelemetry(16.67);
        }
      } else if (cmd.type === "furniturePlaced") {
        if (cmd.spaceId === this.activeSpaceId) {
          this.placements = [
            ...this.placements.filter((p) => p.id !== cmd.placement.id),
            cmd.placement,
          ];
          this.renderPlacements();
        }
      } else if (cmd.type === "setHomeVisuals") {
        this.applyHomeVisuals(cmd.lightingId, cmd.platedDish);
      } else if (cmd.type === "startHomeAction") {
        this.startHomeActionBar(
          cmd.actionKind,
          cmd.durationMs,
          cmd.label,
          cmd.metaKey
        );
      } else if (cmd.type === "setPetAdopted") {
        if (cmd.species) {
          this.petSpecies = cmd.species;
          this.registry.set("petSpecies", cmd.species);
          this.pet?.setFrame(this.resolvePetFrame());
        }
      } else if (cmd.type === "zoom") {
        this.userZoomMult = Phaser.Math.Clamp(
          this.userZoomMult + cmd.delta,
          1.0,
          1.6
        );
        this.fitCamera();
      } else if (cmd.type === "resetCamera") {
        this.userZoomMult = 1.0;
        this.fitCamera();
      } else if (cmd.type === "triggerJump") {
        if (!this.isTransitioning && !this.inputBlocked && this.jumpZ <= 0.5) {
          this.jumpVz = 500;
          this.jumpZ = 1;
          soundEngine.playJump();
        }
      } else if (cmd.type === "triggerInteract") {
        if (this.nearbyHotspot) {
          this.triggerHotspot(this.nearbyHotspot);
        }
      } else if (cmd.type === "showFloatingText") {
        this.spawnFloatingText(cmd.text, cmd.color);
      } else if (cmd.type === "playCelebration") {
        this.spawnFloatingText("✨", "#ffe58f");
      }
    });
  }

  private applyHomeVisuals(
    lightingId: HomeLightingId,
    platedDish: { label: string; emoji: string } | null
  ): void {
    const meta = HOME_LIGHTING_META[lightingId] ?? HOME_LIGHTING_META.warm;
    this.lightingOverlay?.setFillStyle(meta.overlayColor, meta.overlayAlpha);

    this.platedDishBadge?.destroy();
    this.platedDishBadge = undefined;
    if (platedDish && this.room.diningTablePos) {
      this.platedDishBadge = this.add
        .text(
          this.room.diningTablePos.nx * DIORAMA_WIDTH,
          this.room.diningTablePos.ny * DIORAMA_HEIGHT,
          `${platedDish.emoji} ${platedDish.label}`,
          {
            fontFamily: "system-ui, -apple-system, sans-serif",
            fontSize: "19px",
            fontStyle: "bold",
            color: "#4a2f1d",
            backgroundColor: "#fff8eaf5",
            padding: { x: 10, y: 5 },
          }
        )
        .setOrigin(0.5, 0.5)
        .setDepth(8300);
    }
  }

  private renderPlacements(): void {
    if (!this.placementContainer) return;
    this.placementContainer.removeAll(true);
    for (const p of this.placements) {
      const badge = FURNITURE_BADGE_MAP[p.asset] ?? {
        emoji: "🪑",
        label: p.asset,
      };
      const rawNx = Phaser.Math.Clamp(p.tx / 12, 0.34, 0.66);
      const rawNy = Phaser.Math.Clamp(p.ty / 10, 0.48, 0.78);
      const clamped = clampToWalkable(
        rawNx,
        rawNy,
        this.room.walkablePolygon,
        this.room.spawn.nx,
        this.room.spawn.ny
      );
      const pill = this.add
        .text(
          clamped.nx * DIORAMA_WIDTH,
          clamped.ny * DIORAMA_HEIGHT,
          `${badge.emoji} ${badge.label}`,
          {
            fontFamily: "system-ui, -apple-system, sans-serif",
            fontSize: "17px",
            fontStyle: "bold",
            color: "#4a2f1d",
            backgroundColor: "#f8eedcf0",
            padding: { x: 8, y: 4 },
          }
        )
        .setOrigin(0.5, 0.5);
      this.placementContainer.add(pill);
    }
  }

  private startHomeActionBar(
    actionKind: HomeActionKind,
    durationMs: number,
    label: string,
    metaKey?: string
  ): void {
    if (this.activeHomeAction) return;
    const bx = this.boyX;
    const by = this.boyY - 210;
    const barBg = this.add
      .rectangle(bx, by, 210, 16, 0x3f2818, 0.85)
      .setDepth(9500);
    const barFill = this.add
      .rectangle(bx - 101, by, 4, 10, 0xf6c453, 1)
      .setOrigin(0, 0.5)
      .setDepth(9501);
    const barLabel = this.add
      .text(bx, by - 22, label, {
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: "20px",
        fontStyle: "bold",
        color: "#fffaf0",
        stroke: "#3f2818",
        strokeThickness: 5,
      })
      .setOrigin(0.5, 1)
      .setDepth(9502);

    this.activeHomeAction = {
      actionKind,
      label,
      metaKey,
      elapsedMs: 0,
      durationMs: Math.max(800, durationMs),
      barBg,
      barFill,
      barLabel,
    };
    this.emitTelemetry(16.67);
  }

  private triggerHotspot(h: RoomHotspot): void {
    if (h.action.kind === "exit") {
      this.exitToOutdoor();
    } else if (h.action.kind === "homeRest") {
      this.startHomeActionBar("rest", 2200, "🛏️ 침대에서 꿀잠 휴식 중");
    } else if (h.action.kind === "activity") {
      this.bridge?.emitInteraction({
        kind: "activity",
        activity: h.action.activity,
        npcKey: h.action.npcKey,
        label: h.label,
      });
    }
  }

  private exitToOutdoor(): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    soundEngine.playDoor();
    const cam = this.cameras.main;
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.wake(this.returnTo.sceneKey);
      this.scene.stop("InteriorScene");
    });
    cam.fadeOut(180, 243, 231, 211);
  }

  private spawnFloatingText(text: string, color = "#ffe58f"): void {
    const label = this.add
      .text(this.boyX, this.boyY - 210, text, {
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: "24px",
        fontStyle: "bold",
        color,
        stroke: "#4a2f1d",
        strokeThickness: 5,
      })
      .setOrigin(0.5, 1)
      .setDepth(9600);
    this.tweens.add({
      targets: label,
      y: this.boyY - 275,
      alpha: 0,
      duration: 1400,
      ease: "Cubic.easeOut",
      onComplete: () => label.destroy(),
    });
  }

  private syncActorVisuals(
    boyBobY: number,
    petBobY: number,
    boyTiltRad: number
  ): void {
    const scale = 0.96;
    this.boyShadow
      .setPosition(this.boyX, this.boyY - 4)
      .setScale(scale)
      .setDepth(this.boyY - 1);
    this.boy
      .setPosition(this.boyX, this.boyY + boyBobY - this.jumpZ)
      .setScale(scale)
      .setRotation(boyTiltRad)
      .setDepth(this.boyY);

    this.petShadow
      .setPosition(this.petX, this.petY - 3)
      .setScale(0.92)
      .setDepth(this.petY - 1);
    this.pet
      .setPosition(this.petX, this.petY + petBobY)
      .setScale(0.92)
      .setDepth(this.petY);
  }

  private emitTelemetry(deltaMs: number): void {
    if (!this.bridge) return;
    const isMyHome =
      this.room.roomId === "interior_my_home" && !this.visitTarget;
    this.bridge.emitTelemetry({
      locationKind: "interior",
      locationId: this.room.roomId,
      activeInteriorSpaceId: this.activeSpaceId,
      locationName: this.visitTarget
        ? `${this.visitTarget.ownerName}님의 집`
        : this.room.name,
      locationSubtitle: this.visitTarget
        ? this.visitTarget.title
        : this.room.subtitle,
      canDecorate: isMyHome,
      decorateMode: this.decorateMode,
      isTransitioning: this.isTransitioning,
      fps: Math.round(this.game.loop.actualFps || 60),
      frameTimeMs: Number(deltaMs.toFixed(1)),
      visibleProps: this.room.hotspots.length + this.placements.length,
      totalProps: this.room.hotspots.length + this.placements.length,
      activeParticles: 0,
      playerTile: {
        tx: Math.round((this.boyX / DIORAMA_WIDTH) * 12),
        ty: Math.round((this.boyY / DIORAMA_HEIGHT) * 10),
      },
      playerDepth: Math.round(this.boyY),
      zoom: Number(this.userZoomMult.toFixed(2)),
      cameraFollow: false,
      hoveredLabel: this.hoveredLabel,
      nearbyPromptLabel: this.nearbyHotspot ? this.nearbyHotspot.label : null,
      activeFieldActionLabel: this.activeHomeAction?.label ?? null,
    });
  }

  update(time: number, delta: number): void {
    const dt = Math.min(delta, 50) / 1000;

    // Gentle breathing sway for indoor NPC
    if (this.npcSprite && this.room.npc) {
      const sway = Math.sin(time * 0.0028) * 0.025;
      this.npcSprite.setRotation(sway);
      this.npcChatterTimerMs += delta;
      if (this.npcChatterTimerMs >= 7500 && this.npcBubble) {
        this.npcChatterTimerMs = 0;
        const lines = this.room.npc.lines;
        const nextIdx =
          (lines.indexOf(this.npcBubble.text) + 1) % lines.length;
        this.npcBubble.setText(lines[nextIdx]);
      }
    }

    // Active home action progress bar
    if (this.activeHomeAction) {
      this.activeHomeAction.elapsedMs += delta;
      const ratio = Math.min(
        1,
        this.activeHomeAction.elapsedMs / this.activeHomeAction.durationMs
      );
      this.activeHomeAction.barFill.width = Math.max(4, 202 * ratio);
      if (ratio >= 1) {
        const done = this.activeHomeAction;
        done.barBg.destroy();
        done.barFill.destroy();
        done.barLabel.destroy();
        this.activeHomeAction = null;
        this.bridge?.emitInteraction({
          kind: "homeActionComplete",
          actionKind: done.actionKind,
          metaKey: done.metaKey,
        });
        this.emitTelemetry(delta);
      }
    }

    const canKeyAct =
      !this.isTransitioning &&
      !this.inputBlocked &&
      !this.activeHomeAction &&
      !this.isDomInputFocused();

    if (canKeyAct && this.escKey && Phaser.Input.Keyboard.JustDown(this.escKey)) {
      this.exitToOutdoor();
      return;
    }

    let dx = 0;
    let dy = 0;
    if (canKeyAct) {
      if (this.cursors?.left.isDown || this.wasd?.A.isDown) dx -= 1;
      if (this.cursors?.right.isDown || this.wasd?.D.isDown) dx += 1;
      if (this.cursors?.up.isDown || this.wasd?.W.isDown) dy -= 1;
      if (this.cursors?.down.isDown || this.wasd?.S.isDown) dy += 1;

      if (
        this.spaceKey &&
        Phaser.Input.Keyboard.JustDown(this.spaceKey) &&
        this.jumpZ <= 0.5
      ) {
        this.jumpVz = 500;
        this.jumpZ = 1;
        soundEngine.playJump();
      }
    }

    const speed = 300;
    let moved = false;
    if (dx !== 0 || dy !== 0) {
      this.walkTarget = null;
      this.clickMarker.setVisible(false);
      const len = Math.hypot(dx, dy) || 1;
      const nx = this.boyX + (dx / len) * speed * dt;
      const ny = this.boyY + (dy / len) * speed * 0.72 * dt;
      if (
        isPointInPolygon(
          nx / DIORAMA_WIDTH,
          this.boyY / DIORAMA_HEIGHT,
          this.room.walkablePolygon
        )
      ) {
        this.boyX = nx;
        moved = true;
      }
      if (
        isPointInPolygon(
          this.boyX / DIORAMA_WIDTH,
          ny / DIORAMA_HEIGHT,
          this.room.walkablePolygon
        )
      ) {
        this.boyY = ny;
        moved = true;
      }
    } else if (this.walkTarget && !this.isTransitioning) {
      const tdx = this.walkTarget.x - this.boyX;
      const tdy = this.walkTarget.y - this.boyY;
      const dist = Math.hypot(tdx, tdy);
      const step = speed * dt;
      if (dist <= step) {
        this.boyX = this.walkTarget.x;
        this.boyY = this.walkTarget.y;
        this.walkTarget = null;
        this.clickMarker.setVisible(false);
      } else {
        this.boyX += (tdx / dist) * step;
        this.boyY += (tdy / dist) * step;
        dx = tdx;
        dy = tdy;
        moved = true;
      }
    }

    if (moved) {
      const nextFacing: BoyFacing =
        Math.abs(dx) > Math.abs(dy)
          ? dx > 0
            ? "boy_right"
            : "boy_left"
          : dy > 0
            ? "boy_down"
            : "boy_up";
      if (nextFacing !== this.boyFacing) {
        this.boyFacing = nextFacing;
        this.boy.setFrame(this.boyFacing);
      }
      this.walkPhase += 13.5 * dt;
    } else {
      this.walkPhase = 0;
    }

    if (this.jumpZ > 0 || this.jumpVz > 0) {
      this.jumpZ += this.jumpVz * dt;
      this.jumpVz -= 1850 * dt;
      if (this.jumpZ <= 0) {
        this.jumpZ = 0;
        this.jumpVz = 0;
        soundEngine.playLand();
      }
    }

    // Companion pet follow
    const pdx = this.boyX - this.petX;
    const pdy = this.boyY - this.petY;
    const pdist = Math.hypot(pdx, pdy);
    let petBobY = 0;
    if (pdist > 110) {
      const step = Math.min(260 * dt, pdist - 96);
      const clamped = clampToWalkable(
        (this.petX + (pdx / pdist) * step) / DIORAMA_WIDTH,
        (this.petY + (pdy / pdist) * step) / DIORAMA_HEIGHT,
        this.room.walkablePolygon,
        this.room.spawn.nx,
        this.room.spawn.ny
      );
      this.petX = clamped.nx * DIORAMA_WIDTH;
      this.petY = clamped.ny * DIORAMA_HEIGHT;
      const nextRight = pdx >= 0;
      if (nextRight !== this.petFacingRight) {
        this.petFacingRight = nextRight;
        this.pet.setFrame(this.resolvePetFrame());
      }
      this.petPhase += 14 * dt;
      petBobY = -Math.abs(Math.sin(this.petPhase)) * 6;
    } else {
      this.petPhase = 0;
    }

    const stride = moved && this.jumpZ <= 0 ? Math.sin(this.walkPhase) : 0;
    const boyBobY = -Math.abs(stride) * 8;
    const boyTiltRad = stride * 0.05;
    this.syncActorVisuals(boyBobY, petBobY, boyTiltRad);

    // Nearby hotspot prompt
    let best: RoomHotspot | null = null;
    let bestDist = Infinity;
    for (const h of this.room.hotspots) {
      const d = Math.hypot(
        this.boyX - h.nx * DIORAMA_WIDTH,
        this.boyY - h.ny * DIORAMA_HEIGHT
      );
      if (d < h.radiusPx && d < bestDist) {
        bestDist = d;
        best = h;
      }
    }
    this.nearbyHotspot = best;
    if (best && !this.inputBlocked && !this.decorateMode) {
      this.promptText
        .setText(`[E] ${best.label}`)
        .setPosition(
          best.nx * DIORAMA_WIDTH,
          best.ny * DIORAMA_HEIGHT - 54 + Math.sin(time * 0.005) * 4
        )
        .setVisible(true);
      if (canKeyAct && this.eKey && Phaser.Input.Keyboard.JustDown(this.eKey)) {
        soundEngine.playClick();
        this.triggerHotspot(best);
      }
    } else {
      this.promptText.setVisible(false);
    }

    this.telemetryTimerMs += delta;
    if (this.telemetryTimerMs >= TELEMETRY_EMIT_INTERVAL_MS) {
      this.telemetryTimerMs = 0;
      this.emitTelemetry(delta);
    }
  }
}
