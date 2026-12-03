import type Phaser from "phaser";
import {
  ATLAS_DISPLAY_SCALE,
  ATLAS_FRAME_META,
} from "../assets/proceduralAtlas";
import { WORLD_ATLAS_KEY } from "../config/isoConstants";
import { gridToScreen } from "../iso/isoMath";
import type { CullableBounds } from "../iso/viewportCuller";
import { computeEntityDepth } from "../iso/ySort";
import type { MapPropPlacement } from "../maps/types";

export class WorldProp {
  readonly placement: MapPropPlacement;
  readonly sprite: Phaser.GameObjects.Image;
  readonly shadow: Phaser.GameObjects.Image;
  readonly bounds: CullableBounds;

  constructor(
    scene: Phaser.Scene,
    placement: MapPropPlacement,
    originX: number,
    originY: number
  ) {
    this.placement = placement;

    const meta = ATLAS_FRAME_META[placement.kind];
    // Anchor at the geometric center of the prop's isometric footprint
    const centerGx = placement.gx + (placement.footprintX - 1) * 0.5;
    const centerGy = placement.gy + (placement.footprintY - 1) * 0.5;
    const pos = gridToScreen(centerGx, centerGy, originX, originY);
    const entityDepth = computeEntityDepth(pos.y, pos.x);

    const isBuilding = placement.footprintX >= 2 || placement.footprintY >= 2;
    const shadowScale =
      ATLAS_DISPLAY_SCALE * (isBuilding ? 1.25 : 0.48);

    this.shadow = scene.add
      .image(pos.x, pos.y + (isBuilding ? 2 : 1), WORLD_ATLAS_KEY, "fx_soft_shadow")
      .setOrigin(0.5, 0.5)
      .setScale(shadowScale)
      .setAlpha(isBuilding ? 0.36 : 0.3)
      .setDepth(entityDepth - 0.5);

    this.sprite = scene.add.image(pos.x, pos.y, WORLD_ATLAS_KEY, placement.kind);
    this.sprite.setOrigin(meta.originX, meta.originY);
    this.sprite.setScale(meta.displayScale);
    this.sprite.setDepth(entityDepth);

    // Precompute logical AABB center and half-extents (texW/3, texH/3) for O(1) viewport culling
    const visualCenterX = pos.x + (0.5 - meta.originX) * meta.width;
    const visualCenterY = pos.y + (0.5 - meta.originY) * meta.height;
    this.bounds = {
      x: visualCenterX,
      y: visualCenterY,
      halfWidth: meta.width * 0.5,
      halfHeight: meta.height * 0.5,
    };
  }

  setVisible(visible: boolean): void {
    if (this.sprite.visible !== visible) {
      this.sprite.setVisible(visible);
    }
    if (this.shadow.visible !== visible) {
      this.shadow.setVisible(visible);
    }
  }

  destroy(): void {
    this.sprite.destroy();
    this.shadow.destroy();
  }
}
