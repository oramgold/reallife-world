"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ApiClientError,
  createIdempotencyKey,
  type CodexCategory,
  type CodexMilestone,
  type CodexPage,
  type ReallifeApiClient,
} from "@/lib/api";

interface CodexModalProps {
  api: ReallifeApiClient;
  onMilestoneClaimed: (milestone: CodexMilestone) => Promise<void>;
  onClose: () => void;
}

type FilterTab = "all" | CodexCategory;

const TABS: Array<{ id: FilterTab; label: string }> = [
  { id: "all", label: "전체 (15)" },
  { id: "forage_fish", label: "🌲 채집·낚시" },
  { id: "crops_cooking", label: "🍳 농사·요리" },
  { id: "furniture", label: "🪑 가구" },
];

const ASSET_ICON: Record<string, string> = {
  ITEM_WOOD: "🪵",
  ITEM_HARDWOOD: "🌳",
  ITEM_MUSHROOM: "🍄",
  ITEM_FISH: "🐟",
  ITEM_SHELL: "🐚",
  ITEM_CARROT: "🥕",
  ITEM_BREAD: "🥖",
  ITEM_FISH_STEW: "🍲",
  ITEM_MUSHROOM_SOUP: "🥣",
  ITEM_MEAL_BURGER: "🍔",
  ITEM_TABLE: "🪑",
  ITEM_CHAIR: "🪑",
  ITEM_SHELL_CHAIR: "🐚",
  ITEM_BED: "🛏️",
  ITEM_SOFA: "🛋️",
};

const ASSET_HINT: Record<string, string> = {
  ITEM_WOOD: "마을 참나무 채집",
  ITEM_HARDWOOD: "솔숲 채집 Lv.3",
  ITEM_MUSHROOM: "솔숲 채집길 버섯 채집",
  ITEM_FISH: "강변·해변 낚시터",
  ITEM_SHELL: "해변 산책로 조개 줍기",
  ITEM_CARROT: "해든 텃밭 수확",
  ITEM_BREAD: "베이커리 빵 굽기",
  ITEM_FISH_STEW: "버거집 주방 요리",
  ITEM_MUSHROOM_SOUP: "요리 Lv.3 버섯 수프",
  ITEM_MEAL_BURGER: "현실 버거 영수증/시뮬",
  ITEM_TABLE: "해든 목공방 식탁 제작",
  ITEM_CHAIR: "목공방 의자 제작",
  ITEM_SHELL_CHAIR: "스토리 4장 해금 후 제작",
  ITEM_BED: "목공방 침대 제작",
  ITEM_SOFA: "목공방 소파 제작",
};

