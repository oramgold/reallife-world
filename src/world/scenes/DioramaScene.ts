import * as Phaser from "phaser";
import type {
  ActivityModalTarget,
  FieldActionKind,
  VisitHomeTarget,
  WorldCommand,
  WorldEventBridge,
} from "../bridge/worldEvents";
import { TELEMETRY_EMIT_INTERVAL_MS } from "../config/worldConstants";
import type { RoomId } from "../maps/interiors";
import type { OutdoorZoneId } from "../maps/villageMap";
import {
  getAtmosphereVisuals,
  resolveRealtimeTimeOfDay,
  type TimeOfDay,
  type WeatherKind,
} from "../systems/atmosphere";
import { soundEngine } from "../systems/soundEngine";

export const DIORAMA_WIDTH = 1920;
export const DIORAMA_HEIGHT = 1080;
export const DIORAMA_ACTORS_KEY = "diorama_actors";

type BoyFacing = "boy_down" | "boy_up" | "boy_left" | "boy_right";
type PetSpecies = "dog" | "cat";
type NpcFrame = "npc_grandma" | "npc_baker" | "npc_chef" | "npc_craftsman";

export interface DioramaNpcSpec {
  id: string;
  frame: NpcFrame;
  name: string;
  npcKey: string;
  nx: number;
  ny: number;
  lines: string[];
}

export interface DioramaHotspot {
  id: string;
  title: string;
  speaker: string;
  dialogue: string;
  nx: number;
  ny: number;
  radiusPx: number;
  /** Optional game modal or interior room to trigger when integrated with WorldCanvas */
  activity?: ActivityModalTarget;
  npcKey?: string;
  interior?: RoomId;
}

export interface DioramaPortal {
  id: string;
  label: string;
  nx: number;
  ny: number;
  radiusPx: number;
  targetZone: OutdoorZoneId;
  targetSpawn: { nx: number; ny: number };
}

export interface DioramaZoneConfig {
  zoneId: OutdoorZoneId;
  assetId: "alley" | "residential" | "riverside" | "school" | "market";
  name: string;
  subtitle: string;
  spawn: { nx: number; ny: number };
  dogSpawn: { nx: number; ny: number };
  fgDepthNy: number;
  steamPoint?: { nx: number; ny: number };
  walkablePolygon: ReadonlyArray<readonly [number, number]>;
  hotspots: DioramaHotspot[];
  portals: DioramaPortal[];
  npcs: DioramaNpcSpec[];
}

