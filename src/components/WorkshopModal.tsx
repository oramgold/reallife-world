"use client";

import { useEffect, useState } from "react";
import {
  ApiClientError,
  createIdempotencyKey,
  formatAssetLabel,
  HAEDEUN_WORKSHOP_SPACE_ID,
  type ActionDef,
  type ActionRun,
  type Effect,
  type Quantity,
  type ReallifeApiClient,
} from "@/lib/api";

import { TimingMiniGame, type MiniGameGrade } from "./TimingMiniGame";

interface WorkshopModalProps {
  api: ReallifeApiClient;
  inventory: Quantity[];
  effects: Effect[];
  craftRuns: ActionRun[];
  usedRunIds: Set<string>;
  onCraftCompleted: (run: ActionRun) => void;
  onPerfectMiniGame?: (label: string) => void;
  onStateChanged: () => Promise<void>;
  onOpenOrderBoard: () => void;
  onClose: () => void;
}

export function WorkshopModal({
  api,
  inventory,
  effects,
  craftRuns,
  usedRunIds,
  onCraftCompleted,
  onPerfectMiniGame,
  onStateChanged,
  onOpenOrderBoard,
  onClose,
}: WorkshopModalProps) {
  const [actionDefs, setActionDefs] = useState<ActionDef[]>([]);
  const [workbenchPlacementId, setWorkbenchPlacementId] = useState<string | null>(
    null
  );
  const [busy, setBusy] = useState(false);
  const [miniGameEnabled, setMiniGameEnabled] = useState(true);
  const [pendingCraft, setPendingCraft] = useState<{
    actionKey: string;
    label: string;
  } | null>(null);
  const [lastGrade, setLastGrade] = useState<MiniGameGrade | null>(null);
  const [lastRun, setLastRun] = useState<ActionRun | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const woodQty =
    inventory.find((i) => i.asset === "ITEM_WOOD")?.quantity ?? 0;
  const tableQty =
    inventory.find((i) => i.asset === "ITEM_TABLE")?.quantity ?? 0;
  const activeBuff = effects[0] ?? null;

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [defsRes, space] = await Promise.all([
          api.listActionDefs(HAEDEUN_WORKSHOP_SPACE_ID),
          api.getSpace(HAEDEUN_WORKSHOP_SPACE_ID),
        ]);
        if (!active) return;
        setActionDefs(defsRes.items);
        const wb = space.placements.find((p) => p.facility_kind === "workbench");
        setWorkbenchPlacementId(wb?.id ?? null);
      } catch (err) {
        if (!active) return;
        setErrorMsg(
          err instanceof ApiClientError
            ? `[${err.status} ${err.code}] ${err.message}`
            : "공방 정보를 불러오지 못했습니다."
        );
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [api]);

  const craftTableDef = actionDefs.find((d) => d.key === "craft.table");

  function triggerCraft(actionKey: string, label: string) {
    if (miniGameEnabled) {
      setErrorMsg(null);
      setPendingCraft({ actionKey, label });
    } else {
      void handleCraft(actionKey);
    }
  }

  async function handleCraft(actionKey: string, grade?: MiniGameGrade) {
    setErrorMsg(null);
    setBusy(true);
    try {
      const run = await api.runAction(
        {
          action_key: actionKey,
          space_id: HAEDEUN_WORKSHOP_SPACE_ID,
          placement_id: workbenchPlacementId,
        },
        { idempotencyKey: createIdempotencyKey() }
      );
      setLastRun(run);
      setLastGrade(grade ?? null);
      if (grade === "perfect") {
        onPerfectMiniGame?.(actionKey);
      }
      if (actionKey === "craft.table") {
        onCraftCompleted(run);
      }
      await onStateChanged();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "제작 실행 중 오류가 발생했습니다."
      );
    } finally {
      setBusy(false);
    }
  }

  const furnitureRecipes = [
    { key: "woodwork.chair", title: "원목 의자", cost: "목재 1", coins: 10, xp: 5, asset: "ITEM_CHAIR" },
    { key: "woodwork.bookshelf", title: "원목 책장", cost: "목재 3", coins: 20, xp: 10, asset: "ITEM_BOOKSHELF" },
    { key: "woodwork.bed", title: "아늑한 침대", cost: "목재 3", coins: 20, xp: 10, asset: "ITEM_BED" },
    { key: "woodwork.sofa", title: "패브릭 소파", cost: "목재 4", coins: 25, xp: 12, asset: "ITEM_SOFA" },
    { key: "woodwork.shell_chair", title: "조개 의자 (스토리 4장)", cost: "조개 1+목재 1", coins: 0, xp: 10, asset: "ITEM_SHELL_CHAIR" },
    { key: "woodwork.carved_sofa", title: "조각 소파 (목공 Lv.3)", cost: "단단한 원목 1", coins: 0, xp: 10, asset: "ITEM_SOFA" },
  ];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c1d12]/45 p-3 backdrop-blur-[1px]">
      <div className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-4 py-3">
          <div>
            <h2 className="text-base font-bold">해든 목공방 (작업대)</h2>
            <p className="text-[11px] text-[#7a5d43]">
              /v1/actions · craft.table & 가구 목공 제작 (woodwork.*)
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPendingCraft(null);
                setMiniGameEnabled((v) => !v);
              }}
              className={`rounded-lg px-2 py-1 text-[10px] font-bold transition ${
                miniGameEnabled
                  ? "bg-[#529b79] text-white"
                  : "bg-[#ead9be] text-[#6d5038]"
              }`}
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

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {pendingCraft && (
            <TimingMiniGame
              theme="woodwork"
              actionLabel={pendingCraft.label}
              onComplete={(grade) => {
                const target = pendingCraft;
                setPendingCraft(null);
                void handleCraft(target.actionKey, grade);
              }}
              onCancel={() => setPendingCraft(null)}
            />
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              {errorMsg}
            </div>
          )}

          {/* Inventory & Active Buff Summary */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-2.5">
              <div className="text-[10px] text-[#7a5d43]">보유 원목 목재</div>
              <div className="font-mono text-sm font-bold">{woodQty}개</div>
            </div>
            <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-2.5">
              <div className="text-[10px] text-[#7a5d43]">보유 원목 식탁</div>
              <div className="font-mono text-sm font-bold">{tableQty}개</div>
            </div>
          </div>

          {activeBuff && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              활성 식사 버프 적용 중: <strong>XP ×{activeBuff.multiplier}</strong>{" "}
              (남은 {activeBuff.remaining_uses}회)
            </div>
          )}

          {/* Primary Recipe Card: craft.table */}
          <div className="rounded-xl border border-[#e5d2b5] bg-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">원목 식탁 제작 (craft.table)</h3>
              <span className="rounded-full bg-[#f5e7cf] px-2 py-0.5 text-[10px] font-semibold text-[#6d5038]">
                기본 XP +{craftTableDef?.base_xp ?? 10}
              </span>
            </div>

            <div className="mt-2 space-y-1 text-xs text-[#5c4028]">
              <div>
                재료 소모:{" "}
                {(craftTableDef?.consumes ?? [{ asset: "ITEM_WOOD", quantity: 2 }]).map(
                  (c) => (
                    <span key={c.asset} className="font-semibold">
                      {formatAssetLabel(c.asset)} ×{c.quantity}
                    </span>
                  )
                )}
              </div>
              <div>
                제작 결과:{" "}
                {(craftTableDef?.produces ?? [{ asset: "ITEM_TABLE", quantity: 1 }]).map(
                  (p) => (
                    <span key={p.asset} className="font-semibold text-emerald-700">
                      {formatAssetLabel(p.asset)} ×{p.quantity}
                    </span>
                  )
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => triggerCraft("craft.table", "원목 식탁")}
              className="mt-3 w-full rounded-xl bg-[#7f5539] py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#68432b] disabled:opacity-50"
            >
              {busy ? "제작 중..." : "🪵 원목 식탁 제작 실행"}
            </button>
          </div>

          {/* Furniture Woodwork Recipes (for My Home Decorate Mode) */}
          <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-3">
            <div className="mb-2 text-xs font-bold">
              마이홈 꾸미기 가구 제작 (woodwork.*)
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {furnitureRecipes.map((r) => {
                const owned =
                  inventory.find((i) => i.asset === r.asset)?.quantity ?? 0;
                return (
                  <button
                    key={r.key}
                    type="button"
                    disabled={busy}
                    onClick={() => triggerCraft(r.key, r.title)}
                    className="rounded-lg border border-[#d9c3a3] bg-white p-2 text-left text-[11px] transition hover:bg-[#fff6e5] disabled:opacity-50"
                  >
                    <div className="font-bold text-[#3f2818]">{r.title}</div>
                    <div className="text-[10px] text-[#7a5d43]">
                      {r.cost}{r.coins > 0 ? ` · +${r.coins}C` : ""} · XP +{r.xp} · 보유 {owned}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* XP & Result Feedback */}
          {lastRun && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900">
              <div className="font-bold">
                {lastGrade === "perfect"
                  ? "✨ PERFECT! 제작 완료!"
                  : lastGrade === "good"
                    ? "👍 GOOD! 제작 완료!"
                    : "제작 완료!"}
              </div>
              <div className="mt-1 space-y-0.5">
                {lastRun.xp?.map((x) => (
                  <div key={x.skill}>
                    스킬 <strong>{x.skill}</strong> XP{" "}
                    <strong className="font-mono">+{x.amount}</strong>
                    {x.multiplier > 1 ? ` (식사 버프 ×${x.multiplier} 적용!)` : ""}
                  </div>
                ))}
                <div className="font-mono text-[10px] text-emerald-700">
                  action_run_id: {lastRun.id.slice(0, 12)}...
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenOrderBoard}
                className="mt-2 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
              >
                의뢰 게시판에서 바로 납품하기 →
              </button>
            </div>
          )}

          {/* Completed Runs Ready for Delivery */}
          {craftRuns.length > 0 && (
            <div className="rounded-xl border border-[#ead9be] bg-[#fcf4e6] p-3">
              <div className="mb-1.5 text-xs font-bold">
                최근 제작 기록 ({craftRuns.length})
              </div>
              <ul className="space-y-1 text-[11px]">
                {craftRuns.slice(0, 4).map((r) => {
                  const used = usedRunIds.has(r.id);
                  return (
                    <li
                      key={r.id}
                      className="flex items-center justify-between font-mono text-[#5c4028]"
                    >
                      <span>{r.id.slice(0, 10)}...</span>
                      <span
                        className={
                          used
                            ? "text-stone-500"
                            : "font-sans font-semibold text-emerald-700"
                        }
                      >
                        {used ? "납품 완료" : "납품 가능"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
