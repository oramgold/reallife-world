"use client";

import { useEffect, useRef, useState } from "react";
import type { CozyExtrasState } from "@/world/systems/photoSpots";

interface CampfireMiniGameModalProps {
  extras: CozyExtrasState;
  onFinishGame: (score: number) => void;
  onClose: () => void;
}

interface RoundLog {
  round: number;
  grade: "perfect" | "good" | "charred";
  points: number;
  label: string;
}

const TOTAL_ROUNDS = 3;

export function CampfireMiniGameModal({
  extras,
  onFinishGame,
  onClose,
}: CampfireMiniGameModalProps) {
  const [phase, setPhase] = useState<"ready" | "playing" | "done">("ready");
  const [round, setRound] = useState(1);
  const [cursor, setCursor] = useState(50); // 0..100
  const [logs, setLogs] = useState<RoundLog[]>([]);
  const [lastFlash, setLastFlash] = useState<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);

  // Smooth oscillating spark cursor during playing phase
  useEffect(() => {
    if (phase !== "playing") {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    startTimeRef.current = performance.now();
    const speed = 0.0022 + (round - 1) * 0.00055; // slightly livelier each round

    const tick = (now: number) => {
      const elapsed = now - startTimeRef.current;
      const pos = 50 + Math.sin(elapsed * speed) * 46;
      setCursor(pos);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [phase, round]);

  const startNewGame = () => {
    setLogs([]);
    setRound(1);
    setLastFlash(null);
    setPhase("playing");
  };

  const handleToastTap = () => {
    if (phase !== "playing") return;
    const dist = Math.abs(cursor - 50);
    let entry: RoundLog;
    if (dist <= 11) {
      entry = {
        round,
        grade: "perfect",
        points: 100,
        label: "✨ 완벽한 황금 마시멜로! (+100)",
      };
    } else if (dist <= 24) {
      entry = {
        round,
        grade: "good",
        points: 70,
        label: "🔥 노릇노릇 성공! (+70)",
      };
    } else {
      entry = {
        round,
        grade: "charred",
        points: 35,
        label: "💨 살짝 탔지만 정겨워! (+35)",
      };
    }

    const nextLogs = [...logs, entry];
    setLogs(nextLogs);
    setLastFlash(entry.label);

    if (round >= TOTAL_ROUNDS) {
      const total = nextLogs.reduce((acc, item) => acc + item.points, 0);
      setPhase("done");
      onFinishGame(total);
    } else {
      setRound((r) => r + 1);
    }
  };

  const totalScore = logs.reduce((acc, item) => acc + item.points, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border-2 border-orange-300 bg-[#fff8ee] text-[#3f2818] shadow-2xl">
        <div className="flex items-center justify-between border-b border-orange-200 bg-orange-100/80 px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold">🔥 광장 모닥불 마시멜로 굽기</h2>
            <p className="text-xs text-[#7a4b1f]">
              불꽃이 가운데 황금 구역에 올 때 딱 맞춰 탭해 보세요! (3라운드)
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
              총 모닥불 쉼표 {extras.campfirePlays}회 · 교환 불가 미니게임
            </span>
          </div>

          {phase === "ready" && (
            <div className="space-y-3 rounded-2xl border border-orange-200 bg-gradient-to-b from-orange-50 to-amber-50 p-5 text-center">
              <div className="text-4xl">🔥🍢✨</div>
              <div className="text-sm font-bold text-[#5c3416]">
                타닥타닥 모닥불 앞에서 잠깐 쉬어갈까요?
              </div>
              <p className="text-xs text-[#7a5d43]">
                3번 연속 황금 타이밍에 맞추면 300점 만점 황금 마시멜로가 완성돼요!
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

          {phase === "playing" && (
            <div className="space-y-4 rounded-2xl border border-orange-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-[#7a4b1f]">
                  라운드 {round} / {TOTAL_ROUNDS}
                </span>
                <span className="text-emerald-700">현재 점수: {totalScore}점</span>
              </div>

              {/* Rhythm Gauge */}
              <div className="relative h-10 overflow-hidden rounded-full border-2 border-[#d9c3a3] bg-[#3f2818]">
                {/* Good zone */}
                <div
                  className="absolute inset-y-0 bg-amber-400/45"
                  style={{ left: "26%", width: "48%" }}
                />
                {/* Golden sweet spot */}
                <div
                  className="absolute inset-y-0 bg-yellow-300/85"
                  style={{ left: "39%", width: "22%" }}
                />
                {/* Moving spark indicator */}
                <div
                  className="absolute top-1/2 h-8 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-orange-500 shadow-md"
                  style={{ left: `${cursor}%` }}
                />
              </div>

              {lastFlash && (
                <div className="text-center text-xs font-bold text-orange-700">
                  {lastFlash}
                </div>
              )}

              <button
                type="button"
                onClick={handleToastTap}
                className="w-full rounded-2xl bg-[#d97736] py-3 text-sm font-bold text-white shadow-md active:scale-[0.98] hover:bg-[#b85f25]"
              >
                🔥 딱 맞게 굽기!
              </button>
            </div>
          )}

          {phase === "done" && (
            <div className="space-y-3 rounded-2xl border border-emerald-300 bg-emerald-50/80 p-4 text-center">
              <div className="text-3xl">
                {totalScore >= 270 ? "🌟🍢🌟" : totalScore >= 180 ? "🔥🍢✨" : "💨🍢"}
              </div>
              <div className="text-base font-bold text-emerald-950">
                완성! 총 {totalScore}점 / 300점
              </div>
              <div className="space-y-1 text-left text-xs text-emerald-900">
                {logs.map((l) => (
                  <div
                    key={l.round}
                    className="rounded-lg bg-white/80 px-2.5 py-1 font-medium"
                  >
                    {l.round}라운드 · {l.label}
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
