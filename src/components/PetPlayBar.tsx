"use client";

import { useState } from "react";
import type { Pet } from "@/lib/api";
import { getPetBondLevel, interactWithPet } from "@/world/systems/worldEventsPlay";

const games = [
  { action: "pet", emoji: "✋", label: "쓰다듬기" },
  { action: "treat", emoji: "🦴", label: "간식" },
  { action: "trick", emoji: "🎾", label: "재주" },
] as const;

export function PetPlayBar({ pet, onPlay }: {
  pet: Pet;
  onPlay: (emoji: string, line: string, toast: string) => void;
}) {
  const storageKey = "vica_pet_play_v1:" + pet.id;
  const [xp, setXp] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(storageKey));
      return Number.isSafeInteger(saved) && saved >= 0 ? saved : 0;
    } catch {
      return 0;
    }
  });

  return (
    <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-amber-300 bg-[#fffaf0]/95 px-2 py-1 shadow-sm">
      <span className="px-1 text-[10px] font-extrabold text-[#7a4b1f]">
        🐾 브라우저 놀이 Lv.{getPetBondLevel(xp)}
      </span>
      {games.map(game => (
        <button key={game.action} type="button" title={`반려동물 ${game.label}`}
          className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-[#4a3220] hover:bg-amber-100"
          onClick={() => {
            const result = interactWithPet(xp, game.action, pet.species);
            setXp(result.nextXp);
            try {
              localStorage.setItem(storageKey, String(result.nextXp));
            } catch { /* Play continues for this visit when storage is unavailable. */ }
            onPlay(result.emoji, result.petBubble, result.toast);
          }}>
          {game.emoji} {game.label}
        </button>
      ))}
    </div>
  );
}
