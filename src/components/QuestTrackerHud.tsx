"use client";

import { useState } from "react";
import type { Quest } from "@/lib/api";

interface QuestTrackerHudProps {
  quests: Quest[];
  claimingId: string | null;
  onClaimQuest: (questId: string) => void;
  onOpenQuestModal: () => void;
}

export function QuestTrackerHud({
  quests,
  claimingId,
  onClaimQuest,
  onOpenQuestModal,
}: QuestTrackerHudProps) {
  const [collapsed, setCollapsed] = useState(false);

  const claimableCount = quests.filter((q) => q.status === "completed").length;
  // Prioritize completed (claimable) quests first, then in-progress, max 3
  const tracked = [...quests]
    .filter((q) => q.status !== "claimed")
    .sort((a, b) => {
      if (a.status === "completed" && b.status !== "completed") return -1;
      if (a.status !== "completed" && b.status === "completed") return 1;
      return 0;
    })
    .slice(0, 3);

  return (
    <div className="pointer-events-auto w-60 rounded-2xl border border-[#d9c3a3] bg-[#fffaf0]/94 text-xs text-[#3f2818] shadow-sm backdrop-blur-xs">
      <div className="flex items-center justify-between border-b border-[#ead9be] px-3 py-1.5">
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="flex items-center gap-1.5 font-bold text-[#3f2818]"
        >
          <span>{collapsed ? "▸" : "▾"}</span>
          <span>퀘스트 트래커</span>
          {claimableCount > 0 && (
            <span className="animate-pulse rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-white">
              {claimableCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={onOpenQuestModal}
          className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-[#529b79] hover:bg-[#eef8f2]"
        >
          전체 보기
        </button>
      </div>

      {!collapsed && (
        <div className="space-y-2 p-2.5">
          {tracked.length === 0 ? (
            <div className="py-1 text-center text-[11px] text-[#7a5d43]">
              모든 미션을 완료했습니다! 🎉
            </div>
          ) : (
            tracked.map((q) => {
              const pct = Math.min(
                100,
                Math.round((q.progress / Math.max(1, q.target)) * 100)
              );
              const isCompleted = q.status === "completed";
              return (
                <div
                  key={q.id}
                  className={`rounded-xl border p-2 ${
                    isCompleted
                      ? "border-amber-300 bg-amber-50/90"
                      : "border-[#ead9be] bg-[#fcf4e6]/80"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-semibold text-[#3f2818]">
                      {q.title}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-[#7a5d43]">
                      {q.progress}/{q.target}
                    </span>
                  </div>

                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#e9d8bc]">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isCompleted ? "bg-amber-500" : "bg-[#529b79]"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  {isCompleted && (
                    <button
                      type="button"
                      disabled={claimingId === q.id}
                      onClick={() => onClaimQuest(q.id)}
                      className="mt-1.5 w-full animate-pulse rounded-lg bg-amber-500 py-1 text-[11px] font-bold text-white shadow-2xs transition hover:bg-amber-600 disabled:opacity-50"
                    >
                      {claimingId === q.id
                        ? "수령 중..."
                        : `✨ 보상 받기 (+${q.reward_coins} COIN)`}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
