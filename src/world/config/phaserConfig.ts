import * as Phaser from "phaser";
import { MAX_DPR, TARGET_FPS } from "./worldConstants";
import { BootScene } from "../scenes/BootScene";
import { DioramaInteriorScene } from "../scenes/DioramaInteriorScene";
import { DioramaScene } from "../scenes/DioramaScene";
import { WorldScene } from "../scenes/WorldScene";

export function getEffectiveDpr(): number {
  return typeof window !== "undefined"
    ? Math.min(window.devicePixelRatio || 1, MAX_DPR)
    : 1;
}

export function createPhaserConfig(
  parent: HTMLElement
): Phaser.Types.Core.GameConfig {
  const dpr = getEffectiveDpr();
  const logicalW = parent.clientWidth || 960;
  const logicalH = parent.clientHeight || 640;

  return {
    type: Phaser.AUTO,
    parent,
    width: Math.round(logicalW * dpr),
    height: Math.round(logicalH * dpr),
    backgroundColor: "#f3e7d3",
    antialias: true,
    roundPixels: false,
    powerPreference: "high-performance",
    scale: {
      mode: Phaser.Scale.NONE,
      autoCenter: Phaser.Scale.NO_CENTER,
      zoom: 1,
    },
    fps: {
      target: TARGET_FPS,
      smoothStep: true,
    },
    render: {
      pixelArt: false,
      antialias: true,
      roundPixels: false,
      batchSize: 2048,
      maxTextures: 8,
    },
    scene: [BootScene, DioramaScene, WorldScene, DioramaInteriorScene],
    callbacks: {
      postBoot: (game) => {
        game.registry.set("dpr", dpr);
        if (game.canvas) {
          game.canvas.style.width = "100%";
          game.canvas.style.height = "100%";
          game.canvas.dataset.dpr = String(dpr);
        }
      },
    },
  };
}
