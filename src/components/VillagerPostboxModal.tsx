"use client";

import type { FirstTenState } from "@/world/systems/firstTenMin";
import {
  getDailyVillagerLetter,
  hasFriendshipGarland,
  POSTBOX_STAMPS,
  type DailyVillagerLetter,
  type PostboxState,
} from "@/world/systems/villagerPostbox";

interface VillagerPostboxModalProps {
  postbox: PostboxState;
  firstTenState: FirstTenState;
  todayKst: string;
  onReply: (letter: DailyVillagerLetter, replyId: string) => void;
  onClose: () => void;
}

export function VillagerPostboxModal({
  postbox,
  firstTenState,
  todayKst,
  onReply,
  onClose,
}: VillagerPostboxModalProps) {
  const letter = getDailyVillagerLetter(todayKst, firstTenState);
  const todayRecord = todayKst ? postbox.repliedDays[todayKst] : undefined;
  const selectedReply = todayRecord
    ? letter.replies.find((r) => r.id === todayRecord.replyId) ?? null
    : null;
  const stampCount = postbox.unlockedStamps.length;
  const garlandUnlocked = hasFriendshipGarland(postbox);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border-2 border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold">📮 해든 마을 우체통</h2>
            <p className="text-xs text-[#7a5d43]">
              매일 주민 편지에 답장하고 해든 우표를 모아 광장을 꾸며요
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

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* Today's Villager Letter Card */}
          <div className="rounded-2xl border border-amber-300 bg-[#fffdf7] p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-amber-100 text-lg">
                  {letter.senderEmoji}
                </span>
                <div>
                  <div className="text-xs font-bold text-[#7a4b1f]">
                    보낸 주민: {letter.sender}
                  </div>
                  <div className="text-[11px] text-[#8a6a4d]">
                    {todayKst || "오늘"} 도착한 편지
                  </div>
                </div>
              </div>
              {letter.memoryTag && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                  {letter.memoryTag}
                </span>
              )}
            </div>

            <h3 className="mt-3 text-sm font-bold text-[#3f2818]">
              💌 {letter.title}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#5c4028]">
              {letter.body}
            </p>

            {/* 1-Tap Cozy Reply or Thank-You Response */}
            {selectedReply ? (
              <div className="mt-3 space-y-2 rounded-xl border border-emerald-300 bg-emerald-50/90 p-3">
                <div className="text-[11px] font-semibold text-emerald-900">
                  내 답장: &ldquo;{selectedReply.label}&rdquo;
                </div>
                <div className="text-xs font-bold text-emerald-950">
                  💬 {selectedReply.villagerResponse}
                </div>
                <div className="text-[10px] text-emerald-800">
                  ✓ 오늘의 우표가 우표첩에 기록됐어요! 내일 새 편지가 도착합니다.
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-1.5">
                <div className="text-[11px] font-bold text-[#7a4b1f]">
                  ✍️ 짧은 답장을 골라 보내기 (1탭):
                </div>
                {letter.replies.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onReply(letter, opt.id)}
                    className="w-full rounded-xl border border-amber-300 bg-amber-50/80 px-3 py-2 text-left text-xs font-semibold text-[#4a3220] transition hover:bg-amber-100"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Keepsake Stamp Album & 3-Stamp Plaza Garland Milestone */}
          <div className="rounded-2xl border border-[#e5d2b5] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#3f2818]">
                📔 해든 우표첩 ({stampCount}/{POSTBOX_STAMPS.length})
              </div>
              <span className="rounded-full bg-[#f5e7cf] px-2 py-0.5 text-[10px] font-semibold text-[#6d5038]">
                스토리 기념 우표 · 교환 불가 · 코인 지급 없음
              </span>
            </div>

            <div className="mt-2 rounded-xl bg-[#fffaf0] px-3 py-2 text-[11px] text-[#5c4028]">
              {garlandUnlocked ? (
                <span className="font-bold text-emerald-800">
                  🎐 우표 3개 달성! 해든 광장에 [해든 우정 가랜드]가 상설 장식되었어요!
                </span>
              ) : (
                <span>
                  🎐 우표를{" "}
                  <strong className="text-[#b85f25]">
                    {Math.max(0, 3 - stampCount)}개
                  </strong>{" "}
                  더 모으면 해든 광장에 [해든 우정 가랜드]가 걸립니다!
                </span>
              )}
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              {POSTBOX_STAMPS.map((s) => {
                const owned = postbox.unlockedStamps.includes(s.id);
                return (
                  <div
                    key={s.id}
                    className={`rounded-xl border p-2 text-center ${
                      owned
                        ? "border-amber-300 bg-amber-50/80 text-[#3f2818]"
                        : "border-dashed border-[#e5d2b5] bg-[#faf6ee] text-[#a38b72]"
                    }`}
                  >
                    <div className={`text-xl ${owned ? "" : "opacity-35 grayscale"}`}>
                      {s.emoji}
                    </div>
                    <div className="mt-1 text-[10px] font-bold leading-tight">
                      {owned ? s.title : "???"}
                    </div>
                    <div className="text-[9px]">{s.from}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
