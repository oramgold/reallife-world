"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

export type MiniGameTheme = "fish" | "cook" | "woodwork";
export type MiniGameGrade = "perfect" | "good" | "nice";

interface TimingMiniGameProps {
  theme: MiniGameTheme;
  actionLabel: string;
  onComplete: (grade: MiniGameGrade) => void;
  onCancel: () => void;
}

function GradeBanner({
  grade,
  perfectText,
  goodText,
  niceText,
}: {
  grade: MiniGameGrade;
  perfectText: string;
  goodText: string;
  niceText: string;
}) {
  return (
    <div
      className={`mt-3 w-full rounded-xl py-2 text-center text-xs font-extrabold ${
        grade === "perfect"
          ? "bg-amber-400 text-[#3f2818]"
          : grade === "good"
            ? "bg-emerald-500 text-white"
            : "bg-[#efe0c6] text-[#5c4028]"
      }`}
    >
      {grade === "perfect"
        ? perfectText
        : grade === "good"
          ? goodText
          : niceText}
    </div>
  );
}

/* =========================================================================
 * 1) WOODWORK: 4-Corner Blueprint Nail Hammering (도면 위 4곳 직접 못 박기!)
 * ========================================================================= */
const NAIL_SLOTS = [
  { id: 0, label: "왼쪽 위 이음새" },
  { id: 1, label: "오른쪽 위 이음새" },
  { id: 2, label: "왼쪽 아래 이음새" },
  { id: 3, label: "오른쪽 아래 이음새" },
];

