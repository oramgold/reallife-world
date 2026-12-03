"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ApiClientError,
  createIdempotencyKey,
  type GuestbookEntry,
  type HomeDirectoryEntry,
  type ReallifeApiClient,
} from "@/lib/api";

interface NeighborVisitsModalProps {
  api: ReallifeApiClient;
  initialGuestbookSpaceId?: string | null;
  onVisitHome: (home: HomeDirectoryEntry) => void;
  onClose: () => void;
}

export function NeighborVisitsModal({
  api,
  initialGuestbookSpaceId,
  onVisitHome,
  onClose,
}: NeighborVisitsModalProps) {
  const [homes, setHomes] = useState<HomeDirectoryEntry[]>([]);
  const [selectedSpaceId, setSelectedSpaceId] = useState<string | null>(
    initialGuestbookSpaceId ?? null
  );
  const [guestbook, setGuestbook] = useState<GuestbookEntry[]>([]);
  const [messageInput, setMessageInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.listHomeDirectory();
      setHomes(res.items);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "이웃집 목록을 불러오지 못했습니다."
      );
    } finally {
      setLoading(false);
    }
  }, [api]);

  const loadGuestbook = useCallback(
    async (spaceId: string) => {
      setErrorMsg(null);
      try {
        const res = await api.listGuestbook(spaceId);
        setGuestbook(res.items);
      } catch (err) {
        setErrorMsg(
          err instanceof ApiClientError
            ? `[${err.status} ${err.code}] ${err.message}`
            : "방명록을 불러오지 못했습니다."
        );
      }
    },
    [api]
  );

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    if (selectedSpaceId) {
      void loadGuestbook(selectedSpaceId);
    }
  }, [selectedSpaceId, loadGuestbook]);

  async function handleSubmitGuestbook(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSpaceId || !messageInput.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await api.writeGuestbook(
        selectedSpaceId,
        { message: messageInput.trim() },
        { idempotencyKey: createIdempotencyKey() }
      );
      setMessageInput("");
      setFeedback("따뜻한 방명록을 남겼습니다!");
      await Promise.all([loadGuestbook(selectedSpaceId), loadDirectory()]);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "방명록 작성 중 오류가 발생했습니다."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const selectedHome = homes.find((h) => h.space_id === selectedSpaceId) ?? null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c1d12]/45 p-3 backdrop-blur-[1px]">
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-4 py-3">
          <div>
            <h2 className="text-base font-bold">
              {selectedSpaceId
                ? `📖 ${selectedHome?.title ?? "이웃집"} 방명록`
                : "🏡 이웃 마이홈 방문 & 방명록"}
            </h2>
            <p className="text-[11px] text-[#7a5d43]">
              /v1/homes/directory · /v1/spaces/&#123;id&#125;/guestbook
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {selectedSpaceId && (
              <button
                type="button"
                onClick={() => {
                  setSelectedSpaceId(null);
                  setFeedback(null);
                }}
                className="rounded-lg bg-[#efe0c6] px-2 py-1 text-xs font-semibold text-[#5c4028] hover:bg-[#e5d2b5]"
              >
                ← 목록
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-[#6d5038] hover:bg-[#ead9be]"
            >
              닫기
            </button>
          </div>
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

          {selectedSpaceId ? (
            <div className="space-y-3">
              <form
                onSubmit={(e) => void handleSubmitGuestbook(e)}
                className="space-y-2 rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-3"
              >
                <textarea
                  rows={2}
                  maxLength={140}
                  value={messageInput}
                  onChange={(e) => setMessageInput(e.target.value)}
                  placeholder="이웃에게 따뜻한 인사나 인테리어 감상을 남겨보세요! (최대 140자)"
                  className="w-full rounded-lg border border-[#d9c3a3] bg-white p-2 text-xs text-[#3f2818]"
                />
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] text-[#7a5d43]">
                    {messageInput.length}/140
                  </span>
                  <button
                    type="submit"
                    disabled={submitting || !messageInput.trim()}
                    className="rounded-xl bg-[#529b79] px-3.5 py-1.5 font-bold text-white hover:bg-[#418464] disabled:opacity-50"
                  >
                    {submitting ? "남기는 중..." : "✍️ 방명록 남기기"}
                  </button>
                </div>
              </form>

              {guestbook.length === 0 ? (
                <div className="rounded-xl border border-[#e5d2b5] bg-white p-4 text-center text-[#7a5d43]">
                  아직 남겨진 방명록이 없습니다. 첫 인사를 남겨보세요!
                </div>
              ) : (
                <div className="space-y-2">
                  {guestbook.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-[#e5d2b5] bg-white p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#3f2818]">
                          {entry.author_name}
                        </span>
                        <span className="font-mono text-[10px] text-[#8a6a4d]">
                          {entry.created_at.slice(0, 10)}
                        </span>
                      </div>
                      <p className="mt-1 text-[#5c4028]">{entry.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : loading ? (
            <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-4 text-center text-[#7a5d43]">
              이웃집 목록을 불러오는 중...
            </div>
          ) : (
            <div className="space-y-2">
              {homes.map((h) => (
                <div
                  key={h.space_id}
                  className="rounded-xl border border-[#e5d2b5] bg-white p-3 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-[#3f2818]">
                        {h.title}{" "}
                        {h.is_mine && (
                          <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                            내 집
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#7a5d43]">
                        집주인: <strong>{h.owner_name}</strong> · {h.tier}단계 (
                        {h.width}×{h.height}) · 가구 {h.furniture_count}개 · 방명록{" "}
                        {h.guestbook_count}개
                      </div>
                    </div>
                  </div>

                  <div className="mt-2.5 flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedSpaceId(h.space_id)}
                      className="rounded-lg border border-[#d9c3a3] bg-[#fcf4e6] px-2.5 py-1 font-semibold text-[#5c4028] hover:bg-[#f5e7cf]"
                    >
                      📖 방명록 ({h.guestbook_count})
                    </button>
                    <button
                      type="button"
                      onClick={() => onVisitHome(h)}
                      className="rounded-xl bg-[#529b79] px-3 py-1 font-bold text-white shadow-2xs hover:bg-[#418464]"
                    >
                      🚪 {h.is_mine ? "내 집 들어가기" : "놀러가기"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
