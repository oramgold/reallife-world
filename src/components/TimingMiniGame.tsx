"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type MiniGameTheme = "fish" | "cook" | "woodwork";
export type MiniGameGrade = "perfect" | "good" | "nice";

interface TimingMiniGameProps {
  theme: MiniGameTheme;
  actionLabel: string;
  onComplete: (grade: MiniGameGrade) => void;
  onCancel: () => void;
}

const THEME_CONFIG: Record<
  MiniGameTheme,
  {
    icon: string;
    title: string;
    hint: string;
    trackBg: string;
    goodZoneBg: string;
    speed: number; // cycles per second
  }
> = {
  fish: {
    icon: "🎣",
    title: "강변·해변 낚시 타이밍",
    hint: "찌가 빛나는 황금 구간에 왔을 때 멈춰주세요!",
    trackBg: "bg-sky-100 border-sky-300",
    goodZoneBg: "bg-sky-300/70",
    speed: 1.15,
  },
  cook: {
    icon: "🍳",
    title: "오븐·화덕 불 조절 타이밍",
    hint: "알맞은 불 온도 구간에서 멈추면 완벽한 풍미!",
    trackBg: "bg-orange-100 border-orange-300",
    goodZoneBg: "bg-orange-300/75",
    speed: 1.25,
  },
  woodwork: {
    icon: "🪵",
    title: "목공방 대패질 타이밍",
    hint: "결에 맞춰 중앙 구간에서 멈추면 매끈하게 완성!",
    trackBg: "bg-amber-100 border-amber-300",
    goodZoneBg: "bg-emerald-300/70",
    speed: 1.2,
  },
};

export function TimingMiniGame({
  theme,
  actionLabel,
  onComplete,
  onCancel,
}: TimingMiniGameProps) {
  const cfg = THEME_CONFIG[theme];
  const markerRef = useRef<HTMLDivElement | null>(null);
  const posRef = useRef(0.5); // 0..1
  const stoppedRef = useRef(false);
  const [grade, setGrade] = useState<MiniGameGrade | null>(null);

  // Sweet spot centered at 0.50: good = [0.34, 0.66], perfect = [0.44, 0.56]
  const evaluate = useCallback(
    (pos: number): MiniGameGrade => {
      const dist = Math.abs(pos - 0.5);
      if (dist <= 0.065) return "perfect";
      if (dist <= 0.17) return "good";
      return "nice";
    },
    []
  );

  const handleStop = useCallback(() => {
    if (stoppedRef.current) return;
    stoppedRef.current = true;
    const result = evaluate(posRef.current);
    setGrade(result);
    window.setTimeout(() => {
      onComplete(result);
    }, 420);
  }, [evaluate, onComplete]);

  useEffect(() => {
    let rafId = 0;
    const startMs = performance.now();

    const tick = (nowMs: number) => {
      if (stoppedRef.current) return;
      const elapsedSec = (nowMs - startMs) / 1000;
      // Smooth sine-wave oscillation between 0.05 and 0.95 at 60fps
      const pos = 0.5 + 0.45 * Math.sin(elapsedSec * Math.PI * 2 * cfg.speed);
      posRef.current = pos;
      if (markerRef.current) {
        markerRef.current.style.left = `${(pos * 100).toFixed(2)}%`;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [cfg.speed]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        handleStop();
      } else if (e.code === "Escape") {
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleStop, onCancel]);

  return (
    <div className="rounded-2xl border-2 border-[#c8a97e] bg-[#fffaf0] p-3.5 shadow-md">
      <div className="flex items-center justify-between">
        <div className="font-bold text-[#3f2818]">
          {cfg.icon} {cfg.title} · <span className="text-[#529b79]">{actionLabel}</span>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-[#7a5d43] hover:bg-[#efe0c6]"
        >
          취소
        </button>
      </div>
      <p className="mt-1 text-[11px] text-[#7a5d43]">{cfg.hint}</p>

      {/* 60fps Timing Bar */}
      <div
        className={`relative mt-3 h-8 w-full overflow-hidden rounded-xl border ${cfg.trackBg}`}
      >
        {/* Good zone: 33%..67% */}
        <div
          className={`absolute top-0 bottom-0 ${cfg.goodZoneBg}`}
          style={{ left: "33%", width: "34%" }}
        />
        {/* Perfect golden core: 43.5%..56.5% */}
        <div
          className="absolute top-0 bottom-0 bg-amber-400/90"
          style={{ left: "43.5%", width: "13%" }}
        />
        {/* Moving marker (updated directly via ref at 60fps) */}
        <div
          ref={markerRef}
          className="absolute top-0.5 bottom-0.5 w-2.5 -translate-x-1/2 rounded-full border-2 border-white bg-[#3f2818] shadow-sm"
          style={{ left: "50%" }}
        />
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        {grade ? (
          <div
            className={`w-full rounded-xl py-2 text-center text-xs font-extrabold ${
              grade === "perfect"
                ? "bg-amber-400 text-[#3f2818]"
                : grade === "good"
                  ? "bg-emerald-500 text-white"
                  : "bg-[#efe0c6] text-[#5c4028]"
            }`}
          >
            {grade === "perfect"
              ? "✨ PERFECT! 완벽한 타이밍!"
              : grade === "good"
                ? "👍 GOOD! 깔끔하게 성공!"
                : "🌿 NICE TRY! 정성껏 완성!"}
          </div>
        ) : (
          <button
            type="button"
            onClick={handleStop}
            className="w-full rounded-xl bg-[#3f2818] py-2 text-xs font-bold text-[#fffaf0] shadow-xs transition hover:bg-[#593a24] active:scale-[0.99]"
          >
            🎯 지금 멈추기! (Space)
          </button>
        )}
      </div>
    </div>
  );
}
