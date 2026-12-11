"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiClientError,
  formatApiError,
  createIdempotencyKey,
  formatAssetLabel,
  getSkillKoreanLabel,
  type O2oMissionPage,
  type ReallifeApiClient,
} from "@/lib/api";

import {
  canRecordRealLifeToday,
  getRealLifeStoryHook,
  type FirstTenState,
} from "@/world/systems/firstTenMin";

export function shouldLoadServerO2oMissions(
  apiMode: ReallifeApiClient["mode"],
  isLocalExperience?: boolean
): boolean {
  if (typeof isLocalExperience === "boolean") {
    return !isLocalExperience;
  }
  return apiMode === "http";
}

interface O2oMissionModalProps {
  api: ReallifeApiClient;
  isLocalExperience?: boolean;
  serverPreview?: boolean;
  firstTenState?: FirstTenState;
  todayKst?: string;
  onCompleteHomeStoryHook?: () => void;
  onMissionCheckedIn: (message: string) => void;
  onOpenCoupons: () => void;
  onStateChanged: () => Promise<void>;
  onClose: () => void;
}

const CATEGORY_EMOJI: Record<string, string> = {
  walk: "🚶",
  cafe: "☕",
  dining: "🍔",
  culture: "📚",
};

export function O2oMissionModal({
  api,
  isLocalExperience,
  serverPreview = false,
  firstTenState,
  todayKst,
  onCompleteHomeStoryHook,
  onMissionCheckedIn,
  onOpenCoupons,
  onStateChanged,
  onClose,
}: O2oMissionModalProps) {
  const shouldLoadServerList = serverPreview || shouldLoadServerO2oMissions(
    api.mode,
    isLocalExperience
  );
  const storyHook = firstTenState ? getRealLifeStoryHook(firstTenState) : null;
  const canDoStoryHookToday =
    Boolean(firstTenState && todayKst) &&
    canRecordRealLifeToday(firstTenState!, todayKst!);
  const [page, setPage] = useState<O2oMissionPage | null>(null);
  const [loading, setLoading] = useState(shouldLoadServerList);
  const [busyId, setBusyId] = useState<string | null>(null);
  const pending = useRef(false);
  const attempts = useRef(new Map<string, { note: string; key: string }>());
  const [proofNotes, setProofNotes] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadMissions = useCallback(async () => {
    if (!shouldLoadServerList) {
      setLoading(false);
      setErrorMsg(null);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await api.listO2oMissions();
      setPage(data);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? formatApiError(err)
          : "현실 미션 목록을 불러오는 중 오류가 발생했습니다."
      );
    } finally {
      setLoading(false);
    }
  }, [api, shouldLoadServerList]);

  useEffect(() => {
    if (!shouldLoadServerList) {
      setLoading(false);
      setErrorMsg(null);
      return;
    }
    void loadMissions();
  }, [loadMissions, shouldLoadServerList]);

  const handleCheckin = async (missionId: string) => {
    if (!page || pending.current || page.items.find(m => m.id === missionId)?.completed_today) return;
    pending.current = true;
    const attemptId = page.day + "/" + missionId;
    const note = (proofNotes[missionId] ?? "").trim();
    const previous = attempts.current.get(attemptId);
    const key = previous?.note === note ? previous.key : createIdempotencyKey();
    attempts.current.set(attemptId, { note, key });
    setBusyId(missionId);
    setErrorMsg(null);
    try {
      const res = await api.checkinO2oMission(
        missionId,
        { proof_note: note || undefined },
        { idempotencyKey: key }
      );
      setPage((prev) =>
        prev
          ? {
              ...prev,
              total_stamps: res.total_stamps,
              items: prev.items.map((m) =>
                m.id === res.mission.id ? res.mission : m
              ),
            }
          : prev
      );
      attempts.current.delete(attemptId);
      onMissionCheckedIn(res.message);
      await onStateChanged();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? formatApiError(err)
          : "현실 미션 체크인 중 오류가 발생했습니다."
      );
      if (err instanceof ApiClientError && err.code === "already_checked_in_today") {
        await loadMissions();
        await onStateChanged();
      }
    } finally {
      pending.current = false;
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border-2 border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold">
              🌍 현실 ↔ 해든 마을 양방향 미션 (O2O 정 교환)
            </h2>
            <p className="text-xs text-[#7a5d43]">
              밖에서 미션을 완료하고 체크인하면 현실 스탬프와 내 캐릭터 보상을 동시에 받습니다!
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
          {process.env.NEXT_PUBLIC_LOCAL_O2O_PREVIEW === "1" ? (
            <form method="post" action="/owner-enter?phone=1" target="_blank" className="mb-4">
              <button className="rounded-lg bg-emerald-800 px-4 py-2 text-sm text-white">휴대폰 맞춤 미션 연결</button>
            </form>
          ) : (
            <a className="mb-4 inline-block rounded-lg bg-emerald-800 px-4 py-2 text-sm text-white" href="/daily/index.html">오늘의 맞춤 미션</a>
          )}
          {/* Village Story -> Home-Friendly Real-Life Hook (Zero cost/location/photo, non-tradeable warmth log only) */}
          {storyHook && (
            <div className="mb-4 rounded-2xl border border-amber-300 bg-amber-50/95 px-4 py-3 text-[#4a3220]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#7a4b1f]">
                  {storyHook.title}
                </div>
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                  자가 인증 · 교환 불가 · 코인 지급 없음
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#5c4028]">
                {storyHook.suggestion}
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#7a5d43]">
                  🌍 마을과 현실 연결 기록:{" "}
                  {firstTenState?.realLifeConnectedCount ?? 0}일째
                </span>
                {canDoStoryHookToday && onCompleteHomeStoryHook ? (
                  <button
                    type="button"
                    onClick={onCompleteHomeStoryHook}
                    className="rounded-xl bg-[#d97736] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#b85f25]"
                  >
                    {storyHook.homeActionLabel}
                  </button>
                ) : (
                  <span className="rounded-xl bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900">
                    ✅ 오늘의 집콕 제안 완료 (광장에 온기 반영됨)
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Stamp & Coupon Cycle Banner */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3">
            <div>
              <div className="text-xs font-bold text-emerald-950">
                🎟️ 누적 현실 스탬프: {page?.total_stamps ?? 0}개
              </div>
              <div className="text-[11px] text-emerald-800">
                {serverPreview ? "테스트 캐릭터의 스탬프와 비교환 보상을 적립합니다. 현실 쿠폰은 발급되지 않습니다." : "현실 활동 → 캐릭터 성장 & 스탬프 적립 → 마을 생활 수익 → 현실 쿠폰 교환!"}
              </div>
            </div>
            {!serverPreview && <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCoupons();
              }}
              className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              🎫 현실 쿠폰 교환소 →
            </button>}
          </div>

          {errorMsg && (
            <div className="mb-3 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {errorMsg}
            </div>
          )}

          {!shouldLoadServerList ? (
            <div className="rounded-2xl border border-[#e5d2b5] bg-white/90 px-4 py-4 text-center text-xs text-[#6d5038]">
              로컬 체험 모드에서는 위 집콕 현실 제안만 기록됩니다. 일반 야외 O2O
              미션 목록과 체크인은 LIVE 계정 연결 후 이용할 수 있습니다.
            </div>
          ) : loading ? (
            <div className="py-12 text-center text-sm text-[#8a6a4d]">
              오늘의 현실 미션을 불러오는 중...
            </div>
          ) : !page ? (
            <button type="button" onClick={() => void loadMissions()}
              className="rounded-xl border bg-white px-4 py-2 text-sm font-semibold">
              미션 목록 다시 불러오기
            </button>
          ) : (
            <div className="space-y-3">
              {page.items.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-2xl border p-4 ${
                    m.completed_today
                      ? "border-emerald-300 bg-emerald-50/50"
                      : "border-[#e5d2b5] bg-white"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#f7ecda] text-xl">
                        {CATEGORY_EMOJI[m.category] ?? "🌍"}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold">{m.title}</span>
                          <span className="rounded-full bg-[#f5e7cf] px-2 py-0.5 text-[10px] font-semibold text-[#6d5038]">
                            📍 {m.location_hint}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#5c4028]">
                          {m.real_life_task}
                        </p>
                      </div>
                    </div>

                    {m.completed_today && (
                      <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                        ✓ 오늘 완료
                      </span>
                    )}
                  </div>

                  {/* Dual Reward Breakdown */}
                  <div className="mt-3 grid grid-cols-1 gap-1.5 rounded-xl bg-[#fffaf0] p-2.5 text-[11px] sm:grid-cols-2">
                    <div className="text-emerald-900">
                      <span className="font-bold">🌿 현실 보상:</span>{" "}
                      {m.real_life_reward_label}
                    </div>
                    <div className="text-amber-950">
                      <span className="font-bold">🎮 캐릭터 보상:</span> +
                      {m.game_reward.coins} COIN (비교환) ·{" "}
                      {getSkillKoreanLabel(m.game_reward.skill)} +{m.game_reward.xp}{" "}
                      XP
                      {m.game_reward.item
                        ? ` · ${formatAssetLabel(m.game_reward.item)} 1`
                        : ""}
                    </div>
                  </div>

                  {!m.completed_today && (
                    <div className="mt-3 flex gap-2">
                      <input
                        type="text"
                        maxLength={140}
                        value={proofNotes[m.id] ?? ""}
                        onChange={(e) =>
                          setProofNotes((prev) => ({
                            ...prev,
                            [m.id]: e.target.value,
                          }))
                        }
                        placeholder="한 줄 기록 남기기 (선택 · 예: 점심 산책 3,500보 완료!)"
                        className="flex-1 rounded-xl border border-[#d9c3a3] bg-[#fffaf0] px-3 py-1.5 text-xs outline-none focus:border-[#529b79]"
                      />
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => void handleCheckin(m.id)}
                        className="rounded-xl bg-[#529b79] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#418464] disabled:opacity-50"
                      >
                        {busyId === m.id ? "처리 중..." : "✓ 완료 인증"}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
