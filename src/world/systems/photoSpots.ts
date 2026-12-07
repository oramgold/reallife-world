import type { OutdoorZoneId } from "../maps/villageMap";

export interface PhotoSpotSpec {
  id: string;
  zoneId: OutdoorZoneId;
  zoneLabel: string;
  tx: number;
  ty: number;
  emoji: string;
  title: string;
  caption: string;
  villagerNote: string;
  paletteBg: string;
}

export const PHOTO_SPOTS: PhotoSpotSpec[] = [
  {
    id: "spot_plaza_fountain",
    zoneId: "haedeun-town-2d",
    zoneLabel: "해든 광장",
    tx: 13,
    ty: 7,
    emoji: "⛲",
    title: "분수대 아침 햇살",
    caption: "물방울 위로 무지개가 살짝 뜨는 해든 광장의 중심 풍경",
    villagerNote: "소라: 여기서 찍으면 광장이 제일 포근하게 나와요!",
    paletteBg: "from-amber-100 to-orange-100",
  },
  {
    id: "spot_market_lantern",
    zoneId: "riverside-market-2d",
    zoneLabel: "강변 시장",
    tx: 12,
    ty: 8,
    emoji: "🏮",
    title: "강변 등불 노점",
    caption: "허브 향기와 강바람이 어우러지는 활기찬 시장 골목",
    villagerNote: "소라: 노점 불빛이 강물에 비칠 때가 진짜 예쁘죠.",
    paletteBg: "from-rose-100 to-amber-100",
  },
  {
    id: "spot_pine_path",
    zoneId: "pine-forest-2d",
    zoneLabel: "솔숲",
    tx: 11,
    ty: 9,
    emoji: "🌲",
    title: "이끼 낀 솔숲 오솔길",
    caption: "솔잎 사이로 햇살이 내려앉는 고요한 숲속 쉼터",
    villagerNote: "연우: 조용히 숨 고르기 좋은 비밀 사진 명소예요.",
    paletteBg: "from-emerald-100 to-teal-100",
  },
  {
    id: "spot_coastal_shells",
    zoneId: "coastal-walk-2d",
    zoneLabel: "해변 산책로",
    tx: 15,
    ty: 10,
    emoji: "🐚",
    title: "조개 모래사장 파도",
    caption: "잔잔한 파도와 반짝이는 조개껍데기가 반겨주는 바닷가",
    villagerNote: "도윤: 해 질 녘엔 모래가 금빛으로 반짝여!",
    paletteBg: "from-sky-100 to-cyan-100",
  },
  {
    id: "spot_moonlight_stone",
    zoneId: "moonlight-hill-2d",
    zoneLabel: "달빛 언덕",
    tx: 12,
    ty: 7,
    emoji: "🌙",
    title: "별빛 닿는 언덕 표지석",
    caption: "해든 마을 다섯 구역이 한눈에 내려다보이는 언덕 마루",
    villagerNote: "촌장 해든: 여기서 마을을 내려다보면 마음이 탁 트입니다.",
    paletteBg: "from-indigo-100 to-violet-100",
  },
  {
    id: "spot_sakura_onsen",
    zoneId: "sakura-onsen-2d",
    zoneLabel: "벚꽃 온천 마을",
    tx: 12,
    ty: 4,
    emoji: "♨️",
    title: "벚꽃 노천 온천탕",
    caption: "모락모락 온천 김 사이로 분홍 꽃잎이 흩날리는 옆 동네 명소",
    villagerNote: "하나: 해든 마을에서 놀러 온 손님들께 꼭 추천하는 포토 스팟이에요!",
    paletteBg: "from-pink-100 to-rose-100",
  },
  {
    id: "spot_starlight_train",
    zoneId: "starlight-station-2d",
    zoneLabel: "별빛 기차역 야시장",
    tx: 12,
    ty: 5,
    emoji: "🚂",
    title: "별빛 꼬마열차 승강장",
    caption: "은은한 기차역 조명 아래 밤하늘로 이어지는 설레는 야시장 플랫폼",
    villagerNote: "역장 민수: 꼬마열차 앞에서 찍으면 여행 기분이 제대로 납니다!",
    paletteBg: "from-indigo-100 to-purple-100",
  },
];

export interface CapturedPhotoRecord {
  spotId: string;
  capturedKstDay: string;
}

