"use client";

import {
  getSkillKoreanLabel,
  getSkillUnlockLabel,
  SKILL_XP_PER_LEVEL,
  type SkillSummary,
} from "@/lib/api";

interface ProfileModalProps {
  skills: SkillSummary[];
  totalXp: number;
  characterLevel: number;
  onClose: () => void;
}

const SKILL_ICON: Record<string, string> = {
  foraging: "🌲",
  farming: "🥕",
  fishing: "🎣",
  cooking: "🍳",
  woodwork: "🪵",
};

export function ProfileModal({
  skills,
  totalXp,
  characterLevel,
  onClose,
}: ProfileModalProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c1d12]/45 p-3 backdrop-blur-[1px]">
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-4 py-3">
          <div>
            <h2 className="text-base font-bold">캐릭터 성장 프로필</h2>
            <p className="text-[11px] text-[#7a5d43]">
              캐릭터 Lv.{characterLevel} (누적 XP {totalXp}) · 스킬 {SKILL_XP_PER_LEVEL} XP당 1레벨 · Lv.3 숙련 해금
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

        <div className="flex-1 space-y-2.5 overflow-y-auto p-4 text-xs">
          {skills.map((s) => {
            const xpInLevel = s.xp % SKILL_XP_PER_LEVEL;
            const pct = Math.min(
              100,
              Math.round((xpInLevel / SKILL_XP_PER_LEVEL) * 100)
            );
            const nextUnlock = getSkillUnlockLabel(s.skill, s.level);

            return (
              <div
                key={s.skill}
                className="rounded-xl border border-[#e5d2b5] bg-white p-3 shadow-2xs"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-base">
                      {SKILL_ICON[s.skill] ?? "⭐"}
                    </span>
                    <span className="text-sm font-bold text-[#3f2818]">
                      {getSkillKoreanLabel(s.skill)}
                    </span>
                    <span className="rounded-full bg-[#529b79] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      Lv.{s.level}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-[#6d5038]">
                    {xpInLevel} / {SKILL_XP_PER_LEVEL} XP (총 {s.xp})
                  </span>
                </div>

                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#efe3cf]">
                  <div
                    className="h-full rounded-full bg-[#529b79] transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#7a5d43]">
                  <span>다음 레벨 해금:</span>
                  <span className="font-semibold text-[#4a3220]">
                    ✨ {nextUnlock}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
