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
  type HomeDishSpec,
  type HomeLightingId,
  type HomeLivingState,
  type HomeThemePresetId,
} from "@/world/systems/homeLiving";

export type HomeModalTab = "home-study" | "home-kitchen" | "home-theme";

interface HomeLivingModalProps {
  tab: HomeModalTab;
  state: HomeLivingState;
  inventory: Quantity[];
  onStartRead: (bookKey: string, bookTitle: string) => void;
  onStartCook: (dish: HomeDishSpec) => void;
  onGoGatherMushroom: () => void;
  onApplyThemePreset: (presetId: HomeThemePresetId) => void;
  onSetFloorTint: (tintHex: string | null) => void;
  onSetLighting: (lightingId: HomeLightingId) => void;
  onUndoTheme: () => void;
  onClose: () => void;
}

const FLOOR_TINTS: Array<{ label: string; hex: string | null; swatch: string }> = [
  { label: "기본 원목", hex: null, swatch: "#d9b38c" },
  { label: "세이지 그린", hex: "#d5ebd8", swatch: "#b8dec0" },
  { label: "크림 로즈", hex: "#ffe0cc", swatch: "#f5c8ae" },
  { label: "달빛 스톤", hex: "#d2def2", swatch: "#b6cae8" },
];

export function HomeLivingModal({
  tab,
  state,
  inventory,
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
                ? `읽을 책을 고르면 캐릭터가 책장 앞에서 독서합니다 (누적 지식 ${state.knowledgeXp} · 테스트 전용)`
                : tab === "home-kitchen"
                  ? "가진 재료로 조리하면 완성된 요리가 마이홈 식탁에 올라갑니다!"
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
          {tab === "home-study" && (
            <div className="space-y-2.5">
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
                📖 <strong>테스트 전용 성장 축</strong>: 독서 완료 시 지식 XP +10 (0 COIN, 서버 저장 미호출) 및 도감 힌트가 열립니다.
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
                        onClick={() => {
                          onStartRead(book.key, book.title);
                          onClose();
                        }}
                        className="shrink-0 rounded-xl bg-[#529b79] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#418464]"
                      >
                        읽기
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
                  🍽️ 현재 마이홈 식탁 위: <strong>{state.platedDish.emoji} {state.platedDish.label}</strong>
                </div>
              )}

              {HOME_DISHES.map((dish) => {
                const have = getQty(dish.ingredientAsset);
                const canCook = have >= dish.ingredientQty;
                return (
                  <div
                    key={dish.key}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#e5d2b5] bg-white p-3.5"
                  >
                    <div>
                      <div className="text-sm font-bold">
                        {dish.emoji} {dish.title}
                      </div>
                      <div className="mt-0.5 text-xs text-[#6d5038]">
                        재료: {formatAssetLabel(dish.ingredientAsset)} {dish.ingredientQty}개 필요{" "}
                        <span
                          className={
                            canCook
                              ? "font-bold text-emerald-700"
                              : "font-bold text-rose-600"
                          }
                        >
                          (보유 {have}개)
                        </span>
                      </div>
                    </div>

                    {canCook ? (
                      <button
                        type="button"
                        onClick={() => {
                          onStartCook(dish);
                          onClose();
                        }}
                        className="rounded-xl bg-[#e35d49] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#c94735]"
                      >
                        🍳 조리 후 식탁에 올리기
                      </button>
                    ) : dish.key === "mushroom_soup" ? (
                      <button
                        type="button"
                        onClick={() => {
                          onGoGatherMushroom();
                          onClose();
                        }}
                        className="rounded-xl border border-lime-400 bg-lime-50 px-3 py-1.5 text-xs font-bold text-lime-950 hover:bg-lime-100"
                      >
                        🍄 솔숲에서 버섯 따오기
                      </button>
                    ) : (
                      <span className="rounded-xl bg-[#f3ead8] px-3 py-1.5 text-[11px] font-semibold text-[#8a6a4d]">
                        재료 부족
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {tab === "home-theme" && (
            <div className="space-y-4">
              {/* 3 Theme Presets */}
              <section>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-[#5c4028]">
                    🏠 원클릭 공간 테마 (3종)
                  </h3>
                  {state.prevSnapshot && (
                    <button
                      type="button"
                      onClick={onUndoTheme}
                      className="rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100"
                    >
                      ↩️ 이전으로 되돌리기
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {Object.values(HOME_THEME_PRESETS).map((preset) => {
                    const active = state.themePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onApplyThemePreset(preset.id)}
                        className={`flex items-center justify-between rounded-2xl border-2 p-3 text-left transition ${
                          active
                            ? "border-[#529b79] bg-emerald-50"
                            : "border-[#e5d2b5] bg-white hover:bg-[#fcf4e6]"
                        }`}
                      >
                        <div>
                          <div className="text-xs font-bold">
                            {preset.emoji} {preset.name}
                          </div>
                          <div className="text-[11px] text-[#6d5038]">
                            {preset.subtitle}
                          </div>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            active
                              ? "bg-[#529b79] text-white"
                              : "bg-[#f5e7cf] text-[#5c4028]"
                          }`}
                        >
                          {active ? "적용 중" : "적용"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Floor/Wall Tint */}
              <section>
                <h3 className="mb-2 text-xs font-bold text-[#5c4028]">
                  🪵 바닥 · 벽지 톤 세부 조정
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {FLOOR_TINTS.map((t) => {
                    const active = state.floorTintHex === t.hex;
                    return (
                      <button
                        key={t.label}
                        type="button"
                        onClick={() => onSetFloorTint(t.hex)}
                        className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                          active
                            ? "border-[#529b79] bg-emerald-50 text-emerald-950"
                            : "border-[#e5d2b5] bg-white text-[#4a3220] hover:bg-[#fcf4e6]"
                        }`}
                      >
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-black/15"
                          style={{ backgroundColor: t.swatch }}
                        />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Indoor Lighting */}
              <section>
                <h3 className="mb-2 text-xs font-bold text-[#5c4028]">
                  💡 실내 조명 분위기
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(HOME_LIGHTING_META) as HomeLightingId[]).map(
                    (id) => {
                      const meta = HOME_LIGHTING_META[id];
                      const active = state.lightingId === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onSetLighting(id)}
                          className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold transition ${
                            active
                              ? "border-[#529b79] bg-emerald-600 text-white"
                              : "border-[#e5d2b5] bg-white text-[#4a3220] hover:bg-[#fcf4e6]"
                          }`}
                        >
                          {meta.emoji} {meta.label}
                        </button>
                      );
                    }
                  )}
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
