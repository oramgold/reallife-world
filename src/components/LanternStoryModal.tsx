"use client";

import { useState } from "react";
import type { OutdoorZoneId } from "@/world/maps/villageMap";
import {
  getKstTodayKey,
  INITIAL_LANTERN_STORY,
  LANTERN_COLORS,
  type LanternColorKey,
  type LanternStoryState,
} from "@/world/systems/lanternStory";

interface LanternStoryModalProps {
  story: LanternStoryState;
  currentZoneId: OutdoorZoneId;
  onUpdateStory: (next: LanternStoryState, celebrationMsg?: string) => void;
  onGoToZone: (zoneId: OutdoorZoneId) => void;
  onEnterMyHome: () => void;
  onClose: () => void;
}

const STEP_LABELS = [
  { id: "not_started", num: 1, title: "강변시장 편지", zone: "riverside-market-2d" as OutdoorZoneId },
  { id: "found_letter", num: 2, title: "솔숲 연우", zone: "pine-forest-2d" as OutdoorZoneId },
  { id: "met_yeonwoo", num: 3, title: "달빛언덕 등불", zone: "moonlight-hill-2d" as OutdoorZoneId },
  { id: "lit_lantern", num: 4, title: "광장·집 점화", zone: "haedeun-town-2d" as OutdoorZoneId },
];

