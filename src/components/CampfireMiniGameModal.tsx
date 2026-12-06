"use client";

import { useEffect, useRef, useState } from "react";
import type { CozyExtrasState } from "@/world/systems/photoSpots";

interface CampfireMiniGameModalProps {
  extras: CozyExtrasState;
  onFinishGame: (score: number) => void;
  onClose: () => void;
}

interface SideResult {
  side: "앞면" | "뒷면";
  roastPct: number;
  points: number;
  label: string;
}

function getMarshmallowStyle(roastPct: number): {
  bg: string;
  border: string;
  mood: string;
} {
  if (roastPct < 35) {
    return {
      bg: "bg-[#fffdf9]",
      border: "border-amber-200",
      mood: "아직 말랑하얀 상태",
    };
  }
  if (roastPct < 65) {
    return {
      bg: "bg-[#fde8c8]",
      border: "border-amber-300",
      mood: "노릇노릇 익어가는 중...",
    };
  }
  if (roastPct <= 85) {
    return {
      bg: "bg-[#eab354]",
      border: "border-amber-500",
      mood: "✨ 지금 딱 황금빛! 뒤집으세요!",
    };
  }
  return {
    bg: "bg-[#5c3a21]",
    border: "border-[#3f2818]",
    mood: "💨 살짝 탔어요!",
  };
}

