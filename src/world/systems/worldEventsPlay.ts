export type PlayerEmoteId = "wave" | "heart" | "music" | "sparkle";

export interface EmoteSpec {
  id: PlayerEmoteId;
  emoji: string;
  label: string;
  npcReplyEmoji: string;
  npcReplyLine: string;
}

export const EMOTE_OPTIONS: EmoteSpec[] = [
  {
    id: "wave",
    emoji: "👋",
    label: "인사",
    npcReplyEmoji: "😊👋",
    npcReplyLine: "반가워요! 오늘도 좋은 하루!",
  },
  {
    id: "heart",
    emoji: "❤️",
    label: "하트",
    npcReplyEmoji: "🥰💕",
    npcReplyLine: "고마워요! 마음이 따뜻해졌어요!",
  },
  {
    id: "music",
    emoji: "🎵",
    label: "신남",
    npcReplyEmoji: "🎶💃",
    npcReplyLine: "흥이 나네요! 같이 콧노래 불러요~",
  },
  {
    id: "sparkle",
    emoji: "✨",
    label: "반짝",
    npcReplyEmoji: "🌟✨",
    npcReplyLine: "와, 오늘따라 더 반짝이시네요!",
  },
];

export interface BeachBottleNote {
  id: string;
  author: string;
  title: string;
  message: string;
}

export const BEACH_BOTTLE_NOTES: BeachBottleNote[] = [
  {
    id: "bottle_tide_1",
    author: "먼 섬의 등대지기",
    title: "🌊 파도 너머에서 보낸 안부",
    message:
      "해든 마을의 등불빛이 수평선 너머까지 보인답니다. 오늘 하루도 고생 많았어요!",
  },
  {
    id: "bottle_shell_2",
    author: "어린 시절의 도윤",
    title: "🐚 비밀 조개 지도",
    message:
      "언젠가 해든 광장에 마을 사람들이 다 같이 모이는 멋진 등불길을 만들고 싶어!",
  },
  {
    id: "bottle_soup_3",
    author: "여행하는 요리사",
    title: "🍲 최고의 수프 비법",
    message:
      "제일 맛있는 수프의 비밀 재료는 버섯도 허브도 아니라, 같이 나눠 먹는 이웃이랍니다.",
  },
  {
    id: "bottle_star_4",
    author: "달빛 언덕의 시인",
    title: "🌠 별똥별을 기다리며",
    message:
      "달빛 언덕에서 떨어지는 별을 보며 소원을 빌면, 작은 행운이 꼭 찾아온대요.",
  },
  {
    id: "bottle_pine_5",
    author: "솔숲의 다람쥐 친구",
    title: "🌲 솔방울 다섯 개의 약속",
    message:
      "솔숲 오솔길에서 잠깐 숨을 크게 들이마셔 보세요. 숲이 조용히 응원해 줄 거예요.",
  },
  {
    id: "bottle_home_6",
    author: "촌장 해든",
    title: "🏡 해든 마을의 첫 번째 편지",
    message:
      "누구든 지칠 때 편히 돌아와 쉬어갈 수 있는 마을, 그게 바로 우리 해든 마을입니다.",
  },
];

export interface WorldEventsPlayState {
  collectedBottleIds: string[];
  lastBottleKstDay: string | null;
  starWishesCount: number;
  lastWishKstDay: string | null;
  emotesSentCount: number;
  onsenSoaksCount: number;
}

export const INITIAL_WORLD_EVENTS_PLAY: WorldEventsPlayState = {
  collectedBottleIds: [],
  lastBottleKstDay: null,
  starWishesCount: 0,
  lastWishKstDay: null,
  emotesSentCount: 0,
  onsenSoaksCount: 0,
};

const STORAGE_KEY = "vica_play_06_world_events_v1";