export function LanternStoryModal({
  story,
  currentZoneId,
  onUpdateStory,
  onGoToZone,
  onEnterMyHome,
  onClose,
}: LanternStoryModalProps) {
  const [pledgeInput, setPledgeInput] = useState(story.pledgeNote);
  const today = getKstTodayKey();
  const pledgedToday = story.pledgeDay === today;

  const stepIdx = STEP_LABELS.findIndex((s) => s.id === story.step);
  const activeColor = story.lanternColor ? LANTERN_COLORS[story.lanternColor] : null;

  const handleChooseLetter = (choice: "forest" | "sora") => {
    onUpdateStory(
      {
        ...story,
        step: "found_letter",
        letterChoice: choice,
      },
      choice === "forest"
        ? "💌 유리병 편지 발견! 솔숲의 등불지기 연우를 찾아가 보세요."
        : "💌 소라가 솔숲의 연우 이야기를 들려주었어요! 솔숲으로 향해보세요."
    );
  };

  const handleMeetYeonwoo = () => {
    onUpdateStory(
      {
        ...story,
        step: "met_yeonwoo",
      },
      "🔥 연우에게 솔방울 부싯돌 단서를 얻었습니다! 달빛 언덕 연못가로!"
    );
    if (currentZoneId !== "moonlight-hill-2d") {
      onGoToZone("moonlight-hill-2d");
      onClose();
    }
  };

  const handleLightLantern = (color: LanternColorKey) => {
    const spec = LANTERN_COLORS[color];
    onUpdateStory(
      {
        ...story,
        step: "lit_lantern",
        lanternColor: color,
      },
      `🏮 ${spec.emoji} [${spec.label}] 해든 등불 점화! 광장 축제등과 마이홈에 등불이 켜졌어요!`
    );
  };

  const handleCompletePledge = () => {
    const note = pledgeInput.trim() || "집 창문 열고 3분 숨 고르기 완료";
    onUpdateStory(
      {
        ...story,
        pledgeDay: today,
        pledgeNote: note,
        memoryStamps: story.memoryStamps + 1,
      },
      `🌙 오늘의 등불 약속 완료! 기억 스탬프 +1 (총 ${story.memoryStamps + 1}개 · 비교환)`
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border-2 border-amber-300 bg-[#fffaf0] text-[#3f2818] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-gradient-to-r from-amber-50 to-orange-50 px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold">
              🏮 연결 이야기 #1 — 잃어버린 해든 등불의 약속
            </h2>
            <p className="text-xs text-[#7a5d43]">
              강변시장 → 솔숲 → 달빛언덕 → 광장 & 마이홈이 하나로 이어집니다 (프로토타입)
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

        {/* 4-Step Journey Stepper */}
        <div className="grid grid-cols-4 gap-1 border-b border-[#ead9be] bg-[#faf2e2] px-4 py-2 text-center text-[10px] font-bold">
          {STEP_LABELS.map((s, idx) => {
            const done = idx < stepIdx || story.step === "lit_lantern";
            const current = idx === stepIdx && story.step !== "lit_lantern";
            return (
              <div
                key={s.id}
                className={`rounded-xl px-1.5 py-1 ${
                  done
                    ? "bg-emerald-100 text-emerald-900"
                    : current
                      ? "bg-amber-400 text-[#3f2818]"
                      : "bg-white/60 text-[#9b8268]"
                }`}
              >
                {done ? "✓" : s.num}. {s.title}
              </div>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {story.step === "not_started" && (
            <div className="space-y-3 rounded-2xl border border-amber-200 bg-white p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-amber-950">
                <span>💌</span>
                <span>1단계 · 강변 시장의 수수께끼 유리병 편지</span>
              </div>
              <p className="text-xs leading-relaxed text-[#5c4028]">
                강변 시장 산책로 돌담 아래에서 반짝이는 유리병을 주웠습니다. 안에는 낡은 쪽지가 들어 있습니다:
              </p>
              <blockquote className="rounded-xl border-l-4 border-amber-400 bg-[#fffaf0] px-3 py-2 text-xs italic text-[#4a3220]">
                “솔숲의 소나무 향기를 기억하는 이여, 등불지기 연우에게 ‘첫 번째 불씨’를 물어보라. 잃어버린 등불이 켜지는 날, 해든 광장의 밤이 환해지리라.”
              </blockquote>

              {currentZoneId !== "riverside-market-2d" && (
                <button
                  type="button"
                  onClick={() => {
                    onGoToZone("riverside-market-2d");
                    onClose();
                  }}
                  className="w-full rounded-xl border border-orange-300 bg-orange-50 py-2 text-xs font-bold text-orange-950 hover:bg-orange-100"
                >
                  📍 강변 시장 거리로 이동해 유리병 직접 보기
                </button>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => handleChooseLetter("forest")}
                  className="rounded-xl bg-[#529b79] px-3 py-2 text-xs font-bold text-white hover:bg-[#418464]"
                >
                  🔎 편지를 챙겨 솔숲 단서 추적하기
                </button>
                <button
                  type="button"
                  onClick={() => handleChooseLetter("sora")}
                  className="rounded-xl border border-[#d9c3a3] bg-[#f7ecda] px-3 py-2 text-xs font-bold text-[#3f2818] hover:bg-[#ead9be]"
                >
                  🥐 소라에게 편지 보여주고 조언 듣기
                </button>
              </div>
            </div>
          )}

          {story.step === "found_letter" && (
            <div className="space-y-3 rounded-2xl border border-emerald-200 bg-white p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-950">
                <span>🌲</span>
                <span>2단계 · 솔숲 채집길의 등불지기 ‘연우’</span>
              </div>
              <p className="text-xs leading-relaxed text-[#5c4028]">
                {story.letterChoice === "sora"
                  ? "소라가 미소 지으며 말했습니다: “그 글씨체는 솔숲의 연우 할아버지 거예요! 솔숲 채집길에 가보시면 바로 반겨주실 거예요.”"
                  : "유리병 편지를 들고 솔숲 채집길에 도착하자, 나무 그늘 아래에서 등불지기 연우가 따뜻한 미소로 맞이합니다."}
              </p>
              <blockquote className="rounded-xl border-l-4 border-emerald-400 bg-emerald-50/50 px-3 py-2 text-xs text-[#245940]">
                “오, 그 편지를 찾았구나! 어젯밤 바람에 날아간 해든 등불이 <strong>달빛 언덕 연못가</strong>에 걸려 있단다. 이 부싯돌로 불을 밝혀 주겠니? 광장으로 돌아올 땐 화면 위 ‘광장’을 누르렴.”
              </blockquote>

              <div className="flex flex-wrap gap-2">
                {currentZoneId !== "pine-forest-2d" && (
                  <button
                    type="button"
                    onClick={() => {
                      onGoToZone("pine-forest-2d");
                      onClose();
                    }}
                    className="flex-1 rounded-xl border border-lime-400 bg-lime-50 px-3 py-2 text-xs font-bold text-lime-950 hover:bg-lime-100"
                  >
                    📍 솔숲 채집길로 이동
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleMeetYeonwoo}
                  className="flex-1 rounded-xl bg-[#529b79] px-3 py-2 text-xs font-bold text-white hover:bg-[#418464]"
                >
                  🔥 {currentZoneId === "moonlight-hill-2d" ? "솔방울 부싯돌 받기" : "솔방울 부싯돌 받고 달빛 언덕으로 이동"}
                </button>
              </div>
            </div>
          )}

          {story.step === "met_yeonwoo" && (
            <div className="space-y-3 rounded-2xl border border-indigo-200 bg-white p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-indigo-950">
                <span>🏕️</span>
                <span>3단계 · 달빛 언덕에서 잃어버린 등불 점화</span>
              </div>
              <p className="text-xs leading-relaxed text-[#5c4028]">
                달빛 언덕 연못가에서 꺼져 있던 <strong>해든 등불</strong>을 찾았습니다! 어떤 빛깔의 소원을 담아 불을 붙일까요? 선택한 빛깔이 <strong>해든 마을 광장 축제등</strong>과 <strong>내 마이홈 장식</strong>에 그대로 남습니다.
              </p>

              {currentZoneId !== "moonlight-hill-2d" && (
                <button
                  type="button"
                  onClick={() => {
                    onGoToZone("moonlight-hill-2d");
                    onClose();
                  }}
                  className="w-full rounded-xl border border-indigo-300 bg-indigo-50 py-2 text-xs font-bold text-indigo-950 hover:bg-indigo-100"
                >
                  📍 달빛 언덕 캠핑장으로 이동해 등불 직접 보기
                </button>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(Object.values(LANTERN_COLORS)).map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => handleLightLantern(c.key)}
                    className="flex flex-col items-center rounded-2xl border-2 border-[#ead9be] bg-[#fffaf0] p-3 text-center transition hover:scale-[1.02] hover:border-amber-400"
                  >
                    <span
                      className="flex h-10 w-10 items-center justify-center rounded-full text-xl shadow-inner"
                      style={{ backgroundColor: `${c.hex}55` }}
                    >
                      {c.emoji}
                    </span>
                    <span className="mt-1.5 text-xs font-bold">{c.label}</span>
                    <span className="mt-0.5 text-[10px] text-[#7a5d43]">
                      {c.wishText}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {story.step === "lit_lantern" && activeColor && (
            <div className="space-y-3">
              {/* World Change Confirmation Card */}
              <div className="rounded-2xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 to-orange-50 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-bold text-amber-950">
                    🏮 {activeColor.emoji} [{activeColor.label}] 등불이 마을을 밝혔어요!
                  </div>
                  <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                    이야기 완료
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#5c4028]">
                  • <strong>해든 마을 광장</strong>: 선택한 {activeColor.label} 축제 등불 5개가 환하게 켜졌습니다.
                  <br />• <strong>내 마이홈</strong>: 집 안 식탁 옆에 나만의 등불 장식이 영구히 놓였습니다!
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onGoToZone("haedeun-town-2d");
                      onClose();
                    }}
                    className="flex-1 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-white hover:bg-amber-600"
                  >
                    🏘️ 광장 등불 보러가기
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onEnterMyHome();
                      onClose();
                    }}
                    className="flex-1 rounded-xl bg-[#529b79] px-3 py-2 text-xs font-bold text-white hover:bg-[#418464]"
                  >
                    🏠 마이홈 등불 장식 보기
                  </button>
                </div>
              </div>

              {/* Real-Life <-> Village Gentle Loop (No Spending / No GPS / No Photo Required) */}
              <div className="rounded-2xl border border-[#e5d2b5] bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-[#3f2818]">
                    🌙 마을에서 이어지는 오늘의 현실 약속 (집에서도 가능!)
                  </div>
                  <span className="rounded-full bg-[#f5e7cf] px-2 py-0.5 text-[10px] font-bold text-[#5c4028]">
                    기억 스탬프 {story.memoryStamps}개 (비교환)
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#6d5038]">
                  <strong>밖에서:</strong> 5분 밤공기 산책하기 · <strong>집에서 대안:</strong> 창문 열고 3분 숨 고르기 또는 따뜻한 물 한 잔 마시며 고마웠던 일 한 줄 적기 (결제·위치·사진 제출 불필요)
                </p>

                {pledgedToday ? (
                  <div className="mt-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                    ✓ 오늘의 약속 완료! “{story.pledgeNote}” — 내일 다시 오면 등불이 새 소식으로 반겨줍니다.
                  </div>
                ) : (
                  <div className="mt-2.5 flex gap-2">
                    <input
                      type="text"
                      maxLength={100}
                      value={pledgeInput}
                      onChange={(e) => setPledgeInput(e.target.value)}
                      placeholder="예: 창문 열고 3분 스트레칭 완료! (선택)"
                      className="flex-1 rounded-xl border border-[#d9c3a3] bg-[#fffaf0] px-3 py-1.5 text-xs outline-none focus:border-[#529b79]"
                    />
                    <button
                      type="button"
                      onClick={handleCompletePledge}
                      className="rounded-xl bg-[#529b79] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#418464]"
                    >
                      ✓ 약속 기록
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Prototype Reset Control */}
          <div className="flex items-center justify-between border-t border-[#ead9be] pt-3 text-[11px] text-[#8a6a4d]">
            <span>로컬 프로토타입 상태 (운영 DB·백엔드 미호출)</span>
            <button
              type="button"
              onClick={() => {
                setPledgeInput("");
                onUpdateStory({ ...INITIAL_LANTERN_STORY });
              }}
              className="font-semibold underline hover:text-[#3f2818]"
            >
              처음부터 다시 해보기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
