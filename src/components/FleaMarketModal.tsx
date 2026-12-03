"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ApiClientError,
  createIdempotencyKey,
  formatAssetLabel,
  MARKET_STALL_SPACE_ID,
  type MarketListing,
  type Quantity,
  type ReallifeApiClient,
} from "@/lib/api";

interface FleaMarketModalProps {
  api: ReallifeApiClient;
  inventory: Quantity[];
  onStateChanged: () => Promise<void>;
  onClose: () => void;
}

type TabKind = "browse" | "sell";

export function FleaMarketModal({
  api,
  inventory,
  onStateChanged,
  onClose,
}: FleaMarketModalProps) {
  const [tab, setTab] = useState<TabKind>("browse");
  const [listings, setListings] = useState<MarketListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const sellableItems = inventory.filter((i) => i.quantity > 0);
  const [selectedAsset, setSelectedAsset] = useState<string>(
    sellableItems[0]?.asset ?? "ITEM_TABLE"
  );
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState(120);
  const [note, setNote] = useState("");

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadListings = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.listListings("active");
      setListings(res.items);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "플리마켓 매물을 불러오지 못했습니다."
      );
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadListings();
  }, [loadListings]);

  useEffect(() => {
    if (
      sellableItems.length > 0 &&
      !sellableItems.some((i) => i.asset === selectedAsset)
    ) {
      setSelectedAsset(sellableItems[0].asset);
    }
  }, [sellableItems, selectedAsset]);

  async function handleBuy(listing: MarketListing) {
    setBusyId(listing.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await api.buyListing(listing.id, {
        idempotencyKey: createIdempotencyKey(),
      });
      setFeedback(
        `${formatAssetLabel(res.settlement.item_received.asset)} ×${
          res.settlement.item_received.quantity
        } 구매 완료! (판매자 정산 ${res.settlement.seller_payout.quantity}C · 수수료 ${
          res.settlement.fee.quantity
        }C)`
      );
      await Promise.all([onStateChanged(), loadListings()]);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "구매 처리 중 오류가 발생했습니다."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(listingId: string) {
    setBusyId(listingId);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await api.cancelListing(listingId, {
        idempotencyKey: createIdempotencyKey(),
      });
      setFeedback("진열을 취소하고 아이템을 인벤토리로 회수했습니다.");
      await Promise.all([onStateChanged(), loadListings()]);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "진열 취소 중 오류가 발생했습니다."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateListing(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const created = await api.createListing(
        {
          space_id: MARKET_STALL_SPACE_ID,
          item: { asset: selectedAsset, quantity: Math.max(1, qty) },
          price: { asset: "COIN", quantity: Math.max(1, price) },
          note: note.trim() || undefined,
        },
        { idempotencyKey: createIdempotencyKey() }
      );
      setNote("");
      setFeedback(
        `${formatAssetLabel(created.item.asset)} ×${created.item.quantity}을(를) ${
          created.price.quantity
        } COIN에 진열했습니다!`
      );
      await Promise.all([onStateChanged(), loadListings()]);
      setTab("browse");
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "매물 등록 중 오류가 발생했습니다."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const maxOwned =
    sellableItems.find((i) => i.asset === selectedAsset)?.quantity ?? 1;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c1d12]/45 p-3 backdrop-blur-[1px]">
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-4 py-3">
          <div>
            <h2 className="text-base font-bold">🏪 해든 광장 플리마켓</h2>
            <p className="text-[11px] text-[#7a5d43]">
              /v1/listings · 유저 간 제작 가구·요리·재료 자유 거래 (수수료 10%)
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
          <button
            type="button"
            onClick={() => setTab("browse")}
            className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
              tab === "browse"
                ? "bg-[#529b79] text-white shadow-2xs"
                : "text-[#5c4028] hover:bg-[#efe0c6]"
            }`}
          >
            플리마켓 둘러보기 ({listings.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("sell")}
            className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
              tab === "sell"
                ? "bg-[#529b79] text-white shadow-2xs"
                : "text-[#5c4028] hover:bg-[#efe0c6]"
            }`}
          >
            내 물건 진열하기
          </button>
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

          {tab === "browse" ? (
            loading ? (
              <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-4 text-center text-[#7a5d43]">
                플리마켓 매물을 불러오는 중...
              </div>
            ) : listings.length === 0 ? (
              <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-4 text-center text-[#7a5d43]">
                현재 진열된 매물이 없습니다. 첫 물건을 올려보세요!
              </div>
            ) : (
              <div className="space-y-2">
                {listings.map((l) => {
                  const isMine = l.seller_character_id === api.currentCharacterId;
                  return (
                    <div
                      key={l.id}
                      className="rounded-xl border border-[#e5d2b5] bg-white p-3 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-[#3f2818]">
                            {formatAssetLabel(l.item.asset)} ×{l.item.quantity}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#7a5d43]">
                            판매자: <strong>{l.seller_name}</strong>
                            {isMine && " (내 매물)"}
                          </div>
                          {l.note && (
                            <p className="mt-1 text-[11px] text-[#5c4028]">
                              “{l.note}”
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 rounded-full bg-[#f5e7cf] px-2.5 py-0.5 font-mono text-xs font-bold text-[#5c4028]">
                          {l.price.quantity.toLocaleString()} COIN
                        </span>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between">
                        <span className="text-[10px] text-[#7a5d43]">
                          거래 수수료 {(l.fee_bps / 100).toFixed(0)}% · 에스크로 안전 거래
                        </span>
                        {isMine ? (
                          <button
                            type="button"
                            disabled={busyId === l.id}
                            onClick={() => void handleCancel(l.id)}
                            className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1 font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                          >
                            {busyId === l.id ? "취소 중..." : "진열 취소"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === l.id}
                            onClick={() => void handleBuy(l)}
                            className="rounded-xl bg-[#529b79] px-3.5 py-1.5 font-bold text-white shadow-2xs hover:bg-[#418464] disabled:opacity-50"
                          >
                            {busyId === l.id ? "구매 중..." : "구매하기"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <form
              onSubmit={(e) => void handleCreateListing(e)}
              className="space-y-3 rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-3.5"
            >
              <div className="font-bold text-[#3f2818]">
                내 인벤토리 물건 진열하기
              </div>

              {sellableItems.length === 0 ? (
                <p className="text-[#7a5d43]">
                  진열할 수 있는 아이템이 없습니다. 목공·요리·채집으로 아이템을 모아보세요!
                </p>
              ) : (
                <>
                  <label className="block">
                    <span className="text-[11px] font-semibold text-[#5c4028]">
                      판매할 아이템
                    </span>
                    <select
                      value={selectedAsset}
                      onChange={(e) => {
                        setSelectedAsset(e.target.value);
                        setQty(1);
                      }}
                      className="mt-1 w-full rounded-lg border border-[#d9c3a3] bg-white px-2.5 py-1.5 text-xs"
                    >
                      {sellableItems.map((i) => (
                        <option key={i.asset} value={i.asset}>
                          {formatAssetLabel(i.asset)} (보유 {i.quantity}개)
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="text-[11px] font-semibold text-[#5c4028]">
                        수량 (최대 {maxOwned})
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={maxOwned}
                        value={qty}
                        onChange={(e) => setQty(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-[#d9c3a3] bg-white px-2.5 py-1.5 font-mono text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-semibold text-[#5c4028]">
                        판매 가격 (COIN)
                      </span>
                      <input
                        type="number"
                        min={10}
                        max={50000}
                        step={5}
                        value={price}
                        onChange={(e) => setPrice(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-[#d9c3a3] bg-white px-2.5 py-1.5 font-mono text-xs"
                      />
                    </label>
                  </div>

                  <label className="block">
                    <span className="text-[11px] font-semibold text-[#5c4028]">
                      한 줄 소개 (선택)
                    </span>
                    <input
                      type="text"
                      maxLength={80}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="예: 직접 만든 원목 식탁 저렴하게 내놓습니다!"
                      className="mt-1 w-full rounded-lg border border-[#d9c3a3] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-xl bg-[#7f5539] py-2 text-xs font-bold text-white shadow-2xs transition hover:bg-[#68432b] disabled:opacity-50"
                  >
                    {submitting ? "진열 중..." : "🏪 플리마켓에 진열하기"}
                  </button>
                </>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
