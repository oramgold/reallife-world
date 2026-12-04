import type {
  HomeBookKey,
  HomeDishKey,
  HomeFloorTintHex,
  HomeLightingId,
  HomeLivingState,
  HomeLivingThemeSnapshot,
  HomeThemePresetId,
} from "@/lib/api/types";

export type {
  HomeBookKey,
  HomeDishKey,
  HomeFloorTintHex,
  HomeLightingId,
  HomeLivingState,
  HomeLivingThemeSnapshot as HomeThemeSnapshot,
  HomeThemePresetId,
};

export interface HomeThemePreset {
  id: HomeThemePresetId;
  name: string;
  emoji: string;
  subtitle: string;
  floorTintHex: HomeFloorTintHex;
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
  key: HomeBookKey;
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

export interface HomeDishIngredient {
  asset: string;
  quantity: number;
}

export interface HomeDishSpec {
  key: HomeDishKey;
  title: string;
  emoji: string;
  ingredients: HomeDishIngredient[];
  producedAsset: string | null;
  displayOnly: boolean;
  requiredCookingLevel?: number;
  requiredCookingXp?: number;
}

export const HOME_DISHES: HomeDishSpec[] = [
  {
    key: "mushroom_soup",
    title: "솔숲 버섯 수프",
    emoji: "🍲",
    ingredients: [{ asset: "ITEM_MUSHROOM", quantity: 2 }],
    producedAsset: "ITEM_MUSHROOM_SOUP",
    displayOnly: false,
    requiredCookingLevel: 3,
    requiredCookingXp: 100,
  },
  {
    key: "fish_stew",
    title: "강변 생선 스튜",
    emoji: "🥘",
    ingredients: [
      { asset: "ITEM_FISH", quantity: 1 },
      { asset: "ITEM_CARROT", quantity: 1 },
    ],
    producedAsset: "ITEM_FISH_STEW",
    displayOnly: false,
  },
  {
    key: "carrot_bread",
    title: "갓 구운 당근 빵",
    emoji: "🥐",
    ingredients: [{ asset: "ITEM_CARROT", quantity: 1 }],
    producedAsset: null,
    displayOnly: true,
  },
];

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
