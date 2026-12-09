import * as Phaser from "phaser";
import { TILE_KEYS, TILE_VISUAL_SOURCE } from "../assets/worldAtlas2d";
import {
  ATLAS_IMAGE_URL,
  ATLAS_JSON_URL,
  ATLAS_TILE_PX,
  DONGNE_ATLAS_IMAGE_URL,
  DONGNE_ATLAS_JSON_URL,
  DONGNE_ATLAS_KEY,
  TILESET_KEY,
  WORLD_ATLAS_KEY,
} from "../config/worldConstants";
import { DIORAMA_ACTORS_KEY } from "./DioramaScene";

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: "BootScene" });
  }

  preload(): void {
    this.load.atlas(WORLD_ATLAS_KEY, ATLAS_IMAGE_URL, ATLAS_JSON_URL);
    this.load.atlas(
      DONGNE_ATLAS_KEY,
      DONGNE_ATLAS_IMAGE_URL,
      DONGNE_ATLAS_JSON_URL
    );
    this.load.atlas(
      DIORAMA_ACTORS_KEY,
      "/assets/diorama/diorama-actors.png",
      "/assets/diorama/diorama-actors.json"
    );
    this.load.image("diorama_alley_bg", "/assets/diorama/alley-bg.jpg");
    this.load.image("diorama_alley_fg", "/assets/diorama/alley-fg.png");
  }

  create(): void {
    const atlasTexture = this.textures.get(WORLD_ATLAS_KEY);
    if (atlasTexture) {
      atlasTexture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }

    const dongneTexture = this.textures.get(DONGNE_ATLAS_KEY);
    if (dongneTexture) {
      dongneTexture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }

    const dioramaActors = this.textures.get(DIORAMA_ACTORS_KEY);
    if (dioramaActors) {
      dioramaActors.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }

    // Build single runtime orthogonal tileset canvas once per GEMINI-2D-GUIDE.md (used by InteriorScene & legacy rooms)
    if (!this.textures.exists(TILESET_KEY)) {
      const tilesetCanvas = this.textures.createCanvas(
        TILESET_KEY,
        ATLAS_TILE_PX * TILE_KEYS.length,
        ATLAS_TILE_PX
      );
      if (tilesetCanvas) {
        TILE_KEYS.forEach((key, idx) => {
          const src = TILE_VISUAL_SOURCE[key];
          tilesetCanvas.drawFrame(
            src.atlasKey,
            src.frameKey,
            idx * ATLAS_TILE_PX,
            0
          );
        });
        tilesetCanvas.refresh();
        tilesetCanvas.setFilter(Phaser.Textures.FilterMode.LINEAR);
      }
    }

    this.scene.start("DioramaScene", { zoneId: "haedeun-town-2d" });
  }
}
