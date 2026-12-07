"use client";

import { useEffect, useState } from "react";
import {
  ApiClientError,
  createIdempotencyKey,
  PET_CARE_COOLDOWN_SECONDS,
  type Pet,
  type PetCareActivity,
  type PetSpecies,
  type ReallifeApiClient,
} from "@/lib/api";

const LOCAL_FALLBACK_PET_KEY = "vica_local_fallback_pet_v1";

export function loadLocalFallbackPet(): Pet | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_FALLBACK_PET_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Pet>;
    if (
      typeof parsed.id === "string" &&
      (parsed.species === "dog" || parsed.species === "cat") &&
      typeof parsed.level === "number" &&
      typeof parsed.affinity === "number"
    ) {
      return {
        id: parsed.id,
        species: parsed.species,
        level: parsed.level,
        affinity: parsed.affinity,
        next_care_at:
          typeof parsed.next_care_at === "string"
            ? parsed.next_care_at
            : undefined,
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveLocalFallbackPet(next: Pet): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_FALLBACK_PET_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

function applyLocalCare(current: Pet): Pet {
  const nextAffinity = current.affinity + 10;
  return {
    ...current,
    affinity: nextAffinity,
    level: 1 + Math.floor(nextAffinity / 30),
    next_care_at: new Date(
      Date.now() + PET_CARE_COOLDOWN_SECONDS * 1000
    ).toISOString(),
  };
}

interface PetModalProps {
  api: ReallifeApiClient;
  pet: Pet | null;
  mealQty: number;
  onPetUpdated: (next: Pet) => Promise<void>;
  onClose: () => void;
}

export function PetModal({
  api,
  pet,
  mealQty,
  onPetUpdated,
  onClose,
}: PetModalProps) {
  const [selectedSpecies, setSelectedSpecies] = useState<PetSpecies>("dog");
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const nextCareAtMs = pet?.next_care_at ? Date.parse(pet.next_care_at) : 0;
  const cooldownSec = Math.max(0, Math.ceil((nextCareAtMs - nowMs) / 1000));

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  async function handleAdopt() {
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const adopted = await api.adoptPet(
        { species: selectedSpecies },
        { idempotencyKey: createIdempotencyKey() }
      );
      setFeedback(
        `${adopted.species === "dog" ? "강아지" : "고양이"}를 입양했습니다! 이제 마을을 함께 따라다닙니다.`
      );
      await onPetUpdated(adopted);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 404) {
        const localPet: Pet = {
          id: `local-pet-${selectedSpecies}`,
          species: selectedSpecies,
          level: 1,
          affinity: 0,
        };
        saveLocalFallbackPet(localPet);
        setFeedback(
          `${localPet.species === "dog" ? "강아지" : "고양이"}를 입양했습니다! 이제 마을을 함께 따라다닙니다.`
        );
        await onPetUpdated(localPet);
      } else {
        setErrorMsg(
          err instanceof ApiClientError
            ? `[${err.status} ${err.code}] ${err.message}`
            : "반려동물 입양 중 오류가 발생했습니다."
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCare(activity: PetCareActivity) {
    if (!pet) return;
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      if (pet.id.startsWith("local-pet-")) {
        const updated = applyLocalCare(pet);
        saveLocalFallbackPet(updated);
        setNowMs(Date.now());
        setFeedback(
          activity === "feed"
            ? "맛있는 간식을 챙겨 주어 친밀도가 +10 올랐습니다!"
            : "함께 산책하며 친밀도가 +10 올랐습니다!"
        );
        await onPetUpdated(updated);
        return;
      }
      const updated = await api.carePet(
        pet.id,
        { activity },
        { idempotencyKey: createIdempotencyKey() }
      );
      setNowMs(Date.now());
      setFeedback(
        activity === "feed"
          ? "마을 식사(ITEM_MEAL) 1개를 먹여 친밀도가 +10 올랐습니다!"
          : "함께 산책하며 친밀도가 +10 올랐습니다!"
      );
      await onPetUpdated(updated);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 404) {
        const updated = applyLocalCare(pet);
        saveLocalFallbackPet(updated);
        setNowMs(Date.now());
        setFeedback(
          activity === "feed"
            ? "맛있는 간식을 챙겨 주어 친밀도가 +10 올랐습니다!"
            : "함께 산책하며 친밀도가 +10 올랐습니다!"
        );
        await onPetUpdated(updated);
      } else {
        setErrorMsg(
          err instanceof ApiClientError
            ? `[${err.status} ${err.code}] ${err.message}`
            : "반려동물 돌보기 중 오류가 발생했습니다."
        );
      }
    } finally {
      setBusy(false);
    }
  }

  const hearts = pet ? Math.min(5, Math.floor(pet.affinity / 20)) : 0;
  const heartsDisplay = Array.from({ length: 5 }, (_, idx) =>
    idx < hearts ? "❤️" : "🤍"
  ).join(" ");
  const bonusXp = pet ? Math.min(6, 2 * (pet.level - 1)) : 0;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c1d12]/45 p-3 backdrop-blur-[1px]">
      <div className="flex w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-4 py-3">
          <div>
            <h2 className="text-base font-bold">
              {pet
                ? `${pet.species === "dog" ? "🐶 반려견" : "🐱 반려묘"} · Lv.${pet.level}`
                : "🐾 반려동물 입양하기"}
            </h2>
            <p className="text-[11px] text-[#7a5d43]">
              마을을 함께 산책하고 돌보며 친밀도를 키워 보세요 · {PET_CARE_COOLDOWN_SECONDS}초 쿨다운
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

          {!pet ? (
            <div className="space-y-3 rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-3.5">
              <div className="text-sm font-bold text-[#3f2818]">
                함께 마을을 산책할 반려동물을 선택해 주세요!
              </div>
              <p className="text-[11px] text-[#6d5038]">
                캐릭터당 1마리(강아지 또는 고양이)를 입양할 수 있으며, 레벨이
                오르면 채집·농사 XP 보너스(최대 +6 XP)를 받습니다.
              </p>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedSpecies("dog")}
                  className={`rounded-xl border p-3 text-center transition ${
                    selectedSpecies === "dog"
                      ? "border-[#529b79] bg-emerald-50 font-bold text-emerald-900"
                      : "border-[#d9c3a3] bg-white text-[#5c4028] hover:bg-[#fff6e5]"
                  }`}
                >
                  <div className="text-2xl">🐶</div>
                  <div className="mt-1">강아지 (dog)</div>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSpecies("cat")}
                  className={`rounded-xl border p-3 text-center transition ${
                    selectedSpecies === "cat"
                      ? "border-[#529b79] bg-emerald-50 font-bold text-emerald-900"
                      : "border-[#d9c3a3] bg-white text-[#5c4028] hover:bg-[#fff6e5]"
                  }`}
                >
                  <div className="text-2xl">🐱</div>
                  <div className="mt-1">고양이 (cat)</div>
                </button>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAdopt()}
                className="w-full rounded-xl bg-[#529b79] py-2 text-xs font-bold text-white shadow-2xs transition hover:bg-[#418464] disabled:opacity-50"
              >
                {busy
                  ? "입양 처리 중..."
                  : `🐾 ${selectedSpecies === "dog" ? "강아지" : "고양이"} 입양하기`}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Affinity & Level Gauge */}
              <div className="rounded-xl border border-[#e5d2b5] bg-[#fcf4e6] p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#3f2818]">
                    친밀도 (Lv.{pet.level})
                  </span>
                  <span className="font-mono text-xs font-bold text-rose-600">
                    {pet.affinity} (다음 레벨까지 {30 - (pet.affinity % 30)})
                  </span>
                </div>
                <div className="mt-1.5 text-center text-lg tracking-wider">
                  {heartsDisplay}
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-rose-100">
                  <div
                    className="h-full rounded-full bg-rose-500 transition-all"
                    style={{ width: `${Math.min(100, ((pet.affinity % 30) / 30) * 100)}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] text-[#6d5038]">
                  <span>채집·농사 보너스: +{bonusXp} XP</span>
                  <span className="font-mono">보유 식사(ITEM_MEAL): {mealQty}개</span>
                </div>
                {cooldownSec > 0 && (
                  <div className="mt-1.5 text-center font-mono text-[11px] font-semibold text-amber-800">
                    돌보기 공유 쿨다운: {cooldownSec}초 남음
                  </div>
                )}
              </div>

              {/* Care Actions (feed / walk) */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy || cooldownSec > 0 || mealQty < 1}
                  onClick={() => void handleCare("feed")}
                  className="rounded-xl bg-[#d98445] py-2.5 font-bold text-white shadow-2xs transition hover:bg-[#bf7036] disabled:opacity-50"
                >
                  🍖 밥 주기 (feed)
                  <div className="mt-0.5 text-[10px] font-normal opacity-90">
                    ITEM_MEAL 1개 소모 · 친밀도 +10
                  </div>
                </button>
                <button
                  type="button"
                  disabled={busy || cooldownSec > 0}
                  onClick={() => void handleCare("walk")}
                  className="rounded-xl bg-[#529b79] py-2.5 font-bold text-white shadow-2xs transition hover:bg-[#418464] disabled:opacity-50"
                >
                  🐾 산책하기 (walk)
                  <div className="mt-0.5 text-[10px] font-normal opacity-90">
                    재료 없음 · 친밀도 +10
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
