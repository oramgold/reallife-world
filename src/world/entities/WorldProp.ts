import type Phaser from "phaser";
import { ATLAS_FRAME_META } from "../assets/proceduralAtlas";
import { WORLD_ATLAS_KEY } from "../config/isoConstants";
import { gridToScreen } from "../iso/isoMath";
import type { CullableBounds } from "../iso/viewportCuller";
import { computeEntityDepth } from "../iso/ySort";
import type { MapPropPlacement } from "../maps/types";

export class WorldProp {
  readonly placement: MapPropPlacement;
  readonly sprite: Phaser.GameObjects.Image;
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

    this.sprite = scene.add.image(pos.x, pos.y, WORLD_ATLAS_KEY, placement.kind);
    this.sprite.setOrigin(meta.originX, meta.originY);
    this.sprite.setDepth(computeEntityDepth(pos.y, pos.x));

    // Precompute AABB center and half-extents for O(1) viewport culling
    const visualCenterX = pos.x + (0.5 - meta.originX) * meta.width;
    const visualCenterY = pos.y + (0.5 - meta.originY) * meta.height;
    this.bounds = {
      x: visualCenterX,
      y: visualCenterY,
      halfWidth: meta.width * 0.5,
      halfHeight: meta.height * 0.5,
    };
  }
}