export function CodexModal({
  api,
  onMilestoneClaimed,
  onClose,
}: CodexModalProps) {
  const [codex, setCodex] = useState<CodexPage | null>(null);
  const [tab, setTab] = useState<FilterTab>("all");
  const [loading, setLoading] = useState(true);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadCodex = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const page = await api.getCodex();
      setCodex(page);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "마을 도감을 불러오지 못했습니다."
      );
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadCodex();
  }, [loadCodex]);

  async function handleClaim(milestoneId: string) {
    setClaimingId(milestoneId);
    setErrorMsg(null);
    try {
      const claimed = await api.claimCodexMilestone(milestoneId, {
        idempotencyKey: createIdempotencyKey(),
      });
      await Promise.all([onMilestoneClaimed(claimed), loadCodex()]);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "도감 보상 수령 중 오류가 발생했습니다."
      );
    } finally {
      setClaimingId(null);
    }
  }

  const entries = codex
    ? tab === "all"
      ? codex.entries
      : codex.entries.filter((e) => e.category === tab)
    : [];
  const pct = codex
    ? Math.round((codex.discovered_count / Math.max(1, codex.total_count)) * 100)
    : 0;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c1d12]/45 p-3 backdrop-blur-[1px]">
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-4 py-3">
          <div>
            <h2 className="text-base font-bold">📖 해든 마을 도감 (컬렉션)</h2>
            <p className="text-[11px] text-[#7a5d43]">
              GET /v1/codex · POST /v1/codex/&#123;milestoneId&#125;/claim · 수집 칭호 해금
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

        {/* Category Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-[#ead9be] bg-[#fcf4e6] px-3 py-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                tab === t.id
                  ? "bg-[#529b79] text-white shadow-2xs"
                  : "text-[#5c4028] hover:bg-[#efe0c6]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          {errorMsg && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-medium text-rose-800">
              {errorMsg}
            </div>
          )}

          {loading || !codex ? (
            <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-4 text-center text-[#7a5d43]">
              마을 도감을 불러오는 중...
            </div>
          ) : (
            <>
              {/* Overall Progress & Unlocked Titles */}
              <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#3f2818]">도감 완성도</span>
                  <span className="font-mono font-bold text-[#529b79]">
                    {codex.discovered_count} / {codex.total_count} ({pct}%)
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#e9d8bc]">
                  <div
                    className="h-full rounded-full bg-[#529b79] transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                {codex.titles.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {codex.titles.map((title) => (
                      <span
                        key={title}
                        className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900"
                      >
                        🏅 {title}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Collectible Grid */}
              <div className="grid grid-cols-3 gap-2">
                {entries.map((entry) => (
                  <div
                    key={entry.asset}
                    className={`rounded-xl border p-2.5 text-center transition ${
                      entry.discovered
                        ? "border-[#d9c3a3] bg-white shadow-2xs"
                        : "border-dashed border-[#dcc9ac] bg-[#f7f1e6] opacity-70"
                    }`}
                  >
                    <div className="text-xl">
                      {entry.discovered ? ASSET_ICON[entry.asset] ?? "✨" : "❓"}
                    </div>
                    <div className="mt-1 truncate font-bold text-[#3f2818]">
                      {entry.discovered ? entry.title : "미발견"}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#7a5d43]">
                      {entry.discovered
                        ? `수집 ${entry.count}회`
                        : ASSET_HINT[entry.asset] ?? "마을 활동으로 발견"}
                    </div>
                  </div>
                ))}
              </div>

              {/* Milestones */}
              <div className="space-y-2 border-t border-[#ead9be] pt-2">
                <div className="font-bold text-[#3f2818]">도감 달성 보상</div>
                {codex.milestones.map((m) => {
                  const isReady = m.status === "ready";
                  const isClaimed = m.status === "claimed";
                  return (
                    <div
                      key={m.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 ${
                        isReady
                          ? "border-amber-300 bg-amber-50/90"
                          : isClaimed
                            ? "border-[#e5d2b5] bg-[#f7f2e8] opacity-75"
                            : "border-[#e5d2b5] bg-white"
                      }`}
                    >
                      <div>
                        <div className="font-bold text-[#3f2818]">
                          {m.title}{" "}
                          <span className="font-mono text-[10px] text-[#7a5d43]">
                            ({m.progress}/{m.target})
                          </span>
                        </div>
                        <div className="text-[10px] text-[#7a5d43]">
                          +{m.reward.coins} COIN · +{m.reward.xp} XP
                          {m.reward.title_badge
                            ? ` · 🏅 칭호 [${m.reward.title_badge}]`
                            : ""}
                        </div>
                      </div>
                      {isReady ? (
                        <button
                          type="button"
                          disabled={claimingId === m.id}
                          onClick={() => void handleClaim(m.id)}
                          className="shrink-0 animate-pulse rounded-lg bg-amber-500 px-3 py-1 font-bold text-white hover:bg-amber-600 disabled:opacity-50"
                        >
                          {claimingId === m.id ? "수령 중..." : "✨ 보상 받기"}
                        </button>
                      ) : isClaimed ? (
                        <span className="shrink-0 rounded-lg bg-stone-200 px-2 py-1 text-[10px] font-semibold text-stone-600">
                          수령 완료
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-lg bg-[#fcf4e6] px-2 py-1 text-[10px] text-[#7a5d43]">
                          진행 중
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
