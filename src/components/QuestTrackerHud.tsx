"use client";

import { useEffect, useState } from "react";
import type { FestivalProgress, Quest } from "@/lib/api";

interface QuestTrackerHudProps {
  quests: Quest[];
  festival: FestivalProgress | null;
  claimingId: string | null;
  onClaimQuest: (questId: string) => void;
  onOpenQuestModal: () => void;
}

export function QuestTrackerHud({
  quests,
  festival,
  claimingId,
  onClaimQuest,
  onOpenQuestModal,
}: QuestTrackerHudProps) {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth <= 480) {
      setCollapsed(true);
    }
  }, []);

  const readyCount = quests.filter((q) => q.status === "ready").length;
  // Prioritize ready quests first, then active, skip claimed & locked, max 3
  const tracked = [...quests]
    .filter((q) => q.status === "ready" || q.status === "active")
    .sort((a, b) => {
      if (a.status === "ready" && b.status !== "ready") return -1;
      if (a.status !== "ready" && b.status === "ready") return 1;
      return 0;
    })
    .slice(0, 3);

  const festPct = festival
    ? Math.min(
        100,
        Math.round((festival.contributions / Math.max(1, festival.target)) * 100)
      )
    : 0;

  return (
    <div
      className={`pointer-events-auto w-60 rounded-2xl border border-[#d9c3a3] bg-[#fffaf0]/94 text-xs text-[#3f2818] shadow-sm backdrop-blur-xs ${collapsed ? "max-[480px]:w-11" : ""}`}
    >
      <div
        className={`flex items-center justify-between border-b border-[#ead9be] px-3 py-1.5 ${collapsed ? "max-[480px]:border-0 max-[480px]:p-0" : ""}`}
      >
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((v) => !v)}
          className={`flex items-center gap-1.5 font-bold text-[#3f2818] ${collapsed ? "max-[480px]:min-h-11 max-[480px]:w-full max-[480px]:flex-col max-[480px]:justify-center max-[480px]:gap-0" : ""}`}
        >
          <span aria-hidden="true" className={collapsed ? "max-[480px]:hidden" : undefined}>
            {collapsed ? "▸" : "▾"}
          </span>
          <span>
            퀘스트<span className={collapsed ? "max-[480px]:sr-only" : undefined}> 트래커</span>
          </span>
          {readyCount > 0 && (
            <span className="animate-pulse rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-white">
              {readyCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={onOpenQuestModal}
          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-[#529b79] hover:bg-[#eef8f2] ${collapsed ? "max-[480px]:hidden" : ""}`}
        >
          전체 보기
        </button>
      </div>

      {!collapsed && (
        <div className="space-y-2 p-2.5">
          {tracked.length === 0 ? (
            <div className="py-1 text-center text-[11px] text-[#7a5d43]">
              진행 가능한 미션을 모두 완료했습니다! 🎉
            </div>
          ) : (
            tracked.map((q) => {
              const pct = Math.min(
                100,
                Math.round((q.progress / Math.max(1, q.target)) * 100)
              );
              const isReady = q.status === "ready";
              return (
                <div
                  key={q.id}
                  className={`rounded-xl border p-2 ${
                    isReady
                      ? "border-amber-300 bg-amber-50/90"
                      : "border-[#ead9be] bg-[#fcf4e6]/80"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-semibold text-[#3f2818]">
                      {q.story_step ? `[${q.story_step}장] ` : ""}
                      {q.title}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-[#7a5d43]">
                      {q.progress}/{q.target}
                    </span>
                  </div>

                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#e9d8bc]">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isReady ? "bg-amber-500" : "bg-[#529b79]"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  {isReady && (
                    <button
                      type="button"
                      disabled={claimingId === q.id}
                      onClick={() => onClaimQuest(q.id)}
                      className="mt-1.5 w-full animate-pulse rounded-lg bg-amber-500 py-1 text-[11px] font-bold text-white shadow-2xs transition hover:bg-amber-600 disabled:opacity-50"
                    >
                      {claimingId === q.id
                        ? "수령 중..."
                        : `✨ 보상 받기 (+${q.reward.coins}C · +${q.reward.xp}XP)`}
                    </button>
                  )}
                </div>
              );
            })
          )}

          {festival && (
            <button
              type="button"
              onClick={onOpenQuestModal}
              className="w-full rounded-xl border border-emerald-200 bg-emerald-50/80 p-2 text-left transition hover:bg-emerald-100/70"
            >
              <div className="flex items-center justify-between text-[10px] font-bold text-emerald-900">
                <span>🎪 주간 광장 축제</span>
                <span className="font-mono">
                  {festival.contributions}/{festival.target} (내 기여 {festival.mine})
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-emerald-200/80">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all"
                  style={{ width: `${festPct}%` }}
                />
              </div>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