export interface CozyExtrasState {
  capturedPhotos: Record<string, CapturedPhotoRecord>;
  campfireBestScore: number;
  campfirePlays: number;
  lastCampfireKstDay: string | null;
}

export const INITIAL_COZY_EXTRAS: CozyExtrasState = {
  capturedPhotos: {},
  campfireBestScore: 0,
  campfirePlays: 0,
  lastCampfireKstDay: null,
};

const STORAGE_KEY = "vica_play_03_photo_campfire_v1";

export function loadCozyExtrasState(): CozyExtrasState {
  if (typeof window === "undefined") return { ...INITIAL_COZY_EXTRAS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...INITIAL_COZY_EXTRAS };
    const parsed = JSON.parse(raw) as Partial<CozyExtrasState>;
    const validSpotIds = new Set(PHOTO_SPOTS.map((s) => s.id));
    const capturedPhotos: Record<string, CapturedPhotoRecord> = {};
    if (parsed.capturedPhotos && typeof parsed.capturedPhotos === "object") {
      for (const [id, rec] of Object.entries(parsed.capturedPhotos)) {
        if (
          validSpotIds.has(id) &&
          rec &&
          typeof rec.capturedKstDay === "string"
        ) {
          capturedPhotos[id] = {
            spotId: id,
            capturedKstDay: rec.capturedKstDay,
          };
        }
      }
    }
    return {
      capturedPhotos,
      campfireBestScore:
        typeof parsed.campfireBestScore === "number" &&
        parsed.campfireBestScore >= 0
          ? Math.floor(parsed.campfireBestScore)
          : 0,
      campfirePlays:
        typeof parsed.campfirePlays === "number" && parsed.campfirePlays >= 0
          ? Math.floor(parsed.campfirePlays)
          : 0,
      lastCampfireKstDay:
        typeof parsed.lastCampfireKstDay === "string"
          ? parsed.lastCampfireKstDay
          : null,
    };
  } catch {
    return { ...INITIAL_COZY_EXTRAS };
  }
}

export function saveCozyExtrasState(next: CozyExtrasState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function getPhotoSpotForZone(
  zoneId: OutdoorZoneId
): PhotoSpotSpec | null {
  return PHOTO_SPOTS.find((s) => s.zoneId === zoneId) ?? null;
}

export const GALLERY_PHOTO_TARGET = 5;
export function capturedSpotCount(state: CozyExtrasState): number {
  return PHOTO_SPOTS.filter(spot => state.capturedPhotos[spot.id]).length;
}
export function hasAllFivePhotos(state: CozyExtrasState): boolean {
  return capturedSpotCount(state) >= GALLERY_PHOTO_TARGET;
}

export function capturePhotoSpot(
  prev: CozyExtrasState,
  spotId: string,
  todayKst: string
): {
  next: CozyExtrasState;
  isNew: boolean;
  unlockedGalleryBoard: boolean;
  spot: PhotoSpotSpec | null;
} {
  const spot = PHOTO_SPOTS.find((s) => s.id === spotId) ?? null;
  if (!spot) {
    return { next: prev, isNew: false, unlockedGalleryBoard: false, spot: null };
  }
  if (prev.capturedPhotos[spotId]) {
    return { next: prev, isNew: false, unlockedGalleryBoard: false, spot };
  }
  const hadAllBefore = hasAllFivePhotos(prev);
  const next: CozyExtrasState = {
    ...prev,
    capturedPhotos: {
      ...prev.capturedPhotos,
      [spotId]: {
        spotId,
        capturedKstDay: todayKst || "2026-12-05",
      },
    },
  };
  return {
    next,
    isNew: true,
    unlockedGalleryBoard: !hadAllBefore && hasAllFivePhotos(next),
    spot,
  };
}

export function recordCampfireRoundResult(
  prev: CozyExtrasState,
  score: number,
  todayKst: string
): { next: CozyExtrasState; isNewBest: boolean } {
  const cleanScore = Math.max(0, Math.min(300, Math.floor(score)));
  const isNewBest = cleanScore > prev.campfireBestScore;
  const next: CozyExtrasState = {
    ...prev,
    campfireBestScore: Math.max(prev.campfireBestScore, cleanScore),
    campfirePlays: prev.campfirePlays + 1,
    lastCampfireKstDay: todayKst || prev.lastCampfireKstDay,
  };
  return { next, isNewBest };
}
