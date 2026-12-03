import { describe, expect, it } from "vitest";
import {
  ATLAS_DISPLAY_SCALE,
  ATLAS_FRAME_META,
} from "../../assets/proceduralAtlas";
import { resolvePlayerFacingFrame } from "../../entities/PlayerAvatar";
import {
  canTriggerPortal,
  findPortalAtTile,
  getWorldMap,
  PORTAL_COOLDOWN_MS,
  WORLD_MAP_LIST,
} from "../../maps";
import { BURGER_ALLEY_MAP } from "../../maps/burgerAlley";
import { HAEDEUN_VILLAGE_MAP } from "../../maps/haedeunVillage";
import { isTileKindWalkable, type IsoMapDefinition } from "../../maps/types";
import { gridToScreen, screenToGrid, screenToTile } from "../isoMath";
import { findGridPath } from "../pathfinding";
import { createPaddedViewport, isWithinViewport } from "../viewportCuller";
import { computeEntityDepth, computeGroundDepth } from "../ySort";

function buildWalkabilityChecker(map: IsoMapDefinition) {
  const blocked = new Set<string>();
  for (const prop of map.props) {
    if (prop.solid === false) continue;
    for (let dy = 0; dy < prop.footprintY; dy++) {
      for (let dx = 0; dx < prop.footprintX; dx++) {
        blocked.add(`${prop.gx + dx},${prop.gy + dy}`);
      }
    }
  }

  return (gx: number, gy: number): boolean => {
    if (gx < 0 || gy < 0 || gx >= map.width || gy >= map.height) {
      return false;
    }
    if (!isTileKindWalkable(map.tiles[gy][gx])) {
      return false;
    }
    return !blocked.has(`${gx},${gy}`);
  };
}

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
    const isWalkable = buildWalkabilityChecker(BURGER_ALLEY_MAP);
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

describe("Haedeun Village Map & Bidirectional Portals", () => {
  it("contains all required life-loop landmarks and single-atlas frame metadata", () => {
    expect(HAEDEUN_VILLAGE_MAP.width).toBe(16);
    expect(HAEDEUN_VILLAGE_MAP.height).toBe(16);
    expect(HAEDEUN_VILLAGE_MAP.tiles.length).toBe(16);

    const kinds = new Set(HAEDEUN_VILLAGE_MAP.props.map((p) => p.kind));
    expect(kinds.has("bldg_my_home")).toBe(true);
    expect(kinds.has("bldg_workshop")).toBe(true);
    expect(kinds.has("bldg_community_kitchen")).toBe(true);
    expect(kinds.has("prop_quest_board")).toBe(true);
    expect(kinds.has("prop_garden_bed")).toBe(true);
    expect(kinds.has("prop_dining_table")).toBe(true);
    expect(kinds.has("prop_portal_arch_burger")).toBe(true);

    // Verify every prop and tile across all maps maps to an existing single-atlas frame
    for (const map of WORLD_MAP_LIST) {
      for (const prop of map.props) {
        expect(ATLAS_FRAME_META[prop.kind]).toBeDefined();
      }
      for (const row of map.tiles) {
        for (const tile of row) {
          expect(ATLAS_FRAME_META[`tile_${tile}`]).toBeDefined();
        }
      }
    }
  });

  it("routes around buildings and non-walkable water pond on Haedeun Village", () => {
    const isWalkable = buildWalkabilityChecker(HAEDEUN_VILLAGE_MAP);

    // Pond water tile must not be walkable
    expect(isWalkable(13, 13)).toBe(false);

    // Route from village spawn (7,7) to north Burger Alley portal (7,0)
    const toPortal = findGridPath(
      HAEDEUN_VILLAGE_MAP.spawn,
      { gx: 7, gy: 0 },
      HAEDEUN_VILLAGE_MAP.width,
      HAEDEUN_VILLAGE_MAP.height,
      isWalkable
    );
    expect(toPortal.length).toBeGreaterThan(0);
    expect(toPortal[toPortal.length - 1]).toEqual({ gx: 7, gy: 0 });

    // Route from spawn (7,7) to behind My Home at (2,2) for Y-sorting test
    const behindHome = findGridPath(
      HAEDEUN_VILLAGE_MAP.spawn,
      { gx: 2, gy: 2 },
      HAEDEUN_VILLAGE_MAP.width,
      HAEDEUN_VILLAGE_MAP.height,
      isWalkable
    );
    expect(behindHome.length).toBeGreaterThan(0);
    for (const step of behindHome) {
      expect(isWalkable(step.gx, step.gy)).toBe(true);
    }
  });

  it("connects Burger Alley <-> Haedeun Village portals with safe non-looping arrival spawns", () => {
    const toHaedeun = findPortalAtTile(BURGER_ALLEY_MAP, 7, 15);
    expect(toHaedeun).not.toBeNull();
    expect(toHaedeun?.targetMapId).toBe("haedeun-village");

    const toBurger = findPortalAtTile(HAEDEUN_VILLAGE_MAP, 7, 0);
    expect(toBurger).not.toBeNull();
    expect(toBurger?.targetMapId).toBe("burger-alley");

    // Every portal destination spawn must be walkable and NOT itself a portal tile
    for (const map of WORLD_MAP_LIST) {
      for (const portal of map.portals) {
        const destMap = getWorldMap(portal.targetMapId);
        const destWalkable = buildWalkabilityChecker(destMap);
        expect(destWalkable(portal.targetSpawn.gx, portal.targetSpawn.gy)).toBe(
          true
        );
        expect(
          findPortalAtTile(destMap, portal.targetSpawn.gx, portal.targetSpawn.gy)
        ).toBeNull();
      }
    }

    // Cooldown & transition guard prevents double-triggering
    expect(canTriggerPortal(true, 0)).toBe(false);
    expect(canTriggerPortal(false, PORTAL_COOLDOWN_MS)).toBe(false);
    expect(canTriggerPortal(false, 0)).toBe(true);
  });

  it("loads world-atlas-v2 with 1/3 logical scale, soft shadow, and 4-way player frames", () => {
    expect(ATLAS_DISPLAY_SCALE).toBeCloseTo(1 / 3, 6);
    expect(Object.keys(ATLAS_FRAME_META).length).toBeGreaterThanOrEqual(40);

    // Tile frames are 192x96 atlas px -> 64x32 logical px
    expect(ATLAS_FRAME_META.tile_grass.width).toBeCloseTo(64, 5);
    expect(ATLAS_FRAME_META.tile_grass.height).toBeCloseTo(32, 5);
    expect(ATLAS_FRAME_META.fx_soft_shadow).toBeDefined();
    expect(ATLAS_FRAME_META.fx_sparkle.width).toBeCloseTo(16, 5);

    // 4-way directional player frames
    expect(ATLAS_FRAME_META.player_front_right).toBeDefined();
    expect(ATLAS_FRAME_META.player_front_left).toBeDefined();
    expect(ATLAS_FRAME_META.player_back_right).toBeDefined();
    expect(ATLAS_FRAME_META.player_back_left).toBeDefined();

    expect(resolvePlayerFacingFrame(1, 1)).toBe("player_front_right");
    expect(resolvePlayerFacingFrame(-1, 1)).toBe("player_front_left");
    expect(resolvePlayerFacingFrame(1, -1)).toBe("player_back_right");
    expect(resolvePlayerFacingFrame(-1, -1)).toBe("player_back_left");
  });
});
