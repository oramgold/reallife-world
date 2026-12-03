"use client";

import { useEffect, useState } from "react";
import {
  ApiClientError,
  BAKERY_SPACE_ID,
  BURGER_SHOP_SPACE_ID,
  createIdempotencyKey,
  DELIVERY_HUB_SPACE_ID,
  FARM_SPACE_ID,
  FISH_CAST_COOLDOWN_SECONDS,
  FISHING_PIER_SPACE_ID,
  formatAssetLabel,
  MARKET_STALL_SPACE_ID,
  type ActionRun,
  type Quantity,
  type ReallifeApiClient,
} from "@/lib/api";

export type ActivityTab = "farm" | "fish" | "cook" | "errand" | "market";

interface ActivityModalProps {
  api: ReallifeApiClient;
  initialTab: ActivityTab;
  inventory: Quantity[];
  fishCooldownUntilMs: number;
  onFishCooldownUpdated: (untilMs: number) => void;
  onStateChanged: () => Promise<void>;
  onClose: () => void;
}

const TABS: Array<{ id: ActivityTab; label: string }> = [
  { id: "farm", label: "텃밭" },
  { id: "fish", label: "낚시터" },
  { id: "cook", label: "베이커리·요리" },
  { id: "errand", label: "배달" },
  { id: "market", label: "노점상" },
];

