import * as Phaser from "phaser";
import { ensureWorldAtlas } from "../assets/proceduralAtlas";

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: "BootScene" });
  }

  create(): void {
    ensureWorldAtlas(this);
    this.scene.start("WorldScene");
  }
}
