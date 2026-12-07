"use client";

import {
  CHARACTER_ROSTER,
  getCharacterSpriteUrl,
  type CharacterId,
} from "@/world/assets/characterSprites";

interface CharacterPickerModalProps {
  selectedId: CharacterId;
  onSelect: (id: CharacterId) => void;
  onClose: () => void;
}

export function CharacterPickerModal({
  selectedId,
  onSelect,
  onClose,
}: CharacterPickerModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border-2 border-[#d9c3a3] bg-[#fffaf0] text-[#3f2818] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#ead9be] bg-[#f7ecda] px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold">
              🧑 내 캐릭터 선택 ({CHARACTER_ROSTER.length}종)
            </h2>
            <p className="text-xs text-[#7a5d43]">
              원하는 캐릭터로 바로 변신해 해든 마을을 돌아다녀 보세요!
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

        <div className="grid flex-1 grid-cols-2 gap-2.5 overflow-y-auto p-4 sm:grid-cols-2">
          {CHARACTER_ROSTER.map((char) => {
            const active = char.id === selectedId;
            return (
              <button
                key={char.id}
                type="button"
                onClick={() => {
                  onSelect(char.id);
                  onClose();
                }}
                className={`flex items-center gap-3 rounded-2xl border-2 p-2.5 text-left transition active:scale-[0.98] ${
                  active
                    ? "border-amber-500 bg-amber-50 shadow-sm"
                    : "border-[#e5d2b5] bg-white hover:bg-[#fcf4e6]"
                }`}
              >
                <div
                  className="relative flex h-16 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#e5d2b5] p-0.5"
                  style={{ backgroundColor: char.outfitAccent }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={getCharacterSpriteUrl(char.id)}
                    alt={char.name}
                    className="h-full w-full object-contain drop-shadow-xs"
                  />
                  <span className="absolute right-0.5 bottom-0.5 rounded-full bg-white/95 px-1 text-[10px] shadow-xs">
                    {char.emoji}
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-[#3f2818]">
                      {char.name}
                    </span>
                    {active && (
                      <span className="rounded-full bg-amber-500 px-1.5 py-0.2 text-[9px] font-bold text-white">
                        선택됨
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-[#7a5d43]">
                    {char.tag}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
