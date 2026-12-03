"use client";

import { useState } from "react";
import type { Quest, QuestKind } from "@/lib/api";

interface QuestModalProps {
  quests: Quest[];
  claimingId: string | null;
  errorMsg: string | null;
  onClaimQuest: (questId: string) => void;
  onClose: () => void;
}

const TABS: Array<{ id: QuestKind; label: string }> = [
  { id: "daily", label: "일일 미션" },
  { id: "chain", label: "연속 퀘스트" },
  { id: "achievement", label: "업적" },
];

export function QuestModal({
  quests,
  claimingId,
  errorMsg,
  onClaimQuest,
  onClose,
}: QuestModalProps) {
  const [tab, setTab] = useState<QuestKind>("daily");
  const filtered = quests.filter((q) => q.kind === tab);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c1d12]/45 p-3 backdrop-blur-[1px]">
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-4 py-3">
          <div>
            <h2 className="text-base font-bold">해든 마을 퀘스트 & 일일 미션</h2>
            <p className="text-[11px] text-[#7a5d43]">
              GET /v1/quests · POST /v1/quests/&#123;questId&#125;/claim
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
        <div className="flex gap-1 border-b border-[#ead9be] bg-[#fcf4e6] px-3 py-2">
          {TABS.map((t) => {
            const ready = quests.filter(
              (q) => q.kind === t.id && q.status === "completed"
            ).length;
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
                {ready > 0 && (
                  <span className="rounded-full bg-amber-400 px-1.5 text-[10px] font-bold text-[#3f2818]">
                    {ready}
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

          {filtered.map((q) => {
            const pct = Math.min(
              100,
              Math.round((q.progress / Math.max(1, q.target)) * 100)
            );
            return (
              <div
                key={q.id}
                className={`rounded-xl border p-3 ${
                  q.status === "completed"
                    ? "border-amber-300 bg-amber-50/80"
                    : q.status === "claimed"
                      ? "border-[#e5d2b5] bg-[#f7f2e8] opacity-75"
                      : "border-[#e5d2b5] bg-white"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-[#3f2818]">
                      {q.title}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#7a5d43]">
                      {q.description}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="rounded-full bg-[#f5e7cf] px-2 py-0.5 font-mono text-[11px] font-bold text-[#5c4028]">
                      +{q.reward_coins} COIN
                    </div>
                    {q.reward_xp && (
                      <div className="mt-0.5 font-mono text-[10px] text-emerald-700">
                        {q.reward_xp.skill} XP +{q.reward_xp.amount}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-2 flex items-center gap-2">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#e9d8bc]">
                    <div
                      className={`h-full rounded-full transition-all ${
                        q.status === "claimed"
                          ? "bg-stone-400"
                          : q.status === "completed"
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
                  {q.status === "completed" ? (
                    <button
                      type="button"
                      disabled={claimingId === q.id}
                      onClick={() => onClaimQuest(q.id)}
                      className="rounded-xl bg-amber-500 px-3.5 py-1.5 font-bold text-white shadow-2xs transition hover:bg-amber-600 disabled:opacity-50"
                    >
                      {claimingId === q.id ? "보상 수령 중..." : "✨ 보상 수령"}
                    </button>
                  ) : q.status === "claimed" ? (
                    <span className="rounded-lg bg-stone-200 px-2.5 py-1 text-[11px] font-semibold text-stone-600">
                      수령 완료
                    </span>
                  ) : (
                    <span className="rounded-lg bg-[#fcf4e6] px-2.5 py-1 text-[11px] font-medium text-[#7a5d43]">
                      진행 중
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
