"use client";

import { useState } from "react";
import {
  ApiClientError,
  createIdempotencyKey,
  type PetInteractionKind,
  type PetState,
  type ReallifeApiClient,
} from "@/lib/api";

interface PetModalProps {
  api: ReallifeApiClient;
  pet: PetState;
  onPetUpdated: (next: PetState) => Promise<void>;
  onClose: () => void;
}

export function PetModal({
  api,
  pet,
  onPetUpdated,
  onClose,
}: PetModalProps) {
  const [nameInput, setNameInput] = useState(pet.name || "해든이");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleAdopt() {
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const adopted = await api.adoptPet(nameInput, {
        idempotencyKey: createIdempotencyKey(),
      });
      setFeedback(`${adopted.name}을(를) 입양했습니다! 이제 마을을 함께 따라다닙니다.`);
      await onPetUpdated(adopted);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "반려견 입양 중 오류가 발생했습니다."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleInteract(kind: PetInteractionKind) {
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await api.interactPet(kind, {
        idempotencyKey: createIdempotencyKey(),
      });
      setFeedback(res.message);
      await onPetUpdated(res.pet);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? `[${err.status} ${err.code}] ${err.message}`
          : "반려견 교감 중 오류가 발생했습니다."
      );
    } finally {
      setBusy(false);
    }
  }

  const heartsDisplay = Array.from({ length: 5 }, (_, idx) =>
    idx < pet.hearts ? "❤️" : "🤍"
  ).join(" ");

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c1d12]/45 p-3 backdrop-blur-[1px]">
      <div className="flex w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-4 py-3">
          <div>
            <h2 className="text-base font-bold">
              🐶 반려견 {pet.adopted ? `· ${pet.name}` : "입양하기"}
            </h2>
            <p className="text-[11px] text-[#7a5d43]">
              입양하면 플레이어를 졸졸 따라다니며 교감할 수 있습니다.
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

        <div className="space-y-3 p-4 text-xs">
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

          {!pet.adopted ? (
            <div className="space-y-3 rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-3.5">
              <div className="text-sm font-bold text-[#3f2818]">
                마을 광장의 강아지가 당신을 바라보고 있어요!
              </div>
              <p className="text-[11px] text-[#6d5038]">
                이름을 지어주고 입양하면 솔숲·해변까지 함께 산책할 수 있습니다.
              </p>
              <label className="block">
                <span className="text-[11px] font-semibold text-[#5c4028]">
                  반려견 이름
                </span>
                <input
                  type="text"
                  value={nameInput}
                  maxLength={12}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#d9c3a3] bg-white px-2.5 py-1.5 text-xs text-[#3f2818]"
                  placeholder="예: 해든이"
                />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAdopt()}
                className="w-full rounded-xl bg-[#529b79] py-2 text-xs font-bold text-white shadow-2xs transition hover:bg-[#418464] disabled:opacity-50"
              >
                {busy ? "입양 처리 중..." : "🐾 가족으로 입양하기"}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Affinity Heart Gauge */}
              <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#3f2818]">친밀도 하트</span>
                  <span className="font-mono text-xs font-bold text-rose-600">
                    {pet.affinity} / 100
                  </span>
                </div>
                <div className="mt-1.5 text-center text-lg tracking-wider">
                  {heartsDisplay}
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-rose-100">
                  <div
                    className="h-full rounded-full bg-rose-500 transition-all"
                    style={{ width: `${pet.affinity}%` }}
                  />
                </div>
                <p className="mt-2 text-center text-[11px] text-[#6d5038]">
                  “{pet.mood}”
                </p>
              </div>

              {/* Care Actions */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleInteract("feed")}
                  className="rounded-xl bg-[#d98445] py-2.5 font-bold text-white shadow-2xs transition hover:bg-[#bf7036] disabled:opacity-50"
                >
                  🍖 밥 주기
                  <div className="mt-0.5 text-[10px] font-normal opacity-90">
                    친밀도 +20
                  </div>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleInteract("pet")}
                  className="rounded-xl bg-[#e35d49] py-2.5 font-bold text-white shadow-2xs transition hover:bg-[#c94735] disabled:opacity-50"
                >
                  💛 쓰다듬기
                  <div className="mt-0.5 text-[10px] font-normal opacity-90">
                    친밀도 +15
                  </div>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleInteract("walk")}
                  className="rounded-xl bg-[#529b79] py-2.5 font-bold text-white shadow-2xs transition hover:bg-[#418464] disabled:opacity-50"
                >
                  🐾 산책하기
                  <div className="mt-0.5 text-[10px] font-normal opacity-90">
                    친밀도 +15
                  </div>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