export function ActivityModal({
  api,
  initialTab,
  inventory,
  fishCooldownUntilMs,
  onFishCooldownUpdated,
  onStateChanged,
  onClose,
}: ActivityModalProps) {
  const [tab, setTab] = useState<ActivityTab>(initialTab);
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const getQty = (asset: string) =>
    inventory.find((i) => i.asset === asset)?.quantity ?? 0;

  const fishCooldownSec = Math.max(
    0,
    Math.ceil((fishCooldownUntilMs - nowMs) / 1000)
  );

  useEffect(() => {
    if (fishCooldownSec <= 0) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [fishCooldownSec]);

  async function executeAction(
    actionKey: string,
    spaceId: string,
    inputs?: Quantity[]
  ) {
    setErrorMsg(null);
    setFeedback(null);
    setBusy(true);
    try {
      const run: ActionRun = await api.runAction(
        { action_key: actionKey, space_id: spaceId, inputs },
        { idempotencyKey: createIdempotencyKey() }
      );
      if (actionKey === "fish.cast") {
        setNowMs(Date.now());
        onFishCooldownUpdated(Date.now() + FISH_CAST_COOLDOWN_SECONDS * 1000);
      }
      const producedText = run.produced
        .map((p) => `${formatAssetLabel(p.asset)} +${p.quantity}`)
        .join(", ");
      const xpText = run.xp
        ?.map(
          (x) =>
            `${x.skill} XP +${x.amount}${x.multiplier > 1 ? ` (×${x.multiplier})` : ""}`
        )
        .join(", ");
      setFeedback(
        `완료! ${producedText || "행동 처리됨"}${xpText ? ` · ${xpText}` : ""}`
      );
      await onStateChanged();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 429 && actionKey === "fish.cast") {
          const sec = err.retryAfterSeconds ?? FISH_CAST_COOLDOWN_SECONDS;
          setNowMs(Date.now());
          onFishCooldownUpdated(Date.now() + sec * 1000);
        }
        setErrorMsg(`[${err.status} ${err.code}] ${err.message}`);
      } else {
        setErrorMsg("활동 실행 중 오류가 발생했습니다.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c1d12]/45 p-3 backdrop-blur-[1px]">
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-4 py-3">
          <div>
            <h2 className="text-base font-bold">해든 마을 생활 활동</h2>
            <p className="text-[11px] text-[#7a5d43]">
              /v1/actions · 텃밭 · 강변 낚시 · 베이커리·요리 · 동네 배달 · 노점 판매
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
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setErrorMsg(null);
                setFeedback(null);
              }}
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
          {feedback && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 font-medium text-emerald-800">
              {feedback}
            </div>
          )}

          {tab === "farm" && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-2.5">
                  <div className="text-[10px] text-[#7a5d43]">보유 작물 씨앗</div>
                  <div className="font-mono text-sm font-bold">
                    {getQty("ITEM_SEED")}개
                  </div>
                </div>
                <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-2.5">
                  <div className="text-[10px] text-[#7a5d43]">보유 제철 농산물</div>
                  <div className="font-mono text-sm font-bold">
                    {getQty("ITEM_CROP")}개
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void executeAction("farm.plant", FARM_SPACE_ID)}
                  className="rounded-xl bg-[#7f5539] py-2.5 font-bold text-white hover:bg-[#68432b] disabled:opacity-50"
                >
                  씨앗 심기 (farm.plant)
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void executeAction("farm.harvest", FARM_SPACE_ID)}
                  className="rounded-xl bg-[#529b79] py-2.5 font-bold text-white hover:bg-[#418464] disabled:opacity-50"
                >
                  작물 수확 (farm.harvest)
                </button>
              </div>
            </div>
          )}

          {tab === "fish" && (
            <div className="space-y-3">
              <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold">강변 낚시터 (fish.cast)</span>
                  <span className="font-mono font-semibold text-[#2d6a8e]">
                    보유 생선: {getQty("ITEM_FISH")}마리
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#6d5038]">
                  낚싯대를 던져 강변 생선을 낚습니다. ({FISH_CAST_COOLDOWN_SECONDS}초
                  쿨다운 · fishing XP +10)
                </p>
                {fishCooldownSec > 0 && (
                  <div className="mt-2">
                    <div className="mb-1 flex justify-between text-[11px] font-semibold text-amber-800">
                      <span>낚시 쿨다운</span>
                      <span className="font-mono">{fishCooldownSec}초 남음</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-amber-100">
                      <div
                        className="h-full rounded-full bg-amber-500 transition-all"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (fishCooldownSec / FISH_CAST_COOLDOWN_SECONDS) * 100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={busy || fishCooldownSec > 0}
                onClick={() =>
                  void executeAction("fish.cast", FISHING_PIER_SPACE_ID)
                }
                className="w-full rounded-xl bg-[#2d7ca8] py-2.5 font-bold text-white hover:bg-[#23658a] disabled:opacity-50"
              >
                {fishCooldownSec > 0
                  ? `낚시 쿨다운 대기 (${fishCooldownSec}초)`
                  : "낚시하기 (fish.cast)"}
              </button>
            </div>
          )}

          {tab === "cook" && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="rounded-full bg-[#f5e9d4] px-2.5 py-0.5 font-mono">
                  농산물 {getQty("ITEM_CROP")}
                </span>
                <span className="rounded-full bg-[#f5e9d4] px-2.5 py-0.5 font-mono">
                  생선 {getQty("ITEM_FISH")}
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-emerald-800">
                  갓 구운 빵 {getQty("ITEM_BREAD")}
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-emerald-800">
                  생선 스튜 {getQty("ITEM_FISH_STEW")}
                </span>
              </div>

              <div className="rounded-xl border border-[#e5d2b5] bg-white p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold">빵 굽기 (bake.bread)</span>
                  <span className="text-[11px] text-[#7a5d43]">
                    농산물 1 → 갓 구운 빵 1 · baking XP +12
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void executeAction("bake.bread", BAKERY_SPACE_ID)
                  }
                  className="mt-2 w-full rounded-lg bg-[#d98445] py-1.5 font-semibold text-white hover:bg-[#bf7036] disabled:opacity-50"
                >
                  베이커리 오븐에서 빵 굽기
                </button>
              </div>

              <div className="rounded-xl border border-[#e5d2b5] bg-white p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold">생선 스튜 요리 (cook.fish_stew)</span>
                  <span className="text-[11px] text-[#7a5d43]">
                    생선 1 + 농산물 1 → 스튜 1 · cooking XP +15
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void executeAction("cook.fish_stew", BURGER_SHOP_SPACE_ID)
                  }
                  className="mt-2 w-full rounded-lg bg-[#e35d49] py-1.5 font-semibold text-white hover:bg-[#c94735] disabled:opacity-50"
                >
                  주방 화덕에서 생선 스튜 끓이기
                </button>
              </div>
            </div>
          )}

          {tab === "errand" && (
            <div className="space-y-3">
              <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold">동네 자전거 배달</span>
                  <span className="font-mono font-semibold text-amber-800">
                    보유 꾸러미: {getQty("ITEM_DELIVERY_PARCEL")}개
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#6d5038]">
                  광장 배달 자전거에서 꾸러미를 픽업하고 배달을 완료하면{" "}
                  <strong>+40 COIN</strong>과 배달 XP를 받습니다.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void executeAction("errand.pickup", DELIVERY_HUB_SPACE_ID)
                  }
                  className="rounded-xl bg-[#5c7ea3] py-2.5 font-bold text-white hover:bg-[#496787] disabled:opacity-50"
                >
                  배달 수락 (errand.pickup)
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void executeAction("errand.deliver", DELIVERY_HUB_SPACE_ID)
                  }
                  className="rounded-xl bg-[#529b79] py-2.5 font-bold text-white hover:bg-[#418464] disabled:opacity-50"
                >
                  배달 완료 (+40 COIN)
                </button>
              </div>
            </div>
          )}

          {tab === "market" && (
            <div className="space-y-2.5">
              <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-3">
                <div className="font-bold">광장 노점상 (market.sell_produce)</div>
                <p className="mt-0.5 text-[11px] text-[#6d5038]">
                  텃밭에서 수확한 제철 농산물과 강변에서 낚은 생선을 코인으로 판매합니다.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void executeAction(
                      "market.sell_produce",
                      MARKET_STALL_SPACE_ID,
                      [{ asset: "ITEM_CROP", quantity: 1 }]
                    )
                  }
                  className="rounded-xl border border-[#d9c3a3] bg-white p-3 text-left hover:bg-[#fcf4e6] disabled:opacity-50"
                >
                  <div className="font-bold">농산물 판매 (보유 {getQty("ITEM_CROP")})</div>
                  <div className="mt-0.5 font-mono text-emerald-700">+35 COIN</div>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void executeAction(
                      "market.sell_produce",
                      MARKET_STALL_SPACE_ID,
                      [{ asset: "ITEM_FISH", quantity: 1 }]
                    )
                  }
                  className="rounded-xl border border-[#d9c3a3] bg-white p-3 text-left hover:bg-[#fcf4e6] disabled:opacity-50"
                >
                  <div className="font-bold">생선 판매 (보유 {getQty("ITEM_FISH")})</div>
                  <div className="mt-0.5 font-mono text-emerald-700">+50 COIN</div>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
