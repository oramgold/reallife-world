"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ApiClientError,
  createIdempotencyKey,
  formatAssetLabel,
  type NpcSummary,
  type Quantity,
  type ReallifeApiClient,
} from "@/lib/api";

interface NpcModalProps {
  api: ReallifeApiClient;
  inventory: Quantity[];
  initialNpcKey?: string | null;
  onAffinityCelebration: (message: string) => void;
  onStateChanged: () => Promise<void>;
  onClose: () => void;
}

const NPC_AVATAR_EMOJI: Record<string, string> = {
  "npc.doyun": "🪵",
  "npc.sora": "🥐",
  "npc.minjae": "🍔",
  "npc.haneul": "🐚",
};

export function NpcModal({
  api,
  inventory,
  initialNpcKey,
  onAffinityCelebration,
  onStateChanged,
  onClose,
}: NpcModalProps) {
  const [npcs, setNpcs] = useState<NpcSummary[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>(
    initialNpcKey ?? "npc.doyun"
  );
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [dialogue, setDialogue] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadNpcs = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const page = await api.listNpcs();
      setNpcs(page.items);
      if (initialNpcKey && page.items.some((n) => n.key === initialNpcKey)) {
        setSelectedKey(initialNpcKey);
      } else if (page.items.length > 0 && !page.items.some((n) => n.key === selectedKey)) {
        setSelectedKey(page.items[0].key);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "마을 주민 정보를 불러오는 중 오류가 발생했습니다."
      );
    } finally {
      setLoading(false);
    }
  }, [api, initialNpcKey, selectedKey]);

  useEffect(() => {
    void loadNpcs();
  }, [loadNpcs]);

  const activeNpc = npcs.find((n) => n.key === selectedKey) ?? npcs[0] ?? null;

  const giftableItems = inventory.filter(
    (item) => item.quantity > 0 && item.asset.startsWith("ITEM_")
  );

  const handleTalk = async () => {
    if (!activeNpc || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await api.talkToNpc(activeNpc.id, {
        idempotencyKey: createIdempotencyKey(),
      });
      setNpcs((prev) =>
        prev.map((n) => (n.id === res.npc.id ? res.npc : n))
      );
      setDialogue(res.dialogue);
      onAffinityCelebration(
        `💬 ${res.npc.name}님과 대화! 호감도 +${res.affinity_gained} ♥ · community XP +${res.reward_xp}`
      );
      await onStateChanged();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "already_talked_today") {
        setDialogue(activeNpc.greeting);
        setErrorMsg("오늘 이미 인사를 나눴습니다. 내일 또 이야기를 나눠보세요!");
      } else {
        setErrorMsg(
          err instanceof ApiClientError
            ? `[${err.status} ${err.code}] ${err.message}`
            : "대화 중 오류가 발생했습니다."
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGift = async (asset: string) => {
    if (!activeNpc || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await api.giftToNpc(
        activeNpc.id,
        { asset, quantity: 1 },
        { idempotencyKey: createIdempotencyKey() }
      );
      setNpcs((prev) =>
        prev.map((n) => (n.id === res.npc.id ? res.npc : n))
      );
      setDialogue(res.reaction);
      onAffinityCelebration(
        `🎁 ${res.npc.name}님께 ${formatAssetLabel(asset)} 선물!${
          res.is_favorite ? " ★선호 선물!" : ""
        } 호감도 +${res.affinity_gained} ♥`
      );
      await onStateChanged();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "선물 전달 중 오류가 발생했습니다."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border-2 border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold">💬 해든 마을 주민 & 호감도</h2>
            <p className="text-xs text-[#7a5d43]">
              매일 인사를 나누고 좋아하는 선물을 전하면 마을의 숨겨진 이야기가 열립니다.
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
          {loading ? (
            <div className="py-12 text-center text-sm text-[#8a6a4d]">
              마을 주민들을 찾아가는 중...
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {/* Villager Selector Strip */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {npcs.map((npc) => {
                  const selected = activeNpc?.key === npc.key;
                  return (
                    <button
                      key={npc.id}
                      type="button"
                      onClick={() => {
                        setSelectedKey(npc.key);
                        setDialogue(null);
                        setErrorMsg(null);
                      }}
                      className={`flex flex-col items-center rounded-2xl border p-2.5 text-center transition ${
                        selected
                          ? "border-[#529b79] bg-emerald-50 shadow-xs"
                          : "border-[#e5d2b5] bg-white hover:bg-[#fcf4e6]"
                      }`}
                    >
                      <span className="text-xl">
                        {NPC_AVATAR_EMOJI[npc.key] ?? "🙂"}
                      </span>
                      <span className="mt-1 text-xs font-bold">{npc.name}</span>
                      <span className="text-[10px] text-[#7a5d43]">{npc.role}</span>
                      <span className="mt-1 text-[10px] font-semibold text-rose-600">
                        {"♥".repeat(Math.max(1, npc.hearts))} Lv.{npc.level}
                      </span>
                    </button>
                  );
                })}
              </div>

              {errorMsg && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  {errorMsg}
                </div>
              )}

              {activeNpc && (
                <div className="space-y-4">
                  {/* Active Villager Profile + Dialogue */}
                  <div className="rounded-2xl border border-[#e5d2b5] bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#f7ecda] text-2xl">
                          {NPC_AVATAR_EMOJI[activeNpc.key] ?? "🙂"}
                        </span>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-bold">
                              {activeNpc.name}
                            </span>
                            <span className="rounded-full bg-[#f5e7cf] px-2 py-0.5 text-[10px] font-semibold text-[#5c4028]">
                              {activeNpc.role}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#7a5d43]">
                            📍 {activeNpc.location_label}
                          </div>
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-xs font-bold text-rose-600">
                          {"♥".repeat(activeNpc.hearts)}
                          {"♡".repeat(Math.max(0, 5 - activeNpc.hearts))} (
                          {activeNpc.affinity})
                        </div>
                        <div className="text-[11px] text-[#7a5d43]">
                          호감도 Lv.{activeNpc.level} / {activeNpc.max_level}
                        </div>
                      </div>
                    </div>

                    {/* Speech Bubble */}
                    <div className="mt-3 rounded-2xl border border-[#ead9be] bg-[#fffaf0] px-3.5 py-2.5 text-xs leading-relaxed text-[#4a3220]">
                      “{dialogue ?? activeNpc.greeting}”
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1 text-[11px] text-[#6d5038]">
                        <span className="font-semibold">★ 좋아하는 선물:</span>
                        {activeNpc.favorite_assets.map((asset) => (
                          <span
                            key={asset}
                            className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900"
                          >
                            {formatAssetLabel(asset)}
                          </span>
                        ))}
                      </div>

                      <button
                        type="button"
                        disabled={busy || activeNpc.talked_today}
                        onClick={() => void handleTalk()}
                        className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                          activeNpc.talked_today
                            ? "bg-[#e9dfd0] text-[#8a6a4d]"
                            : "bg-[#529b79] text-white hover:bg-[#418464]"
                        }`}
                      >
                        {activeNpc.talked_today
                          ? "✓ 오늘 인사 완료"
                          : "💬 오늘의 인사 나누기 (+10 ♥)"}
                      </button>
                    </div>
                  </div>

                  {/* Gift Section */}
                  <div className="rounded-2xl border border-[#e5d2b5] bg-white p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="text-xs font-bold text-[#3f2818]">
                        🎁 아이템 선물하기 (하루 1회 · 코인 보상 없음)
                      </h3>
                      {activeNpc.gifted_today && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                          오늘 선물 완료
                        </span>
                      )}
                    </div>

                    {giftableItems.length === 0 ? (
                      <p className="text-xs text-[#8a6a4d]">
                        선물할 수 있는 아이템이 없습니다. 채집·낚시·요리·제작으로 아이템을 모아보세요!
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {giftableItems.map((item) => {
                          const isFav = activeNpc.favorite_assets.includes(
                            item.asset
                          );
                          return (
                            <button
                              key={item.asset}
                              type="button"
                              disabled={busy || activeNpc.gifted_today}
                              onClick={() => void handleGift(item.asset)}
                              className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition disabled:opacity-50 ${
                                isFav
                                  ? "border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100"
                                  : "border-[#e5d2b5] bg-[#fffaf0] text-[#4a3220] hover:bg-[#f5e7cf]"
                              }`}
                            >
                              {isFav ? "★ " : ""}
                              {formatAssetLabel(item.asset)} ({item.quantity})
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Story Chapters */}
                  <div className="rounded-2xl border border-[#e5d2b5] bg-white p-4">
                    <h3 className="mb-2 text-xs font-bold text-[#3f2818]">
                      📖 {activeNpc.name}님의 해든 마을 이야기
                    </h3>
                    <div className="space-y-2">
                      {activeNpc.story_chapters.map((ch) => (
                        <div
                          key={ch.level}
                          className={`rounded-xl border px-3 py-2 text-xs ${
                            ch.unlocked
                              ? "border-emerald-200 bg-emerald-50/60 text-[#3f2818]"
                              : "border-[#ead9be] bg-[#faf4e8] text-[#9b8268]"
                          }`}
                        >
                          <div className="font-bold">
                            {ch.unlocked ? "🔓" : "🔒"} Lv.{ch.level} · {ch.title}
                          </div>
                          <p className="mt-0.5 text-[11px] leading-relaxed">
                            {ch.body}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
