import type { RoomId } from "../maps/interiors";
import type { OutdoorZoneId } from "../maps/villageMap";
import type { TimeOfDay, WeatherKind } from "../systems/atmosphere";
import type { HomeLightingId } from "../systems/homeLiving";
import type { FirstTenState } from "../systems/firstTenMin";
import type {
  LanternColorKey,
  LanternStoryStep,
} from "../systems/lanternStory";

export type ActivityModalTarget =
  | "order-board"
  | "workshop"
  | "kitchen-dining"
  | "gather-wood"
  | "farm"
  | "fish"
  | "cook"
  | "errand"
  | "market"
  | "forest"
  | "beach"
  | "quests"
  | "profile"
  | "pet"
  | "npc"
  | "o2o-missions"
  | "home-study"
  | "home-kitchen"
  | "home-theme"
  | "lantern-story";

export interface VisitHomeTarget {
  spaceId: string;
  ownerName: string;
  title: string;
  width: number;
  height: number;
}

export interface WorldTelemetry {
  locationKind: "outdoor" | "interior";
  locationId: string;
  zoneId?: OutdoorZoneId;
  activeInteriorSpaceId?: string | null;
  locationName: string;
  locationSubtitle: string;
  canDecorate: boolean;
  decorateMode: boolean;
  isTransitioning: boolean;
  fps: number;
  frameTimeMs: number;
  visibleProps: number;
  totalProps: number;
  activeParticles: number;
  playerTile: { tx: number; ty: number };
  playerDepth: number;
  zoom: number;
  cameraFollow: boolean;
  hoveredLabel: string | null;
  nearbyPromptLabel?: string | null;
  activeFieldActionLabel?: string | null;
}

export type FieldActionKind =
  | "fish"
  | "gather_wood"
  | "forage_forest"
  | "forage_beach"
  | "farm_plant"
  | "farm_harvest";

export type HomeActionKind = "rest" | "read" | "cook";

export type WorldInteractionEvent =
  | {
      kind: "activity";
      activity: ActivityModalTarget;
      spaceId?: string;
      npcKey?: string;
      label?: string;
    }
  | {
      kind: "fieldActionComplete";
      actionKind: FieldActionKind;
    }
  | {
      kind: "homeActionComplete";
      actionKind: HomeActionKind;
      metaKey?: string;
    }
  | {
      kind: "placeFurniture";
      roomId: RoomId;
      spaceId: string;
      asset: string;
      tx: number;
      ty: number;
    }
  | {
      kind: "roomEntered";
      roomId: RoomId;
      spaceId: string | null;
    }
  | {
      kind: "firstTenObjectTap";
      target: "choose_feast" | "choose_lantern" | "advance";
    }
  | {
      kind: "openPostbox";
    }
  | {
      kind: "capturePhotoSpot";
      spotId: string;
    }
  | {
      kind: "openCampfire";
    }
  | {
      kind: "pickupBeachBottle";
    };

export type WorldCommand =
  | { type: "zoom"; delta: number }
  | { type: "resetCamera" }
  | { type: "toggleFollow" }
  | { type: "switchZone"; zoneId: OutdoorZoneId }
  | { type: "setPetAdopted"; adopted: boolean; species?: "dog" | "cat" }
  | { type: "setHomeLayout"; tier: number; width: number; height: number }
  | { type: "setAtmosphere"; timeOfDay: TimeOfDay; weather: WeatherKind }
  | { type: "setInputBlocked"; blocked: boolean }
  | {
      type: "setAppearance";
      tintHex: string | null;
      hatEmoji: string | null;
      titleBadge: string | null;
    }
  | { type: "showFloatingText"; text: string; color?: string }
  | { type: "triggerJump" }
  | { type: "triggerInteract" }
  | {
      type: "walkToAndAct";
      zoneId: OutdoorZoneId;
      tx: number;
      ty: number;
      onArrive:
        | { mode: "fieldAction"; actionKind: FieldActionKind; durationMs: number; label: string }
        | { mode: "modal"; activity: ActivityModalTarget };
    }
  | {
      type: "startFieldAction";
      actionKind: FieldActionKind;
      durationMs: number;
      label: string;
    }
  | {
      type: "startHomeAction";
      actionKind: HomeActionKind;
      durationMs: number;
      label: string;
      metaKey?: string;
    }
  | {
      type: "setHomeVisuals";
      floorTintHex: string | null;
      lightingId: HomeLightingId;
      platedDish: { label: string; emoji: string } | null;
    }
  | {
      type: "setFarmPlotState";
      status: "empty" | "growing" | "ready";
      remainingSec?: number;
    }
  | {
      type: "setLanternStoryState";
      step: LanternStoryStep;
      lanternColor: LanternColorKey | null;
    }
  | {
      type: "setFirstTenState";
      state: FirstTenState;
      todayKst: string;
    }
  | {
      type: "walkToFirstTenBeacon";
      tx: number;
      ty: number;
      label: string;
    }
  | {
      type: "setPostboxState";
      hasUnread: boolean;
      hasGarland: boolean;
    }
  | {
      type: "setCozyExtrasState";
      capturedSpotIds: string[];
      hasGalleryBoard: boolean;
    }
  | {
      type: "setPlayerCharacter";
      characterId: import("../assets/characterSprites").CharacterId;
    }
  | {
      type: "triggerPlayerEmote";
      emoji: string;
      npcReplyEmoji: string;
      npcReplyLine: string;
    }
  | {
      type: "setBeachBottleVisible";
      visible: boolean;
    }
  | { type: "playMeteorWish" }
  | { type: "triggerPetReaction"; emoji: string; line: string }
  | { type: "playCelebration" }
  | { type: "enterRoom"; roomId: RoomId; visitTarget?: VisitHomeTarget }
  | { type: "exitRoom" }
  | { type: "setDecorateMode"; enabled: boolean; asset?: string }
  | {
      type: "syncRoomPlacements";
      roomId: RoomId;
      spaceId: string;
      placements: Array<{ id: string; asset: string; tx: number; ty: number }>;
    }
  | {
      type: "furniturePlaced";
      spaceId: string;
      placement: { id: string; asset: string; tx: number; ty: number };
    };

type TelemetryListener = (telemetry: WorldTelemetry) => void;
type CommandListener = (command: WorldCommand) => void;
type InteractionListener = (event: WorldInteractionEvent) => void;

export class WorldEventBridge {
  private telemetryListeners = new Set<TelemetryListener>();
  private commandListeners = new Set<CommandListener>();
  private interactionListeners = new Set<InteractionListener>();

  onTelemetry(listener: TelemetryListener): () => void {
    this.telemetryListeners.add(listener);
    return () => this.telemetryListeners.delete(listener);
  }

  emitTelemetry(telemetry: WorldTelemetry): void {
    for (const listener of this.telemetryListeners) {
      listener(telemetry);
    }
  }

  onCommand(listener: CommandListener): () => void {
    this.commandListeners.add(listener);
    return () => this.commandListeners.delete(listener);
  }

  sendCommand(command: WorldCommand): void {
    for (const listener of this.commandListeners) {
      listener(command);
    }
  }

  onInteraction(listener: InteractionListener): () => void {
    this.interactionListeners.add(listener);
    return () => this.interactionListeners.delete(listener);
  }

  emitInteraction(event: WorldInteractionEvent): void {
    for (const listener of this.interactionListeners) {
      listener(event);
    }
  }
}