export function CampfireMiniGameModal({
  extras,
  onFinishGame,
  onClose,
}: CampfireMiniGameModalProps) {
  const [phase, setPhase] = useState<"ready" | "roasting" | "done">("ready");
  const [sideIndex, setSideIndex] = useState<0 | 1>(0); // 0 = 앞면, 1 = 뒷면
  const [roastPct, setRoastPct] = useState(0); // 0..100 visual toastiness
  const [fanning, setFanning] = useState(false);
  const [results, setResults] = useState<SideResult[]>([]);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);

  // Continuous gentle roasting over fire; tapping "부채질" boosts warmth faster!
  useEffect(() => {
    if (phase !== "roasting") {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }
    lastTsRef.current = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTsRef.current) / 1000);
      lastTsRef.current = now;
      const rate = fanning ? 42 : 22; // % per second
      setRoastPct((cur) => Math.min(100, cur + dt * rate));
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [phase, fanning]);

  const startNewGame = () => {
    setResults([]);
    setSideIndex(0);
    setRoastPct(0);
    setFanning(false);
    setPhase("roasting");
  };

  const handleFlipOrFinish = () => {
    if (phase !== "roasting") return;
    const pct = Math.round(roastPct);
    const side: "앞면" | "뒷면" = sideIndex === 0 ? "앞면" : "뒷면";
    let points = 60;
    let label = "말랑 덜 익음 (+60)";
    if (pct >= 65 && pct <= 85) {
      points = 150;
      label = "✨ 완벽한 황금빛! (+150)";
    } else if (pct >= 45 && pct < 65) {
      points = 110;
      label = "🔥 노릇노릇 성공! (+110)";
    } else if (pct > 85) {
      points = 75;
      label = "💨 바삭 탄 맛도 별미! (+75)";
    }

    const nextResults = [...results, { side, roastPct: pct, points, label }];
    setResults(nextResults);
    setFanning(false);

    if (sideIndex === 0) {
      setSideIndex(1);
      setRoastPct(0);
    } else {
      const total = nextResults.reduce((acc, r) => acc + r.points, 0);
      setPhase("done");
      onFinishGame(total);
    }
  };

  const visual = getMarshmallowStyle(roastPct);
  const totalScore = results.reduce((acc, r) => acc + r.points, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border-2 border-orange-300 bg-[#fff8ee] text-[#3f2818] shadow-2xl">
        <div className="flex items-center justify-between border-b border-orange-200 bg-orange-100/80 px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold">🔥 광장 모닥불 마시멜로 굽기</h2>
            <p className="text-xs text-[#7a4b1f]">
              마시멜로 색깔이 황금빛(65~85%)이 될 때 앞·뒷면을 뒤집어 주세요!
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-orange-300 bg-white px-3 py-1 text-xs font-semibold hover:bg-orange-50"
          >
            닫기
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="flex items-center justify-between rounded-2xl border border-amber-200 bg-white px-3.5 py-2 text-xs">
            <span className="font-bold text-[#6b3410]">
              🏆 최고 기록: {extras.campfireBestScore}점
            </span>
            <span className="text-[#8a6a4d]">
              총 모닥불 쉼표 {extras.campfirePlays}회 · 교환 불가
            </span>
          </div>

          {phase === "ready" && (
            <div className="space-y-3 rounded-2xl border border-orange-200 bg-gradient-to-b from-orange-50 to-amber-50 p-5 text-center">
              <div className="text-4xl">🔥🍢✨</div>
              <div className="text-sm font-bold text-[#5c3416]">
                불꽃 위에서 마시멜로 색깔을 직접 보며 구워봐요!
              </div>
              <p className="text-xs text-[#7a5d43]">
                부채질로 불을 키우다가 황금빛이 돌 때 딱 맞춰 뒤집으면 300점 만점!
              </p>
              <button
                type="button"
                onClick={startNewGame}
                className="w-full rounded-2xl bg-[#d97736] py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#b85f25]"
              >
                🔥 굽기 시작하기!
              </button>
            </div>
          )}

          {phase === "roasting" && (
            <div className="space-y-4 rounded-2xl border border-orange-200 bg-white p-4 text-center">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-[#7a4b1f]">
                  {sideIndex === 0 ? "1단계 · 앞면 굽는 중" : "2단계 · 뒷면 굽는 중"}
                </span>
                <span className="text-orange-700">익힘 정도: {Math.round(roastPct)}%</span>
              </div>

              {/* Visual Marshmallow on Skewer over Campfire */}
              <div className="flex flex-col items-center justify-center rounded-2xl bg-gradient-to-b from-[#2b1a10] to-[#4a2614] py-5">
                <div className="flex items-center">
                  <div className="h-1.5 w-10 rounded-full bg-amber-200/80" />
                  <div
                    className={`flex h-16 w-20 items-center justify-center rounded-2xl border-4 text-xl font-bold shadow-lg transition-colors duration-150 ${visual.bg} ${visual.border}`}
                  >
                    {roastPct >= 65 && roastPct <= 85 ? "✨" : roastPct > 85 ? "💨" : "😊"}
                  </div>
                  <div className="h-1.5 w-10 rounded-full bg-amber-200/80" />
                </div>
                <div className="mt-2 text-2xl">
                  {fanning ? "🔥🔥🔥" : "🔥✨🔥"}
                </div>
                <div className="mt-1 text-xs font-bold text-amber-100">
                  {visual.mood}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onMouseDown={() => setFanning(true)}
                  onMouseUp={() => setFanning(false)}
                  onMouseLeave={() => setFanning(false)}
                  onTouchStart={() => setFanning(true)}
                  onTouchEnd={() => setFanning(false)}
                  onClick={() => setRoastPct((cur) => Math.min(100, cur + 14))}
                  className="rounded-xl border border-amber-300 bg-amber-50 py-2.5 text-xs font-bold text-amber-950 active:scale-95 hover:bg-amber-100"
                >
                  💨 부채질 (+열기)
                </button>
                <button
                  type="button"
                  onClick={handleFlipOrFinish}
                  className="rounded-xl bg-[#d97736] py-2.5 text-xs font-bold text-white shadow-sm active:scale-95 hover:bg-[#b85f25]"
                >
                  {sideIndex === 0 ? "🔄 앞면 완성·뒤집기!" : "✨ 꺼내기 완료!"}
                </button>
              </div>
            </div>
          )}

          {phase === "done" && (
            <div className="space-y-3 rounded-2xl border border-emerald-300 bg-emerald-50/80 p-4 text-center">
              <div className="text-3xl">
                {totalScore >= 260 ? "🌟🍢🌟" : totalScore >= 180 ? "🔥🍢✨" : "💨🍢"}
              </div>
              <div className="text-base font-bold text-emerald-950">
                완성! 총 {totalScore}점 / 300점
              </div>
              <div className="space-y-1 text-left text-xs text-emerald-900">
                {results.map((r) => (
                  <div
                    key={r.side}
                    className="rounded-lg bg-white/80 px-2.5 py-1 font-medium"
                  >
                    {r.side} ({r.roastPct}%) · {r.label}
                  </div>
                ))}
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={startNewGame}
                  className="flex-1 rounded-xl bg-[#d97736] py-2 text-xs font-bold text-white hover:bg-[#b85f25]"
                >
                  🔥 한 번 더 굽기
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 rounded-xl border border-emerald-300 bg-white py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-50"
                >
                  광장으로 돌아가기
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
