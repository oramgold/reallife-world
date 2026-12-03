"use client";

import { useEffect, useState } from "react";
import {
  ApiClientError,
  createIdempotencyKey,
  formatAssetLabel,
  HAEDEUN_KITCHEN_SPACE_ID,
  HAEDEUN_SHOP_SPACE_ID,
  InMemoryMockApiAdapter,
  NEIGHBOR_CHARACTER_ID,
  type ActionRun,
  type Gathering,
  type Quantity,
  type ReallifeApiClient,
  type Space,
} from "@/lib/api";

interface KitchenDiningModalProps {
  api: ReallifeApiClient;
  inventory: Quantity[];
  gatherings: Gathering[];
  onGatheringUpserted: (g: Gathering) => void;
  onStateChanged: () => Promise<void>;
  onClose: () => void;
}

export function KitchenDiningModal({
  api,
  inventory,
  gatherings,
  onGatheringUpserted,
  onStateChanged,
  onClose,
}: KitchenDiningModalProps) {
  const [space, setSpace] = useState<Space | null>(null);
  const [shopSpace, setShopSpace] = useState<Space | null>(null);
  const [tileX, setTileX] = useState("8");
  const [tileY, setTileY] = useState("9");
  const [gatheringTitle, setGatheringTitle] = useState("해든 마을 저녁 함께 식사");
  const [capacity, setCapacity] = useState("4");
  const [selectedGatheringId, setSelectedGatheringId] = useState<string>(
    gatherings[0]?.id ??
      (api instanceof InMemoryMockApiAdapter ? api.seedNeighborGatheringId : "")
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const tableQty =
    inventory.find((i) => i.asset === "ITEM_TABLE")?.quantity ?? 0;
  const burgerQty =
    inventory.find((i) => i.asset === "ITEM_MEAL_BURGER")?.quantity ?? 0;

  async function refreshSpace() {
    try {
      const [kitchenRes, shopRes] = await Promise.all([
        api.getSpace(HAEDEUN_KITCHEN_SPACE_ID),
        api.getSpace(HAEDEUN_SHOP_SPACE_ID),
      ]);
      setSpace(kitchenRes);
      setShopSpace(shopRes);
    } catch (err) {
      setErrorMsg(formatError(err));
    }
  }

  useEffect(() => {
    void refreshSpace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function formatError(err: unknown): string {
    if (err instanceof ApiClientError) {
      return `[${err.status} ${err.code}] ${err.message}`;
    }
    return err instanceof Error ? err.message : "요청 처리 중 오류가 발생했습니다.";
  }

  async function handlePlaceTable(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setFeedbackMsg(null);
    setBusy("place");
    try {
      const x = Number.parseInt(tileX, 10);
      const y = Number.parseInt(tileY, 10);
      const placed = await api.placeItem(
        HAEDEUN_SHOP_SPACE_ID,
        {
          asset: "ITEM_TABLE",
          tile: { x: Number.isNaN(x) ? 8 : x, y: Number.isNaN(y) ? 9 : y, rotation: 0 },
        },
        { idempotencyKey: createIdempotencyKey() }
      );
      setFeedbackMsg(
        `원목 식탁이 집·빈 점포 타일 (${placed.tile.x}, ${placed.tile.y})에 배치되었습니다!`
      );
      await Promise.all([refreshSpace(), onStateChanged()]);
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleCreateGathering(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setFeedbackMsg(null);
    setBusy("create-gathering");
    try {
      const created = await api.createGathering(
        {
          space_id: HAEDEUN_KITCHEN_SPACE_ID,
          title: gatheringTitle.trim() || "해든 마을 함께 식사",
          starts_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          capacity: Number.parseInt(capacity, 10) || 4,
          invitee_character_ids: [NEIGHBOR_CHARACTER_ID],
        },
        { idempotencyKey: createIdempotencyKey() }
      );
      onGatheringUpserted(created);
      setSelectedGatheringId(created.id);
      setFeedbackMsg(`식사 모임 "${created.title}"이 생성되었습니다!`);
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleJoinGathering(gatheringId: string) {
    setErrorMsg(null);
    setFeedbackMsg(null);
    setBusy(`join-${gatheringId}`);
    try {
      const joined = await api.joinGathering(gatheringId, {
        idempotencyKey: createIdempotencyKey(),
      });
      onGatheringUpserted(joined);
      setSelectedGatheringId(joined.id);
      setFeedbackMsg(`"${joined.title}" 모임에 참여했습니다!`);
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleEatMeal() {
    setErrorMsg(null);
    setFeedbackMsg(null);
    setBusy("eat");
    try {
      const tablePlacement = space?.placements.find(
        (p) => p.facility_kind === "table"
      );
      const run: ActionRun = await api.runAction(
        {
          action_key: "meal.eat",
          space_id: HAEDEUN_KITCHEN_SPACE_ID,
          placement_id: tablePlacement?.id ?? null,
          gathering_id: selectedGatheringId || null,
          inputs: [{ asset: "ITEM_MEAL_BURGER", quantity: 1 }],
        },
        { idempotencyKey: createIdempotencyKey() }
      );
      const effect = run.effects_created?.[0];
      const xp = run.xp?.[0];
      setFeedbackMsg(
        `함께 식사 완료! ${
          effect
            ? `식사 버프 XP ×${effect.multiplier} (${effect.remaining_uses}회) 획득`
            : ""
        }${xp ? ` · ${xp.skill} XP +${xp.amount}` : ""}`
      );
      await onStateChanged();
    } catch (err) {
      setErrorMsg(formatError(err));
    } finally {
      setBusy(null);
    }
  }

  const seedGatheringId =
    api instanceof InMemoryMockApiAdapter ? api.seedNeighborGatheringId : null;
  const hasSeedInList =
    seedGatheringId !== null &&
    gatherings.some((g) => g.id === seedGatheringId);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c1d12]/45 p-3 backdrop-blur-[1px]">
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-4 py-3">
          <div>
            <h2 className="text-base font-bold">공동 부엌 · 마을 공동 식탁</h2>
            <p className="text-[11px] text-[#7a5d43]">
              /v1/spaces · /v1/gatherings · /v1/actions (meal.eat)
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
          {feedbackMsg && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              {feedbackMsg}
            </div>
          )}

          {/* 1. Place Table Section */}
          <form
            onSubmit={handlePlaceTable}
            className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold">1. 식탁 배치 — 집·빈 점포 (/placements)</h3>
              <span className="text-[11px] text-[#7a5d43]">
                보유 식탁: <strong className="font-mono">{tableQty}개</strong> · 배치됨:{" "}
                <strong className="font-mono">
                  {shopSpace?.placements.filter((p) => p.facility_kind === "table").length ?? 0}개
                </strong>
              </span>
            </div>
            <div className="mt-2 flex items-end gap-2">
              <div className="w-20">
                <label className="block text-[10px] font-semibold text-[#7a5d43]">
                  타일 X
                </label>
                <input
                  type="number"
                  value={tileX}
                  onChange={(e) => setTileX(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-[#d9c3a3] bg-white px-2 py-1 font-mono text-xs"
                />
              </div>
              <div className="w-20">
                <label className="block text-[10px] font-semibold text-[#7a5d43]">
                  타일 Y
                </label>
                <input
                  type="number"
                  value={tileY}
                  onChange={(e) => setTileY(e.target.value)}
                  className="mt-0.5 w-full rounded-lg border border-[#d9c3a3] bg-white px-2 py-1 font-mono text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={busy === "place"}
                className="flex-1 rounded-lg bg-[#7f5539] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#68432b] disabled:opacity-50"
              >
                {busy === "place" ? "배치 중..." : "원목 식탁 배치"}
              </button>
            </div>
          </form>

          {/* 2. Gathering Create & Join */}
          <div className="rounded-xl border border-[#e5d2b5] bg-white p-3">
            <h3 className="text-xs font-bold">2. 식사 모임 생성 & 참여 (/gatherings)</h3>
            <form onSubmit={handleCreateGathering} className="mt-2 flex gap-2">
              <input
                type="text"
                maxLength={60}
                value={gatheringTitle}
                onChange={(e) => setGatheringTitle(e.target.value)}
                placeholder="모임 제목"
                className="flex-1 rounded-lg border border-[#d9c3a3] px-2.5 py-1.5 text-xs"
              />
              <input
                type="number"
                min={2}
                max={12}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                className="w-16 rounded-lg border border-[#d9c3a3] px-2 py-1.5 font-mono text-xs"
                aria-label="정원"
              />
              <button
                type="submit"
                disabled={busy === "create-gathering"}
                className="rounded-lg bg-[#529b79] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#418464] disabled:opacity-50"
              >
                모임 생성
              </button>
            </form>

            <div className="mt-2.5 space-y-1.5">
              {seedGatheringId && !hasSeedInList && (
                <div className="flex items-center justify-between rounded-lg border border-[#ead9be] bg-[#fcf4e6] px-2.5 py-1.5 text-xs">
                  <span>이웃 초대 모임: 해든 마을 저녁 함께 식사</span>
                  <button
                    type="button"
                    disabled={busy === `join-${seedGatheringId}`}
                    onClick={() => void handleJoinGathering(seedGatheringId)}
                    className="rounded-md bg-[#3b82f6] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#2563eb]"
                  >
                    참여하기
                  </button>
                </div>
              )}

              {gatherings.map((g) => {
                const joinedCount = g.participants.filter(
                  (p) => p.state === "joined"
                ).length;
                const iJoined = g.participants.some(
                  (p) =>
                    p.character_id === api.currentCharacterId &&
                    p.state === "joined"
                );
                const selected = selectedGatheringId === g.id;

                return (
                  <div
                    key={g.id}
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs ${
                      selected
                        ? "border-[#529b79] bg-emerald-50/70"
                        : "border-[#ead9be] bg-[#fcf4e6]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedGatheringId(g.id)}
                      className="text-left"
                    >
                      <div className="font-semibold">{g.title}</div>
                      <div className="text-[10px] text-[#7a5d43]">
                        참여 {joinedCount}/{g.capacity}명{" "}
                        {selected ? "· 선택됨" : ""}
                      </div>
                    </button>
                    {!iJoined ? (
                      <button
                        type="button"
                        disabled={busy === `join-${g.id}`}
                        onClick={() => void handleJoinGathering(g.id)}
                        className="rounded-md bg-[#3b82f6] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#2563eb]"
                      >
                        참여
                      </button>
                    ) : (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        참여 중
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3. Shared Meal (meal.eat) */}
          <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold">3. 함께 식사 실행 (meal.eat)</h3>
              <span className="text-[11px] text-[#7a5d43]">
                보유 {formatAssetLabel("ITEM_MEAL_BURGER")}:{" "}
                <strong className="font-mono">{burgerQty}개</strong>
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[#6d5038]">
              수제버거 식사 1개를 소비해 다음 제작 행동에 적용되는{" "}
              <strong>XP 버프 (×2 · 3회)</strong>를 획득합니다.
            </p>
            <button
              type="button"
              disabled={busy === "eat"}
              onClick={() => void handleEatMeal()}
              className="mt-2.5 w-full rounded-xl bg-[#e35d49] py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#cf4c39] disabled:opacity-50"
            >
              {busy === "eat" ? "식사 중..." : "함께 식사 실행 (meal.eat)"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
