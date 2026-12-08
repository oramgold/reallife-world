"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import {
  formatAssetLabel,
  type FestivalProgress,
  type Quest,
} from "@/lib/api";

interface QuestModalProps {
  startWithVillage: boolean;
  villageStories: ReactNode;
  villageLife: ReactNode;
  day: string;
  quests: Quest[];
  festival: FestivalProgress | null;
  mushroomQty: number;
  claimingId: string | null;
  contributingFestival: boolean;
  errorMsg: string | null;
  onClaimQuest: (questId: string) => void;
  onContributeFestival: () => void;
  onClose: () => void;
}

type ModalTab = "daily" | "story" | "festival" | "village" | "life";

const TABS: Array<{ id: ModalTab; label: string }> = [
  { id: "village", label: "마을 의뢰" },
  { id: "life", label: "마을 생활" },
  { id: "daily", label: "일일 미션" },
  { id: "story", label: "스토리 (1~5장)" },
  { id: "festival", label: "주간 축제" },
];

export function QuestModal({
  startWithVillage,
  villageStories,
  villageLife,
  day,
  quests,
  festival,
  mushroomQty,
  claimingId,
  contributingFestival,
  errorMsg,
  onClaimQuest,
  onContributeFestival,
  onClose,
}: QuestModalProps) {
  const [tab, setTab] = useState<ModalTab>(startWithVillage ? "village" : "daily");

  const dailyQuests = quests.filter((q) => q.story_step === undefined);
  const storyQuests = quests
    .filter((q) => q.story_step !== undefined)
    .sort((a, b) => (a.story_step ?? 0) - (b.story_step ?? 0));

  const visibleList = tab === "daily" ? dailyQuests : storyQuests;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c1d12]/45 p-3 backdrop-blur-[1px]">
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-4 py-3">
          <div>
            <h2 className="text-base font-bold">해든 마을 퀘스트 & 주간 축제</h2>
            <p className="text-[11px] text-[#7a5d43]">
              {day && `마을 달력 · ${day}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-xs font-semibold text-[#6d5038] hover:bg-[#ead9be]"
          >
            닫기
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-[#ead9be] bg-[#fcf4e6] px-3 py-2">
          {TABS.map((t) => {
            const readyCount =
              t.id === "daily"
                ? dailyQuests.filter((q) => q.status === "ready").length
                : t.id === "story"
                  ? storyQuests.filter((q) => q.status === "ready").length
                  : 0;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  tab === t.id
                    ? "bg-[#529b79] text-white shadow-2xs"
                    : "text-[#5c4028] hover:bg-[#efe0c6]"
                }`}
              >
                <span>{t.label}</span>
                {readyCount > 0 && (
                  <span className="rounded-full bg-amber-400 px-1.5 text-[10px] font-bold text-[#3f2818]">
                    {readyCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-4 text-xs">
          {errorMsg && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-medium text-rose-800">
              {errorMsg}
            </div>
          )}

          {tab === "life" ? villageLife : tab === "village" ? villageStories : tab === "festival" ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-emerald-950">
                    🎪 마을 광장 주간 축제 (festival.contribute)
                  </span>
                  <span className="font-mono font-bold text-emerald-700">
                    {festival?.contributions ?? 0} / {festival?.target ?? 30}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-emerald-900">
                  솔숲 채집길(`...0301`)에서 채집한 <strong>솔숲 버섯(ITEM_MUSHROOM) 1개</strong>를
                  광장 이벤트존(`...0303`)에 기부해 마을 축제를 함께 완성하세요!
                </p>

                <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-emerald-200">
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          ((festival?.contributions ?? 0) /
                            Math.max(1, festival?.target ?? 30)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>

                <div className="mt-2 flex items-center justify-between text-[11px] text-emerald-800">
                  <span>내 기여 횟수: {festival?.mine ?? 0}회</span>
                  <span className="font-mono">보유 버섯: {mushroomQty}개</span>
                </div>
              </div>

              <button
                type="button"
                disabled={contributingFestival || mushroomQty < 1}
                onClick={onContributeFestival}
                className="w-full rounded-xl bg-[#529b79] py-2.5 font-bold text-white shadow-2xs transition hover:bg-[#418464] disabled:opacity-50"
              >
                {contributingFestival
                  ? "기부 처리 중..."
                  : mushroomQty < 1
                    ? "솔숲 버섯(ITEM_MUSHROOM) 1개 필요"
                    : "🍄 솔숲 버섯 1개 기부하기 (community XP +5)"}
              </button>
            </div>
          ) : (
            visibleList.map((q) => {
              const pct = Math.min(
                100,
                Math.round((q.progress / Math.max(1, q.target)) * 100)
              );
              const isReady = q.status === "ready";
              const isLocked = q.status === "locked";
              const isClaimed = q.status === "claimed";

              return (
                <div
                  key={q.id}
                  className={`rounded-xl border p-3 ${
                    isReady
                      ? "border-amber-300 bg-amber-50/80"
                      : isClaimed || isLocked
                        ? "border-[#e5d2b5] bg-[#f7f2e8] opacity-75"
                        : "border-[#e5d2b5] bg-white"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-[#3f2818]">
                        {q.story_step !== undefined ? `[${q.story_step}장] ` : ""}
                        {q.title}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-[#7a5d43]">
                        {q.key}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="rounded-full bg-[#f5e7cf] px-2 py-0.5 font-mono text-[11px] font-bold text-[#5c4028]">
                        +{q.reward.coins} COIN · +{q.reward.xp} XP
                      </div>
                      {q.reward.item && (
                        <div className="mt-0.5 text-[10px] font-semibold text-emerald-700">
                          + {formatAssetLabel(q.reward.item)} 1
                        </div>
                      )}
                      {q.reward.recipe && (
                        <div className="mt-0.5 text-[10px] font-semibold text-amber-800">
                          🔓 레시피 해금: {q.reward.recipe}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#e9d8bc]">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isClaimed
                            ? "bg-stone-400"
                            : isReady
                              ? "bg-amber-500"
                              : "bg-[#529b79]"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-[#5c4028]">
                      {q.progress}/{q.target}
                    </span>
                  </div>

                  <div className="mt-2 flex justify-end">
                    {isReady ? (
                      <button
                        type="button"
                        disabled={claimingId === q.id}
                        onClick={() => onClaimQuest(q.id)}
                        className="rounded-xl bg-amber-500 px-3.5 py-1.5 font-bold text-white shadow-2xs transition hover:bg-amber-600 disabled:opacity-50"
                      >
                        {claimingId === q.id ? "보상 수령 중..." : "✨ 보상 수령"}
                      </button>
                    ) : isClaimed ? (
                      <span className="rounded-lg bg-stone-200 px-2.5 py-1 text-[11px] font-semibold text-stone-600">
                        수령 완료
                      </span>
                    ) : isLocked ? (
                      <span className="rounded-lg bg-stone-200 px-2.5 py-1 text-[11px] font-semibold text-stone-500">
                        🔒 이전 스토리 완료 시 해금
                      </span>
                    ) : (
                      <span className="rounded-lg bg-[#fcf4e6] px-2.5 py-1 text-[11px] font-medium text-[#7a5d43]">
                        진행 중
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
