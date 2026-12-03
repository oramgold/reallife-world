import type { MapId, PropKind } from "../maps/types";

export interface WorldTelemetry {
  mapId: MapId;
  mapName: string;
  mapSubtitle: string;
  isTransitioning: boolean;
  fps: number;
  frameTimeMs: number;
  visibleTiles: number;
  totalTiles: number;
  visibleProps: number;
  totalProps: number;
  activeParticles: number;
  playerTile: { gx: number; gy: number };
  playerDepth: number;
  zoom: number;
  cameraFollow: boolean;
  hoveredLabel: string | null;
}

export interface WorldInteractionEvent {
  mapId: MapId;
  propId: string;
  propKind: PropKind;
  label: string;
}

export type WorldCommand =
  | { type: "zoom"; delta: number }
  | { type: "resetCamera" }
  | { type: "toggleFollow" }
  | { type: "travelToMap"; mapId: MapId };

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
