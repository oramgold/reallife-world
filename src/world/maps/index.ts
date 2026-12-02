import { BURGER_ALLEY_MAP } from "./burgerAlley";
import { HAEDEUN_VILLAGE_MAP } from "./haedeunVillage";
import type { IsoMapDefinition, MapId, MapPortalDefinition } from "./types";

export const DEFAULT_MAP_ID: MapId = "burger-alley";

export const WORLD_MAPS: Record<MapId, IsoMapDefinition> = {
  "burger-alley": BURGER_ALLEY_MAP,
  "haedeun-village": HAEDEUN_VILLAGE_MAP,
};

export const WORLD_MAP_LIST: IsoMapDefinition[] = [
  BURGER_ALLEY_MAP,
  HAEDEUN_VILLAGE_MAP,
];

/** Cooldown after map arrival to prevent accidental immediate re-triggering. */
export const PORTAL_COOLDOWN_MS = 850;

export function getWorldMap(mapId: MapId): IsoMapDefinition {
  return WORLD_MAPS[mapId];
}

export function findPortalAtTile(
  map: IsoMapDefinition,
  gx: number,
  gy: number
): MapPortalDefinition | null {
  for (const portal of map.portals) {
    for (const tile of portal.tiles) {
      if (tile.gx === gx && tile.gy === gy) {
        return portal;
      }
    }
  }
  return null;
}

export function canTriggerPortal(
  isTransitioning: boolean,
  portalCooldownMs: number
): boolean {
  return !isTransitioning && portalCooldownMs <= 0;
}
