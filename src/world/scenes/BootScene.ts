import * as Phaser from "phaser";
import {
  CHARACTER_ROSTER,
  getCharacterTextureKey,
  preloadCharacterRosterTextures,
} from "../assets/characterSprites";
import { TILE_KEYS } from "../assets/worldAtlas2d";
import {
  ATLAS_IMAGE_URL,
  ATLAS_JSON_URL,
  ATLAS_TILE_PX,
  TILESET_KEY,
  WORLD_ATLAS_KEY,
} from "../config/worldConstants";

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: "BootScene" });
  }

  preload(): void {
    this.load.atlas(WORLD_ATLAS_KEY, ATLAS_IMAGE_URL, ATLAS_JSON_URL);
    preloadCharacterRosterTextures(this);
  }

  create(): void {
    const atlasTexture = this.textures.get(WORLD_ATLAS_KEY);
    if (atlasTexture) {
      atlasTexture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
    for (const spec of CHARACTER_ROSTER) {
      const charTex = this.textures.get(getCharacterTextureKey(spec.id));
      if (charTex) {
        charTex.setFilter(Phaser.Textures.FilterMode.LINEAR);
      }
    }

    // Build single runtime orthogonal tileset canvas once per GEMINI-2D-GUIDE.md
    if (!this.textures.exists(TILESET_KEY)) {
      const tilesetCanvas = this.textures.createCanvas(
        TILESET_KEY,
        ATLAS_TILE_PX * TILE_KEYS.length,
        ATLAS_TILE_PX
      );
      if (tilesetCanvas) {
        TILE_KEYS.forEach((key, idx) => {
          tilesetCanvas.drawFrame(WORLD_ATLAS_KEY, key, idx * ATLAS_TILE_PX, 0);
        });
        tilesetCanvas.refresh();
        tilesetCanvas.setFilter(Phaser.Textures.FilterMode.LINEAR);
      }
    }

    this.scene.start("WorldScene");
  }
}