export const DIORAMA_ZONES: Record<OutdoorZoneId, DioramaZoneConfig> = {
  "haedeun-town-2d": {
    zoneId: "haedeun-town-2d",
    assetId: "alley",
    name: "우리 동네 골목 광장",
    subtitle: "북: 주거지 골목 · 서: 전통시장 · 동: 초등학교 앞 · 남: 하천 산책로",
    spawn: { nx: 0.54, ny: 0.77 },
    dogSpawn: { nx: 0.60, ny: 0.79 },
    fgDepthNy: 0.875,
    steamPoint: { nx: 0.742, ny: 0.648 },
    walkablePolygon: [
      [0.47, 0.45],
      [0.54, 0.47],
      [0.57, 0.56],
      [0.68, 0.64],
      [0.64, 0.72],
      [0.65, 0.85],
      [0.74, 0.95],
      [0.42, 0.96],
      [0.27, 0.87],
      [0.24, 0.80],
      [0.31, 0.76],
      [0.37, 0.76],
      [0.46, 0.71],
      [0.49, 0.63],
      [0.46, 0.54],
    ],
    hotspots: [
      {
        id: "grandma",
        title: "평상 위 할머니",
        speaker: "동네 할머니",
        dialogue:
          "아이고, 강아지랑 산책 나왔니? 바람 선선할 때 붕어빵 하나 먹고 가렴~",
        nx: 0.405,
        ny: 0.645,
        radiusPx: 145,
        activity: "npc",
        npcKey: "npc.sora",
      },
      {
        id: "my-home",
        title: "우리 집 옥탑방 입장",
        speaker: "우리 집 (옥탑방)",
        dialogue: "옥상에 빨래가 뽀송하게 말라가고 있어요. 들어가서 방을 꾸밀 수 있어요.",
        nx: 0.255,
        ny: 0.65,
        radiusPx: 145,
        interior: "interior_my_home",
      },
      {
        id: "corner-shop",
        title: "동네 슈퍼마켓",
        speaker: "슈퍼마켓 사장님",
        dialogue: "어서 와! 방금 들어온 달콤한 귤이랑 간식 구경하고 가렴.",
        nx: 0.64,
        ny: 0.505,
        radiusPx: 170,
        activity: "market",
      },
      {
        id: "bungeoppang-cart",
        title: "붕어빵 포장마차",
        speaker: "붕어빵 리어카",
        dialogue: "김이 모락모락! 갓 구운 바삭한 팥붕어빵 3개에 2,000원이에요.",
        nx: 0.76,
        ny: 0.75,
        radiusPx: 175,
        activity: "kitchen-dining",
      },
    ],
    portals: [
      {
        id: "to-residential",
        label: "↑ 주거지 골목길",
        nx: 0.505,
        ny: 0.48,
        radiusPx: 75,
        targetZone: "moonlight-hill-2d",
        targetSpawn: { nx: 0.55, ny: 0.85 },
      },
      {
        id: "to-market",
        label: "← 전통 시장 거리",
        nx: 0.29,
        ny: 0.84,
        radiusPx: 75,
        targetZone: "riverside-market-2d",
        targetSpawn: { nx: 0.56, ny: 0.78 },
      },
      {
        id: "to-riverside",
        label: "↓ 하천 산책로",
        nx: 0.54,
        ny: 0.93,
        radiusPx: 75,
        targetZone: "coastal-walk-2d",
        targetSpawn: { nx: 0.60, ny: 0.66 },
      },
      {
        id: "to-school",
        label: "→ 초등학교 앞 거리",
        nx: 0.69,
        ny: 0.91,
        radiusPx: 75,
        targetZone: "pine-forest-2d",
        targetSpawn: { nx: 0.34, ny: 0.80 },
      },
    ],
    npcs: [
      {
        id: "alley-chef",
        frame: "npc_chef",
        name: "붕어빵 사장님",
        npcKey: "npc.minjae",
        nx: 0.67,
        ny: 0.72,
        lines: [
          "따끈한 팥붕어빵 방금 나왔어요!",
          "꼬리부터 먹을래, 머리부터 먹을래?",
        ],
      },
    ],
  },

  "moonlight-hill-2d": {
    zoneId: "moonlight-hill-2d",
    assetId: "residential",
    name: "주거지 골목길",
    subtitle: "윗집 옥탑방 · 이웃 한옥 대문 · 배달 자전거 & 평상 쉼터",
    spawn: { nx: 0.56, ny: 0.82 },
    dogSpawn: { nx: 0.62, ny: 0.84 },
    fgDepthNy: 0.885,
    walkablePolygon: [
      [0.49, 0.44],
      [0.56, 0.48],
      [0.59, 0.60],
      [0.71, 0.69],
      [0.74, 0.77],
      [0.67, 0.84],
      [0.71, 0.96],
      [0.34, 0.96],
      [0.37, 0.85],
      [0.49, 0.75],
      [0.52, 0.62],
      [0.48, 0.52],
    ],
    hotspots: [
      {
        id: "res-rooftop",
        title: "파란 대문 (마이홈)",
        speaker: "우리 집",
        dialogue: "벽돌집 파란 대문 앞이에요. 안으로 들어가서 휴식할 수 있어요.",
        nx: 0.36,
        ny: 0.78,
        radiusPx: 145,
        interior: "interior_my_home",
      },
      {
        id: "res-neighbor",
        title: "이웃 한옥집 방문",
        speaker: "이웃 주민의 집",
        dialogue: "기와 대문 너머로 따뜻한 밥 냄새가 나요. 이웃집에 놀러 가볼까요?",
        nx: 0.68,
        ny: 0.60,
        radiusPx: 155,
        interior: "interior_neighbor_house",
      },
      {
        id: "res-bike",
        title: "골목 배달 자전거",
        speaker: "동네 배달 자전거",
        dialogue: "자전거를 타고 이웃에게 따뜻한 도시락을 배달할 수 있어요.",
        nx: 0.85,
        ny: 0.82,
        radiusPx: 155,
        activity: "errand",
      },
    ],
    portals: [
      {
        id: "res-to-alley",
        label: "↓ 동네 골목 광장",
        nx: 0.53,
        ny: 0.93,
        radiusPx: 80,
        targetZone: "haedeun-town-2d",
        targetSpawn: { nx: 0.51, ny: 0.55 },
      },
      {
        id: "res-to-market",
        label: "↑ 시장 골목 계단",
        nx: 0.51,
        ny: 0.47,
        radiusPx: 75,
        targetZone: "riverside-market-2d",
        targetSpawn: { nx: 0.58, ny: 0.72 },
      },
    ],
    npcs: [
      {
        id: "res-grandma",
        frame: "npc_grandma",
        name: "골목 할머니",
        npcKey: "npc.sora",
        nx: 0.66,
        ny: 0.70,
        lines: [
          "산책 나왔니? 오늘 하늘이 참 맑구나~",
          "이웃집 대문도 한 번 들러 보렴!",
        ],
      },
    ],
  },

  "riverside-market-2d": {
    zoneId: "riverside-market-2d",
    assetId: "market",
    name: "전통 시장 거리",
    subtitle: "분식 할머니 노점 · 과일·채소 가게 · 붕어빵 리어카 & O2O 팝업",
    spawn: { nx: 0.56, ny: 0.78 },
    dogSpawn: { nx: 0.62, ny: 0.80 },
    fgDepthNy: 0.885,
    steamPoint: { nx: 0.742, ny: 0.648 },
    walkablePolygon: [
      [0.74, 0.46],
      [0.84, 0.49],
      [0.78, 0.62],
      [0.68, 0.71],
      [0.64, 0.83],
      [0.54, 0.94],
      [0.32, 0.95],
      [0.38, 0.82],
      [0.48, 0.72],
      [0.58, 0.62],
      [0.66, 0.52],
    ],
    hotspots: [
      {
        id: "mkt-grandma-stall",
        title: "분식 할머니 노점",
        speaker: "시장 분식 할머니",
        dialogue: "어묵 국물이 끝내주지~ 떡볶이랑 튀김 먹고 힘내렴!",
        nx: 0.46,
        ny: 0.54,
        radiusPx: 175,
        activity: "kitchen-dining",
      },
      {
        id: "mkt-fruit",
        title: "과일·채소 가게",
        speaker: "시장 청과점",
        dialogue: "산지 직송 귤, 배추, 감자까지 싱싱한 제철 식재료를 고르세요!",
        nx: 0.34,
        ny: 0.68,
        radiusPx: 165,
        activity: "market",
      },
      {
        id: "mkt-ricecake",
        title: "전통 떡집 & O2O 팝업",
        speaker: "시장 떡집 · O2O 부스",
        dialogue: "동네 산책 미션을 인증하고 현실·게임 보상을 함께 받아가세요!",
        nx: 0.66,
        ny: 0.46,
        radiusPx: 165,
        activity: "o2o-missions",
      },
      {
        id: "mkt-bungeoppang",
        title: "시장 붕어빵 리어카",
        speaker: "붕어빵 리어카",
        dialogue: "시장 구경엔 역시 따끈한 붕어빵! 의뢰 게시판도 확인해 보세요.",
        nx: 0.76,
        ny: 0.74,
        radiusPx: 165,
        activity: "order-board",
      },
    ],
    portals: [
      {
        id: "mkt-to-alley",
        label: "↓ 동네 골목 광장",
        nx: 0.43,
        ny: 0.92,
        radiusPx: 80,
        targetZone: "haedeun-town-2d",
        targetSpawn: { nx: 0.36, ny: 0.82 },
      },
      {
        id: "mkt-to-school",
        label: "↗ 초등학교 앞 거리",
        nx: 0.79,
        ny: 0.49,
        radiusPx: 75,
        targetZone: "pine-forest-2d",
        targetSpawn: { nx: 0.52, ny: 0.76 },
      },
    ],
    npcs: [
      {
        id: "mkt-chef",
        frame: "npc_chef",
        name: "시장 상인",
        npcKey: "npc.minjae",
        nx: 0.58,
        ny: 0.66,
        lines: [
          "싱싱한 제철 채소 구경하고 가세요!",
          "떡볶이 국물에 어묵 한 꼬치 어때요?",
        ],
      },
    ],
  },

  "coastal-walk-2d": {
    zoneId: "coastal-walk-2d",
    assetId: "riverside",
    name: "하천 산책로",
    subtitle: "나무 다리 · 징검다리 · 버드나무 낚시터 & 동네 게시판",
    spawn: { nx: 0.59, ny: 0.64 },
    dogSpawn: { nx: 0.53, ny: 0.65 },
    fgDepthNy: 0.855,
    walkablePolygon: [
      [0.03, 0.41],
      [0.24, 0.48],
      [0.54, 0.58],
      [0.59, 0.48],
      [0.66, 0.50],
      [0.66, 0.62],
      [0.95, 0.81],
      [0.94, 0.89],
      [0.62, 0.73],
      [0.44, 0.67],
      [0.32, 0.79],
      [0.46, 0.96],
      [0.06, 0.96],
      [0.04, 0.82],
      [0.23, 0.74],
      [0.37, 0.61],
      [0.03, 0.48],
    ],
    hotspots: [
      {
        id: "riv-fishing",
        title: "하천 낚시 포인트",
        speaker: "하천 돌계단 & 징검다리",
        dialogue: "맑은 개천에서 잔잔히 낚싯대를 드리워 볼까요?",
        nx: 0.54,
        ny: 0.79,
        radiusPx: 165,
        activity: "fish",
      },
      {
        id: "riv-board",
        title: "산책로 동네 게시판",
        speaker: "하천 안내 게시판",
        dialogue: "오늘의 일일 미션과 마을 축제 소식이 붙어 있어요.",
        nx: 0.70,
        ny: 0.61,
        radiusPx: 145,
        activity: "quests",
      },
      {
        id: "riv-cafe",
        title: "강변 로스트 카페",
        speaker: "강변 1층 카페",
        dialogue: "주황 줄무늬 어닝 아래로 고소한 원두 향이 퍼져요. 들어가 볼까요?",
        nx: 0.51,
        ny: 0.37,
        radiusPx: 165,
        interior: "interior_cafe",
      },
    ],
    portals: [
      {
        id: "riv-to-alley",
        label: "↑ 동네 골목 광장",
        nx: 0.62,
        ny: 0.51,
        radiusPx: 75,
        targetZone: "haedeun-town-2d",
        targetSpawn: { nx: 0.54, ny: 0.86 },
      },
      {
        id: "riv-to-school",
        label: "→ 초등학교 앞 거리",
        nx: 0.91,
        ny: 0.84,
        radiusPx: 75,
        targetZone: "pine-forest-2d",
        targetSpawn: { nx: 0.25, ny: 0.85 },
      },
    ],
    npcs: [
      {
        id: "riv-baker",
        frame: "npc_baker",
        name: "강변 바리스타",
        npcKey: "npc.yeonwoo",
        nx: 0.65,
        ny: 0.56,
        lines: [
          "개천 물소리가 참 듣기 좋죠?",
          "산책 끝나면 카페에서 따뜻한 차 한 잔 해요!",
        ],
      },
    ],
  },

  "pine-forest-2d": {
    zoneId: "pine-forest-2d",
    assetId: "school",
    name: "초등학교 앞 거리",
    subtitle: "초등학교 운동장 · 횡단보도 · 추억의 문방구 & 뽑기",
    spawn: { nx: 0.42, ny: 0.82 },
    dogSpawn: { nx: 0.48, ny: 0.84 },
    fgDepthNy: 0.895,
    walkablePolygon: [
      [0.14, 0.36],
      [0.34, 0.35],
      [0.38, 0.53],
      [0.57, 0.52],
      [0.64, 0.68],
      [0.86, 0.92],
      [0.75, 0.97],
      [0.12, 0.97],
      [0.06, 0.90],
      [0.26, 0.72],
      [0.24, 0.55],
    ],
    hotspots: [
      {
        id: "sch-stationery",
        title: "추억의 문방구 & 공방",
        speaker: "문방구 · 뽑기 가게",
        dialogue: "노란 어닝 아래 뽑기 기계와 공작 재료가 가득해요! 공방을 열어볼까요?",
        nx: 0.68,
        ny: 0.64,
        radiusPx: 180,
        interior: "interior_workshop",
      },
      {
        id: "sch-playground",
        title: "초등학교 운동장",
        speaker: "운동장 그네 & 축구골대",
        dialogue: "아이들 웃음소리가 들리는 운동장이에요. 주변에서 채집·산책을 즐길 수 있어요.",
        nx: 0.31,
        ny: 0.42,
        radiusPx: 170,
        activity: "forest",
      },
      {
        id: "sch-bakery-walk",
        title: "학교 앞 빵집 들어가기",
        speaker: "동네 빵집",
        dialogue: "하교길에 들르는 따뜻한 빵집이에요. 직접 빵을 구워볼까요?",
        nx: 0.56,
        ny: 0.55,
        radiusPx: 135,
        interior: "interior_bakery",
      },
    ],
    portals: [
      {
        id: "sch-to-alley",
        label: "← 동네 골목 광장",
        nx: 0.14,
        ny: 0.91,
        radiusPx: 80,
        targetZone: "haedeun-town-2d",
        targetSpawn: { nx: 0.62, ny: 0.85 },
      },
      {
        id: "sch-to-riverside",
        label: "↘ 하천 산책로",
        nx: 0.76,
        ny: 0.93,
        radiusPx: 80,
        targetZone: "coastal-walk-2d",
        targetSpawn: { nx: 0.82, ny: 0.80 },
      },
    ],
    npcs: [
      {
        id: "sch-craftsman",
        frame: "npc_craftsman",
        name: "도윤 장인",
        npcKey: "npc.doyun",
        nx: 0.54,
        ny: 0.64,
        lines: [
          "문방구 옆 공방에서 새 가구 도안을 그렸어!",
          "나무를 모아오면 멋진 식탁을 만들어 주지.",
        ],
      },
    ],
  },
};

