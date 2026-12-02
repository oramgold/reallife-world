"use client";

import { useEffect, useState } from "react";
import {
  ApiClientError,
  createIdempotencyKey,
  formatAssetLabel,
  HAEDEUN_KITCHEN_SPACE_ID,
  HAEDEUN_TOWN_ID,
  type ActionRun,
  type Delivery,
  type Order,
  type ReallifeApiClient,
} from "@/lib/api";

interface OrderBoardModalProps {
  api: ReallifeApiClient;
  craftRuns: ActionRun[];
  usedRunIds: Set<string>;
  onMarkRunUsed: (runId: string) => void;
  onStateChanged: () => Promise<void>;
  onOpenWorkshop: () => void;
  onClose: () => void;
}

const STATUS_BADGE: Record<Order["status"], { label: string; cls: string }> = {
  opened: { label: "모집중", cls: "bg-emerald-100 text-emerald-800" },
  accepted: { label: "제작중", cls: "bg-amber-100 text-amber-800" },
  fulfilled: { label: "납품완료", cls: "bg-sky-100 text-sky-800" },
  cancelled: { label: "취소됨", cls: "bg-stone-200 text-stone-600" },
  expired: { label: "만료됨", cls: "bg-rose-100 text-rose-700" },
};

export function OrderBoardModal({
  api,
  craftRuns,
  usedRunIds,
  onMarkRunUsed,
  onStateChanged,
  onOpenWorkshop,
  onClose,
}: OrderBoardModalProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rewardQty, setRewardQty] = useState("200");
  const [note, setNote] = useState("공동 부엌에 둘 원목 식탁 제작 부탁합니다!");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const availableTableRuns = craftRuns.filter(
    (r) =>
      r.action_key === "craft.table" &&
      r.status === "completed" &&
      !usedRunIds.has(r.id)
  );

  async function refreshOrders() {
    setLoading(true);
    try {
      const page = await api.listOrders({ town_id: HAEDEUN_TOWN_ID });
      setOrders(page.items);
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function formatError(err: unknown): string {
    if (err instanceof ApiClientError) {
      return `[${err.status} ${err.code}] ${err.message}`;
    }
    return err instanceof Error ? err.message : "요청 처리 중 오류가 발생했습니다.";
  }

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyId("create");
    try {
      const parsedReward = Number.parseInt(rewardQty, 10);
      const created = await api.createOrder(
        {
          space_id: HAEDEUN_KITCHEN_SPACE_ID,
          action_key: "craft.table",
          target: { asset: "ITEM_TABLE", quantity: 1 },
          reward: { asset: "COIN", quantity: Number.isNaN(parsedReward) ? 0 : parsedReward },
          expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          note: note.trim() || undefined,
        },
        { idempotencyKey: createIdempotencyKey() }
      );
      setSuccessMsg(
        `의뢰가 등록되었습니다! ${created.reward.quantity} 코인이 에스크로에 예치되었습니다.`
      );
      await Promise.all([refreshOrders(), onStateChanged()]);
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleAccept(orderId: string) {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyId(orderId);
    try {
      await api.acceptOrder(orderId, { idempotencyKey: createIdempotencyKey() });
      setSuccessMsg(
        "의뢰를 수락했습니다! 해든 공방에서 원목 식탁을 제작한 뒤 납품해 주세요."
      );
      await Promise.all([refreshOrders(), onStateChanged()]);
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeliver(orderId: string) {
    setErrorMsg(null);
    setSuccessMsg(null);
    const run = availableTableRuns[0];
    if (!run) {
      setErrorMsg(
        "납품할 식탁 제작 기록(craft.table)이 없습니다. 먼저 해든 공방에서 식탁을 제작해 주세요."
      );
      return;
    }

    setBusyId(orderId);
    try {
      const delivery: Delivery = await api.deliverOrder(
        orderId,
        { action_run_id: run.id },
        { idempotencyKey: createIdempotencyKey() }
      );
      onMarkRunUsed(run.id);
      setSuccessMsg(
        `납품 및 정산 완료! 작업자 지급 +${delivery.settlement.worker_payout.quantity} 코인 (수수료 ${delivery.settlement.fee.quantity} 코인)`
      );
      await Promise.all([refreshOrders(), onStateChanged()]);
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(orderId: string) {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyId(orderId);
    try {
      await api.cancelOrder(orderId, { idempotencyKey: createIdempotencyKey() });
      setSuccessMsg("의뢰가 취소되어 에스크로 코인이 반환되었습니다.");
      await Promise.all([refreshOrders(), onStateChanged()]);
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c1d12]/45 p-3 backdrop-blur-[1px]">
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-4 py-3">
          <div>
            <h2 className="text-base font-bold">식탁 의뢰 게시판</h2>
            <p className="text-[11px] text-[#7a5d43]">
              /v1/orders · 의뢰 생성(에스크로 예치) · 수락 · 제작 납품 · 취소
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

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {errorMsg && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              {successMsg}
            </div>
          )}

          {/* Create Order Form */}
          <form
            onSubmit={handleCreateOrder}
            className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-3"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold">새 식탁 의뢰 등록 (에스크로 예치)</span>
              <span className="text-[11px] text-[#7a5d43]">수수료 20%</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div>
                <label className="block text-[10px] font-semibold text-[#7a5d43]">
                  보상 코인 (COIN)
                </label>
                <input
                  type="number"
                  min={1}
                  value={rewardQty}
                  onChange={(e) => setRewardQty(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-[#d9c3a3] bg-white px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-semibold text-[#7a5d43]">
                  요청 메모 (최대 140자)
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-[#d9c3a3] bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-[11px] text-[#7a5d43]">
                납품 가능 제작 기록:{" "}
                <strong className="font-mono text-[#3f2818]">
                  {availableTableRuns.length}건
                </strong>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenWorkshop}
                  className="rounded-lg border border-[#d9c3a3] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#5c4028] hover:bg-[#f7ecda]"
                >
                  공방 가기
                </button>
                <button
                  type="submit"
                  disabled={busyId === "create"}
                  className="rounded-lg bg-[#e35d49] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#cf4c39] disabled:opacity-50"
                >
                  {busyId === "create" ? "예치 중..." : "의뢰 등록"}
                </button>
              </div>
            </div>
          </form>

          {/* Orders List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#5c4028]">
                해든 마을 의뢰 목록 ({orders.length})
              </h3>
              <button
                type="button"
                onClick={() => void refreshOrders()}
                className="text-[11px] font-semibold text-[#7a5d43] underline hover:text-[#3f2818]"
              >
                새로고침
              </button>
            </div>

            {loading ? (
              <div className="py-6 text-center text-xs text-[#8a6a4d]">
                의뢰 목록을 불러오는 중...
              </div>
            ) : orders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#d9c3a3] py-6 text-center text-xs text-[#8a6a4d]">
                등록된 의뢰가 없습니다.
              </div>
            ) : (
              orders.map((order) => {
                const badge = STATUS_BADGE[order.status];
                const isMine =
                  order.requester_character_id === api.currentCharacterId;
                const isWorker =
                  order.worker_character_id === api.currentCharacterId;

                return (
                  <div
                    key={order.id}
                    className="rounded-xl border border-[#e5d2b5] bg-white p-3 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                          <span className="text-xs font-bold">
                            {formatAssetLabel(order.target.asset)} ×
                            {order.target.quantity}
                          </span>
                          {isMine && (
                            <span className="rounded bg-[#f5e7cf] px-1.5 py-0.5 text-[10px] font-semibold text-[#6d5038]">
                              내 의뢰
                            </span>
                          )}
                        </div>
                        {order.note && (
                          <p className="mt-1 text-xs text-[#5c4028]">
                            {order.note}
                          </p>
                        )}
                      </div>
                      <div className="text-right">
                        <div className="font-mono text-xs font-bold text-[#b85322]">
                          {order.reward.quantity} COIN
                        </div>
                        <div className="text-[10px] text-[#8a6a4d]">
                          수수료 {(order.fee_bps / 100).toFixed(0)}%
                        </div>
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5">
                      {order.status === "opened" && (
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void handleAccept(order.id)}
                          className="rounded-lg bg-[#529b79] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#418464] disabled:opacity-50"
                        >
                          의뢰 수락
                        </button>
                      )}
                      {order.status === "accepted" && isWorker && (
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void handleDeliver(order.id)}
                          className="rounded-lg bg-[#3b82f6] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#2563eb] disabled:opacity-50"
                        >
                          식탁 납품 정산
                        </button>
                      )}
                      {order.status === "opened" && isMine && (
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void handleCancel(order.id)}
                          className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                        >
                          의뢰 취소
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
