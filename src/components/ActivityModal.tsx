"use client";

import { useEffect, useState } from "react";
import {
  ApiClientError,
  BAKERY_SPACE_ID,
  BEACH_SHELL_COOLDOWN_SECONDS,
  BEACH_WALK_SPACE_ID,
  BURGER_SHOP_SPACE_ID,
  createIdempotencyKey,
  ERRAND_DELIVER_WAIT_SECONDS,
  FARM_HARVEST_WAIT_SECONDS,
  FARM_SPACE_ID,
  FISH_CAST_COOLDOWN_SECONDS,
  FISHING_PIER_SPACE_ID,
  FOREST_FORAGE_COOLDOWN_SECONDS,
  FOREST_HARDWOOD_COOLDOWN_SECONDS,
  FOREST_TRAIL_SPACE_ID,
  formatAssetLabel,
  formatApiError,
  MARKET_STALL_SPACE_ID,
  NEIGHBOR_HOUSE_SPACE_ID,
  type ActionRun,
  type Quantity,
  type ReallifeApiClient,
} from "@/lib/api";

import {
  TimingMiniGame,
  type MiniGameGrade,
  type MiniGameTheme,
} from "./TimingMiniGame";

export type ActivityTab =
  | "farm"
  | "fish"
  | "cook"
  | "errand"
  | "market"
  | "forest"
  | "beach";

interface ActivityModalProps {
  api: ReallifeApiClient;
  initialTab: ActivityTab;
  inventory: Quantity[];
  myHomeSpaceId: string | null;
  fishCooldownUntilMs: number;
  farmHarvestReadyAtMs: number;
  errandDeliverReadyAtMs: number;
  onFishCooldownUpdated: (untilMs: number) => void;
  onFarmHarvestReadyUpdated: (readyAtMs: number) => void;
  onErrandDeliverReadyUpdated: (readyAtMs: number) => void;
  onPerfectMiniGame?: (label: string) => void;
  onStateChanged: () => Promise<void>;
  onClose: () => void;
}