export interface DioramaSceneInitData {
  zoneId?: OutdoorZoneId;
  spawn?: { nx: number; ny: number };
}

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
    nx: best.x + (centerNx - best.x) * 0.03,
    ny: best.y + (centerNy - best.y) * 0.03,
  };
}

interface PuffParticle {
  circle: Phaser.GameObjects.Arc;
  age: number;
  life: number;
  vx: number;
  vy: number;
  baseAlpha: number;
}

export class DioramaScene extends Phaser.Scene {
  private zone: DioramaZoneConfig = DIORAMA_ZONES["haedeun-town-2d"];
  private spawnOverride?: { nx: number; ny: number };

  private boy!: Phaser.GameObjects.Image;
  private boyShadow!: Phaser.GameObjects.Ellipse;
  private dog!: Phaser.GameObjects.Image;
  private dogShadow!: Phaser.GameObjects.Ellipse;
  private clickMarker!: Phaser.GameObjects.Arc;
  private promptText!: Phaser.GameObjects.Text;
  private atmosphereOverlay?: Phaser.GameObjects.Rectangle;

  private boyX = DIORAMA_WIDTH * 0.54;
  private boyY = DIORAMA_HEIGHT * 0.77;
  private boyFacing: BoyFacing = "boy_down";
  private walkTarget: { x: number; y: number } | null = null;
  private walkPhase = 0;
  private dustTimerMs = 0;
  private jumpZ = 0;
  private jumpVz = 0;
  private landSquashMs = 0;

