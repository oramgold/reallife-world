"use client";

import type { AuthSession, Effect, Quantity, Wallet } from "@/lib/api";
import { formatAssetLabel } from "@/lib/api";

export type ActiveModalKind =
  | "order-board"
  | "workshop"
  | "kitchen-dining"
  | "gather-wood"
  | "farm"
  | "fish"
  | "cook"
  | "errand"
  | "market"
  | "forest"
  | "beach"
  | "flea-market"
  | "neighbor-visits"
  | "codex"
  | "npc"
  | "wardrobe"
  | "bulletin"
  | "coupons"
  | "quests"
  | "profile"
  | "pet"
  | "receipt-sim"
  | "auth-login"
  | null;

interface WalletHudProps {
  wallet: Wallet | null;
  inventory: Quantity[];
  effects: Effect[];
  apiMode: "http" | "mock";
  authSession: AuthSession | null;
  petAdopted?: boolean;
  petSpecies?: "dog" | "cat" | null;
  petHearts?: number;
  onOpenModal: (modal: Exclude<ActiveModalKind, null>) => void;
}

export function WalletHud({
  wallet,
  inventory,
  effects,
  apiMode,
  authSession,
  petAdopted,
  petSpecies = null,
  petHearts = 0,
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
          <button
            type="button"
            onClick={() => onOpenModal("auth-login")}
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold transition ${
              apiMode === "mock"
                ? "bg-amber-100 text-amber-800 hover:bg-amber-200"
                : authSession
                  ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                  : "bg-rose-100 text-rose-800 hover:bg-rose-200"
            }`}
            title="Supabase 인증 / Bearer 토큰 설정"
          >
            {apiMode === "mock"
              ? "LOCAL MOCK /v1"
              : authSession
                ? "LIVE 인증됨"
                : "LIVE 로그인 필요"}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-center">
          <div className="rounded-xl bg-[#f7ecda] px-2 py-1">
            <div className="text-[10px] text-[#7a5d43]">총 코인</div>
            <div className="font-mono text-xs font-bold text-[#3f2818]">
              {coin?.total ?? 0}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenModal("coupons")}
            className="rounded-xl bg-emerald-50 px-2 py-1 text-center transition hover:bg-emerald-100"
            title="클릭하여 현실 쿠폰 교환소 열기"
          >
            <div className="text-[10px] text-emerald-800">교환 가능 ↗</div>
            <div className="font-mono text-xs font-bold text-emerald-700">
              {coin?.redeemable ?? 0}
            </div>
          </button>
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
          onClick={() => onOpenModal("coupons")}
          className="rounded-xl border border-emerald-400 bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-xs transition hover:bg-emerald-700"
        >
          쿠폰 교환
        </button>
        <button
          type="button"
          onClick={() => onOpenModal("profile")}
          className="rounded-xl border border-[#c8a97e] bg-[#f7ecda] px-2.5 py-1 text-[11px] font-semibold text-[#3f2818] shadow-xs transition hover:bg-[#efe0c6]"
        >
          성장 프로필
        </button>
        <button
          type="button"
          onClick={() => onOpenModal("quests")}
          className="rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 shadow-xs transition hover:bg-amber-100"
        >
          퀘스트
        </button>
        <button
          type="button"
          onClick={() => onOpenModal("pet")}
          className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-800 shadow-xs transition hover:bg-rose-100"
        >
          {petAdopted
            ? petSpecies === "cat"
              ? `🐱 반려묘 ♥${petHearts}`
              : `🐶 반려견 ♥${petHearts}`
            : "🐾 반려동물 입양"}
        </button>
        <button
          type="button"
          onClick={() => onOpenModal("flea-market")}
          className="rounded-xl border border-[#c8a97e] bg-[#fff3dc] px-2.5 py-1 text-[11px] font-bold text-[#5c4028] shadow-xs transition hover:bg-[#f5e3bf]"
        >
          🏪 플리마켓
        </button>
        <button
          type="button"
          onClick={() => onOpenModal("neighbor-visits")}
          className="rounded-xl border border-[#84b89c] bg-[#eef8f2] px-2.5 py-1 text-[11px] font-bold text-[#245940] shadow-xs transition hover:bg-[#ddf0e5]"
        >
          🏡 이웃집 방문
        </button>
        <button
          type="button"
          onClick={() => onOpenModal("codex")}
          className="rounded-xl border border-amber-400 bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-950 shadow-xs transition hover:bg-amber-200"
        >
          📖 마을 도감
        </button>
        <button
          type="button"
          onClick={() => onOpenModal("npc")}
          className="rounded-xl border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-900 shadow-xs transition hover:bg-rose-100"
        >
          💬 마을 주민
        </button>
        <button
          type="button"
          onClick={() => onOpenModal("wardrobe")}
          className="rounded-xl border border-purple-300 bg-purple-50 px-2.5 py-1 text-[11px] font-bold text-purple-900 shadow-xs transition hover:bg-purple-100"
        >
          👗 옷장
        </button>
        <button
          type="button"
          onClick={() => onOpenModal("bulletin")}
          className="rounded-xl border border-orange-300 bg-orange-50 px-2.5 py-1 text-[11px] font-bold text-orange-950 shadow-xs transition hover:bg-orange-100"
        >
          📰 소식지
        </button>
        <button
          type="button"
          onClick={() => onOpenModal("farm")}
          className="rounded-xl border border-[#84b89c] bg-[#eef8f2] px-2.5 py-1 text-[11px] font-semibold text-[#245940] shadow-xs transition hover:bg-[#ddf0e5]"
        >
          텃밭·낚시·배달
        </button>
        <button
          type="button"
          onClick={() => onOpenModal("gather-wood")}
          className="rounded-xl border border-[#84b89c] bg-[#eef8f2] px-2.5 py-1 text-[11px] font-semibold text-[#245940] shadow-xs transition hover:bg-[#ddf0e5]"
        >
          목재 채집
        </button>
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
        {apiMode === "http" && (
          <button
            type="button"
            onClick={() => onOpenModal("auth-login")}
            className="rounded-xl border border-[#489b86] bg-[#529b79] px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs transition hover:bg-[#418464]"
          >
            {authSession ? "계정/토큰" : "로그인"}
          </button>
        )}
      </div>
    </div>
  );
}