function WoodworkHammerGame({
  actionLabel,
  onComplete,
  onCancel,
}: Omit<TimingMiniGameProps, "theme">) {
  // Each of 4 corners needs 2 hammer taps to sink the nail cleanly
  const [hits, setHits] = useState<[number, number, number, number]>([0, 0, 0, 0]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [grade, setGrade] = useState<MiniGameGrade | null>(null);
  const startedAtRef = useRef<number>(0);

  useEffect(() => {
    startedAtRef.current = performance.now();
  }, []);

  const finish = useCallback(
    (finalMistakes: number) => {
      const elapsedSec = (performance.now() - startedAtRef.current) / 1000;
      const g: MiniGameGrade =
        finalMistakes === 0 && elapsedSec <= 6.5
          ? "perfect"
          : finalMistakes <= 1
            ? "good"
            : "nice";
      setGrade(g);
      onComplete(g);
    },
    [onComplete]
  );

  const handleTapSlot = (idx: number) => {
    if (grade) return;
    if (idx !== activeIdx) {
      setMistakes((m) => m + 1);
      return;
    }
    const nextHits: [number, number, number, number] = [...hits];
    nextHits[idx] = Math.min(2, nextHits[idx] + 1);
    setHits(nextHits);

    if (nextHits[idx] >= 2) {
      if (idx >= NAIL_SLOTS.length - 1) {
        finish(mistakes);
      } else {
        setActiveIdx(idx + 1);
      }
    }
  };

  return (
    <div className="rounded-2xl border-2 border-[#c8a97e] bg-[#fffaf0] p-3.5 shadow-md">
      <div className="flex items-center justify-between">
        <div className="font-bold text-[#3f2818]">
          🪵 목공방 못 박기 조립 ·{" "}
          <span className="text-[#529b79]">{actionLabel}</span>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-[#7a5d43] hover:bg-[#efe0c6]"
        >
          취소
        </button>
      </div>
      <p className="mt-1 text-[11px] text-[#7a5d43]">
        반짝이는 나무 이음새를 순서대로 2번씩 톡톡 망치질해 단단히 조립하세요!
      </p>

      {/* Wooden tabletop blueprint with 4 interactive corner joints */}
      <div className="mt-3 rounded-2xl border-2 border-[#b68b57] bg-gradient-to-br from-[#e7c798] to-[#d6ab73] p-3 shadow-inner">
        <div className="grid grid-cols-2 gap-2.5">
          {NAIL_SLOTS.map((slot, i) => {
            const h = hits[i];
            const isDone = h >= 2;
            const isActive = !grade && i === activeIdx;
            return (
              <button
                key={slot.id}
                type="button"
                disabled={Boolean(grade) || isDone}
                onClick={() => handleTapSlot(i)}
                className={`flex flex-col items-center justify-center rounded-xl border-2 py-2.5 text-xs font-bold transition active:scale-95 ${
                  isDone
                    ? "border-emerald-500 bg-emerald-100/90 text-emerald-900"
                    : isActive
                      ? "animate-pulse border-amber-500 bg-amber-50 text-[#5c3416] shadow-sm"
                      : "border-[#b68b57]/60 bg-[#f6e4c6]/80 text-[#7a5d43]"
                }`}
              >
                <span className="text-lg">
                  {isDone ? "✅" : h === 1 ? "🔨" : isActive ? "📌" : "⚪"}
                </span>
                <span className="mt-0.5 text-[10px]">{slot.label}</span>
                <span className="text-[10px] opacity-80">
                  {isDone ? "고정 완료" : `${h}/2 망치질`}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {grade && (
        <GradeBanner
          grade={grade}
          perfectText="✨ PERFECT! 흔들림 없이 완벽 조립!"
          goodText="👍 GOOD! 튼튼하게 완성!"
          niceText="🌿 NICE TRY! 정성껏 조립 완료!"
        />
      )}
    </div>
  );
}

/* =========================================================================
 * 2) COOK: 3-Step Recipe Sequence & Pot Drop (레시피 순서대로 재료 투입!)
 * ========================================================================= */
const KITCHEN_TOOLS = [
  { id: "chop", emoji: "🥕", label: "재료 손질" },
  { id: "herb", emoji: "🌿", label: "허브 넣기" },
  { id: "season", emoji: "🧂", label: "간 맞추기" },
  { id: "stir", emoji: "🥄", label: "저어주기" },
] as const;

type KitchenToolId = (typeof KITCHEN_TOOLS)[number]["id"];

const RECIPE_SEQUENCES: KitchenToolId[][] = [
  ["chop", "herb", "stir"],
  ["herb", "season", "stir"],
  ["chop", "season", "stir"],
  ["chop", "herb", "season"],
];

function CookRecipeSequenceGame({
  actionLabel,
  onComplete,
  onCancel,
}: Omit<TimingMiniGameProps, "theme">) {
  const sequence = useMemo(() => {
    const idx = actionLabel.length % RECIPE_SEQUENCES.length;
    return RECIPE_SEQUENCES[idx];
  }, [actionLabel]);

  const [stepIdx, setStepIdx] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [wrongFlash, setWrongFlash] = useState<string | null>(null);
  const [grade, setGrade] = useState<MiniGameGrade | null>(null);

  const handlePickTool = (toolId: KitchenToolId) => {
    if (grade) return;
    const expected = sequence[stepIdx];
    if (toolId !== expected) {
      setMistakes((m) => m + 1);
      setWrongFlash("순서가 달라요! 위 레시피 순서를 확인해 주세요.");
      return;
    }
    setWrongFlash(null);
    if (stepIdx >= sequence.length - 1) {
      const g: MiniGameGrade =
        mistakes === 0 ? "perfect" : mistakes === 1 ? "good" : "nice";
      setGrade(g);
      onComplete(g);
    } else {
      setStepIdx((s) => s + 1);
    }
  };

  return (
    <div className="rounded-2xl border-2 border-orange-300 bg-[#fffaf0] p-3.5 shadow-md">
      <div className="flex items-center justify-between">
        <div className="font-bold text-[#3f2818]">
          🍳 주방 레시피 순서 조리 ·{" "}
          <span className="text-[#d97736]">{actionLabel}</span>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-[#7a5d43] hover:bg-[#efe0c6]"
        >
          취소
        </button>
      </div>
      <p className="mt-1 text-[11px] text-[#7a5d43]">
        보글보글 냄비에 아래 레시피 순서대로 3단계를 눌러 넣어주세요!
      </p>

      {/* Recipe order strip */}
      <div className="mt-2.5 flex items-center justify-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50/90 px-2.5 py-2">
        {sequence.map((id, i) => {
          const tool = KITCHEN_TOOLS.find((t) => t.id === id)!;
          const done = i < stepIdx || Boolean(grade);
          const cur = i === stepIdx && !grade;
          return (
            <div key={`${id}-${i}`} className="flex items-center gap-1">
              <span
                className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                  done
                    ? "bg-emerald-500 text-white"
                    : cur
                      ? "border border-orange-400 bg-white text-orange-950 shadow-xs"
                      : "bg-orange-100/80 text-orange-800/70"
                }`}
              >
                {i + 1}. {tool.emoji} {tool.label}
              </span>
              {i < sequence.length - 1 && (
                <span className="text-[10px] text-orange-400">→</span>
              )}
            </div>
          );
        })}
      </div>

      {wrongFlash && (
        <div className="mt-1.5 text-center text-[11px] font-semibold text-rose-600">
          {wrongFlash}
        </div>
      )}

      {/* 4 Kitchen Action Buttons */}
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        {KITCHEN_TOOLS.map((tool) => (
          <button
            key={tool.id}
            type="button"
            disabled={Boolean(grade)}
            onClick={() => handlePickTool(tool.id)}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#e5d2b5] bg-white py-2.5 text-xs font-bold text-[#3f2818] shadow-xs transition hover:bg-orange-50 active:scale-95 disabled:opacity-60"
          >
            <span className="text-base">{tool.emoji}</span>
            <span>{tool.label}</span>
          </button>
        ))}
      </div>

      {grade && (
        <GradeBanner
          grade={grade}
          perfectText="✨ PERFECT! 황금 비율 풍미 완성!"
          goodText="👍 GOOD! 맛있게 완성됐어요!"
          niceText="🌿 NICE TRY! 정성 가득 한 접시!"
        />
      )}
    </div>
  );
}

/* =========================================================================
 * 3) FISH: Wait for Bobber Splash -> Rapid Reel-In Tug! (입질 반응 + 릴 연타!)
 * ========================================================================= */
const REEL_TARGET = 5;

function FishBiteReelGame({
  actionLabel,
  onComplete,
  onCancel,
}: Omit<TimingMiniGameProps, "theme">) {
  const [phase, setPhase] = useState<"waiting" | "biting" | "reeling" | "done">(
    "waiting"
  );
  const [reelCount, setReelCount] = useState(0);
  const [earlyTap, setEarlyTap] = useState(false);
  const [grade, setGrade] = useState<MiniGameGrade | null>(null);
  const biteStartRef = useRef<number>(0);

  useEffect(() => {
    if (phase !== "waiting") return;
    const waitMs = 900 + Math.floor(Math.random() * 800);
    const timer = window.setTimeout(() => {
      biteStartRef.current = performance.now();
      setPhase("biting");
    }, waitMs);
    return () => window.clearTimeout(timer);
  }, [phase]);

  const handleActionTap = () => {
    if (phase === "done") return;
    if (phase === "waiting") {
      setEarlyTap(true);
      return;
    }
    if (phase === "biting") {
      setEarlyTap(false);
      setPhase("reeling");
      setReelCount(1);
      return;
    }
    if (phase === "reeling") {
      const next = reelCount + 1;
      setReelCount(next);
      if (next >= REEL_TARGET) {
        const elapsedSec = (performance.now() - biteStartRef.current) / 1000;
        const g: MiniGameGrade =
          !earlyTap && elapsedSec <= 3.0
            ? "perfect"
            : elapsedSec <= 5.0
              ? "good"
              : "nice";
        setPhase("done");
        setGrade(g);
        onComplete(g);
      }
    }
  };

  return (
    <div className="rounded-2xl border-2 border-sky-300 bg-[#f4fbff] p-3.5 shadow-md">
      <div className="flex items-center justify-between">
        <div className="font-bold text-[#0c4a6e]">
          🎣 입질 포착 & 릴 감기 ·{" "}
          <span className="text-[#0284c7]">{actionLabel}</span>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-sky-800 hover:bg-sky-100"
        >
          취소
        </button>
      </div>

      {/* Pond visualization */}
      <div className="mt-2.5 flex flex-col items-center justify-center rounded-2xl border border-sky-200 bg-gradient-to-b from-sky-100 to-cyan-100 px-3 py-3.5 text-center">
        {phase === "waiting" && (
          <>
            <div className="text-2xl">🌊 ··· 🎈 ··· 🌊</div>
            <div className="mt-1 text-xs font-bold text-sky-900">
              찌가 쑥 가라앉을 때까지 잠시 기다려 주세요...
            </div>
            {earlyTap && (
              <div className="mt-1 text-[11px] font-semibold text-amber-700">
                아직 입질 전이에요! 물보라가 튈 때 당겨요!
              </div>
            )}
          </>
        )}

        {phase === "biting" && (
          <>
            <div className="animate-bounce text-2xl">💥🐟💦</div>
            <div className="mt-1 text-xs font-extrabold text-orange-700">
              입질이다! 지금 당겨서 릴을 감으세요!
            </div>
          </>
        )}

        {(phase === "reeling" || phase === "done") && (
          <>
            <div className="text-lg font-bold text-sky-950">
              🎣 릴 감기 진행: {reelCount} / {REEL_TARGET}
            </div>
            <div className="mt-2 flex items-center gap-1 text-lg">
              {Array.from({ length: REEL_TARGET }).map((_, idx) => (
                <span key={idx}>{idx < reelCount ? "🐟" : "🫧"}</span>
              ))}
            </div>
          </>
        )}
      </div>

      {!grade ? (
        <button
          type="button"
          onClick={handleActionTap}
          className={`mt-3 w-full rounded-xl py-2.5 text-xs font-extrabold text-white shadow-xs transition active:scale-95 ${
            phase === "waiting"
              ? "bg-sky-400 hover:bg-sky-500"
              : "bg-orange-500 hover:bg-orange-600"
          }`}
        >
          {phase === "waiting"
            ? "👀 입질 기다리는 중..."
            : phase === "biting"
              ? "💥 지금 채기!"
              : `🎣 릴 빠르게 감기! (${reelCount}/${REEL_TARGET})`}
        </button>
      ) : (
        <GradeBanner
          grade={grade}
          perfectText="✨ PERFECT! 단숨에 대어 월척!"
          goodText="👍 GOOD! 싱싱한 물고기 포획!"
          niceText="🌿 NICE TRY! 끝까지 낚아 올렸어요!"
        />
      )}
    </div>
  );
}

// The result animation belongs to one game; leaving it discards any pending action.
function GameSession({ theme, actionLabel, onComplete, onCancel }: TimingMiniGameProps) {
  const timer = useRef<number | null>(null);
  const clearPending = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useLayoutEffect(() => clearPending, [clearPending]);

  const finish = (grade: MiniGameGrade) => {
    if (timer.current !== null) return;
    timer.current = window.setTimeout(() => onComplete(grade), 420);
  };
  const cancel = () => {
    clearPending();
    onCancel();
  };
  const Game = theme === "woodwork" ? WoodworkHammerGame
    : theme === "cook" ? CookRecipeSequenceGame : FishBiteReelGame;
  return <Game actionLabel={actionLabel} onCancel={cancel} onComplete={finish} />;
}

export function TimingMiniGame(props: TimingMiniGameProps) {
  return <GameSession key={props.theme + ":" + props.actionLabel} {...props} />;
}
