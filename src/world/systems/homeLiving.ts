export type HomeThemePresetId = "warm_wood" | "forest_study" | "sunset_bistro";
export type HomeLightingId = "warm" | "daylight" | "moonlight";

export interface HomeThemePreset {
  id: HomeThemePresetId;
  name: string;
  emoji: string;
  subtitle: string;
  floorTintHex: string | null;
  lightingId: HomeLightingId;
}

export const HOME_THEME_PRESETS: Record<HomeThemePresetId, HomeThemePreset> = {
  warm_wood: {
    id: "warm_wood",
    name: "따뜻한 원목 오두막",
    emoji: "🪵",
    subtitle: "침실 중심 · 포근한 원목 바닥 & 앰버 조명",
    floorTintHex: null,
    lightingId: "warm",
  },
  forest_study: {
    id: "forest_study",
    name: "솔숲 서재 코너",
    emoji: "🌿",
    subtitle: "독서 중심 · 차분한 세이지 바닥 & 맑은 자연광",
    floorTintHex: "#d5ebd8",
    lightingId: "daylight",
  },
  sunset_bistro: {
    id: "sunset_bistro",
    name: "노을빛 홈 카페",
    emoji: "🌇",
    subtitle: "부엌 중심 · 크림 로즈 바닥 & 달빛 무드등",
    floorTintHex: "#ffe0cc",
    lightingId: "moonlight",
  },
};

export const HOME_LIGHTING_META: Record<
  HomeLightingId,
  { label: string; emoji: string; overlayColor: number; overlayAlpha: number }
> = {
  warm: {
    label: "포근 앰버등",
    emoji: "🕯️",
    overlayColor: 0xffb86b,
    overlayAlpha: 0.1,
  },
  daylight: {
    label: "맑은 자연광",
    emoji: "☀️",
    overlayColor: 0xffffff,
    overlayAlpha: 0,
  },
  moonlight: {
    label: "달빛 무드등",
    emoji: "🌙",
    overlayColor: 0x3b4d7a,
    overlayAlpha: 0.2,
  },
};

export interface HomeBookSpec {
  key: string;
  title: string;
  emoji: string;
  summary: string;
  codexHint: string;
}

export const HOME_BOOKS: HomeBookSpec[] = [
  {
    key: "book.woodcraft",
    title: "해든 마을 목공 입문",
    emoji: "🪵",
    summary: "도윤 장인이 정리한 원목 결 살리기와 식탁 제작 노트.",
    codexHint: "도감 힌트: 솔숲에서 단단한 원목을 모으면 고급 가구를 만들 수 있어요.",
  },
  {
    key: "book.seasonal_cook",
    title: "솔숲 버섯과 제철 요리",
    emoji: "🍲",
    summary: "소라와 민재가 적은 버섯 수프·생선 스튜·당근 빵 비법.",
    codexHint: "도감 힌트: 솔숲 버섯 2개로 마이홈 부엌에서 버섯 수프를 끓여 보세요.",
  },
  {
    key: "book.lantern_tales",
    title: "달빛 등불과 파도 이야기",
    emoji: "🏮",
    summary: "해든 마을 5개 구역에 얽힌 등불지기 연우의 오래된 기록.",
    codexHint: "도감 힌트: 해변 산책로에서 주운 조개는 도감과 가구 제작에 쓰여요.",
  },
];

export interface HomeDishSpec {
  key: "mushroom_soup" | "fish_stew" | "carrot_bread";
  actionKey: "cook.mushroom_soup" | "cook.fish_stew" | "bake.bread";
  title: string;
  emoji: string;
  ingredientAsset: string;
  ingredientQty: number;
  producedAsset: string;
}

export const HOME_DISHES: HomeDishSpec[] = [
  {
    key: "mushroom_soup",
    actionKey: "cook.mushroom_soup",
    title: "솔숲 버섯 수프",
    emoji: "🍲",
    ingredientAsset: "ITEM_MUSHROOM",
    ingredientQty: 2,
    producedAsset: "ITEM_MUSHROOM_SOUP",
  },
  {
    key: "fish_stew",
    actionKey: "cook.fish_stew",
    title: "강변 생선 스튜",
    emoji: "🥘",
    ingredientAsset: "ITEM_FISH",
    ingredientQty: 1,
    producedAsset: "ITEM_FISH_STEW",
  },
  {
    key: "carrot_bread",
    actionKey: "bake.bread",
    title: "갓 구운 당근 빵",
    emoji: "🥐",
    ingredientAsset: "ITEM_CARROT",
    ingredientQty: 1,
    producedAsset: "ITEM_BREAD",
  },
];

export interface HomeThemeSnapshot {
  themePreset: HomeThemePresetId;
  floorTintHex: string | null;
  lightingId: HomeLightingId;
}

export interface HomeLivingState {
  themePreset: HomeThemePresetId;
  floorTintHex: string | null;
  lightingId: HomeLightingId;
  prevSnapshot: HomeThemeSnapshot | null;
  /** Test-only Rest stat (0 COIN, client prototype only) */
  restCount: number;
  restedTodayDay: string | null;
  /** Test-only Knowledge XP stat (0 COIN, client prototype only) */
  knowledgeXp: number;
  readBookKeys: string[];
  /** Currently plated steaming dish on My Home's dining table */
  platedDish: { key: string; label: string; emoji: string } | null;
}

const STORAGE_KEY = "vica_home_01_living_state_v1";

export const INITIAL_HOME_LIVING: HomeLivingState = {
  themePreset: "warm_wood",
  floorTintHex: null,
  lightingId: "warm",
  prevSnapshot: null,
  restCount: 0,
  restedTodayDay: null,
  knowledgeXp: 0,
  readBookKeys: [],
  platedDish: null,
};

export function loadHomeLiving(): HomeLivingState {
  if (typeof window === "undefined") return { ...INITIAL_HOME_LIVING };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...INITIAL_HOME_LIVING };
    const parsed = JSON.parse(raw) as Partial<HomeLivingState>;
    return {
      themePreset: parsed.themePreset ?? "warm_wood",
      floorTintHex: parsed.floorTintHex ?? null,
      lightingId: parsed.lightingId ?? "warm",
      prevSnapshot: parsed.prevSnapshot ?? null,
      restCount: typeof parsed.restCount === "number" ? parsed.restCount : 0,
      restedTodayDay: parsed.restedTodayDay ?? null,
      knowledgeXp: typeof parsed.knowledgeXp === "number" ? parsed.knowledgeXp : 0,
      readBookKeys: Array.isArray(parsed.readBookKeys) ? parsed.readBookKeys : [],
      platedDish: parsed.platedDish ?? null,
    };
  } catch {
    return { ...INITIAL_HOME_LIVING };
  }
}

export function saveHomeLiving(next: HomeLivingState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}
