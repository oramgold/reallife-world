import { describe, expect, it } from "vitest";
import {
  isTileIndexWalkable,
  TILE_KEYS,
  WORLD2D_FRAMES,
} from "../../assets/worldAtlas2d";
import { ATLAS_DISPLAY_SCALE, TILE_SIZE } from "../../config/worldConstants";
import { resolveFacing2D } from "../../entities/Actor2D";
import { ROOMS } from "../../maps/interiors";
import { HAEDEUN_VILLAGE_2D } from "../../maps/villageMap";
import {
  computeOrthoDepth,
  createPaddedViewport,
  findOrthoPath,
  footprintToFootPos,
  isWithinViewport,
  tileToWorldCenter,
  worldToTile,
} from "../orthoMath";

describe("2D Top-Down 3/4 Orthographic Engine & Atlas", () => {
  it("loads all 39 legacy + 49 dongne frame keys (88 total) with 1/3 logical scale and 48px tiles", () => {
    expect(TILE_SIZE).toBe(48);
    expect(ATLAS_DISPLAY_SCALE).toBeCloseTo(1 / 3, 6);
    expect(Object.keys(WORLD2D_FRAMES).length).toBe(88);

    for (const tileKey of TILE_KEYS) {
      expect(WORLD2D_FRAMES[tileKey]).toBeDefined();
      expect(WORLD2D_FRAMES[tileKey].logicalW).toBe(48);
      expect(WORLD2D_FRAMES[tileKey].logicalH).toBe(48);
    }

    // All outdoor map object frames exist in atlas
    for (const obj of HAEDEUN_VILLAGE_2D.objects) {
      expect(WORLD2D_FRAMES[obj.frameKey]).toBeDefined();
    }

    // All interior room furniture frames exist in atlas
    for (const room of Object.values(ROOMS)) {
      for (const f of room.furniture) {
        expect(WORLD2D_FRAMES[f.frameKey]).toBeDefined();
      }
    }
  });

  it("converts 48x48 orthogonal tile <-> world coordinates and sorts Y baselines", () => {
    const center = tileToWorldCenter(13, 9);
    expect(center).toEqual({ x: 13.5 * 48, y: 9.5 * 48 });
    expect(worldToTile(center.x, center.y)).toEqual({ tx: 13, ty: 9 });

    // Building at (3, 3) with 5x2 footprint -> baseline footY = (3+2)*48 = 240
    const bldgFoot = footprintToFootPos(3, 3, 5, 2);
    expect(bldgFoot).toEqual({ x: 5.5 * 48, y: 5 * 48 });
    const bldgDepth = computeOrthoDepth("object", bldgFoot.y);

    // Player above building (behind) sorts under building; below (in front) sorts above
    const behindDepth = computeOrthoDepth("actor", 2.5 * 48);
    const frontDepth = computeOrthoDepth("actor", 5.8 * 48);
    expect(behindDepth).toBeLessThan(bldgDepth);
    expect(frontDepth).toBeGreaterThan(bldgDepth);

    // Floor/ground layers always stay below Y-sorted objects
    const rugDepth = computeOrthoDepth("floor", 5 * 48);
    expect(rugDepth).toBeLessThan(bldgDepth);
  });

  it("resolves 4-way facing frames and culls off-screen objects", () => {
    expect(resolveFacing2D(0, 1)).toBe("char_down");
    expect(resolveFacing2D(0, -1)).toBe("char_up");
    expect(resolveFacing2D(-1, 0)).toBe("char_left");
    expect(resolveFacing2D(1, 0)).toBe("char_right");

    const vp = createPaddedViewport(0, 0, 500, 400, 96, 96);
    expect(
      isWithinViewport({ x: 200, y: 200, halfWidth: 24, halfHeight: 24 }, vp)
    ).toBe(true);
    expect(
      isWithinViewport({ x: -50, y: 200, halfWidth: 24, halfHeight: 24 }, vp)
    ).toBe(true);
    expect(
      isWithinViewport({ x: -200, y: 200, halfWidth: 24, halfHeight: 24 }, vp)
    ).toBe(false);
  });

  it("routes around buildings and water while keeping all 6 building doors and fishing pier reachable", () => {
    const blocked = new Set<string>();
    const pierWalkable = new Set<string>();

    for (const obj of HAEDEUN_VILLAGE_2D.objects) {
      const anchor = WORLD2D_FRAMES[obj.frameKey];
      const w = anchor.footprint?.w ?? 1;
      const h = anchor.footprint?.h ?? 1;
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          const key = `${obj.tx + dx},${obj.ty + dy}`;
          if (anchor.collides) blocked.add(key);
          if (
            obj.frameKey === "prop_fishing_pier" ||
            obj.frameKey === "prop_fishing_deck" ||
            obj.frameKey === "prop_bridge_wood" ||
            obj.frameKey === "prop_stepping_stones"
          ) {
            pierWalkable.add(key);
          }
        }
      }
    }

    const isWalkable = (tx: number, ty: number) => {
      if (
        tx < 0 ||
        ty < 0 ||
        tx >= HAEDEUN_VILLAGE_2D.width ||
        ty >= HAEDEUN_VILLAGE_2D.height
      ) {
        return false;
      }
      const key = `${tx},${ty}`;
      if (blocked.has(key)) return false;
      if (pierWalkable.has(key)) return true;
      return isTileIndexWalkable(HAEDEUN_VILLAGE_2D.ground[ty][tx]);
    };

    // River water outside pier is blocked; fishing pier tile (19, 19) is walkable
    expect(isWalkable(5, 20)).toBe(false);
    expect(isWalkable(19, 19)).toBe(true);

    // Every enterable building has a reachable entrance tile right below its doorTile
    const buildings = HAEDEUN_VILLAGE_2D.objects.filter((o) => o.interior);
    expect(buildings.length).toBe(6);

    for (const b of buildings) {
      const anchor = WORLD2D_FRAMES[b.frameKey];
      const doorTx = b.tx + (anchor.doorTile?.x ?? 2);
      const doorTy = b.ty + (anchor.footprint?.h ?? 2);
      expect(isWalkable(doorTx, doorTy)).toBe(true);
      expect(ROOMS[b.interior!]).toBeDefined();

      const path = findOrthoPath(
        HAEDEUN_VILLAGE_2D.spawn,
        { tx: doorTx, ty: doorTy },
        HAEDEUN_VILLAGE_2D.width,
        HAEDEUN_VILLAGE_2D.height,
        isWalkable
      );
      expect(path.length).toBeGreaterThan(0);
    }
  });

  it("connects all 3 outdoor zones via walkable tile_portal tiles and valid atlas objects", async () => {
    const { OUTDOOR_ZONES } = await import("../../maps/villageMap");
    const { TILE_INDEX } = await import("../../assets/worldAtlas2d");

    expect(Object.keys(OUTDOOR_ZONES)).toEqual([
      "haedeun-town-2d",
      "pine-forest-2d",
      "coastal-walk-2d",
      "moonlight-hill-2d",
      "riverside-market-2d",
    ]);

    for (const zone of Object.values(OUTDOOR_ZONES)) {
      expect(zone.ground.length).toBe(zone.height);
      expect(zone.ground[0].length).toBe(zone.width);
      expect(zone.portals.length).toBeGreaterThan(0);

      for (const obj of zone.objects) {
        expect(WORLD2D_FRAMES[obj.frameKey]).toBeDefined();
      }

      for (const portal of zone.portals) {
        expect(zone.ground[portal.ty][portal.tx]).toBe(TILE_INDEX.tile_portal);
        expect(isTileIndexWalkable(zone.ground[portal.ty][portal.tx])).toBe(true);
        const dest = OUTDOOR_ZONES[portal.targetZone];
        expect(dest).toBeDefined();
        expect(
          isTileIndexWalkable(dest.ground[portal.targetSpawn.ty][portal.targetSpawn.tx])
        ).toBe(true);
      }
    }
  });
});
