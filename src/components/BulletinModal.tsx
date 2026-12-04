"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ApiClientError,
  createIdempotencyKey,
  type BulletinPage,
  type ReallifeApiClient,
} from "@/lib/api";

interface BulletinModalProps {
  api: ReallifeApiClient;
  onFestivalCheered: (message: string) => void;
  onStateChanged: () => Promise<void>;
  onClose: () => void;
}

export function BulletinModal({
  api,
  onFestivalCheered,
  onStateChanged,
  onClose,
}: BulletinModalProps) {
  const [page, setPage] = useState<BulletinPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadBulletin = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await api.getBulletin();
      setPage(data);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "마을 소식지를 불러오는 중 오류가 발생했습니다."
      );
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadBulletin();
  }, [loadBulletin]);

  const handleCheer = async () => {
    if (!page || busy || page.cheered_today) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await api.cheerFestival({
        idempotencyKey: createIdempotencyKey(),
      });
      setPage((prev) =>
        prev
          ? {
              ...prev,
              festival_goal: res.festival_goal,
              festival_progress: res.festival_progress,
              cheered_today: res.cheered_today,
            }
          : prev
      );
      onFestivalCheered(
        `🎪 주말 마켓 축제 응원 완료! (${res.festival_progress}/${res.festival_goal}) · community XP +${res.reward_xp}`
      );
      await onStateChanged();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "축제 응원 중 오류가 발생했습니다."
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePost = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const created = await api.postBulletin(
        { message: trimmed },
        { idempotencyKey: createIdempotencyKey() }
      );
      setPage((prev) =>
        prev ? { ...prev, posts: [created, ...prev.posts].slice(0, 20) } : prev
      );
      setMessage("");
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "소식 작성 중 오류가 발생했습니다."
      );
    } finally {
      setBusy(false);
    }
  };

  const pct =
    page && page.festival_goal > 0
      ? Math.min(100, Math.round((page.festival_progress / page.festival_goal) * 100))
      : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border-2 border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold">📰 해든 마을 소식지 & 계절 축제</h2>
            <p className="text-xs text-[#7a5d43]">
              주말 마켓 공동 목표를 응원하고 주민들과 따뜻한 소식을 나눠보세요.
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
            <div className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {errorMsg}
            </div>
          )}

          {loading || !page ? (
            <div className="py-12 text-center text-sm text-[#8a6a4d]">
              마을 소식지를 펼치는 중...
            </div>
          ) : (
            <div className="space-y-4">
              {/* Seasonal Festival Card */}
              <div className="rounded-2xl border border-amber-300 bg-gradient-to-br from-amber-50 to-orange-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-amber-950">
                      🎪 {page.season_title}
                    </div>
                    <div className="text-[11px] text-amber-800">
                      {page.season_subtitle}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy || page.cheered_today}
                    onClick={() => void handleCheer()}
                    className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                      page.cheered_today
                        ? "bg-amber-200/70 text-amber-800"
                        : "bg-amber-500 text-white hover:bg-amber-600"
                    }`}
                  >
                    {page.cheered_today
                      ? "✓ 오늘 응원 완료"
                      : "📣 축제 응원하기 (+5 XP)"}
                  </button>
                </div>

                <div className="mt-3">
                  <div className="mb-1 flex justify-between text-[11px] font-semibold text-amber-900">
                    <span>마을 공동 응원 게이지</span>
                    <span>
                      {page.festival_progress} / {page.festival_goal} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-amber-200/70">
                    <div
                      className="h-full rounded-full bg-amber-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Post Composer */}
              <form
                onSubmit={(e) => void handlePost(e)}
                className="rounded-2xl border border-[#e5d2b5] bg-white p-3.5"
              >
                <label className="mb-1.5 block text-xs font-bold text-[#5c4028]">
                  ✍️ 마을 소식 남기기 (최대 160자 · 코인 보상 없음)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={160}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="오늘 해든 마을에서 있었던 즐거운 일을 적어보세요!"
                    className="flex-1 rounded-xl border border-[#d9c3a3] bg-[#fffaf0] px-3 py-1.5 text-xs text-[#3f2818] outline-none focus:border-[#529b79]"
                  />
                  <button
                    type="submit"
                    disabled={busy || message.trim().length === 0}
                    className="rounded-xl bg-[#529b79] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#418464] disabled:opacity-50"
                  >
                    게시
                  </button>
                </div>
              </form>

              {/* Posts Feed */}
              <div className="space-y-2">
                {page.posts.map((post) => (
                  <div
                    key={post.id}
                    className="rounded-2xl border border-[#ead9be] bg-white px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-[#3f2818]">
                        {post.author_name}
                      </span>
                      <span className="text-[10px] text-[#9b8268]">
                        {new Date(post.created_at).toLocaleString("ko-KR", {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#4a3220]">
                      {post.message}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