export function loadWorldEventsPlayState(): WorldEventsPlayState {
  if (typeof window === "undefined") return { ...INITIAL_WORLD_EVENTS_PLAY };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...INITIAL_WORLD_EVENTS_PLAY };
    const parsed = JSON.parse(raw) as Partial<WorldEventsPlayState>;
    const validIds = new Set(BEACH_BOTTLE_NOTES.map((b) => b.id));
    const collectedBottleIds = Array.isArray(parsed.collectedBottleIds)
      ? Array.from(
          new Set(
            parsed.collectedBottleIds.filter(
              (id): id is string => typeof id === "string" && validIds.has(id)
            )
          )
        )
      : [];
    return {
      collectedBottleIds,
      lastBottleKstDay:
        typeof parsed.lastBottleKstDay === "string"
          ? parsed.lastBottleKstDay
          : null,
      starWishesCount:
        typeof parsed.starWishesCount === "number" && parsed.starWishesCount >= 0
          ? Math.floor(parsed.starWishesCount)
          : 0,
      lastWishKstDay:
        typeof parsed.lastWishKstDay === "string" ? parsed.lastWishKstDay : null,
      emotesSentCount:
        typeof parsed.emotesSentCount === "number" && parsed.emotesSentCount >= 0
          ? Math.floor(parsed.emotesSentCount)
          : 0,
      onsenSoaksCount:
        typeof parsed.onsenSoaksCount === "number" && parsed.onsenSoaksCount >= 0
          ? Math.floor(parsed.onsenSoaksCount)
          : 0,
    };
  } catch {
    return { ...INITIAL_WORLD_EVENTS_PLAY };
  }
}

export function saveWorldEventsPlayState(next: WorldEventsPlayState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

function hashDay(day: string): number {
  let h = 0;
  for (let i = 0; i < day.length; i += 1) {
    h = (h * 31 + day.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function hasBeachBottleToday(
  state: WorldEventsPlayState,
  todayKst: string
): boolean {
  if (!todayKst) return false;
  return state.lastBottleKstDay !== todayKst;
}

export function pickupBeachBottle(
  prev: WorldEventsPlayState,
  todayKst: string
): { next: WorldEventsPlayState; note: BeachBottleNote | null } {
  if (!hasBeachBottleToday(prev, todayKst)) {
    return { next: prev, note: null };
  }
  // Prefer an uncollected note when available, else deterministic by KST day
  const uncollected = BEACH_BOTTLE_NOTES.filter(
    (b) => !prev.collectedBottleIds.includes(b.id)
  );
  const pool = uncollected.length > 0 ? uncollected : BEACH_BOTTLE_NOTES;
  const note = pool[hashDay(todayKst) % pool.length];
  const collectedBottleIds = prev.collectedBottleIds.includes(note.id)
    ? prev.collectedBottleIds
    : [...prev.collectedBottleIds, note.id];

  return {
    next: {
      ...prev,
      collectedBottleIds,
      lastBottleKstDay: todayKst,
    },
    note,
  };
}

export function makeShootingStarWish(
  prev: WorldEventsPlayState,
  todayKst: string
): { next: WorldEventsPlayState; toast: string } {
  const nextCount = prev.starWishesCount + 1;
  return {
    next: {
      ...prev,
      starWishesCount: nextCount,
      lastWishKstDay: todayKst || prev.lastWishKstDay,
    },
    toast: `🌠 별똥별에 소원을 빌었어요! (누적 별빛 소원 ${nextCount}회 · 교환 불가 기록)`,
  };
}

export function soakInOnsen(
  prev: WorldEventsPlayState
): { next: WorldEventsPlayState; toast: string } {
  const nextCount = (prev.onsenSoaksCount ?? 0) + 1;
  return {
    next: {
      ...prev,
      onsenSoaksCount: nextCount,
    },
    toast: `♨️ 벚꽃 노천 온천에 발을 담그고 피로를 풀었어요! (온천 족욕 ${nextCount}회 · 교환 불가)`,
  };
}
