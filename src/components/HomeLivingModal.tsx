"use client";

import {
  formatAssetLabel,
  type Quantity,
} from "@/lib/api";
import {
  HOME_BOOKS,
  HOME_DISHES,
  HOME_LIGHTING_META,
  HOME_THEME_PRESETS,
  type HomeBookKey,
  type HomeDishSpec,
  type HomeFloorTintHex,
  type HomeLightingId,
  type HomeLivingState,
  type HomeThemePresetId,
} from "@/world/systems/homeLiving";

export type HomeModalTab = "home-study" | "home-kitchen" | "home-theme";

interface HomeLivingModalProps {
  tab: HomeModalTab;
  state: HomeLivingState;
  inventory: Quantity[];
  cookingLevel?: number;
  cookingXp?: number;
  busy?: boolean;
  errorMessage?: string | null;
  canRetry?: boolean;
  onRetry?: () => void;
  onStartRead: (bookKey: HomeBookKey, bookTitle: string) => void;
  onStartCook: (dish: HomeDishSpec) => void;
  onGoGatherMushroom: () => void;
  onApplyThemePreset: (presetId: HomeThemePresetId) => void;
  onSetFloorTint: (tintHex: HomeFloorTintHex) => void;
  onSetLighting: (lightingId: HomeLightingId) => void;
  onUndoTheme: () => void;
  onClose: () => void;
}

const FLOOR_TINTS: Array<{
  label: string;
  hex: HomeFloorTintHex;
  swatch: string;
}> = [
  { label: "기본 원목", hex: null, swatch: "#d9b38c" },
  { label: "세이지 그린", hex: "#d5ebd8", swatch: "#b8dec0" },
  { label: "크림 로즈", hex: "#ffe0cc", swatch: "#f5c8ae" },
  { label: "달빛 스톤", hex: "#d2def2", swatch: "#b6cae8" },
];

