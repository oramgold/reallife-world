import anchorsData from "../../../public/assets/world-atlas-v2.anchors.json";

export interface AtlasFrameMeta {
  key: string;
  originX: number;
  originY: number;
  /** Logical width in world pixels (texW / pxPerLogicalPx). */
  width: number;
  /** Logical height in world pixels (texH / pxPerLogicalPx). */
  height: number;
  /** Source texture pixel width in world-atlas-v2.png. */
  texW: number;
  /** Source texture pixel height in world-atlas-v2.png. */
  texH: number;
  /** Scale factor to render at intended logical size (1 / 3). */
  displayScale: number;
}

interface AnchorEntry {
  originX: number;
  originY: number;
  texW: number;
  texH: number;
  displayScale: number;
  logicalW: number;
  logicalH: number;
}

export const ATLAS_IMAGE_URL = "/assets/world-atlas-v2.png";
export const ATLAS_JSON_URL = "/assets/world-atlas-v2.json";
export const ATLAS_PX_PER_LOGICAL_PX = anchorsData.pxPerLogicalPx;
export const ATLAS_DISPLAY_SCALE = 1 / ATLAS_PX_PER_LOGICAL_PX;

const rawFrames = anchorsData.frames as Record<string, AnchorEntry>;

/**
 * Single high-resolution 2048x2048 texture atlas metadata (3 atlas px per logical px)
 * built directly from public/assets/world-atlas-v2.anchors.json.
 * Every sprite/tile uses setScale(ATLAS_DISPLAY_SCALE) and origin from anchors.json.
 */
export const ATLAS_FRAME_META: Record<string, AtlasFrameMeta> = Object.fromEntries(
  Object.entries(rawFrames).map(([key, entry]) => [
    key,
    {
      key,
      originX: entry.originX,
      originY: entry.originY,
      width: entry.texW / ATLAS_PX_PER_LOGICAL_PX,
      height: entry.texH / ATLAS_PX_PER_LOGICAL_PX,
      texW: entry.texW,
      texH: entry.texH,
      displayScale: ATLAS_DISPLAY_SCALE,
    },
  ])
);
