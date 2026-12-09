"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { DioramaHotspot } from "@/world/scenes/DioramaScene";

export function DioramaCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [activeDialogue, setActiveDialogue] = useState<DioramaHotspot | null>(
    null
  );

  useEffect(() => {
    const parent = containerRef.current;
    if (!parent) return;

    let destroyed = false;
    let gameInstance: import("phaser").Game | null = null;

    void (async () => {
      const Phaser = await import("phaser");
      const { DIORAMA_HEIGHT, DIORAMA_WIDTH, DioramaScene } = await import(
        "@/world/scenes/DioramaScene"
      );
      if (destroyed || !parent) return;

      const game = new Phaser.Game({
        type: Phaser.AUTO,
        parent,
        width: DIORAMA_WIDTH,
        height: DIORAMA_HEIGHT,
        backgroundColor: "#f3e7d3",
        antialias: true,
        scale: {
          mode: Phaser.Scale.FIT,
          autoCenter: Phaser.Scale.CENTER_BOTH,
        },
        scene: [DioramaScene],
      });

      game.registry.set("onHotspotInteract", (hotspot: DioramaHotspot) => {
        setActiveDialogue(hotspot);
      });

      gameInstance = game;
    })();

    return () => {
      destroyed = true;
      gameInstance?.destroy(true);
    };
  }, []);

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#f3e7d3] select-none">
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-left warm paper-craft HUD */}
      <div className="pointer-events-none fixed left-4 top-4 z-20 flex flex-col gap-1.5 rounded-2xl border-2 border-[#d8cbb7] bg-[#fbf6ee]/90 px-4 py-2.5 text-[#4a2f1d] shadow-md backdrop-blur-sm">
        <div className="flex items-center gap-2 text-sm font-bold">
          <span>🏘️ 우리 동네 골목길 디오라마</span>
          <span className="rounded-full bg-[#e8846b]/20 px-2 py-0.5 text-[11px] font-semibold text-[#b65a47]">
            방법 A
          </span>
        </div>
        <p className="text-xs text-[#7a5238]">
          WASD / 방향키 / 바닥 클릭 이동 · Space 점프 · E 또는 건물 클릭 대화
        </p>
      </div>

      {/* Top-right switch link */}
      <div className="fixed right-4 top-4 z-20">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#d8cbb7] bg-[#fbf6ee]/90 px-3.5 py-2 text-xs font-semibold text-[#5b3a29] shadow-sm transition hover:bg-[#f6ebd9]"
        >
          기존 타일맵으로 돌아가기
        </Link>
      </div>

      {/* Bottom dialogue card */}
      {activeDialogue && (
        <div className="fixed bottom-6 left-1/2 z-30 w-[min(92vw,540px)] -translate-x-1/2 rounded-2xl border-2 border-[#c8b59b] bg-[#fbf6ee]/95 p-4 text-[#4a2f1d] shadow-xl backdrop-blur-sm">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="rounded-lg bg-[#e8846b]/15 px-2.5 py-0.5 text-xs font-bold text-[#b65a47]">
              {activeDialogue.speaker}
            </span>
            <button
              type="button"
              onClick={() => setActiveDialogue(null)}
              className="rounded-lg px-2 py-0.5 text-xs font-semibold text-[#7a5238] hover:bg-[#efe3cf]"
            >
              닫기 ✕
            </button>
          </div>
          <p className="text-sm leading-relaxed text-[#4a2f1d]">
            {activeDialogue.dialogue}
          </p>
        </div>
      )}
    </div>
  );
}