const TABS: Array<{ id: ActivityTab; label: string }> = [
  { id: "forest", label: "🌲 솔숲" },
  { id: "beach", label: "🌊 해변" },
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
  myHomeSpaceId,
  fishCooldownUntilMs,
  farmHarvestReadyAtMs,
  errandDeliverReadyAtMs,
  onFishCooldownUpdated,
  onFarmHarvestReadyUpdated,
  onErrandDeliverReadyUpdated,
  onPerfectMiniGame,
  onStateChanged,
  onClose,
}: ActivityModalProps) {
  const [tab, setTab] = useState<ActivityTab>(initialTab);
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [deliverTarget, setDeliverTarget] = useState<"neighbor" | "my_home">(
    "neighbor"
  );
  const [forestForageUntilMs, setForestForageUntilMs] = useState(0);
  const [forestHardwoodUntilMs, setForestHardwoodUntilMs] = useState(0);
  const [beachShellUntilMs, setBeachShellUntilMs] = useState(0);
  const [miniGameEnabled, setMiniGameEnabled] = useState(true);
  const [pendingMiniGame, setPendingMiniGame] = useState<{
    theme: MiniGameTheme;
    actionKey: string;
    spaceId: string;
    label: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const getQty = (asset: string) =>
    inventory.find((i) => i.asset === asset)?.quantity ?? 0;

  const fishCooldownSec = Math.max(
    0,
    Math.ceil((fishCooldownUntilMs - nowMs) / 1000)
  );
  const farmWaitSec = Math.max(
    0,
    Math.ceil((farmHarvestReadyAtMs - nowMs) / 1000)
  );
  const errandWaitSec = Math.max(
    0,
    Math.ceil((errandDeliverReadyAtMs - nowMs) / 1000)
  );
  const forageCooldownSec = Math.max(
    0,
    Math.ceil((forestForageUntilMs - nowMs) / 1000)
  );
  const hardwoodCooldownSec = Math.max(
    0,
    Math.ceil((forestHardwoodUntilMs - nowMs) / 1000)
  );
  const shellCooldownSec = Math.max(
    0,
    Math.ceil((beachShellUntilMs - nowMs) / 1000)
  );

  const hasAnyTimer =
    fishCooldownSec > 0 ||
    farmWaitSec > 0 ||
    errandWaitSec > 0 ||
    forageCooldownSec > 0 ||
    hardwoodCooldownSec > 0 ||
    shellCooldownSec > 0;

  useEffect(() => {
    if (!hasAnyTimer) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [hasAnyTimer]);

  function startWithOptionalMiniGame(
    theme: MiniGameTheme,
    actionKey: string,
    spaceId: string,
    label: string
  ) {
    if (miniGameEnabled) {
      setErrorMsg(null);
      setFeedback(null);
      setPendingMiniGame({ theme, actionKey, spaceId, label });
    } else {
      void executeAction(actionKey, spaceId);
    }
  }

  async function executeAction(
    actionKey: string,
    spaceId: string,
    inputs?: Quantity[],
    miniGameGrade?: MiniGameGrade
  ) {
    setErrorMsg(null);
    setFeedback(null);
    setBusy(true);
    try {
      const run: ActionRun = await api.runAction(
        { action_key: actionKey, space_id: spaceId, inputs },
        { idempotencyKey: createIdempotencyKey() }
      );
      const now = Date.now();
      setNowMs(now);
      if (actionKey === "fish.cast") {
        onFishCooldownUpdated(now + FISH_CAST_COOLDOWN_SECONDS * 1000);
      } else if (actionKey === "farm.plant") {
        onFarmHarvestReadyUpdated(now + FARM_HARVEST_WAIT_SECONDS * 1000);
      } else if (actionKey === "errand.pickup") {
        onErrandDeliverReadyUpdated(now + ERRAND_DELIVER_WAIT_SECONDS * 1000);
      } else if (actionKey === "forest.forage") {
        setForestForageUntilMs(now + FOREST_FORAGE_COOLDOWN_SECONDS * 1000);
      } else if (actionKey === "forest.hardwood") {
        setForestHardwoodUntilMs(now + FOREST_HARDWOOD_COOLDOWN_SECONDS * 1000);
      } else if (actionKey === "beach.gather_shell") {
        setBeachShellUntilMs(now + BEACH_SHELL_COOLDOWN_SECONDS * 1000);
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
      const gradePrefix =
        miniGameGrade === "perfect"
          ? "✨ PERFECT! "
          : miniGameGrade === "good"
            ? "👍 GOOD! "
            : "";
      if (miniGameGrade === "perfect") {
        onPerfectMiniGame?.(actionKey);
      }
      setFeedback(
        `${gradePrefix}완료! ${producedText || "행동 처리됨"}${xpText ? ` · ${xpText}` : ""}`
      );
      await onStateChanged();
    } catch (err) {
      if (err instanceof ApiClientError) {
        const now = Date.now();
        if (err.status === 429 && err.retryAfterSeconds) {
          setNowMs(now);
          if (actionKey === "fish.cast") {
            onFishCooldownUpdated(now + err.retryAfterSeconds * 1000);
          } else if (actionKey === "farm.harvest") {
            onFarmHarvestReadyUpdated(now + err.retryAfterSeconds * 1000);
          } else if (actionKey === "errand.deliver") {
            onErrandDeliverReadyUpdated(now + err.retryAfterSeconds * 1000);
          } else if (actionKey === "forest.forage") {
            setForestForageUntilMs(now + err.retryAfterSeconds * 1000);
          } else if (actionKey === "forest.hardwood") {
            setForestHardwoodUntilMs(now + err.retryAfterSeconds * 1000);
          } else if (actionKey === "beach.gather_shell") {
            setBeachShellUntilMs(now + err.retryAfterSeconds * 1000);
          }
        }
        setErrorMsg(formatApiError(err));
      } else {
        setErrorMsg("활동 실행 중 오류가 발생했어요. 잠시 후 다시 시도해 주세요.");
      }
    } finally {
      setBusy(false);
    }
  }

  const deliverSpaceId =
    deliverTarget === "my_home" && myHomeSpaceId
      ? myHomeSpaceId
      : NEIGHBOR_HOUSE_SPACE_ID;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c1d12]/45 p-3 backdrop-blur-[1px]">
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-4 py-3">
          <div>
            <h2 className="text-base font-bold">해든 마을 생활 활동</h2>
            <p className="text-[11px] text-[#7a5d43]">
              /v1/actions · 솔숲 · 해변 · 텃밭 · 낚시 · 요리 · 배달 · 노점
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPendingMiniGame(null);
                setMiniGameEnabled((v) => !v);
              }}
              className={`rounded-lg px-2 py-1 text-[10px] font-bold transition ${
                miniGameEnabled
                  ? "bg-[#529b79] text-white"
                  : "bg-[#ead9be] text-[#6d5038]"
              }`}
              title="낚시·요리 실행 시 60fps 타이밍 미니게임 켜기/끄기"
            >
              🎮 미니게임 {miniGameEnabled ? "ON" : "OFF"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-[#6d5038] hover:bg-[#ead9be]"
            >
              닫기
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-[#ead9be] bg-[#fcf4e6] px-3 py-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setPendingMiniGame(null);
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
          {pendingMiniGame && (
            <TimingMiniGame
              theme={pendingMiniGame.theme}
              actionLabel={pendingMiniGame.label}
              onComplete={(grade) => {
                const target = pendingMiniGame;
                setPendingMiniGame(null);
                void executeAction(target.actionKey, target.spaceId, undefined, grade);
              }}
              onCancel={() => setPendingMiniGame(null)}
            />
          )}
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

          {tab === "forest" && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-2.5">
                  <div className="text-[10px] text-[#7a5d43]">솔숲 버섯 (ITEM_MUSHROOM)</div>
                  <div className="font-mono text-sm font-bold">
                    {getQty("ITEM_MUSHROOM")}개
                  </div>
                </div>
                <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-2.5">
                  <div className="text-[10px] text-[#7a5d43]">단단한 원목 (ITEM_HARDWOOD)</div>
                  <div className="font-mono text-sm font-bold">
                    {getQty("ITEM_HARDWOOD")}개
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[#e5d2b5] bg-white p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold">🍄 버섯 채집 (forest.forage)</span>
                  <span className="text-[11px] text-[#7a5d43]">
                    {FOREST_FORAGE_COOLDOWN_SECONDS}초 쿨다운 · foraging XP +5
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy || forageCooldownSec > 0}
                  onClick={() =>
                    void executeAction("forest.forage", FOREST_TRAIL_SPACE_ID)
                  }
                  className="mt-2 w-full rounded-lg bg-[#529b79] py-2 font-bold text-white hover:bg-[#418464] disabled:opacity-50"
                >
                  {forageCooldownSec > 0
                    ? `버섯 채집 대기 (${forageCooldownSec}초)`
                    : "솔숲 버섯 채집하기"}
                </button>
              </div>

              <div className="rounded-xl border border-[#e5d2b5] bg-white p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold">🪵 단단한 원목 채집 (forest.hardwood)</span>
                  <span className="text-[11px] text-[#7a5d43]">
                    채집 Lv.3 필요 · {FOREST_HARDWOOD_COOLDOWN_SECONDS}초 쿨다운
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy || hardwoodCooldownSec > 0}
                  onClick={() =>
                    void executeAction("forest.hardwood", FOREST_TRAIL_SPACE_ID)
                  }
                  className="mt-2 w-full rounded-lg bg-[#7f5539] py-2 font-bold text-white hover:bg-[#68432b] disabled:opacity-50"
                >
                  {hardwoodCooldownSec > 0
                    ? `단단한 원목 대기 (${hardwoodCooldownSec}초)`
                    : "단단한 원목 채집하기 (foraging XP +8)"}
                </button>
              </div>
            </div>
          )}

          {tab === "beach" && (
            <div className="space-y-3">
              <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold">🐚 해변 산책로 (...0302)</span>
                  <span className="font-mono font-bold text-[#2d6a8e]">
                    보유 조개: {getQty("ITEM_SHELL")}개
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#6d5038]">
                  바다 조개(`ITEM_SHELL`)를 주워 해변 가판대에 판매(+15 COIN)하거나
                  목공방에서 조개 의자를 만들 수 있습니다.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy || shellCooldownSec > 0}
                  onClick={() =>
                    void executeAction("beach.gather_shell", BEACH_WALK_SPACE_ID)
                  }
                  className="rounded-xl bg-[#2d7ca8] py-2.5 font-bold text-white hover:bg-[#23658a] disabled:opacity-50"
                >
                  {shellCooldownSec > 0
                    ? `조개 줍기 대기 (${shellCooldownSec}초)`
                    : "조개 줍기 (beach.gather_shell)"}
                </button>
                <button
                  type="button"
                  disabled={busy || getQty("ITEM_SHELL") < 1}
                  onClick={() =>
                    void executeAction("beach.sell_shell", BEACH_WALK_SPACE_ID)
                  }
                  className="rounded-xl bg-[#529b79] py-2.5 font-bold text-white hover:bg-[#418464] disabled:opacity-50"
                >
                  조개 판매 (+15 COIN)
                </button>
              </div>
            </div>
          )}

          {tab === "farm" && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-2.5">
                  <div className="text-[10px] text-[#7a5d43]">당근 씨앗</div>
                  <div className="font-mono text-sm font-bold">
                    {getQty("ITEM_SEED_CARROT")}개
                  </div>
                </div>
                <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-2.5">
                  <div className="text-[10px] text-[#7a5d43]">자라는 새싹</div>
                  <div className="font-mono text-sm font-bold">
                    {getQty("ITEM_SEEDLING")}개
                  </div>
                </div>
                <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-2.5">
                  <div className="text-[10px] text-[#7a5d43]">수확 당근</div>
                  <div className="font-mono text-sm font-bold">
                    {getQty("ITEM_CARROT")}개
                  </div>
                </div>
              </div>
              <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-2.5 text-[11px] text-[#6d5038]">
                파종(`farm.plant`, +5 COIN, XP +3) 후{" "}
                <strong>{FARM_HARVEST_WAIT_SECONDS}초</strong> 뒤에 수확(
                `farm.harvest`, 당근 1 + 씨앗 1 + 20 COIN, XP +6)할 수 있습니다.
                {farmWaitSec > 0 && (
                  <div className="mt-1.5 font-mono font-semibold text-amber-800">
                    수확 가능까지 {farmWaitSec}초 남음
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy || getQty("ITEM_SEED_CARROT") < 1}
                  onClick={() => void executeAction("farm.plant", FARM_SPACE_ID)}
                  className="rounded-xl bg-[#7f5539] py-2.5 font-bold text-white hover:bg-[#68432b] disabled:opacity-50"
                >
                  {getQty("ITEM_SEED_CARROT") < 1
                    ? "당근 씨앗 필요 (배달로 획득)"
                    : "당근 씨앗 심기 (+5C)"}
                </button>
                <button
                  type="button"
                  disabled={busy || farmWaitSec > 0 || getQty("ITEM_SEEDLING") < 1}
                  onClick={() => void executeAction("farm.harvest", FARM_SPACE_ID)}
                  className="rounded-xl bg-[#529b79] py-2.5 font-bold text-white hover:bg-[#418464] disabled:opacity-50"
                >
                  {farmWaitSec > 0
                    ? `성장 대기 (${farmWaitSec}초)`
                    : getQty("ITEM_SEEDLING") < 1
                      ? "자라는 새싹 없음"
                      : "당근 수확 (+20C)"}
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
                  낚싯대를 던져 강변 생선 1마리와 <strong>+15 COIN</strong>을
                  얻습니다. ({FISH_CAST_COOLDOWN_SECONDS}초 쿨다운 · 낚시 Lv.3 시 20초)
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
                  startWithOptionalMiniGame(
                    "fish",
                    "fish.cast",
                    FISHING_PIER_SPACE_ID,
                    "강변 낚시"
                  )
                }
                className="w-full rounded-xl bg-[#2d7ca8] py-2.5 font-bold text-white hover:bg-[#23658a] disabled:opacity-50"
              >
                {fishCooldownSec > 0
                  ? `낚시 쿨다운 대기 (${fishCooldownSec}초)`
                  : "🎣 낚시하기 (fish.cast · +15 COIN)"}
              </button>
            </div>
          )}

          {tab === "cook" && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="rounded-full bg-[#f5e9d4] px-2.5 py-0.5 font-mono">
                  밀가루 {getQty("ITEM_FLOUR")}
                </span>
                <span className="rounded-full bg-[#f5e9d4] px-2.5 py-0.5 font-mono">
                  당근 {getQty("ITEM_CARROT")}
                </span>
                <span className="rounded-full bg-[#f5e9d4] px-2.5 py-0.5 font-mono">
                  생선 {getQty("ITEM_FISH")}
                </span>
                <span className="rounded-full bg-[#f5e9d4] px-2.5 py-0.5 font-mono">
                  버섯 {getQty("ITEM_MUSHROOM")}
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-emerald-800">
                  빵 {getQty("ITEM_BREAD")} · 스튜 {getQty("ITEM_FISH_STEW")} · 수프 {getQty("ITEM_MUSHROOM_SOUP")}
                </span>
              </div>

              <div className="rounded-xl border border-[#e5d2b5] bg-white p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold">빵 굽기 (bake.bread)</span>
                  <span className="text-[11px] text-[#7a5d43]">
                    밀가루 1 → 빵 1 + 15C · baking XP +6
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy || getQty("ITEM_FLOUR") < 1}
                  onClick={() =>
                    startWithOptionalMiniGame(
                      "cook",
                      "bake.bread",
                      BAKERY_SPACE_ID,
                      "빵 굽기"
                    )
                  }
                  className="mt-2 w-full rounded-lg bg-[#d98445] py-1.5 font-semibold text-white hover:bg-[#bf7036] disabled:opacity-50"
                >
                  {getQty("ITEM_FLOUR") < 1
                    ? "밀가루 1개 필요 (배달로 획득)"
                    : "베이커리 오븐에서 빵 굽기"}
                </button>
              </div>

              <div className="rounded-xl border border-[#e5d2b5] bg-white p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold">생선 스튜 요리 (cook.fish_stew)</span>
                  <span className="text-[11px] text-[#7a5d43]">
                    생선 1 + 당근 1 → 스튜 1 + 20C · cooking XP +8
                  </span>
                </div>
                <button
                  type="button"
                  disabled={
                    busy ||
                    getQty("ITEM_FISH") < 1 ||
                    getQty("ITEM_CARROT") < 1
                  }
                  onClick={() =>
                    startWithOptionalMiniGame(
                      "cook",
                      "cook.fish_stew",
                      BURGER_SHOP_SPACE_ID,
                      "생선 스튜"
                    )
                  }
                  className="mt-2 w-full rounded-lg bg-[#e35d49] py-1.5 font-semibold text-white hover:bg-[#c94735] disabled:opacity-50"
                >
                  {getQty("ITEM_FISH") < 1 || getQty("ITEM_CARROT") < 1
                    ? "생선 1 + 당근 1 필요"
                    : "주방 화덕에서 생선 스튜 끓이기"}
                </button>
              </div>

              <div className="rounded-xl border border-[#e5d2b5] bg-white p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold">🍄 버섯 수프 (cook.mushroom_soup)</span>
                  <span className="text-[11px] text-[#7a5d43]">
                    요리 Lv.3 · 버섯 2 → 수프 1 (XP×2/2회)
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy || getQty("ITEM_MUSHROOM") < 2}
                  onClick={() =>
                    startWithOptionalMiniGame(
                      "cook",
                      "cook.mushroom_soup",
                      BURGER_SHOP_SPACE_ID,
                      "버섯 수프"
                    )
                  }
                  className="mt-2 w-full rounded-lg bg-[#7f5539] py-1.5 font-semibold text-white hover:bg-[#68432b] disabled:opacity-50"
                >
                  {getQty("ITEM_MUSHROOM") < 2
                    ? "버섯 2개 필요 (솔숲에서 채집)"
                    : "주방 화덕에서 버섯 수프 끓이기"}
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
                    보유 꾸러미: {getQty("ITEM_PARCEL")}개
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#6d5038]">
                  노점상에서 꾸러미를 수령(`errand.pickup`, +5 COIN)하고{" "}
                  <strong>{ERRAND_DELIVER_WAIT_SECONDS}초</strong> 뒤 이웃집 또는
                  마이홈에 배달(`errand.deliver`)하면{" "}
                  <strong>당근 씨앗 1 + 밀가루 1 + 20 COIN</strong>을 받습니다.
                </p>
                {errandWaitSec > 0 && (
                  <div className="mt-1.5 font-mono text-[11px] font-semibold text-amber-800">
                    배달 이동 대기: {errandWaitSec}초 남음
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="text-[#7a5d43]">배달 목적지:</span>
                <button
                  type="button"
                  onClick={() => setDeliverTarget("neighbor")}
                  className={`rounded-lg border px-2 py-0.5 font-semibold ${
                    deliverTarget === "neighbor"
                      ? "border-[#529b79] bg-emerald-100 text-emerald-900"
                      : "border-[#e5d2b5] bg-white text-[#5c4028]"
                  }`}
                >
                  이웃집 (...0209)
                </button>
                {myHomeSpaceId && (
                  <button
                    type="button"
                    onClick={() => setDeliverTarget("my_home")}
                    className={`rounded-lg border px-2 py-0.5 font-semibold ${
                      deliverTarget === "my_home"
                        ? "border-[#529b79] bg-emerald-100 text-emerald-900"
                        : "border-[#e5d2b5] bg-white text-[#5c4028]"
                    }`}
                  >
                    내 마이홈
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void executeAction("errand.pickup", MARKET_STALL_SPACE_ID)
                  }
                  className="rounded-xl bg-[#5c7ea3] py-2.5 font-bold text-white hover:bg-[#496787] disabled:opacity-50"
                >
                  노점상 픽업 (+5C)
                </button>
                <button
                  type="button"
                  disabled={busy || errandWaitSec > 0 || getQty("ITEM_PARCEL") < 1}
                  onClick={() =>
                    void executeAction("errand.deliver", deliverSpaceId)
                  }
                  className="rounded-xl bg-[#529b79] py-2.5 font-bold text-white hover:bg-[#418464] disabled:opacity-50"
                >
                  {errandWaitSec > 0
                    ? `이동 중 (${errandWaitSec}초)`
                    : getQty("ITEM_PARCEL") < 1
                      ? "꾸러미 픽업 필요"
                      : "배달 완료 (+20C)"}
                </button>
              </div>
            </div>
          )}

          {tab === "market" && (
            <div className="space-y-2.5">
              <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-3">
                <div className="font-bold">광장 노점상 (market.sell_produce)</div>
                <p className="mt-0.5 text-[11px] text-[#6d5038]">
                  텃밭에서 수확한 당근을 노점상에 판매해 코인과 거래 XP를 얻습니다.
                </p>
              </div>
              <button
                type="button"
                disabled={busy || getQty("ITEM_CARROT") < 1}
                onClick={() =>
                  void executeAction(
                    "market.sell_produce",
                    MARKET_STALL_SPACE_ID,
                    [{ asset: "ITEM_CARROT", quantity: 1 }]
                  )
                }
                className="w-full rounded-xl border border-[#d9c3a3] bg-white p-3 text-left transition hover:bg-[#fcf4e6] disabled:opacity-50"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold">
                    {getQty("ITEM_CARROT") < 1
                      ? "판매할 수확 당근 없음 (0개)"
                      : `당근 1개 판매 (보유 ${getQty("ITEM_CARROT")}개)`}
                  </span>
                  <span className="font-mono font-bold text-emerald-700">
                    +20 COIN · trading XP +4
                  </span>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
