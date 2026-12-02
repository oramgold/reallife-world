"use client";

import { useState } from "react";
import {
  ApiClientError,
  createIdempotencyKey,
  formatAssetLabel,
  type Claim,
  type ReallifeApiClient,
} from "@/lib/api";

interface ReceiptSimulatorPanelProps {
  api: ReallifeApiClient;
  onStateChanged: () => Promise<void>;
  onClose: () => void;
}

export function ReceiptSimulatorPanel({
  api,
  onStateChanged,
  onClose,
}: ReceiptSimulatorPanelProps) {
  const [merchantId, setMerchantId] = useState("burger-alley-flagship");
  const [transactionId, setTransactionId] = useState(
    () => `TX-${Date.now().toString().slice(-6)}`
  );
  const [busy, setBusy] = useState(false);
  const [lastClaim, setLastClaim] = useState<Claim | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSimulate(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      // Strictly calls official OpenAPI path POST /v1/internal/simulated-claims
      const claim = await api.createSimulatedClaim(
        {
          user_id: api.currentUserId,
          merchant_id: merchantId.trim() || "burger-alley-flagship",
          transaction_id: transactionId.trim(),
          purchased_at: new Date().toISOString(),
        },
        { idempotencyKey: createIdempotencyKey() }
      );
      setLastClaim(claim);
      await onStateChanged();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "시뮬레이션 요청 중 오류가 발생했습니다."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c1d12]/45 p-3 backdrop-blur-[1px]">
      <div className="flex w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-xl">
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#4a3220] px-4 py-3 text-[#fff7e8]">
          <div>
            <h2 className="text-sm font-bold">개발용 수동 영수증 시뮬레이터</h2>
            <p className="text-[11px] text-[#e7d4ba]">
              POST /v1/internal/simulated-claims · 현실 식사 보상 테스트
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-xs font-semibold text-[#f3e2c8] hover:bg-[#5e412c]"
          >
            닫기
          </button>
        </div>

        <form onSubmit={handleSimulate} className="space-y-3 p-4">
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
            계약서(`docs/api-contract.yaml`) 기준 개발 전용 시뮬레이터입니다.
            지급되는 <strong>SIM_COIN</strong>은 쿠폰 교환 불가 자산이며, 동일{" "}
            <code>transaction_id</code> 재전송 시 <strong>409</strong> 중복 에러를
            검증할 수 있습니다.
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-[#7a5d43]">
              가맹점 ID (merchant_id)
            </label>
            <input
              type="text"
              value={merchantId}
              onChange={(e) => setMerchantId(e.target.value)}
              className="mt-0.5 w-full rounded-lg border border-[#d9c3a3] bg-white px-2.5 py-1.5 font-mono text-xs"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="block text-[11px] font-semibold text-[#7a5d43]">
                거래 번호 (transaction_id)
              </label>
              <button
                type="button"
                onClick={() =>
                  setTransactionId(`TX-${Date.now().toString().slice(-6)}`)
                }
                className="text-[11px] font-semibold text-[#7a5d43] underline"
              >
                새 번호 생성
              </button>
            </div>
            <input
              type="text"
              value={transactionId}
              onChange={(e) => setTransactionId(e.target.value)}
              className="mt-0.5 w-full rounded-lg border border-[#d9c3a3] bg-white px-2.5 py-1.5 font-mono text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#4a3220] py-2 text-xs font-bold text-[#fff7e8] transition hover:bg-[#5e412c] disabled:opacity-50"
          >
            {busy ? "영수증 보상 처리 중..." : "버거 식사 영수증 보상 시뮬레이션"}
          </button>

          {lastClaim && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900">
              <div className="font-bold">
                보상 지급 완료 ({lastClaim.status} · {lastClaim.action})
              </div>
              <ul className="mt-1 space-y-0.5">
                {lastClaim.awarded?.map((a) => (
                  <li key={a.asset} className="font-mono">
                    + {formatAssetLabel(a.asset)} ×{a.quantity}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
