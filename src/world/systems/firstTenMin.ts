import type { OutdoorZoneId } from "../maps/villageMap";
import { getKstTodayKey } from "./lanternStory";

export type FirstTenBranch = "feast" | "lantern_path";

export type FirstTenStep =
  | "intro"
  | "clue_1"
  | "clue_2"
  | "deliver"
  | "day1_done"
  | "day2_done";

export interface FirstTenState {
  branch: FirstTenBranch | null;
  step: FirstTenStep;
  dismissed: boolean;
  day1CompletedKstDay: string | null;
  day2CompletedKstDay: string | null;
  completedBranches: FirstTenBranch[];
  plazaWarmthCount: number;
  lastWarmthKstDay: string | null;
  realLifeConnectedCount: number;
  lastRealLifeKstDay: string | null;
}

export const INITIAL_FIRST_TEN: FirstTenState = {
  branch: null,
  step: "intro",
  dismissed: false,
  day1CompletedKstDay: null,
  day2CompletedKstDay: null,
  completedBranches: [],
  plazaWarmthCount: 0,
  lastWarmthKstDay: null,
  realLifeConnectedCount: 0,
  lastRealLifeKstDay: null,
};

const STORAGE_KEY = "vica_play_01_first10_v1";

export function getEffectiveKstDay(): string {
  if (typeof window !== "undefined") {
    try {
      const param = new URLSearchParams(window.location.search).get("vicaDay");
      if (param && /^\d{4}-\d{2}-\d{2}$/.test(param)) {
        return param;
      }
    } catch {
      // ignore URL parse errors
    }
  }
  return getKstTodayKey();
}

/** Refresh the guide at Seoul midnight and after a suspended tab resumes. */
export function observeAdventureDay(onDay: (day: string) => void): () => void {
  const dayMs = 24 * 60 * 60 * 1000;
  let timer: ReturnType<typeof setTimeout>;
  function refresh() {
    clearTimeout(timer);
    const now = Date.now();
    onDay(getEffectiveKstDay());
    const untilMidnight = dayMs - ((now + 9 * 60 * 60 * 1000) % dayMs);
    timer = setTimeout(refresh, untilMidnight);
  }
  function onVisibility() {
    if (document.visibilityState === "visible") refresh();
  }
  refresh();
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pageshow", refresh);
  window.addEventListener("focus", refresh);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pageshow", refresh);
    window.removeEventListener("focus", refresh);
  };
}

export function isNextDayReturn(
  state: FirstTenState,
  todayKst: string
): boolean {
  return (
    state.step === "day1_done" &&
    state.branch !== null &&
    state.day1CompletedKstDay !== null &&
    todayKst > state.day1CompletedKstDay
  );
}

export function loadFirstTenState(): FirstTenState {
  if (typeof window === "undefined") return { ...INITIAL_FIRST_TEN };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...INITIAL_FIRST_TEN };
    const parsed = JSON.parse(raw) as Partial<FirstTenState>;
    const validBranch =
      parsed.branch === "feast" || parsed.branch === "lantern_path"
        ? parsed.branch
        : null;
    const validSteps: FirstTenStep[] = [
      "intro",
      "clue_1",
      "clue_2",
      "deliver",
      "day1_done",
      "day2_done",
    ];
    const step =
      parsed.step && validSteps.includes(parsed.step) ? parsed.step : "intro";
    const completedBranches = Array.isArray(parsed.completedBranches)
      ? parsed.completedBranches.filter(
          (b): b is FirstTenBranch => b === "feast" || b === "lantern_path"
        )
      : [];
    return {
      branch: validBranch,
      step,
      dismissed: Boolean(parsed.dismissed),
      day1CompletedKstDay:
        typeof parsed.day1CompletedKstDay === "string"
          ? parsed.day1CompletedKstDay
          : null,
      day2CompletedKstDay:
        typeof parsed.day2CompletedKstDay === "string"
          ? parsed.day2CompletedKstDay
          : null,
      completedBranches,
      plazaWarmthCount:
        typeof parsed.plazaWarmthCount === "number" && parsed.plazaWarmthCount >= 0
          ? Math.floor(parsed.plazaWarmthCount)
          : 0,
      lastWarmthKstDay:
        typeof parsed.lastWarmthKstDay === "string"
          ? parsed.lastWarmthKstDay
          : null,
      realLifeConnectedCount:
        typeof parsed.realLifeConnectedCount === "number" &&
        parsed.realLifeConnectedCount >= 0
          ? Math.floor(parsed.realLifeConnectedCount)
          : 0,
      lastRealLifeKstDay:
        typeof parsed.lastRealLifeKstDay === "string"
          ? parsed.lastRealLifeKstDay
          : null,
    };
  } catch {
    return { ...INITIAL_FIRST_TEN };
  }
}

