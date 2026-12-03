import * as Phaser from "phaser";
import { ATLAS_IMAGE_URL, ATLAS_JSON_URL } from "../assets/proceduralAtlas";
import { WORLD_ATLAS_KEY } from "../config/isoConstants";

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: "BootScene" });
  }

  preload(): void {
    this.load.atlas(WORLD_ATLAS_KEY, ATLAS_IMAGE_URL, ATLAS_JSON_URL);
  }

  create(): void {
    const atlasTexture = this.textures.get(WORLD_ATLAS_KEY);
    if (atlasTexture) {
      atlasTexture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
    this.scene.start("WorldScene");
  }
}