export function HomeLivingModal({
  tab,
  state,
  inventory,
  cookingLevel = 1,
  cookingXp = 0,
  busy = false,
  errorMessage = null,
  canRetry = false,
  onRetry,
  onStartRead,
  onStartCook,
  onGoGatherMushroom,
  onApplyThemePreset,
  onSetFloorTint,
  onSetLighting,
  onUndoTheme,
  onClose,
}: HomeLivingModalProps) {
  const getQty = (asset: string) =>
    inventory.find((i) => i.asset === asset)?.quantity ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border-2 border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold">
              {tab === "home-study"
                ? "📚 마이홈 독서 코너"
                : tab === "home-kitchen"
                  ? "🍳 마이홈 부엌 — 한 접시 만들기"
                  : "🎨 마이홈 테마 · 바닥 · 조명 꾸미기"}
            </h2>
            <p className="text-xs text-[#7a5d43]">
              {tab === "home-study"
                ? `읽을 책을 고르면 캐릭터가 책장 앞에서 독서합니다 (누적 지식 ${state.knowledgeXp})`
                : tab === "home-kitchen"
                  ? `내 요리 Lv.${cookingLevel} (${cookingXp} XP) · 재료 1회 차감 · 코인/XP 미발행`
                  : "침실·독서·부엌 분위기를 1탭으로 바꾸고 마음에 안 들면 바로 되돌리세요."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#d9c3a3] bg-white px-3 py-1 text-xs font-semibold hover:bg-[#fcf2e0]"
          >
            닫기
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {errorMessage && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900">
              <span>⚠️ {errorMessage}</span>
              {canRetry && onRetry && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onRetry}
                  className="rounded-lg bg-rose-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-800 disabled:opacity-50"
                >
                  🔄 같은 요청 재시도
                </button>
              )}
            </div>
          )}

          {tab === "home-study" && (
            <div className="space-y-2.5">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-950">
                📖 <strong>마이홈 독서 기록</strong>: 독서 완료 시 계정에 지식 XP +10 (0 COIN · 교환 불가) 및 읽은 책 목록이 저장됩니다.
              </div>
              {HOME_BOOKS.map((book) => {
                const alreadyRead = state.readBookKeys.includes(book.key);
                return (
                  <div
                    key={book.key}
                    className={`rounded-2xl border p-3.5 ${
                      alreadyRead
                        ? "border-emerald-300 bg-emerald-50/50"
                        : "border-[#e5d2b5] bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold">
                          {book.emoji} {book.title}{" "}
                          {alreadyRead && (
                            <span className="ml-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] text-white">
                              읽음 ✓
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[#5c4028]">
                          {book.summary}
                        </p>
                        <p className="mt-1 text-[11px] text-[#7a5d43]">
                          💡 {book.codexHint}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          onStartRead(book.key, book.title);
                          onClose();
                        }}
                        className="shrink-0 rounded-xl bg-[#529b79] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#418464] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {busy ? "진행 중..." : "읽기"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === "home-kitchen" && (
            <div className="space-y-3">
              {state.platedDish && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                  🍽️ 현재 마이홈 식탁 위:{" "}
                  <strong>
                    {state.platedDish.emoji} {state.platedDish.label}
                  </strong>
                </div>
              )}

              {HOME_DISHES.map((dish) => {
                const hasIngredients = dish.ingredients.every(
                  (ing) => getQty(ing.asset) >= ing.quantity
                );
                const meetsSkill =
                  !dish.requiredCookingLevel ||
                  cookingLevel >= dish.requiredCookingLevel ||
                  (dish.requiredCookingXp !== undefined &&
                    cookingXp >= dish.requiredCookingXp);
                const canCook = hasIngredients && meetsSkill;
                return (
                  <div
                    key={dish.key}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#e5d2b5] bg-white p-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                        <span>
                          {dish.emoji} {dish.title}
                        </span>
                        {dish.displayOnly && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                            식탁 전시 전용
                          </span>
                        )}
                        {dish.requiredCookingLevel && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              meetsSkill
                                ? "bg-emerald-100 text-emerald-900"
                                : "bg-rose-100 text-rose-800"
                            }`}
                          >
                            요리 Lv.{dish.requiredCookingLevel} (
                            {dish.requiredCookingXp ?? 100} XP)
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#6d5038]">
                        <span>재료:</span>
                        {dish.ingredients.map((ing) => {
                          const have = getQty(ing.asset);
                          const ok = have >= ing.quantity;
                          return (
                            <span key={ing.asset}>
                              {formatAssetLabel(ing.asset)} {ing.quantity}개{" "}
                              <span
                                className={
                                  ok
                                    ? "font-bold text-emerald-700"
                                    : "font-bold text-rose-600"
                                }
                              >
                                (보유 {have})
                              </span>
                            </span>
                          );
                        })}
                      </div>
                      <div className="text-[11px] text-[#8a6a4d]">
                        {dish.displayOnly || !dish.producedAsset
                          ? "완성: 마이홈 식탁 전시만 (인벤토리·시장 지급 없음 · 0 COIN)"
                          : `완성: ${formatAssetLabel(dish.producedAsset)} 1개 지급 + 마이홈 식탁 전시 (0 COIN · 공동부엌 쿨다운 공유)`}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!canCook || busy}
                      onClick={() => {
                        onStartCook(dish);
                        onClose();
                      }}
                      className="rounded-xl bg-[#d97736] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#b85f25] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {busy
                        ? "처리 중..."
                        : !meetsSkill
                          ? `요리 Lv.${dish.requiredCookingLevel} 필요`
                          : !hasIngredients
                            ? "재료 부족"
                            : dish.displayOnly
                              ? "식탁 전시 조리"
                              : "요리 시작"}
                    </button>
                  </div>
                );
              })}

              <div className="rounded-2xl border border-dashed border-[#c9b08e] bg-[#fdf6ea] p-3 text-xs text-[#5c4028]">
                <div className="font-bold">🍄 야외 채집 → 집 요리 루프</div>
                <p className="mt-0.5 text-[11px] text-[#7a5d43]">
                  버섯이 부족하면 솔숲에서 버섯을 따온 뒤 마이홈 부엌에서 수프를 끓여 식탁에 올려 보세요!
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    onGoGatherMushroom();
                    onClose();
                  }}
                  className="mt-2 rounded-xl bg-lime-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-lime-700 disabled:opacity-50"
                >
                  🍄 솔숲에서 버섯 따오기
                </button>
              </div>
            </div>
          )}

          {tab === "home-theme" && (
            <div className="space-y-4">
              {/* 3 Theme Presets */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-[#5c4028]">
                    1. 테마 프리셋 (침실 · 서재 · 홈 카페)
                  </h3>
                  <button
                    type="button"
                    disabled={!state.prevSnapshot || busy}
                    onClick={onUndoTheme}
                    className="rounded-lg border border-[#d9c3a3] bg-white px-2.5 py-1 text-[11px] font-bold text-[#5c4028] hover:bg-[#f5e7cf] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {busy ? "저장 중..." : "↩️ 이전으로 되돌리기"}
                  </button>
                </div>
                <div className="grid gap-2">
                  {(
                    Object.keys(HOME_THEME_PRESETS) as HomeThemePresetId[]
                  ).map((id) => {
                    const preset = HOME_THEME_PRESETS[id];
                    const active = state.themePreset === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        disabled={busy}
                        onClick={() => onApplyThemePreset(id)}
                        className={`flex items-center justify-between rounded-2xl border p-3 text-left transition disabled:opacity-60 ${
                          active
                            ? "border-[#7f5539] bg-[#f7ecda] ring-2 ring-[#b08968]/40"
                            : "border-[#e5d2b5] bg-white hover:bg-[#fdf6ea]"
                        }`}
                      >
                        <div>
                          <div className="text-sm font-bold">
                            {preset.emoji} {preset.name}
                          </div>
                          <div className="text-[11px] text-[#7a5d43]">
                            {preset.subtitle}
                          </div>
                        </div>
                        {active && (
                          <span className="rounded-full bg-[#7f5539] px-2 py-0.5 text-[10px] font-bold text-white">
                            적용 중
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Floor / Wall Tint */}
              <div>
                <h3 className="mb-2 text-xs font-bold text-[#5c4028]">
                  2. 바닥 · 벽지 톤 바꾸기
                </h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {FLOOR_TINTS.map((t) => {
                    const active = state.floorTintHex === t.hex;
                    return (
                      <button
                        key={t.label}
                        type="button"
                        disabled={busy}
                        onClick={() => onSetFloorTint(t.hex)}
                        className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-xs font-semibold disabled:opacity-60 ${
                          active
                            ? "border-[#7f5539] bg-[#f7ecda]"
                            : "border-[#e5d2b5] bg-white hover:bg-[#fdf6ea]"
                        }`}
                      >
                        <span
                          className="h-4 w-4 shrink-0 rounded-full border border-black/15"
                          style={{ backgroundColor: t.swatch }}
                        />
                        <span className="truncate">{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Lighting */}
              <div>
                <h3 className="mb-2 text-xs font-bold text-[#5c4028]">
                  3. 실내 조명 분위기
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(HOME_LIGHTING_META) as HomeLightingId[]).map(
                    (lid) => {
                      const meta = HOME_LIGHTING_META[lid];
                      const active = state.lightingId === lid;
                      return (
                        <button
                          key={lid}
                          type="button"
                          disabled={busy}
                          onClick={() => onSetLighting(lid)}
                          className={`rounded-xl border px-2.5 py-2 text-xs font-bold disabled:opacity-60 ${
                            active
                              ? "border-[#7f5539] bg-[#f7ecda]"
                              : "border-[#e5d2b5] bg-white hover:bg-[#fdf6ea]"
                          }`}
                        >
                          {meta.emoji} {meta.label}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
