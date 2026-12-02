import * as Phaser from "phaser";
import { MAX_DPR, TARGET_FPS } from "./isoConstants";
import { BootScene } from "../scenes/BootScene";
import { WorldScene } from "../scenes/WorldScene";

export function createPhaserConfig(
  parent: HTMLElement
): Phaser.Types.Core.GameConfig {
  const dpr =
    typeof window !== "undefined"
      ? Math.min(window.devicePixelRatio || 1, MAX_DPR)
      : 1;

  return {
    type: Phaser.AUTO,
    parent,
    width: parent.clientWidth || 960,
    height: parent.clientHeight || 640,
    backgroundColor: "#f3ead8",
    antialias: true,
    roundPixels: true,
    powerPreference: "high-performance",
    scale: {
      mode: Phaser.Scale.RESIZE,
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
      batchSize: 2048,
      maxTextures: 8,
    },
    scene: [BootScene, WorldScene],
    callbacks: {
      postBoot: (game) => {
        if (game.canvas) {
          game.canvas.style.width = "100%";
          game.canvas.style.height = "100%";
          game.canvas.dataset.dpr = String(dpr);
        }
      },
    },
  };
}
