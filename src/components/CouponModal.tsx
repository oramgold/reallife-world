"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ApiClientError,
  createIdempotencyKey,
  type CouponOffer,
  type ReallifeApiClient,
  type Redemption,
  type Wallet,
} from "@/lib/api";

interface CouponModalProps {
  api: ReallifeApiClient;
  wallet: Wallet | null;
  onStateChanged: () => Promise<void>;
  onClose: () => void;
}

export function CouponModal({
  api,
  wallet,
  onStateChanged,
  onClose,
}: CouponModalProps) {
  const preview = process.env.NEXT_PUBLIC_LOCAL_O2O_PREVIEW === "1";
  const [offers, setOffers] = useState<CouponOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyOfferId, setBusyOfferId] = useState<string | null>(null);
  const [issuedList, setIssuedList] = useState<Redemption[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const coin = wallet?.balances.find((b) => b.asset === "COIN");
  const redeemableCoins = coin?.redeemable ?? 0;
  const totalCoins = coin?.total ?? 0;

  const loadOffers = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.listCouponOffers();
      setOffers(res.items);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "쿠폰 오퍼 목록을 불러오지 못했습니다."
      );
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    if (!preview) void loadOffers();
  }, [loadOffers, preview]);

  async function handleRedeem(offer: CouponOffer) {
    setErrorMsg(null);
    setBusyOfferId(offer.id);
    try {
      const redemption = await api.createRedemption(
        {
          offer_id: offer.id,
          price_version: offer.price_version,
        },
        { idempotencyKey: createIdempotencyKey() }
      );
      setIssuedList((prev) => [redemption, ...prev]);
      await Promise.all([onStateChanged(), loadOffers()]);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "쿠폰 교환 중 오류가 발생했습니다."
      );
    } finally {
      setBusyOfferId(null);
    }
  }

  async function handleCopyCode(redemption: Redemption) {
    if (!redemption.code) return;
    try {
      await navigator.clipboard.writeText(redemption.code);
      setCopiedId(redemption.id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === redemption.id ? null : cur));
      }, 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c1d12]/45 p-3 backdrop-blur-[1px]">
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-4 py-3">
          <div>
            <h2 className="text-base font-bold">현실 쿠폰 교환소</h2>
            <p className="text-[11px] text-[#7a5d43]">
              GET /v1/coupon-offers · POST /v1/redemptions (교환 가능 코인 사용)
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

        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          {/* Redeemable Wallet Summary */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5">
              <div className="text-[10px] font-semibold text-emerald-800">
                쿠폰 교환 가능 코인
              </div>
              <div className="font-mono text-base font-bold text-emerald-700">
                {redeemableCoins.toLocaleString()} COIN
              </div>
            </div>
            <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-2.5">
              <div className="text-[10px] text-[#7a5d43]">총 보유 코인</div>
              <div className="font-mono text-base font-bold text-[#3f2818]">
                {totalCoins.toLocaleString()} COIN
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-medium text-rose-800">
              {errorMsg}
            </div>
          )}

          {/* Newly Issued Coupon Codes */}
          {issuedList.length > 0 && (
            <div className="space-y-2 rounded-xl border border-emerald-300 bg-emerald-50/90 p-3">
              <div className="text-xs font-bold text-emerald-900">
                발급 완료된 쿠폰 ({issuedList.length})
              </div>
              {issuedList.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-2"
                >
                  <div>
                    <div className="text-[10px] text-emerald-700">
                      상태: <strong>{r.status}</strong>
                    </div>
                    <div className="font-mono text-sm font-bold tracking-wide text-[#3f2818]">
                      {r.code ?? "(코드 발급 대기중)"}
                    </div>
                  </div>
                  {r.code && (
                    <button
                      type="button"
                      onClick={() => void handleCopyCode(r)}
                      className="rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                    >
                      {copiedId === r.id ? "복사됨!" : "코드 복사"}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Offers List */}
          {preview ? (
            <p>현실 미션 체험판에서는 스탬프와 게임 보상만 적립합니다. 현실 쿠폰 발급은 제공하지 않습니다.</p>
          ) : loading ? (
            <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-4 text-center text-[#7a5d43]">
              교환 가능한 쿠폰 목록을 불러오는 중...
            </div>
          ) : offers.length === 0 ? (
            <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-4 text-center text-[#7a5d43]">
              현재 교환 가능한 쿠폰 오퍼가 없습니다.
            </div>
          ) : (
            <div className="space-y-2">
              {offers.map((offer) => {
                const canAfford = redeemableCoins >= offer.price.quantity;
                const soldOut = offer.available_now <= 0;
                const isBusy = busyOfferId === offer.id;

                return (
                  <div
                    key={offer.id}
                    className="rounded-xl border border-[#e5d2b5] bg-white p-3 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-[#3f2818]">
                          {offer.title}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#7a5d43]">
                          {offer.face_value_krw !== undefined && (
                            <span>
                              액면가 {offer.face_value_krw.toLocaleString()}원
                            </span>
                          )}
                          <span>· 남은 수량 {offer.available_now}개</span>
                          <span className="font-mono text-[10px]">
                            v{offer.price_version}
                          </span>
                        </div>
                      </div>
                      <span className="rounded-full bg-[#f5e7cf] px-2.5 py-0.5 font-mono text-xs font-bold text-[#5c4028]">
                        {offer.price.quantity.toLocaleString()} COIN
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#7a5d43]">
                        {soldOut
                          ? "현재 재고가 소진되었습니다."
                          : !canAfford
                            ? `교환 가능 코인이 ${(offer.price.quantity - redeemableCoins).toLocaleString()} COIN 부족합니다.`
                            : "즉시 쿠폰 코드를 발급받을 수 있습니다."}
                      </span>
                      <button
                        type="button"
                        disabled={isBusy || soldOut || !canAfford}
                        onClick={() => void handleRedeem(offer)}
                        className="rounded-xl bg-[#529b79] px-3.5 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-[#418464] disabled:opacity-50"
                      >
                        {isBusy ? "교환 중..." : "쿠폰 교환"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
