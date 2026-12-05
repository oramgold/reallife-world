export type LanternStoryStep =
  | "not_started"
  | "found_letter"
  | "met_yeonwoo"
  | "lit_lantern";

export type LanternColorKey = "amber" | "sakura" | "mint";

export interface LanternColorSpec {
  key: LanternColorKey;
  label: string;
  emoji: string;
  hex: string;
  phaserColor: number;
  wishText: string;
}

export const LANTERN_COLORS: Record<LanternColorKey, LanternColorSpec> = {
  amber: {
    key: "amber",
    label: "따뜻한 호박빛",
    emoji: "🌕",
    hex: "#ffb84d",
    phaserColor: 0xffb84d,
    wishText: "해든 마을의 밤이 언제나 포근하길",
  },
  sakura: {
    key: "sakura",
    label: "벚꽃 분홍빛",
    emoji: "🌸",
    hex: "#ff9ec4",
    phaserColor: 0xff9ec4,
    wishText: "이웃들과 설레는 안부를 나누길",
  },
  mint: {
    key: "mint",
    label: "바다 민트빛",
    emoji: "🌊",
    hex: "#6fe6d0",
    phaserColor: 0x6fe6d0,
    wishText: "지친 하루 끝에 시원한 숨을 쉬길",
  },
};

export interface LanternStoryState {
  step: LanternStoryStep;
  letterChoice: "forest" | "sora" | null;
  lanternColor: LanternColorKey | null;
  pledgeDay: string | null;
  pledgeNote: string;
  memoryStamps: number;
}

const STORAGE_KEY = "vica_world_01_lantern_story_v1";

export const INITIAL_LANTERN_STORY: LanternStoryState = {
  step: "not_started",
  letterChoice: null,
  lanternColor: null,
  pledgeDay: null,
  pledgeNote: "",
  memoryStamps: 0,
};

export function getKstTodayKey(): string {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

export function loadLanternStory(): LanternStoryState {
  if (typeof window === "undefined") return { ...INITIAL_LANTERN_STORY };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...INITIAL_LANTERN_STORY };
    const parsed = JSON.parse(raw) as Partial<LanternStoryState>;
    return {
      step: parsed.step ?? "not_started",
      letterChoice: parsed.letterChoice ?? null,
      lanternColor: parsed.lanternColor ?? null,
      pledgeDay: parsed.pledgeDay ?? null,
      pledgeNote: parsed.pledgeNote ?? "",
      memoryStamps: typeof parsed.memoryStamps === "number" ? parsed.memoryStamps : 0,
    };
  } catch {
    return { ...INITIAL_LANTERN_STORY };
  }
}

export function saveLanternStory(next: LanternStoryState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}
