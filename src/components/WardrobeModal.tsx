"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ApiClientError,
  createIdempotencyKey,
  type ReallifeApiClient,
  type WardrobeState,
} from "@/lib/api";

interface WardrobeModalProps {
  api: ReallifeApiClient;
  onWardrobeChanged: (state: WardrobeState, notice?: string) => Promise<void>;
  onClose: () => void;
}

export function WardrobeModal({
  api,
  onWardrobeChanged,
  onClose,
}: WardrobeModalProps) {
  const [wardrobe, setWardrobe] = useState<WardrobeState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadWardrobe = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const state = await api.getWardrobe();
      setWardrobe(state);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "옷장 정보를 불러오는 중 오류가 발생했습니다."
      );
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadWardrobe();
  }, [loadWardrobe]);

  const handlePurchase = async (itemKey: string, itemName: string) => {
    setBusyKey(itemKey);
    setErrorMsg(null);
    try {
      const next = await api.purchaseWardrobeItem(
        { item_key: itemKey },
        { idempotencyKey: createIdempotencyKey() }
      );
      setWardrobe(next);
      await onWardrobeChanged(next, `👗 [${itemName}] 구매 및 착용 완료!`);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "구매 중 오류가 발생했습니다."
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleEquip = async (
    payload: {
      outfit_key?: string;
      hat_key?: string | null;
      title_badge?: string | null;
    },
    label: string
  ) => {
    setBusyKey(label);
    setErrorMsg(null);
    try {
      const next = await api.equipWardrobe(payload, {
        idempotencyKey: createIdempotencyKey(),
      });
      setWardrobe(next);
      await onWardrobeChanged(next, `✨ ${label}`);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "착용 중 오류가 발생했습니다."
      );
    } finally {
      setBusyKey(null);
    }
  };

  const outfits = wardrobe?.items.filter((i) => i.slot === "outfit") ?? [];
  const hats = wardrobe?.items.filter((i) => i.slot === "hat") ?? [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border-2 border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold">👗 캐릭터 옷장 & 칭호 꾸미기</h2>
            <p className="text-xs text-[#7a5d43]">
              의상·모자·도감 칭호를 장착하면 해든 마을의 내 캐릭터에 바로 반영됩니다.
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

        <div className="flex-1 overflow-y-auto p-5">
          {errorMsg && (
            <div className="mb-3 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {errorMsg}
            </div>
          )}

          {loading || !wardrobe ? (
            <div className="py-12 text-center text-sm text-[#8a6a4d]">
              옷장을 여는 중...
            </div>
          ) : (
            <div className="space-y-5">
              {/* Outfits */}
              <section>
                <h3 className="mb-2 text-xs font-bold text-[#5c4028]">
                  👕 의상 컬러 (착용 시 캐릭터 의상 색감 변경)
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {outfits.map((item) => {
                    const equipped = wardrobe.equipped.outfit_key === item.key;
                    return (
                      <div
                        key={item.key}
                        className={`flex items-center justify-between rounded-2xl border p-3 ${
                          equipped
                            ? "border-[#529b79] bg-emerald-50"
                            : "border-[#e5d2b5] bg-white"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#ead9be] text-base"
                            style={{
                              backgroundColor: item.tint_hex ?? "#fffaf0",
                            }}
                          >
                            {item.badge_emoji ?? "👕"}
                          </span>
                          <div>
                            <div className="text-xs font-bold">{item.name}</div>
                            <div className="text-[10px] text-[#7a5d43]">
                              {item.unlocked
                                ? "보유 중"
                                : `${item.price_coins} COIN`}
                            </div>
                          </div>
                        </div>

                        {item.unlocked ? (
                          <button
                            type="button"
                            disabled={equipped || busyKey !== null}
                            onClick={() =>
                              void handleEquip(
                                { outfit_key: item.key },
                                `[${item.name}] 착용!`
                              )
                            }
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                              equipped
                                ? "bg-emerald-600 text-white"
                                : "bg-[#f5e7cf] text-[#3f2818] hover:bg-[#ebd7b4]"
                            }`}
                          >
                            {equipped ? "착용 중" : "착용"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void handlePurchase(item.key, item.name)
                            }
                            className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-600 disabled:opacity-50"
                          >
                            구매
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Hats */}
              <section>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-[#5c4028]">
                    👒 모자 액세서리
                  </h3>
                  {wardrobe.equipped.hat_key && (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        void handleEquip({ hat_key: null }, "모자 벗기 완료!")
                      }
                      className="text-[11px] font-semibold text-[#7a5d43] underline hover:text-[#3f2818]"
                    >
                      모자 벗기
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {hats.map((item) => {
                    const equipped = wardrobe.equipped.hat_key === item.key;
                    return (
                      <div
                        key={item.key}
                        className={`flex items-center justify-between rounded-2xl border p-3 ${
                          equipped
                            ? "border-[#529b79] bg-emerald-50"
                            : "border-[#e5d2b5] bg-white"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#f7ecda] text-lg">
                            {item.badge_emoji ?? "👒"}
                          </span>
                          <div>
                            <div className="text-xs font-bold">{item.name}</div>
                            <div className="text-[10px] text-[#7a5d43]">
                              {item.unlocked
                                ? "보유 중"
                                : `${item.price_coins} COIN`}
                            </div>
                          </div>
                        </div>

                        {item.unlocked ? (
                          <button
                            type="button"
                            disabled={equipped || busyKey !== null}
                            onClick={() =>
                              void handleEquip(
                                { hat_key: item.key },
                                `[${item.name}] 착용!`
                              )
                            }
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                              equipped
                                ? "bg-emerald-600 text-white"
                                : "bg-[#f5e7cf] text-[#3f2818] hover:bg-[#ebd7b4]"
                            }`}
                          >
                            {equipped ? "착용 중" : "착용"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void handlePurchase(item.key, item.name)
                            }
                            className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-600 disabled:opacity-50"
                          >
                            구매
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Codex Titles */}
              <section>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-[#5c4028]">
                    🏅 도감 칭호 배지 (머리 위에 표시)
                  </h3>
                  {wardrobe.equipped.title_badge && (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        void handleEquip(
                          { title_badge: null },
                          "칭호 숨기기 완료!"
                        )
                      }
                      className="text-[11px] font-semibold text-[#7a5d43] underline hover:text-[#3f2818]"
                    >
                      칭호 해제
                    </button>
                  )}
                </div>
                {wardrobe.available_titles.length === 0 ? (
                  <div className="rounded-2xl border border-[#ead9be] bg-[#faf4e8] px-3 py-2.5 text-xs text-[#8a6a4d]">
                    아직 해금한 칭호가 없습니다. 📖 마을 도감 마일스톤을 수령해 칭호를 얻어보세요!
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {wardrobe.available_titles.map((title) => {
                      const equipped = wardrobe.equipped.title_badge === title;
                      return (
                        <button
                          key={title}
                          type="button"
                          disabled={equipped || busyKey !== null}
                          onClick={() =>
                            void handleEquip(
                              { title_badge: title },
                              `🏅 [${title}] 칭호 장착!`
                            )
                          }
                          className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                            equipped
                              ? "border-amber-500 bg-amber-400 text-[#3f2818]"
                              : "border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100"
                          }`}
                        >
                          🏅 {title} {equipped ? "✓" : ""}
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
