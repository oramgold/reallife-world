import { describe, expect, it } from "vitest";
import { BURGER_ALLEY_MAP } from "../../maps/burgerAlley";
import { gridToScreen, screenToGrid, screenToTile } from "../isoMath";
import { findGridPath } from "../pathfinding";
import { createPaddedViewport, isWithinViewport } from "../viewportCuller";
import { computeEntityDepth, computeGroundDepth } from "../ySort";

describe("2.5D Isometric Math & Y-Sorting", () => {
  it("round-trips grid <-> screen coordinates accurately", () => {
    const samples = [
      { gx: 0, gy: 0 },
      { gx: 7, gy: 7 },
      { gx: 15, gy: 3 },
      { gx: 4.5, gy: 9.25 },
    ];

    for (const s of samples) {
      const screen = gridToScreen(s.gx, s.gy, 120, 40);
      const back = screenToGrid(screen.x, screen.y, 120, 40);
      expect(back.gx).toBeCloseTo(s.gx, 6);
      expect(back.gy).toBeCloseTo(s.gy, 6);
    }

    const snapped = screenToTile(
      gridToScreen(6, 5).x + 4,
      gridToScreen(6, 5).y - 2
    );
    expect(snapped).toEqual({ gx: 6, gy: 5 });
  });

  it("sorts player behind and in front of a 2x2 building deterministically", () => {
    // Burger shop occupies (3..4, 3..4) -> center (3.5, 3.5)
    const bldgPos = gridToScreen(3.5, 3.5);
    const bldgDepth = computeEntityDepth(bldgPos.y, bldgPos.x);

    // Player behind building at (3, 2) and (2, 4)
    const behindNorth = gridToScreen(3, 2);
    const behindWest = gridToScreen(2, 4);
    expect(computeEntityDepth(behindNorth.y, behindNorth.x)).toBeLessThan(bldgDepth);
    expect(computeEntityDepth(behindWest.y, behindWest.x)).toBeLessThan(bldgDepth);

    // Player in front of building at (5, 4) and (4, 5)
    const frontEast = gridToScreen(5, 4);
    const frontSouth = gridToScreen(4, 5);
    expect(computeEntityDepth(frontEast.y, frontEast.x)).toBeGreaterThan(bldgDepth);
    expect(computeEntityDepth(frontSouth.y, frontSouth.x)).toBeGreaterThan(bldgDepth);

    // Ground tiles always stay below entities
    expect(computeGroundDepth(15, 15)).toBeLessThan(bldgDepth);
  });

  it("culls off-screen tiles and keeps padded edge items visible", () => {
    const viewport = createPaddedViewport(0, 0, 400, 300, 64, 64);

    expect(
      isWithinViewport({ x: 200, y: 150, halfWidth: 32, halfHeight: 16 }, viewport)
    ).toBe(true);

    // Slightly outside screen but within padding -> visible (no pop-in)
    expect(
      isWithinViewport({ x: -50, y: 100, halfWidth: 32, halfHeight: 16 }, viewport)
    ).toBe(true);

    // Far outside padded viewport -> culled
    expect(
      isWithinViewport({ x: -200, y: 100, halfWidth: 32, halfHeight: 16 }, viewport)
    ).toBe(false);
  });

  it("routes player around solid buildings on Burger Alley map", () => {
    const blocked = new Set<string>();
    for (const prop of BURGER_ALLEY_MAP.props) {
      if (prop.solid === false) continue;
      for (let dy = 0; dy < prop.footprintY; dy++) {
        for (let dx = 0; dx < prop.footprintX; dx++) {
          blocked.add(`${prop.gx + dx},${prop.gy + dy}`);
        }
      }
    }

    const isWalkable = (gx: number, gy: number) => !blocked.has(`${gx},${gy}`);
    // Route from spawn (7,7) to behind Burger Flagship at (3,2)
    const path = findGridPath(
      BURGER_ALLEY_MAP.spawn,
      { gx: 3, gy: 2 },
      BURGER_ALLEY_MAP.width,
      BURGER_ALLEY_MAP.height,
      isWalkable
    );

    expect(path.length).toBeGreaterThan(0);
    expect(path[path.length - 1]).toEqual({ gx: 3, gy: 2 });
    for (const step of path) {
      expect(isWalkable(step.gx, step.gy)).toBe(true);
    }
  });
});
