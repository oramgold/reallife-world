"use client";

import { useEffect, useState } from "react";
import {
  ApiClientError,
  createIdempotencyKey,
  GATHER_WOOD_COIN_REWARD,
  GATHER_WOOD_COOLDOWN_SECONDS,
  GATHER_WOOD_DAILY_CAP_COINS,
  HAEDEUN_MARKET_SPACE_ID,
  type ActionRun,
  type Effect,
  type Quantity,
  type ReallifeApiClient,
} from "@/lib/api";

interface GatherWoodModalProps {
  api: ReallifeApiClient;
  inventory: Quantity[];
  effects: Effect[];
  cooldownUntilMs: number;
  todayGatherCoins: number;
  dailyCapReached: boolean;
  onGatherSuccess: (run: ActionRun, earnedCoins: number) => void;
  onCooldownUpdated: (untilMs: number, capReached: boolean) => void;
  onStateChanged: () => Promise<void>;
  onOpenWorkshop: () => void;
  onClose: () => void;
}

export function GatherWoodModal({
  api,
  inventory,
  effects,
  cooldownUntilMs,
  todayGatherCoins,
  dailyCapReached,
  onGatherSuccess,
  onCooldownUpdated,
  onStateChanged,
  onOpenWorkshop,
  onClose,
}: GatherWoodModalProps) {
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [lastRun, setLastRun] = useState<ActionRun | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const woodQty =
    inventory.find((i) => i.asset === "ITEM_WOOD")?.quantity ?? 0;
  const activeBuff = effects[0] ?? null;

  const remainingCooldownSec = Math.max(
    0,
    Math.ceil((cooldownUntilMs - nowMs) / 1000)
  );
  const isCapReached =
    dailyCapReached || todayGatherCoins >= GATHER_WOOD_DAILY_CAP_COINS;

  useEffect(() => {
    if (remainingCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(timer);
  }, [remainingCooldownSec]);

  async function handleGatherWood() {
    setErrorMsg(null);
    setBusy(true);
    try {
      const run = await api.runAction(
        {
          action_key: "gather.wood",
          space_id: HAEDEUN_MARKET_SPACE_ID,
        },
        { idempotencyKey: createIdempotencyKey() }
      );
      const earnedCoins =
        run.produced.find((p) => p.asset === "COIN")?.quantity ?? 0;
      setLastRun(run);
      setNowMs(Date.now());
      onGatherSuccess(run, earnedCoins);
      await onStateChanged();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 429 && err.code === "rate_limited") {
          const retrySec = err.retryAfterSeconds ?? GATHER_WOOD_COOLDOWN_SECONDS;
          // Per 0004_review_limits.sql: cooldown is 30s; >30s means KST daily cap (300 COIN) reached
          const hitDailyCap = retrySec > GATHER_WOOD_COOLDOWN_SECONDS;
          setNowMs(Date.now());
          onCooldownUpdated(
            hitDailyCap ? Date.now() : Date.now() + retrySec * 1000,
            hitDailyCap
          );
          setErrorMsg(
            hitDailyCap
              ? `오늘 목재 채집 일일 코인 상한(${GATHER_WOOD_DAILY_CAP_COINS}코인)에 도달했습니다. 자정(KST) 이후 다시 채집할 수 있습니다.`
              : `목재 채집 쿨다운 중입니다. ${retrySec}초 후 다시 시도해 주세요.`
          );
        } else {
          setErrorMsg(`[${err.status} ${err.code}] ${err.message}`);
        }
      } else {
        setErrorMsg("목재 채집 실행 중 오류가 발생했습니다.");
      }
    } finally {
      setBusy(false);
    }
  }

  const cooldownPct = Math.min(
    100,
    Math.round((remainingCooldownSec / GATHER_WOOD_COOLDOWN_SECONDS) * 100)
  );
  const dailyCapPct = Math.min(
    100,
    Math.round((todayGatherCoins / GATHER_WOOD_DAILY_CAP_COINS) * 100)
  );

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c1d12]/45 p-3 backdrop-blur-[1px]">
      <div className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-4 py-3">
          <div>
            <h2 className="text-base font-bold">해든 마을 목재 채집 (gather.wood)</h2>
            <p className="text-[11px] text-[#7a5d43]">
              /v1/actions · 시장·광장(market) · 30초 쿨다운 · 일일 상한 300코인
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

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {isCapReached && (
            <div className="rounded-xl border border-amber-400 bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-900">
              오늘 목재 채집 일일 코인 상한(<strong>{GATHER_WOOD_DAILY_CAP_COINS}코인</strong>)에
              도달했습니다. 자정(KST) 이후 다시 채집할 수 있습니다.
            </div>
          )}

          {errorMsg && !isCapReached && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              {errorMsg}
            </div>
          )}

          {/* Wood & Daily Cap Progress */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-2.5">
              <div className="text-[10px] text-[#7a5d43]">보유 원목 목재</div>
              <div className="font-mono text-sm font-bold">{woodQty}개</div>
            </div>
            <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-2.5">
              <div className="text-[10px] text-[#7a5d43]">오늘 채집 코인</div>
              <div className="font-mono text-sm font-bold">
                {todayGatherCoins} / {GATHER_WOOD_DAILY_CAP_COINS}
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#e6d5bc]">
                <div
                  className="h-full rounded-full bg-[#529b79] transition-all"
                  style={{ width: `${dailyCapPct}%` }}
                />
              </div>
            </div>
          </div>

          {activeBuff && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              활성 식사 버프 적용 중: <strong>XP ×{activeBuff.multiplier}</strong>{" "}
              (남은 {activeBuff.remaining_uses}회)
            </div>
          )}

          {/* Action Card */}
          <div className="rounded-xl border border-[#e5d2b5] bg-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">원목 목재 채집</h3>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                목재 +1 · 코인 +{GATHER_WOOD_COIN_REWARD} · XP +5
              </span>
            </div>
            <p className="mt-1 text-xs text-[#6d5038]">
              해든 마을 텃밭·공방 근처 숲길에서 원목 목재를 채집합니다. 채집 후{" "}
              <strong>{GATHER_WOOD_COOLDOWN_SECONDS}초 쿨다운</strong>이 적용됩니다.
            </p>

            {/* Cooldown Bar */}
            {remainingCooldownSec > 0 && !isCapReached && (
              <div className="mt-2.5">
                <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-amber-800">
                  <span>쿨다운 대기 중</span>
                  <span className="font-mono">{remainingCooldownSec}초 남음</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-amber-100">
                  <div
                    className="h-full rounded-full bg-amber-500 transition-all duration-300"
                    style={{ width: `${cooldownPct}%` }}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={busy || remainingCooldownSec > 0 || isCapReached}
              onClick={() => void handleGatherWood()}
              className="mt-3 w-full rounded-xl bg-[#529b79] py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#418464] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy
                ? "채집 중..."
                : isCapReached
                  ? "일일 상한(300코인) 도달"
                  : remainingCooldownSec > 0
                    ? `쿨다운 대기 (${remainingCooldownSec}초)`
                    : "목재 채집 실행 (gather.wood)"}
            </button>
          </div>

          {/* Last Result Feedback */}
          {lastRun && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900">
              <div className="font-bold">채집 완료!</div>
              <div className="mt-1 space-y-0.5">
                <div>
                  획득:{" "}
                  {lastRun.produced.map((p) => `${p.asset} +${p.quantity}`).join(", ")}
                </div>
                {lastRun.xp?.map((x) => (
                  <div key={x.skill}>
                    스킬 <strong>{x.skill}</strong> XP{" "}
                    <strong className="font-mono">+{x.amount}</strong>
                    {x.multiplier > 1 ? ` (버프 ×${x.multiplier})` : ""}
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={onOpenWorkshop}
                className="mt-2 rounded-lg bg-[#7f5539] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#68432b]"
              >
                해든 공방에서 식탁 제작하기 →
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