  private dogX = DIORAMA_WIDTH * 0.60;
  private dogY = DIORAMA_HEIGHT * 0.79;
  private dogPhase = 0;
  private dogFacingRight = false;
  private petSpecies: PetSpecies = "dog";

  private npcActors: Array<{
    spec: DioramaNpcSpec;
    sprite: Phaser.GameObjects.Image;
    bubble: Phaser.GameObjects.Text;
    lineIndex: number;
  }> = [];
  private npcChatterTimerMs = 0;

  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd?: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };
  private spaceKey?: Phaser.Input.Keyboard.Key;
  private eKey?: Phaser.Input.Keyboard.Key;

  private bridge?: WorldEventBridge;
  private unsubscribeCommand?: () => void;
  private inputBlocked = false;
  private isTransitioning = false;
  private portalCooldownMs = 700;

  private userZoomMult = 1.0;
  private baseFitZoom = 1.0;
  private cameraFollow = true;
  private hoveredLabel: string | null = null;
  private nearbyHotspot: DioramaHotspot | null = null;
  private nearbyPortal: DioramaPortal | null = null;

  private currentTimeOfDay: TimeOfDay = resolveRealtimeTimeOfDay();
  private currentWeather: WeatherKind = "clear";
  private puffs: PuffParticle[] = [];
  private steamTimerMs = 0;
  private telemetryTimerMs = 0;

  constructor() {
    super({ key: "DioramaScene" });
  }

  init(data?: DioramaSceneInitData): void {
    const zoneId: OutdoorZoneId = data?.zoneId ?? "haedeun-town-2d";
    this.zone = DIORAMA_ZONES[zoneId] ?? DIORAMA_ZONES["haedeun-town-2d"];
    this.spawnOverride = data?.spawn;
    this.isTransitioning = false;
    this.portalCooldownMs = 750;
    this.walkTarget = null;
    this.hoveredLabel = null;
    this.puffs = [];
    this.npcActors = [];
    this.npcChatterTimerMs = 0;
  }

  preload(): void {
    const bgKey = `diorama_${this.zone.assetId}_bg`;
    const fgKey = `diorama_${this.zone.assetId}_fg`;
    if (!this.textures.exists(bgKey)) {
      this.load.image(bgKey, `/assets/diorama/${this.zone.assetId}-bg.jpg`);
    }
    if (!this.textures.exists(fgKey)) {
      this.load.image(fgKey, `/assets/diorama/${this.zone.assetId}-fg.png`);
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

    const savedAtmo = this.registry.get("atmosphere") as
      | { timeOfDay: TimeOfDay; weather: WeatherKind }
      | undefined;
    if (savedAtmo) {
      this.currentTimeOfDay = savedAtmo.timeOfDay;
      this.currentWeather = savedAtmo.weather;
    }

    const savedSpecies = this.registry.get("petSpecies") as PetSpecies | undefined;
    if (savedSpecies === "cat" || savedSpecies === "dog") {
      this.petSpecies = savedSpecies;
    }

    const spawn = this.spawnOverride ?? this.zone.spawn;
    this.boyX = spawn.nx * DIORAMA_WIDTH;
    this.boyY = spawn.ny * DIORAMA_HEIGHT;
    this.dogX = Math.min(DIORAMA_WIDTH * 0.92, this.boyX + 95);
    this.dogY = Math.min(DIORAMA_HEIGHT * 0.93, this.boyY + 18);

    // 1. Background image (fallback to alley-bg if a zone image wasn't saved yet)
    const bgKey = `diorama_${this.zone.assetId}_bg`;
    const resolvedBg = this.textures.exists(bgKey) ? bgKey : "diorama_alley_bg";
    if (this.textures.exists(resolvedBg)) {
      this.add
        .image(DIORAMA_WIDTH / 2, DIORAMA_HEIGHT / 2, resolvedBg)
        .setDisplaySize(DIORAMA_WIDTH, DIORAMA_HEIGHT)
        .setDepth(0);
    }

    // 2. Foreground occlusion PNG layer (true 2.5D Y-sorted behind-object hiding!)
    const fgKey = `diorama_${this.zone.assetId}_fg`;
    if (this.textures.exists(fgKey)) {
      this.add
        .image(DIORAMA_WIDTH / 2, DIORAMA_HEIGHT / 2, fgKey)
        .setDisplaySize(DIORAMA_WIDTH, DIORAMA_HEIGHT)
        .setDepth(this.zone.fgDepthNy * DIORAMA_HEIGHT);
    }

    // 3. Portal edge badges (clickable & walk-through)
    for (const portal of this.zone.portals) {
      const px = portal.nx * DIORAMA_WIDTH;
      const py = portal.ny * DIORAMA_HEIGHT;
      const pill = this.add
        .text(px, py, portal.label, {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "20px",
          fontStyle: "bold",
          color: "#4a2f1d",
          backgroundColor: "#fbf6eee6",
          padding: { x: 12, y: 6 },
        })
        .setOrigin(0.5, 0.5)
        .setDepth(8200)
        .setInteractive({ useHandCursor: true });

      pill.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        soundEngine.playClick();
        this.switchZone(portal.targetZone, portal.targetSpawn);
      });
    }

    // 4. Destination marker
    this.clickMarker = this.add
      .circle(this.boyX, this.boyY, 18, 0xf6ebd9, 0)
      .setStrokeStyle(3, 0x5b3a29, 0.72)
      .setDepth(15)
      .setVisible(false);

    // 5. Paper-cutout boy & companion pet (dog or cat) + contact shadows
    this.boyShadow = this.add
      .ellipse(this.boyX, this.boyY - 4, 88, 28, 0x4a2f1d, 0.28)
      .setDepth(this.boyY - 1);

    this.boy = this.add
      .image(this.boyX, this.boyY, DIORAMA_ACTORS_KEY, this.boyFacing)
      .setOrigin(0.5, 0.98)
      .setDepth(this.boyY);

    this.dogShadow = this.add
      .ellipse(this.dogX, this.dogY - 3, 66, 20, 0x4a2f1d, 0.25)
      .setDepth(this.dogY - 1);

    this.dog = this.add
      .image(this.dogX, this.dogY, DIORAMA_ACTORS_KEY, this.resolvePetFrame())
      .setOrigin(0.5, 0.98)
      .setDepth(this.dogY)
      .setInteractive({ useHandCursor: true });
    this.dog.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      soundEngine.playClick();
      this.bridge?.emitInteraction({
        kind: "activity",
        activity: "pet",
        label: this.petSpecies === "cat" ? "반려 고양이" : "반려 강아지",
      });
    });

    // 5b. Living paper-cutout zone NPCs with breathing sway & Korean chatter bubbles
    const atlasTex = this.textures.exists(DIORAMA_ACTORS_KEY)
      ? this.textures.get(DIORAMA_ACTORS_KEY)
      : null;
    for (const npc of this.zone.npcs) {
      if (!atlasTex || !atlasTex.has(npc.frame)) continue;
      const nx = npc.nx * DIORAMA_WIDTH;
      const ny = npc.ny * DIORAMA_HEIGHT;
      const scale = this.getPerspectiveScale(ny) * 0.9;
      this.add
        .ellipse(nx, ny - 4, 82 * scale, 24 * scale, 0x4a2f1d, 0.24)
        .setDepth(ny - 1);
      const sprite = this.add
        .image(nx, ny, DIORAMA_ACTORS_KEY, npc.frame)
        .setOrigin(0.5, 0.98)
        .setScale(scale)
        .setDepth(ny)
        .setInteractive({ useHandCursor: true });
      sprite.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        soundEngine.playClick();
        this.bridge?.emitInteraction({
          kind: "activity",
          activity: "npc",
          npcKey: npc.npcKey,
          label: npc.name,
        });
      });
      const bubble = this.add
        .text(nx, ny - 190 * scale, npc.lines[0], {
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "18px",
          fontStyle: "bold",
          color: "#4a2f1d",
          backgroundColor: "#fffaf0ec",
          padding: { x: 11, y: 5 },
        })
        .setOrigin(0.5, 1)
        .setDepth(8950);
      this.npcActors.push({ spec: npc, sprite, bubble, lineIndex: 0 });
    }

    // 6. Floating [E] prompt
    this.promptText = this.add
      .text(0, 0, "", {
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: "22px",
        fontStyle: "bold",
        color: "#4a2f1d",
        backgroundColor: "#fbf6eef0",
        padding: { x: 14, y: 7 },
      })
      .setOrigin(0.5, 1)
      .setDepth(9200)
      .setVisible(false);

    // 7. Day/Night atmosphere tint overlay
    this.atmosphereOverlay = this.add
      .rectangle(
        DIORAMA_WIDTH / 2,
        DIORAMA_HEIGHT / 2,
        DIORAMA_WIDTH * 2,
        DIORAMA_HEIGHT * 2,
        0xffffff,
        0
      )
      .setDepth(8800);
    this.applyAtmosphereVisuals();

    this.setupCamera();
    this.setupInput();
    this.setupBridge();

    this.events.on(Phaser.Scenes.Events.WAKE, () => {
      this.isTransitioning = false;
      this.portalCooldownMs = 750;
      const wokeSpecies = this.registry.get("petSpecies") as PetSpecies | undefined;
      if (wokeSpecies === "cat" || wokeSpecies === "dog") {
        this.petSpecies = wokeSpecies;
        this.dog?.setFrame(this.resolvePetFrame());
      }
      this.fitDioramaCamera();
      this.cameras.main.fadeIn(180, 243, 231, 211);
      this.emitTelemetry(16.67);
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubscribeCommand?.();
      this.scale.off("resize", this.handleScaleResize);
    });

    this.syncActorVisuals(0, 0, 1, 1, 0);
    this.cameras.main.fadeIn(180, 243, 231, 211);
    this.emitTelemetry(16.67);
  }

  private setupCamera(): void {
    const cam = this.cameras.main;
    cam.setBackgroundColor("#f3e7d3");
    cam.setBounds(0, 0, DIORAMA_WIDTH, DIORAMA_HEIGHT);
    this.fitDioramaCamera();
    this.scale.on("resize", this.handleScaleResize);
  }

  private handleScaleResize = (): void => {
    if (!this.scene.isActive("DioramaScene")) return;
    this.fitDioramaCamera();
  };

  private fitDioramaCamera(): void {
    const cam = this.cameras.main;
    const scaleX = cam.width / DIORAMA_WIDTH;
    const scaleY = cam.height / DIORAMA_HEIGHT;
    this.baseFitZoom = Math.min(scaleX, scaleY);
    const effectiveZoom = this.baseFitZoom * this.userZoomMult;
    cam.setZoom(effectiveZoom);
    if (this.userZoomMult > 1.05 && this.cameraFollow) {
      cam.startFollow(this.boy, false, 0.12, 0.12);
    } else {
      cam.stopFollow();
      cam.centerOn(DIORAMA_WIDTH / 2, DIORAMA_HEIGHT / 2);
    }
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

    this.input.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      const hovered = this.zone.hotspots.find((h) => {
        const hx = h.nx * DIORAMA_WIDTH;
        const hy = h.ny * DIORAMA_HEIGHT;
        return Math.hypot(wp.x - hx, wp.y - hy) <= h.radiusPx * 0.72;
      });
      if (hovered) {
        this.hoveredLabel = `${hovered.title} — 클릭해서 상호작용`;
      } else {
        const hoveredPortal = this.zone.portals.find((p) => {
          return (
            Math.hypot(wp.x - p.nx * DIORAMA_WIDTH, wp.y - p.ny * DIORAMA_HEIGHT) <=
            p.radiusPx
          );
        });
        this.hoveredLabel = hoveredPortal ? `${hoveredPortal.label} (클릭 이동)` : null;
      }
    });

    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (this.isTransitioning || this.inputBlocked) return;
      const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);

      const clickedHotspot = this.zone.hotspots.find((h) => {
        const hx = h.nx * DIORAMA_WIDTH;
        const hy = h.ny * DIORAMA_HEIGHT;
        return Math.hypot(wp.x - hx, wp.y - hy) <= h.radiusPx * 0.72;
      });
      if (clickedHotspot) {
        soundEngine.playClick();
        this.triggerHotspot(clickedHotspot);
        return;
      }

      const clamped = clampToWalkable(
        wp.x / DIORAMA_WIDTH,
        wp.y / DIORAMA_HEIGHT,
        this.zone.walkablePolygon,
        this.zone.spawn.nx,
        this.zone.spawn.ny
      );
      this.walkTarget = {
        x: clamped.nx * DIORAMA_WIDTH,
        y: clamped.ny * DIORAMA_HEIGHT,
      };
      this.clickMarker
        .setPosition(this.walkTarget.x, this.walkTarget.y)
        .setVisible(true);
    });

    this.input.on(
      "wheel",
      (
        _pointer: Phaser.Input.Pointer,
        _over: Phaser.GameObjects.GameObject[],
        _dx: number,
        dy: number
      ) => {
        this.adjustZoom(dy > 0 ? -0.15 : 0.15);
      }
    );
  }

  private setupBridge(): void {
    if (!this.bridge) return;
    this.unsubscribeCommand = this.bridge.onCommand((cmd: WorldCommand) => {
      if (!this.scene.isActive("DioramaScene")) return;
      if (cmd.type === "switchZone") {
        if (cmd.zoneId !== this.zone.zoneId) {
          this.switchZone(cmd.zoneId);
        }
      } else if (cmd.type === "enterRoom") {
        soundEngine.playDoor();
        this.enterInterior(cmd.roomId, cmd.visitTarget);
      } else if (cmd.type === "zoom") {
        this.adjustZoom(cmd.delta);
      } else if (cmd.type === "resetCamera") {
        this.userZoomMult = 1.0;
        this.cameraFollow = true;
        this.fitDioramaCamera();
      } else if (cmd.type === "toggleFollow") {
        this.cameraFollow = !this.cameraFollow;
        this.fitDioramaCamera();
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
      } else if (cmd.type === "setPetAdopted") {
        if (cmd.species) {
          this.petSpecies = cmd.species;
          this.registry.set("petSpecies", cmd.species);
          this.dog?.setFrame(this.resolvePetFrame());
        }
      } else if (cmd.type === "triggerJump") {
        if (!this.isTransitioning && !this.inputBlocked && this.jumpZ <= 0.5) {
          this.jumpVz = 520;
          this.jumpZ = 1;
          soundEngine.playJump();
        }
      } else if (cmd.type === "triggerInteract") {
        if (!this.isTransitioning && !this.inputBlocked) {
          if (this.nearbyHotspot) {
            this.triggerHotspot(this.nearbyHotspot);
          } else if (this.nearbyPortal) {
            this.switchZone(
              this.nearbyPortal.targetZone,
              this.nearbyPortal.targetSpawn
            );
          }
        }
      } else if (cmd.type === "showFloatingText") {
        this.spawnFloatingText(cmd.text, cmd.color);
      } else if (cmd.type === "playCelebration") {
        this.spawnFloatingText("✨", "#ffe58f");
      } else if (cmd.type === "walkToAndAct") {
        if (cmd.zoneId !== this.zone.zoneId) {
          this.switchZone(cmd.zoneId);
        } else if (cmd.onArrive.mode === "modal" && this.bridge) {
          this.bridge.emitInteraction({
            kind: "activity",
            activity: cmd.onArrive.activity,
          });
        } else if (cmd.onArrive.mode === "fieldAction" && this.bridge) {
          this.triggerQuickFieldAction(cmd.onArrive.actionKind, cmd.onArrive.label);
        }
      }
    });
  }

  private triggerQuickFieldAction(actionKind: FieldActionKind, label: string): void {
    this.spawnFloatingText(label, "#fffaf0");
    this.time.delayedCall(900, () => {
      this.bridge?.emitInteraction({
        kind: "fieldActionComplete",
        actionKind,
      });
    });
  }

  private adjustZoom(delta: number): void {
    this.userZoomMult = Phaser.Math.Clamp(this.userZoomMult + delta, 1.0, 1.8);
    this.fitDioramaCamera();
  }

  private applyAtmosphereVisuals(): void {
    const vis = getAtmosphereVisuals(this.currentTimeOfDay, this.currentWeather);
    this.atmosphereOverlay?.setFillStyle(vis.tintColor, vis.tintAlpha * 0.85);
  }

  private switchZone(
    targetZone: OutdoorZoneId,
    spawn?: { nx: number; ny: number }
  ): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    this.walkTarget = null;
    this.clickMarker.setVisible(false);
    this.emitTelemetry(16.67);

    const cam = this.cameras.main;
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.restart({ zoneId: targetZone, spawn });
    });
    cam.fadeOut(180, 243, 231, 211);
  }

  private enterInterior(roomId: RoomId, visitTarget?: VisitHomeTarget): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    this.walkTarget = null;
    this.clickMarker.setVisible(false);
    this.emitTelemetry(16.67);

    const cam = this.cameras.main;
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.sleep("DioramaScene");
      this.scene.launch("InteriorScene", {
        roomId,
        returnTo: { sceneKey: "DioramaScene", tx: 13, ty: 9 },
        visitTarget,
      });
    });
    cam.fadeOut(180, 243, 231, 211);
  }

  private triggerHotspot(hotspot: DioramaHotspot): void {
    // 1. Standalone /diorama dialogue callback if present
    const onSelect = this.registry.get("onHotspotInteract") as
      | ((h: DioramaHotspot) => void)
      | undefined;
    if (onSelect) {
      onSelect(hotspot);
      return;
    }

    // 2. Full game integration via WorldEventBridge
    if (hotspot.interior) {
      soundEngine.playDoor();
      this.enterInterior(hotspot.interior);
      return;
    }
    if (hotspot.activity && this.bridge) {
      this.bridge.emitInteraction({
        kind: "activity",
        activity: hotspot.activity,
        npcKey: hotspot.npcKey,
        label: hotspot.title,
      });
      return;
    }
    this.spawnFloatingText(hotspot.dialogue, "#fffaf0");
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
      y: this.boyY - 280,
      alpha: 0,
      duration: 1450,
      ease: "Cubic.easeOut",
      onComplete: () => label.destroy(),
    });
  }

  private spawnDustPuff(x: number, y: number): void {
    if (this.puffs.length >= 16) return;
    const circle = this.add
      .circle(x, y - 4, 7 + Math.random() * 5, 0xeadbc4, 0.55)
      .setDepth(y - 2);
    this.puffs.push({
      circle,
      age: 0,
      life: 480,
      vx: (Math.random() - 0.5) * 26,
      vy: -14 - Math.random() * 14,
      baseAlpha: 0.52,
    });
  }

  private updatePuffs(delta: number): void {
    if (this.zone.steamPoint) {
      this.steamTimerMs += delta;
      if (this.steamTimerMs >= 420 && this.puffs.length < 14) {
        this.steamTimerMs = 0;
        const sx =
          DIORAMA_WIDTH * this.zone.steamPoint.nx + (Math.random() - 0.5) * 26;
        const sy = DIORAMA_HEIGHT * this.zone.steamPoint.ny;
        const circle = this.add
          .circle(sx, sy, 10 + Math.random() * 8, 0xfffaf0, 0.44)
          .setDepth(5000);
        this.puffs.push({
          circle,
          age: 0,
          life: 1600 + Math.random() * 550,
          vx: (Math.random() - 0.4) * 18,
          vy: -38 - Math.random() * 16,
          baseAlpha: 0.42,
        });
      }
    }

    const dt = delta / 1000;
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.age += delta;
      if (p.age >= p.life) {
        p.circle.destroy();
        this.puffs.splice(i, 1);
        continue;
      }
      const t = p.age / p.life;
      p.circle.x += p.vx * dt;
      p.circle.y += p.vy * dt;
      p.circle.setScale(1 + t * 1.35);
      p.circle.setAlpha(p.baseAlpha * (1 - t));
    }
  }

  private resolvePetFrame(): string {
    const dir = this.dogFacingRight ? "right" : "left";
    const desired = `${this.petSpecies}_${dir}`;
    if (
      this.textures.exists(DIORAMA_ACTORS_KEY) &&
      this.textures.get(DIORAMA_ACTORS_KEY).has(desired)
    ) {
      return desired;
    }
    return `dog_${dir}`;
  }

  private getPerspectiveScale(y: number): number {
    const ny = Phaser.Math.Clamp(y / DIORAMA_HEIGHT, 0.42, 0.96);
    return 0.75 + ((ny - 0.42) / (0.96 - 0.42)) * 0.30;
  }

  private isWalkablePixel(x: number, y: number): boolean {
    return isPointInPolygon(
      x / DIORAMA_WIDTH,
      y / DIORAMA_HEIGHT,
      this.zone.walkablePolygon
    );
  }

  private syncActorVisuals(
    boyBobY: number,
    dogBobY: number,
    scaleMultX: number,
    scaleMultY: number,
    boyTiltRad: number
  ): void {
    const boyScale = this.getPerspectiveScale(this.boyY) * 0.92;
    this.boyShadow
      .setPosition(this.boyX, this.boyY - 4)
      .setScale(boyScale * (1 - Math.min(0.35, this.jumpZ / 220)))
      .setDepth(this.boyY - 1);

    this.boy
      .setPosition(this.boyX, this.boyY + boyBobY - this.jumpZ)
      .setScale(boyScale * scaleMultX, boyScale * scaleMultY)
      .setRotation(boyTiltRad)
      .setDepth(this.boyY);

    const dogScale = this.getPerspectiveScale(this.dogY) * 0.9;
    this.dogShadow
      .setPosition(this.dogX, this.dogY - 3)
      .setScale(dogScale)
      .setDepth(this.dogY - 1);

    this.dog
      .setPosition(this.dogX, this.dogY + dogBobY)
      .setScale(dogScale)
      .setDepth(this.dogY);
  }

  private emitTelemetry(deltaMs: number): void {
    if (!this.bridge) return;
    this.bridge.emitTelemetry({
      locationKind: "outdoor",
      locationId: this.zone.zoneId,
      zoneId: this.zone.zoneId,
      locationName: this.zone.name,
      locationSubtitle: this.zone.subtitle,
      canDecorate: false,
      decorateMode: false,
      isTransitioning: this.isTransitioning,
      fps: Math.round(this.game.loop.actualFps || 60),
      frameTimeMs: Number(deltaMs.toFixed(1)),
      visibleProps: this.zone.hotspots.length + this.zone.portals.length,
      totalProps: this.zone.hotspots.length + this.zone.portals.length,
      activeParticles: this.puffs.length,
      playerTile: {
        tx: Math.round((this.boyX / DIORAMA_WIDTH) * 28),
        ty: Math.round((this.boyY / DIORAMA_HEIGHT) * 22),
      },
      playerDepth: Math.round(this.boyY),
      zoom: Number(this.userZoomMult.toFixed(2)),
      cameraFollow: this.cameraFollow,
      hoveredLabel: this.hoveredLabel,
      nearbyPromptLabel: this.nearbyHotspot
        ? this.nearbyHotspot.title
        : this.nearbyPortal
          ? this.nearbyPortal.label
          : null,
      activeFieldActionLabel: null,
    });
  }

  update(time: number, delta: number): void {
    if (this.portalCooldownMs > 0) {
      this.portalCooldownMs = Math.max(0, this.portalCooldownMs - delta);
    }

    const dt = Math.min(delta, 50) / 1000;
    const speed = 320;
    const canKeyAct =
      !this.isTransitioning && !this.inputBlocked && !this.isDomInputFocused();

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
        this.jumpVz = 520;
        this.jumpZ = 1;
        soundEngine.playJump();
      }
    }

    let moved = false;
    if (dx !== 0 || dy !== 0) {
      this.walkTarget = null;
      this.clickMarker.setVisible(false);
      const len = Math.hypot(dx, dy) || 1;
      const nx = this.boyX + (dx / len) * speed * dt;
      const ny = this.boyY + (dy / len) * speed * 0.72 * dt;
      if (this.isWalkablePixel(nx, this.boyY)) {
        this.boyX = nx;
        moved = true;
      }
      if (this.isWalkablePixel(this.boyX, ny)) {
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
      this.dustTimerMs += delta;
      if (this.dustTimerMs >= 240 && this.jumpZ <= 0) {
        this.dustTimerMs = 0;
        this.spawnDustPuff(this.boyX, this.boyY);
      }
    } else {
      this.walkPhase = 0;
      this.dustTimerMs = 160;
    }

    if (this.jumpZ > 0 || this.jumpVz > 0) {
      this.jumpZ += this.jumpVz * dt;
      this.jumpVz -= 1850 * dt;
      if (this.jumpZ <= 0) {
        this.jumpZ = 0;
        this.jumpVz = 0;
        this.landSquashMs = 150;
        soundEngine.playLand();
        this.spawnDustPuff(this.boyX - 14, this.boyY);
        this.spawnDustPuff(this.boyX + 14, this.boyY);
      }
    } else if (this.landSquashMs > 0) {
      this.landSquashMs = Math.max(0, this.landSquashMs - delta);
    }

    // Companion pet (dog or cat) follow
    const dogDx = this.boyX - this.dogX;
    const dogDy = this.boyY - this.dogY;
    const dogDist = Math.hypot(dogDx, dogDy);
    let dogBobY = 0;
    if (dogDist > 118) {
      const dogSpeed = 275 * dt;
      const step = Math.min(dogSpeed, dogDist - 102);
      const candX = this.dogX + (dogDx / dogDist) * step;
      const candY = this.dogY + (dogDy / dogDist) * step;
      const clampedDog = clampToWalkable(
        candX / DIORAMA_WIDTH,
        candY / DIORAMA_HEIGHT,
        this.zone.walkablePolygon,
        this.zone.spawn.nx,
        this.zone.spawn.ny
      );
      this.dogX = clampedDog.nx * DIORAMA_WIDTH;
      this.dogY = clampedDog.ny * DIORAMA_HEIGHT;
      const nextRight = dogDx >= 0;
      if (nextRight !== this.dogFacingRight) {
        this.dogFacingRight = nextRight;
        this.dog.setFrame(this.resolvePetFrame());
      }
      this.dogPhase += 15 * dt;
      dogBobY = -Math.abs(Math.sin(this.dogPhase)) * 7;
    } else {
      this.dogPhase = 0;
    }

    // Gentle breathing sway & ambient Korean chatter for zone NPCs
    if (this.npcActors.length > 0) {
      this.npcChatterTimerMs += delta;
      const rotateLine = this.npcChatterTimerMs >= 8000;
      if (rotateLine) this.npcChatterTimerMs = 0;
      for (let i = 0; i < this.npcActors.length; i++) {
        const actor = this.npcActors[i];
        actor.sprite.setRotation(Math.sin(time * 0.0026 + i * 1.4) * 0.025);
        if (rotateLine && actor.spec.lines.length > 1) {
          actor.lineIndex = (actor.lineIndex + 1) % actor.spec.lines.length;
          actor.bubble.setText(actor.spec.lines[actor.lineIndex]);
        }
      }
    }

    // Lively paper-cutout stride tilt & squash/stretch
    const stride = moved && this.jumpZ <= 0 ? Math.sin(this.walkPhase) : 0;
    const bounce = Math.abs(stride);
    const boyBobY = -bounce * 9;
    const boyTiltRad = stride * 0.055;
    let scaleMultX = 1 + bounce * 0.03;
    let scaleMultY = 1 - bounce * 0.035;
    if (this.landSquashMs > 0) {
      const sq = Math.sin((this.landSquashMs / 150) * Math.PI) * 0.14;
      scaleMultX = 1 + sq * 0.7;
      scaleMultY = 1 - sq;
    }

    this.syncActorVisuals(boyBobY, dogBobY, scaleMultX, scaleMultY, boyTiltRad);

    // Proximity hotspot & portal checks
    let bestHotspot: DioramaHotspot | null = null;
    let bestDist = Infinity;
    for (const h of this.zone.hotspots) {
      const d = Math.hypot(
        this.boyX - h.nx * DIORAMA_WIDTH,
        this.boyY - h.ny * DIORAMA_HEIGHT
      );
      if (d < h.radiusPx && d < bestDist) {
        bestDist = d;
        bestHotspot = h;
      }
    }
    this.nearbyHotspot = bestHotspot;

    let bestPortal: DioramaPortal | null = null;
    if (this.portalCooldownMs <= 0 && !this.isTransitioning) {
      for (const p of this.zone.portals) {
        const d = Math.hypot(
          this.boyX - p.nx * DIORAMA_WIDTH,
          this.boyY - p.ny * DIORAMA_HEIGHT
        );
        if (d < p.radiusPx * 0.78) {
          this.switchZone(p.targetZone, p.targetSpawn);
          return;
        }
        if (d < p.radiusPx * 1.4) {
          bestPortal = p;
        }
      }
    }
    this.nearbyPortal = bestPortal;

    if (bestHotspot && !this.inputBlocked) {
      const floatY = Math.sin(time * 0.005) * 5;
      this.promptText
        .setText(`[E] ${bestHotspot.title}`)
        .setPosition(
          bestHotspot.nx * DIORAMA_WIDTH,
          bestHotspot.ny * DIORAMA_HEIGHT - 64 + floatY
        )
        .setVisible(true);
      if (canKeyAct && this.eKey && Phaser.Input.Keyboard.JustDown(this.eKey)) {
        soundEngine.playClick();
        this.triggerHotspot(bestHotspot);
      }
    } else {
      this.promptText.setVisible(false);
    }

    this.updatePuffs(delta);

    this.telemetryTimerMs += delta;
    if (this.telemetryTimerMs >= TELEMETRY_EMIT_INTERVAL_MS) {
      this.telemetryTimerMs = 0;
      this.emitTelemetry(delta);
    }
  }
}
