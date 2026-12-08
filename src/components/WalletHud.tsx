"use client";

import { useState } from "react";
import type { AuthSession, Effect, Quantity, Wallet } from "@/lib/api";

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
  | "world-map"
  | "o2o-missions"
  | "home-study"
  | "home-kitchen"
  | "home-theme"
  | "lantern-story"
  | "postbox"
  | "photo-album"
  | "campfire"
  | "character-picker"
  | "coupons"
  | "village-missions"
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
  onOpenModal: (modal: Exclude<ActiveModalKind, null>) => void;
}

/**
 * Slim top-left RPG status pill (keeps 85%+ of the cozy village canvas unobstructed).
 */
export function WalletHud({
  wallet,
  effects,
  apiMode,
  authSession,
  onOpenModal,
}: WalletHudProps) {
  const coin = wallet?.balances.find((b) => b.asset === "COIN");
  const activeBuff = effects[0] ?? null;
  const totalBuffUses = effects.reduce((sum, e) => sum + e.remaining_uses, 0);

  return (
    <div className="pointer-events-auto flex flex-col gap-1.5">
      <div className="flex items-center gap-2 rounded-2xl border border-[#d9c3a3] bg-[#fffaf0]/92 px-3 py-1.5 text-xs text-[#3f2818] shadow-sm backdrop-blur-xs">
        <div className="flex items-center gap-1 font-mono font-bold">
          <span>🪙</span>
          <span>{coin?.total ?? 0}</span>
        </div>

        <span className="h-3.5 w-px bg-[#e3d2b7]" />

        <button
          type="button"
          onClick={() => onOpenModal("coupons")}
          className="flex items-center gap-1 rounded-lg bg-emerald-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-emerald-700 transition hover:bg-emerald-100"
          title="현실 쿠폰 교환 가능 코인 (클릭하여 쿠폰 교환소 열기)"
        >
          <span>🎫</span>
          <span>{coin?.redeemable ?? 0}</span>
        </button>

        {activeBuff && (
          <>
            <span className="h-3.5 w-px bg-[#e3d2b7]" />
            <span className="rounded-full bg-[#e35d49]/12 px-1.5 py-0.5 text-[10px] font-bold text-[#b83b28]">
              XP ×{activeBuff.multiplier} ({totalBuffUses})
            </span>
          </>
        )}

        <button
          type="button"
          onClick={() => onOpenModal("auth-login")}
          className={`ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-semibold transition ${
            apiMode === "mock"
              ? "bg-amber-100 text-amber-800 hover:bg-amber-200"
              : authSession
                ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                : "bg-rose-100 text-rose-800 hover:bg-rose-200"
          }`}
          title="인증 / 연결 모드"
        >
          {apiMode === "mock" ? "MOCK" : authSession ? "LIVE" : "로그인"}
        </button>
      </div>
    </div>
  );
}

interface BottomGameDockProps {
  apiMode: "http" | "mock";
  authSession: AuthSession | null;
  petAdopted?: boolean;
  petSpecies?: "dog" | "cat" | null;
  petHearts?: number;
  onOpenModal: (modal: Exclude<ActiveModalKind, null>) => void;
}

/**
 * Cozy bottom-center game dock with expandable village menu drawer.
 */
