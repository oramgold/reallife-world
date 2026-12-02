import { CULL_PADDING_X, CULL_PADDING_Y } from "../config/isoConstants";

export interface WorldRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface CullableBounds {
  x: number;
  y: number;
  halfWidth: number;
  halfHeight: number;
}

/**
 * Expands the camera's visible world rectangle by padding so tall buildings,
 * signs, and tiles do not pop in at screen edges.
 */
export function createPaddedViewport(
  viewLeft: number,
  viewTop: number,
  viewWidth: number,
  viewHeight: number,
  padX = CULL_PADDING_X,
  padY = CULL_PADDING_Y
): WorldRect {
  return {
    left: viewLeft - padX,
    right: viewLeft + viewWidth + padX,
    top: viewTop - padY,
    bottom: viewTop + viewHeight + padY,
  };
}

/**
 * Fast AABB intersection check for off-screen tile/sprite culling.
 */
export function isWithinViewport(
  item: CullableBounds,
  viewport: WorldRect
): boolean {
  return !(
    item.x + item.halfWidth < viewport.left ||
    item.x - item.halfWidth > viewport.right ||
    item.y + item.halfHeight < viewport.top ||
    item.y - item.halfHeight > viewport.bottom
  );
}