export function saveFirstTenState(next: FirstTenState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export interface FirstTenStepSpec {
  zoneId: OutdoorZoneId;
  zoneLabel: string;
  tx: number;
  ty: number;
  speaker: string;
  speech: string;
  objectLabel: string;
  actionButtonLabel: string;
  completeToast: string;
}

export function getFirstTenActiveSpec(
  state: FirstTenState,
  todayKst: string
): FirstTenStepSpec | null {
  if (!state.branch) return null;

  if (state.branch === "feast") {
    if (state.step === "clue_1") {
      return {
        zoneId: "riverside-market-2d",
        zoneLabel: "강변 시장",
        tx: 10,
        ty: 9,
        speaker: "소라",
        speech: "강변 시장 노점에서 제철 허브 쪽지만 챙겨다 줄래?",
        objectLabel: "🌿 제철 허브 쪽지",
        actionButtonLabel: "🌿 허브 쪽지 챙기기",
        completeToast: "🌿 제철 허브 쪽지 발견! 이제 솔숲에서 버섯 바구니를 챙겨요.",
      };
    }
    if (state.step === "clue_2") {
      return {
        zoneId: "pine-forest-2d",
        zoneLabel: "솔숲",
        tx: 9,
        ty: 10,
        speaker: "소라",
        speech: "솔숲 오솔길에 둔 향긋한 버섯 바구니를 가져오면 완벽해!",
        objectLabel: "🍄 솔숲 버섯 바구니",
        actionButtonLabel: "🍄 버섯 바구니 챙기기",
        completeToast: "🍄 버섯 바구니 확보! 광장 소라에게 건네 잔치상을 차려요!",
      };
    }
    if (state.step === "deliver") {
      return {
        zoneId: "haedeun-town-2d",
        zoneLabel: "해든 광장",
        tx: 11,
        ty: 10,
        speaker: "소라",
        speech: "어서 와! 광장 중앙에 첫 잔치상을 같이 차려보자!",
        objectLabel: "🍲 소라에게 건네기",
        actionButtonLabel: "🍲 광장 잔치상 차리기",
        completeToast:
          "🍲 광장에 [소라의 첫 잔치상]이 차려졌어요! 내일 다시 오면 소라가 다음 일을 부탁할 거예요.",
      };
    }
    if (isNextDayReturn(state, todayKst)) {
      return {
        zoneId: "haedeun-town-2d",
        zoneLabel: "해든 광장",
        tx: 11,
        ty: 10,
        speaker: "소라 (다음 날 기억)",
        speech:
          "어제 차린 잔치상 덕분에 해변 주민들도 놀러 왔어! 오늘은 [달빛 다과회] 같이 열래?",
        objectLabel: "☕ 달빛 다과회 준비",
        actionButtonLabel: "☕ 달빛 다과회 열기",
        completeToast:
          "☕ 광장에 [달빛 다과 테이블]이 추가됐어요! 주민들이 어제와 오늘의 변화를 기억합니다.",
      };
    }
    return null;
  }

  // Branch B: lantern_path (도윤의 첫 등불길)
  if (state.step === "clue_1") {
    return {
      zoneId: "coastal-walk-2d",
      zoneLabel: "해변 산책로",
      tx: 13,
      ty: 9,
      speaker: "도윤",
      speech: "해변 산책로에 반짝이는 조개 반사경이 있어. 하나만 주워줄래?",
      objectLabel: "🐚 조개 반사경",
      actionButtonLabel: "🐚 조개 반사경 줍기",
      completeToast: "🐚 조개 반사경 발견! 이제 달빛 언덕에서 등불 각도를 맞춰요.",
    };
  }
  if (state.step === "clue_2") {
    return {
      zoneId: "moonlight-hill-2d",
      zoneLabel: "달빛 언덕",
      tx: 11,
      ty: 8,
      speaker: "도윤",
      speech: "달빛 언덕 표지석에서 광장 쪽으로 등불 빛 방향을 맞춰줘!",
      objectLabel: "🔭 달빛 각도표",
      actionButtonLabel: "🔭 빛 방향 맞추기",
      completeToast: "🔭 빛 방향 정렬 완료! 광장 도윤에게 돌아가 등불길을 켜요!",
    };
  }
  if (state.step === "deliver") {
    return {
      zoneId: "haedeun-town-2d",
      zoneLabel: "해든 광장",
      tx: 16,
      ty: 10,
      speaker: "도윤",
      speech: "딱 맞췄네! 이제 광장 길목에 첫 등불길을 함께 켜보자!",
      objectLabel: "🏮 도윤에게 건네기",
      actionButtonLabel: "🏮 광장 등불길 켜기",
      completeToast:
        "✨ 광장에 [도윤의 첫 등불길]이 켜졌어요! 내일 다시 오면 도윤이 새 부탁을 준비해 둘 거예요.",
    };
  }
  if (isNextDayReturn(state, todayKst)) {
    return {
      zoneId: "haedeun-town-2d",
      zoneLabel: "해든 광장",
      tx: 16,
      ty: 10,
      speaker: "도윤 (다음 날 기억)",
      speech:
        "어제 켠 등불길 보고 강변 시장까지 환해졌대! 오늘은 [별빛 풍향계] 같이 달아볼까?",
      objectLabel: "🎐 별빛 풍향계 달기",
      actionButtonLabel: "🎐 별빛 풍향계 달기",
      completeToast:
        "🎐 광장에 [별빛 풍향계]가 세워졌어요! 어제 켠 등불길과 함께 마을 풍경이 달라졌습니다.",
    };
  }
  return null;
}

export function advanceFirstTenState(
  prev: FirstTenState,
  todayKst: string
): { next: FirstTenState; toast: string | null } {
  const spec = getFirstTenActiveSpec(prev, todayKst);
  if (!spec) return { next: prev, toast: null };

  if (prev.step === "clue_1") {
    return {
      next: { ...prev, step: "clue_2", dismissed: false },
      toast: spec.completeToast,
    };
  }
  if (prev.step === "clue_2") {
    return {
      next: { ...prev, step: "deliver", dismissed: false },
      toast: spec.completeToast,
    };
  }
  if (prev.step === "deliver") {
    return {
      next: {
        ...prev,
        step: "day1_done",
        day1CompletedKstDay: todayKst,
        dismissed: false,
      },
      toast: spec.completeToast,
    };
  }
  if (isNextDayReturn(prev, todayKst)) {
    const completedBranches =
      prev.branch && !prev.completedBranches.includes(prev.branch)
        ? [...prev.completedBranches, prev.branch]
        : prev.completedBranches;
    return {
      next: {
        ...prev,
        step: "day2_done",
        day2CompletedKstDay: todayKst,
        completedBranches,
        dismissed: false,
      },
      toast: spec.completeToast,
    };
  }
  return { next: prev, toast: null };
}

export function hasBuiltPlazaProp(state: FirstTenState): boolean {
  return (
    state.step === "day1_done" ||
    state.step === "day2_done" ||
    state.completedBranches.length > 0
  );
}

export function canCarePlazaToday(
  state: FirstTenState,
  todayKst: string
): boolean {
  return hasBuiltPlazaProp(state) && state.lastWarmthKstDay !== todayKst;
}

export function carePlazaProp(
  prev: FirstTenState,
  todayKst: string
): { next: FirstTenState; toast: string | null } {
  if (!canCarePlazaToday(prev, todayKst)) {
    return { next: prev, toast: null };
  }
  const nextCount = prev.plazaWarmthCount + 1;
  const isFeast = prev.branch === "feast";
  return {
    next: {
      ...prev,
      plazaWarmthCount: nextCount,
      lastWarmthKstDay: todayKst,
    },
    toast: isFeast
      ? `🍲 소라 잔치상에 따뜻한 국자를 더했어요! (광장 온기 ${nextCount}일째)`
      : `✨ 도윤 등불길 심지를 다듬어 불빛이 더 환해졌어요! (광장 온기 ${nextCount}일째)`,
  };
}

export function getUnplayedBranch(state: FirstTenState): FirstTenBranch | null {
  if (state.step !== "day2_done" || !state.branch) return null;
  const other: FirstTenBranch =
    state.branch === "feast" ? "lantern_path" : "feast";
  return state.completedBranches.includes(other) ? null : other;
}

export function startOtherBranch(prev: FirstTenState): FirstTenState {
  const other = getUnplayedBranch(prev);
  if (!other) return prev;
  const completedBranches =
    prev.branch && !prev.completedBranches.includes(prev.branch)
      ? [...prev.completedBranches, prev.branch]
      : prev.completedBranches;
  return {
    ...prev,
    branch: other,
    step: "clue_1",
    dismissed: false,
    day1CompletedKstDay: null,
    day2CompletedKstDay: null,
    completedBranches,
  };
}

export interface RealLifeStoryHook {
  villager: string;
  title: string;
  homeActionLabel: string;
  suggestion: string;
  doneMessage: string;
}

export function getRealLifeStoryHook(
  state: FirstTenState
): RealLifeStoryHook | null {
  if (!state.branch && state.completedBranches.length === 0) return null;
  const activeBranch = state.branch ?? state.completedBranches[0];
  if (activeBranch === "feast") {
    return {
      villager: "소라",
      title: "🍲 소라의 현실 제안 (집에서도 10초 완료)",
      homeActionLabel: "💧 물/따뜻한 차 한 모금 마셨어요",
      suggestion:
        "잔치상을 차렸으니 현실에서도 내 몸을 챙겨봐요! 물 한 잔 천천히 마시거나 따뜻한 차 한 모금으로 충분해요. (비용·위치·사진 불필요)",
      doneMessage:
        "🍲 소라가 현실에서 챙긴 따뜻한 기운을 광장 잔치상에 담아뒀어요!",
    };
  }
  return {
    villager: "도윤",
    title: "🏮 도윤의 현실 제안 (집에서도 10초 완료)",
    homeActionLabel: "🌤️ 창밖 10초 보기 · 어깨 스트레칭 했어요",
    suggestion:
      "등불길을 켰으니 현실에서도 눈과 어깨를 잠시 쉬게 해줘요! 창밖 하늘을 10초 보거나 기지개 한 번이면 충분해요. (비용·위치·사진 불필요)",
    doneMessage:
      "✨ 도윤이 현실에서 쉬고 온 맑은 기운을 광장 등불길에 더해뒀어요!",
  };
}

export function canRecordRealLifeToday(
  state: FirstTenState,
  todayKst: string
): boolean {
  return state.lastRealLifeKstDay !== todayKst;
}

export function recordRealLifeConnection(
  prev: FirstTenState,
  todayKst: string
): { next: FirstTenState; toast: string | null } {
  if (!canRecordRealLifeToday(prev, todayKst)) {
    return { next: prev, toast: null };
  }
  const nextCount = prev.realLifeConnectedCount + 1;
  const hook = getRealLifeStoryHook(prev);
  const baseToast =
    hook?.doneMessage ??
    "🌍 현실에서 다녀온 기운 덕분에 해든 광장이 더 따뜻해졌어요!";
  return {
    next: {
      ...prev,
      realLifeConnectedCount: nextCount,
      lastRealLifeKstDay: todayKst,
    },
    toast: `${baseToast} (현실 연결 ${nextCount}일째 · 교환 불가 온기 기록)`,
  };
}