export function BottomGameDock({
  apiMode,
  authSession,
  petAdopted,
  petSpecies = null,
  petHearts = 0,
  onOpenModal,
}: BottomGameDockProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const openAndCloseDrawer = (modal: Exclude<ActiveModalKind, null>) => {
    setDrawerOpen(false);
    onOpenModal(modal);
  };

  const petLabel = petAdopted
    ? petSpecies === "cat"
      ? `🐱 반려묘 ♥${petHearts}`
      : `🐶 반려견 ♥${petHearts}`
    : "🐾 반려동물 입양";

  return (
    <div className="pointer-events-auto relative flex flex-col items-center gap-2">
      {/* Expandable Village Menu Drawer */}
      {drawerOpen && (
        <div className="w-[330px] rounded-2xl border-2 border-[#d9c3a3] bg-[#fffaf0]/96 p-3 text-[#3f2818] shadow-xl backdrop-blur-xs sm:w-[400px]">
          <div className="mb-2 flex items-center justify-between border-b border-[#ead9be] pb-1.5">
            <span className="text-xs font-bold">🏡 해든 마을 전체 메뉴</span>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="rounded-lg px-2 py-0.5 text-[11px] font-semibold text-[#7a5d43] hover:bg-[#f5e7cf]"
            >
              닫기
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => openAndCloseDrawer("quests")}
              className="rounded-xl border border-amber-200 bg-amber-50 px-2 py-2 text-amber-950 transition hover:bg-amber-100"
            >
              📜 퀘스트
            </button>
            <button
              type="button"
              onClick={() => openAndCloseDrawer("profile")}
              className="rounded-xl border border-[#e5d2b5] bg-[#f7ecda] px-2 py-2 transition hover:bg-[#efe0c6]"
            >
              ⭐ 성장 프로필
            </button>
            <button
              type="button"
              onClick={() => openAndCloseDrawer("pet")}
              className="rounded-xl border border-rose-200 bg-rose-50 px-2 py-2 text-rose-900 transition hover:bg-rose-100"
            >
              {petLabel}
            </button>
            <button
              type="button"
              onClick={() => openAndCloseDrawer("neighbor-visits")}
              className="rounded-xl border border-[#84b89c] bg-[#eef8f2] px-2 py-2 text-[#245940] transition hover:bg-[#ddf0e5]"
            >
              🏡 이웃집 방문
            </button>
            <button
              type="button"
              onClick={() => openAndCloseDrawer("bulletin")}
              className="rounded-xl border border-orange-200 bg-orange-50 px-2 py-2 text-orange-950 transition hover:bg-orange-100"
            >
              📰 마을 소식지
            </button>
            <button
              type="button"
              onClick={() => openAndCloseDrawer("farm")}
              className="rounded-xl border border-[#84b89c] bg-[#eef8f2] px-2 py-2 text-[#245940] transition hover:bg-[#ddf0e5]"
            >
              🥕 텃밭·낚시
            </button>
            <button
              type="button"
              onClick={() => openAndCloseDrawer("gather-wood")}
              className="rounded-xl border border-[#e5d2b5] bg-white px-2 py-2 transition hover:bg-[#fcf2e0]"
            >
              🪵 목재 채집
            </button>
            <button
              type="button"
              onClick={() => openAndCloseDrawer("workshop")}
              className="rounded-xl border border-[#e5d2b5] bg-white px-2 py-2 transition hover:bg-[#fcf2e0]"
            >
              🔨 해든 공방
            </button>
            <button
              type="button"
              onClick={() => openAndCloseDrawer("order-board")}
              className="rounded-xl border border-[#e5d2b5] bg-white px-2 py-2 transition hover:bg-[#fcf2e0]"
            >
              📋 의뢰 게시판
            </button>
            <button
              type="button"
              onClick={() => openAndCloseDrawer("kitchen-dining")}
              className="rounded-xl border border-[#e5d2b5] bg-white px-2 py-2 transition hover:bg-[#fcf2e0]"
            >
              🍽️ 공동 식탁
            </button>
            <button
              type="button"
              onClick={() => openAndCloseDrawer("receipt-sim")}
              className="rounded-xl border border-[#c8a97e] bg-[#4a3220] px-2 py-2 text-[#fff7e8] transition hover:bg-[#5e412c]"
            >
              🧾 영수증(DEV)
            </button>
            <button
              type="button"
              onClick={() => openAndCloseDrawer("auth-login")}
              className="rounded-xl border border-[#489b86] bg-[#529b79] px-2 py-2 text-white transition hover:bg-[#418464]"
            >
              {apiMode === "http"
                ? authSession
                  ? "🔑 계정/토큰"
                  : "🔑 로그인"
                : "⚙️ 연결 설정"}
            </button>
          </div>
        </div>
      )}

      {/* Slim Main Game Dock */}
      <div className="flex items-center gap-1 rounded-2xl border-2 border-[#d9c3a3] bg-[#fffaf0]/95 px-2 py-1.5 shadow-lg backdrop-blur-xs">
        <button
          type="button"
          onClick={() => openAndCloseDrawer("world-map")}
          className="flex flex-col items-center rounded-xl px-2 py-1 text-[10px] font-bold text-[#3f2818] transition hover:bg-[#f5e7cf]"
        >
          <span className="text-base leading-none">🗺️</span>
          <span className="mt-0.5">지도</span>
        </button>
        <button
          type="button"
          onClick={() => openAndCloseDrawer("o2o-missions")}
          className="flex flex-col items-center rounded-xl bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-950 transition hover:bg-amber-100"
        >
          <span className="text-base leading-none">🌍</span>
          <span className="mt-0.5">현실미션</span>
        </button>
        <button
          type="button"
          onClick={() => openAndCloseDrawer("npc")}
          className="flex flex-col items-center rounded-xl px-2 py-1 text-[10px] font-bold text-[#3f2818] transition hover:bg-[#f5e7cf]"
        >
          <span className="text-base leading-none">💬</span>
          <span className="mt-0.5">주민</span>
        </button>
        <button
          type="button"
          onClick={() => openAndCloseDrawer("codex")}
          className="flex flex-col items-center rounded-xl px-2 py-1 text-[10px] font-bold text-[#3f2818] transition hover:bg-[#f5e7cf]"
        >
          <span className="text-base leading-none">📖</span>
          <span className="mt-0.5">도감</span>
        </button>
        <button
          type="button"
          onClick={() => openAndCloseDrawer("wardrobe")}
          className="flex flex-col items-center rounded-xl px-2 py-1 text-[10px] font-bold text-[#3f2818] transition hover:bg-[#f5e7cf]"
        >
          <span className="text-base leading-none">👗</span>
          <span className="mt-0.5">옷장</span>
        </button>
        <button
          type="button"
          onClick={() => openAndCloseDrawer("flea-market")}
          className="flex flex-col items-center rounded-xl px-2 py-1 text-[10px] font-bold text-[#3f2818] transition hover:bg-[#f5e7cf]"
        >
          <span className="text-base leading-none">🏪</span>
          <span className="mt-0.5">마켓</span>
        </button>
        <button
          type="button"
          onClick={() => openAndCloseDrawer("coupons")}
          className="flex flex-col items-center rounded-xl bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-800 transition hover:bg-emerald-100"
        >
          <span className="text-base leading-none">🎫</span>
          <span className="mt-0.5">쿠폰</span>
        </button>
        <span className="mx-0.5 h-6 w-px bg-[#e3d2b7]" />
        <button
          type="button"
          onClick={() => setDrawerOpen((v) => !v)}
          className={`flex flex-col items-center rounded-xl px-2 py-1 text-[10px] font-bold transition ${
            drawerOpen
              ? "bg-[#529b79] text-white"
              : "bg-[#f7ecda] text-[#3f2818] hover:bg-[#ead9be]"
          }`}
        >
          <span className="text-base leading-none">{drawerOpen ? "✕" : "☰"}</span>
          <span className="mt-0.5">메뉴</span>
        </button>
      </div>
    </div>
  );
}
