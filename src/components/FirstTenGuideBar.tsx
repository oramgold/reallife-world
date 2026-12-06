"use client";

import type { OutdoorZoneId } from "@/world/maps/villageMap";
import {
  canCarePlazaToday,
  getFirstTenActiveSpec,
  getUnplayedBranch,
  isNextDayReturn,
  type FirstTenBranch,
  type FirstTenState,
} from "@/world/systems/firstTenMin";

interface FirstTenGuideBarProps {
  state: FirstTenState;
  todayKst: string;
  currentZoneId: OutdoorZoneId;
  onChooseBranch: (branch: FirstTenBranch) => void;
  onGoToZone: (zoneId: OutdoorZoneId) => void;
  onAdvance: () => void;
  onCarePlaza: () => void;
  onStartOtherBranch: () => void;
  onGoHome: () => void;
  isTransitioning: boolean;
  onDismiss: () => void;
  onResume: () => void;
  onOpenLanternStory: () => void;
  onOpenO2oMissions: () => void;
}

export function FirstTenGuideBar({
  state,
  todayKst,
  currentZoneId,
  onChooseBranch,
  onGoToZone,
  onAdvance,
  onCarePlaza,
  onStartOtherBranch,
  onGoHome,
  isTransitioning,
  onDismiss,
  onResume,
  onOpenLanternStory,
  onOpenO2oMissions,
}: FirstTenGuideBarProps) {
  const nextDay = isNextDayReturn(state, todayKst);
  const canCareToday = canCarePlazaToday(state, todayKst);
  const unplayedBranch = getUnplayedBranch(state);

  // Collapsed resumable pill when skipped (auto-expands on next-day return so returning players see the villager's memory)
  if (state.dismissed && !nextDay) {
    return (
      <div className="pointer-events-none fixed bottom-[84px] left-1/2 z-30 -translate-x-1/2">
        <button
          type="button"
          onClick={onResume}
          className="pointer-events-auto whitespace-nowrap rounded-full border border-amber-300 bg-[#fffaf0]/95 px-3 py-1.5 text-[11px] font-bold text-[#4a3220] shadow-sm backdrop-blur-xs hover:bg-amber-50"
        >
          ✨ 첫날 이야기 다시 보기
        </button>
      </div>
    );
  }

  // Intro: 0-60s diegetic choice right at Plaza entrance (no forced modal!)
  if (state.step === "intro") {
    return (
      <div className="pointer-events-none fixed bottom-[84px] left-1/2 z-30 w-[94vw] max-w-md -translate-x-1/2">
        <div className="pointer-events-auto rounded-2xl border border-amber-300 bg-[#fffaf0]/95 px-3 py-2 text-[#3f2818] shadow-md backdrop-blur-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#7a4b1f]">
              💬 해든 광장 주민들이 말을 걸어왔어요 (하나를 골라 시작!)
            </span>
            <button
              type="button"
              onClick={onDismiss}
              className="shrink-0 rounded-lg px-1.5 py-0.5 text-[10px] font-semibold text-[#8a6a4d] hover:bg-[#f5e7cf]"
            >
              건너뛰기
            </button>
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onChooseBranch("feast")}
              className="rounded-xl border border-orange-300 bg-orange-50 px-2.5 py-1.5 text-left text-[11px] font-bold text-orange-950 transition hover:bg-orange-100"
            >
              <div>🍲 소라의 첫 잔치상</div>
              <div className="text-[10px] font-normal text-orange-800">
                시장 → 솔숲 → 광장 잔치상
              </div>
            </button>
            <button
              type="button"
              onClick={() => onChooseBranch("lantern_path")}
              className="rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-left text-[11px] font-bold text-amber-950 transition hover:bg-amber-100"
            >
              <div>🏮 도윤의 첫 등불길</div>
              <div className="text-[10px] font-normal text-amber-800">
                해변 → 달빛언덕 → 광장 등불길
              </div>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Active step (clue_1, clue_2, deliver, or next-day follow-up)
  const spec = getFirstTenActiveSpec(state, todayKst);
  if (spec) {
    const inTargetZone = currentZoneId === spec.zoneId;
    return (
      <div className="pointer-events-none fixed bottom-[84px] left-1/2 z-30 w-[94vw] max-w-md -translate-x-1/2">
        <div className="pointer-events-auto rounded-2xl border border-amber-300 bg-[#fffaf0]/95 px-3 py-2 text-[#3f2818] shadow-md backdrop-blur-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-[#7a4b1f]">
                {nextDay ? "🌅 다시 돌아오셨네요! · " : "💬 "}
                {spec.speaker}
              </div>
              <p className="text-[11px] leading-snug text-[#4a3220]">
                &ldquo;{spec.speech}&rdquo;
              </p>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              className="shrink-0 rounded-lg px-1.5 py-0.5 text-[10px] font-semibold text-[#8a6a4d] hover:bg-[#f5e7cf]"
            >
              건너뛰기
            </button>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="text-[10px] text-[#7a5d43]">
              📍 목표: {spec.zoneLabel} · {spec.objectLabel}
            </span>
            {inTargetZone ? (
              <button
                type="button"
                onClick={onAdvance}
                className="shrink-0 rounded-xl bg-[#d97736] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#b85f25]"
              >
                {spec.actionButtonLabel}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onGoToZone(spec.zoneId)}
                className="shrink-0 rounded-xl bg-[#529b79] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#418464]"
              >
                📍 {spec.zoneLabel}
                {spec.zoneLabel.endsWith("로") ? "로 이동" : "으로 이동"}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Day 1 complete (same day): show visible change summary + daily care + tomorrow return hook + Lantern Story link
  if (state.step === "day1_done" && state.branch) {
    const isFeast = state.branch === "feast";
    return (
      <div className="pointer-events-none fixed bottom-[84px] left-1/2 z-30 w-[94vw] max-w-md -translate-x-1/2">
        <div className="pointer-events-auto rounded-2xl border border-emerald-300 bg-[#f4fbf6]/95 px-3 py-2 text-[#1e4d34] shadow-md backdrop-blur-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="text-[11px]">
              <div className="font-bold">
                {isFeast
                  ? "🍲 광장에 [소라의 첫 잔치상]이 차려졌어요!"
                  : "✨ 광장에 [도윤의 첫 등불길]이 켜졌어요!"}
              </div>
              <div className="text-[10px] text-[#2f6948]">
                {isFeast
                  ? "내일 다시 오면 소라가 어제 일을 기억하고 [달빛 다과회]를 부탁할 거예요."
                  : "내일 다시 오면 도윤이 어제 일을 기억하고 [별빛 풍향계]를 부탁할 거예요."}
              </div>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              className="shrink-0 rounded-lg px-1.5 py-0.5 text-[10px] font-semibold text-[#4a7c5f] hover:bg-emerald-100"
            >
              접기
            </button>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-end gap-1.5">
            {canCareToday ? (
              <button
                type="button"
                onClick={onCarePlaza}
                className="rounded-xl bg-orange-500 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-orange-600"
              >
                🧡 오늘의 광장 온기 채우기
              </button>
            ) : (
              <span className="rounded-xl bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
                🧡 광장 온기 {state.plazaWarmthCount}일째
              </span>
            )}
            <button
              type="button"
              onClick={onOpenO2oMissions}
              className="rounded-xl bg-sky-100 px-2.5 py-1 text-[10px] font-bold text-sky-950 hover:bg-sky-200"
            >
              🌍 현실 제안{state.realLifeConnectedCount > 0 ? ` (${state.realLifeConnectedCount}일)` : ""}
            </button>
            <button
              type="button"
              onClick={onOpenLanternStory}
              className="rounded-xl bg-amber-100 px-2.5 py-1 text-[10px] font-bold text-amber-950 hover:bg-amber-200"
            >
              🏮 등불 이야기도 이어보기
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Day 2 complete: daily care + real-life hook + unlock the other villager's story so BOTH props shine in Plaza!
  if (state.step === "day2_done" && state.branch) {
    const isFeast = state.branch === "feast";
    return (
      <div className="pointer-events-none fixed bottom-[84px] left-1/2 z-30 w-[94vw] max-w-md -translate-x-1/2">
        <div className="pointer-events-auto rounded-2xl border border-emerald-300 bg-[#f4fbf6]/95 px-3 py-2 text-[#1e4d34] shadow-md backdrop-blur-xs">
          <div className="flex items-start justify-between gap-2 text-[11px] font-bold">
            <span>
              {isFeast
                ? "☕ 소라와 [달빛 다과 테이블] 완성! 광장이 더 풍성해졌어요."
                : "🎐 도윤과 [별빛 풍향계] 완성! 등불길과 함께 빛나고 있어요."}
            </span>
            <button
              type="button"
              onClick={onDismiss}
              className="shrink-0 rounded-lg px-1.5 py-0.5 text-[10px] font-semibold text-[#4a7c5f] hover:bg-emerald-100"
            >
              접기
            </button>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              disabled={isTransitioning}
              onClick={onGoHome}
              className="rounded-xl bg-sky-800 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-sky-900 disabled:opacity-50"
            >
              🛏️ 집에 가서 쉬기
            </button>
            {canCareToday ? (
              <button
                type="button"
                onClick={onCarePlaza}
                className="rounded-xl bg-orange-500 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-orange-600"
              >
                🧡 오늘의 광장 온기 채우기
              </button>
            ) : (
              <span className="rounded-xl bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
                🧡 광장 온기 {state.plazaWarmthCount}일째
              </span>
            )}
            <button
              type="button"
              onClick={onOpenO2oMissions}
              className="rounded-xl bg-sky-100 px-2.5 py-1 text-[10px] font-bold text-sky-950 hover:bg-sky-200"
            >
              🌍 현실 제안{state.realLifeConnectedCount > 0 ? ` (${state.realLifeConnectedCount}일)` : ""}
            </button>
            {unplayedBranch && (
              <button
                type="button"
                onClick={onStartOtherBranch}
                className="rounded-xl bg-[#529b79] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#418464]"
              >
                {unplayedBranch === "lantern_path"
                  ? "🏮 도윤의 등불길도 이어하기"
                  : "🍲 소라의 잔치상도 이어하기"}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return null;
}
