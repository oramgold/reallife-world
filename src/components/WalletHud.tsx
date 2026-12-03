"use client";

import type { Effect, Quantity, Wallet } from "@/lib/api";
import { formatAssetLabel } from "@/lib/api";

export type ActiveModalKind =
  | "order-board"
  | "workshop"
  | "kitchen-dining"
  | "receipt-sim"
  | null;

interface WalletHudProps {
  wallet: Wallet | null;
  inventory: Quantity[];
  effects: Effect[];
  apiMode: "http" | "mock";
  onOpenModal: (modal: Exclude<ActiveModalKind, null>) => void;
}

export function WalletHud({
  wallet,
  inventory,
  effects,
  apiMode,
  onOpenModal,
}: WalletHudProps) {
  const coin = wallet?.balances.find((b) => b.asset === "COIN");
  const simCoin = wallet?.balances.find((b) => b.asset === "SIM_COIN");
  const activeBuff = effects[0] ?? null;
  const totalBuffUses = effects.reduce((sum, e) => sum + e.remaining_uses, 0);

  const getQty = (asset: string) =>
    inventory.find((i) => i.asset === asset)?.quantity ?? 0;

  return (
    <div className="pointer-events-auto flex flex-col gap-1.5">
      {/* Dual Wallet & Active Meal Buff Card */}
      <div className="rounded-2xl border border-[#d9c3a3] bg-[#fffaf0]/94 px-3 py-2 text-xs text-[#3f2818] shadow-sm backdrop-blur-xs">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="font-bold text-[#3f2818]">내 지갑</span>
          <span
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
              apiMode === "mock"
                ? "bg-amber-100 text-amber-800"
                : "bg-emerald-100 text-emerald-800"
            }`}
          >
            {apiMode === "mock" ? "LOCAL MOCK /v1" : "LIVE API /v1"}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-center">
          <div className="rounded-xl bg-[#f7ecda] px-2 py-1">
            <div className="text-[10px] text-[#7a5d43]">총 코인</div>
            <div className="font-mono text-xs font-bold text-[#3f2818]">
              {coin?.total ?? 0}
            </div>
          </div>
          <div className="rounded-xl bg-emerald-50 px-2 py-1">
            <div className="text-[10px] text-emerald-800">교환 가능</div>
            <div className="font-mono text-xs font-bold text-emerald-700">
              {coin?.redeemable ?? 0}
            </div>
          </div>
          <div className="rounded-xl bg-amber-50 px-2 py-1">
            <div className="text-[10px] text-amber-800">에스크로 예치</div>
            <div className="font-mono text-xs font-bold text-amber-700">
              {coin?.escrowed ?? 0}
            </div>
          </div>
        </div>

        {simCoin && simCoin.total > 0 && (
          <div className="mt-1 flex items-center justify-between rounded-lg bg-[#f3ead8] px-2 py-0.5 text-[10px] text-[#6d5038]">
            <span>시뮬 코인 (쿠폰 교환 불가)</span>
            <span className="font-mono font-semibold">{simCoin.total}</span>
          </div>
        )}

        {/* Active Meal Buff + Key Inventory */}
        <div className="mt-1.5 flex flex-wrap items-center gap-1 border-t border-[#ead9be] pt-1.5 text-[11px]">
          {activeBuff ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#e35d49]/12 px-2 py-0.5 font-semibold text-[#b83b28]">
              식사 버프 XP ×{activeBuff.multiplier} · 남은 {totalBuffUses}회
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full bg-[#efe3cf] px-2 py-0.5 text-[#7a5d43]">
              식사 버프 없음
            </span>
          )}
          <span className="rounded-full bg-[#f5e9d4] px-2 py-0.5 font-mono text-[10px] text-[#5c4028]">
            {formatAssetLabel("ITEM_WOOD")} {getQty("ITEM_WOOD")}
          </span>
          <span className="rounded-full bg-[#f5e9d4] px-2 py-0.5 font-mono text-[10px] text-[#5c4028]">
            {formatAssetLabel("ITEM_TABLE")} {getQty("ITEM_TABLE")}
          </span>
          <span className="rounded-full bg-[#f5e9d4] px-2 py-0.5 font-mono text-[10px] text-[#5c4028]">
            버거 {getQty("ITEM_MEAL_BURGER")}
          </span>
        </div>
      </div>

      {/* Life-Loop Quick Open Buttons (also accessible by clicking buildings in Haedeun Village) */}
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => onOpenModal("order-board")}
          className="rounded-xl border border-[#d9c3a3] bg-[#fffaf0]/94 px-2.5 py-1 text-[11px] font-semibold text-[#3f2818] shadow-xs transition hover:bg-[#fff0d4]"
        >
          의뢰 게시판
        </button>
        <button
          type="button"
          onClick={() => onOpenModal("workshop")}
          className="rounded-xl border border-[#d9c3a3] bg-[#fffaf0]/94 px-2.5 py-1 text-[11px] font-semibold text-[#3f2818] shadow-xs transition hover:bg-[#fff0d4]"
        >
          해든 공방
        </button>
        <button
          type="button"
          onClick={() => onOpenModal("kitchen-dining")}
          className="rounded-xl border border-[#d9c3a3] bg-[#fffaf0]/94 px-2.5 py-1 text-[11px] font-semibold text-[#3f2818] shadow-xs transition hover:bg-[#fff0d4]"
        >
          공동 식탁
        </button>
        <button
          type="button"
          onClick={() => onOpenModal("receipt-sim")}
          className="rounded-xl border border-[#c8a97e] bg-[#4a3220] px-2.5 py-1 text-[11px] font-semibold text-[#fff7e8] shadow-xs transition hover:bg-[#5e412c]"
        >
          영수증 시뮬(DEV)
        </button>
      </div>
    </div>
  );
}
