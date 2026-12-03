"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  GATHER_WOOD_COOLDOWN_SECONDS,
  GATHER_WOOD_DAILY_CAP_COINS,
  getApiClient,
  getAuthSession,
  subscribeAuthSession,
  type ActionRun,
  type AuthSession,
  type Effect,
  type Gathering,
  type Quantity,
  type Wallet,
} from "@/lib/api";
import {
  WorldEventBridge,
  type WorldInteractionEvent,
  type WorldTelemetry,
} from "@/world/bridge/worldEvents";
import { MAX_ACTIVE_PARTICLES } from "@/world/config/isoConstants";
import type { MapId } from "@/world/maps/types";
import { AuthLoginModal } from "./AuthLoginModal";
import { GatherWoodModal } from "./GatherWoodModal";
import { KitchenDiningModal } from "./KitchenDiningModal";
import { OrderBoardModal } from "./OrderBoardModal";
import { ReceiptSimulatorPanel } from "./ReceiptSimulatorPanel";
import { WalletHud, type ActiveModalKind } from "./WalletHud";
import { WorkshopModal } from "./WorkshopModal";

const INITIAL_TELEMETRY: WorldTelemetry = {
  mapId: "burger-alley",
  mapName: "버거 골목",
  mapSubtitle: "상업가 · Burger Alley",
  isTransitioning: false,
  fps: 60,
  frameTimeMs: 16.7,
  visibleTiles: 0,
  totalTiles: 256,
  visibleProps: 0,
  totalProps: 0,
  activeParticles: 0,
  playerTile: { gx: 7, gy: 7 },
  playerDepth: 1000,
  zoom: 1.25,
  cameraFollow: true,
  hoveredLabel: null,
};

const QUICK_TRAVEL_OPTIONS: Array<{ id: MapId; label: string }> = [
  { id: "burger-alley", label: "버거 골목" },
  { id: "haedeun-village", label: "해든 마을" },
];

function mapInteractionToModal(event: WorldInteractionEvent): ActiveModalKind {
  if (event.propKind === "prop_quest_board") return "order-board";
  if (event.propKind === "bldg_workshop") return "workshop";
  if (event.propKind === "prop_garden_bed") return "gather-wood";
  if (
    event.propKind === "bldg_community_kitchen" ||
    event.propKind === "prop_dining_table"
  ) {
    return "kitchen-dining";
  }
  return null;
}

export function WorldCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const bridgeRef = useRef<WorldEventBridge | null>(null);
  const api = useMemo(() => getApiClient(), []);

  const [telemetry, setTelemetry] = useState<WorldTelemetry>(INITIAL_TELEMETRY);
  const [showPerfPanel, setShowPerfPanel] = useState(false);

  const [authSession, setAuthSession] = useState<AuthSession | null>(() =>
    getAuthSession()
  );
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [inventory, setInventory] = useState<Quantity[]>([]);
  const [effects, setEffects] = useState<Effect[]>([]);
  const [activeModal, setActiveModal] = useState<ActiveModalKind>(null);
  const [craftRuns, setCraftRuns] = useState<ActionRun[]>([]);
  const [usedRunIds, setUsedRunIds] = useState<Set<string>>(() => new Set());
  const [gatherings, setGatherings] = useState<Gathering[]>([]);
  const [gatherCooldownUntilMs, setGatherCooldownUntilMs] = useState(0);
  const [todayGatherCoins, setTodayGatherCoins] = useState(0);
  const [gatherDailyCapReached, setGatherDailyCapReached] = useState(false);

  useEffect(() => {
    return subscribeAuthSession((next) => setAuthSession(next));
  }, []);

  const refreshPlayerState = useCallback(async () => {
    try {
      const [nextWallet, nextInv, nextEffects] = await Promise.all([
        api.getWallet(),
        api.getInventory(),
        api.listEffects(),
      ]);
      setWallet(nextWallet);
      setInventory(nextInv.items);
      setEffects(nextEffects.items);
    } catch {
      // Errors are surfaced inline inside action modals
    }
  }, [api]);

  useEffect(() => {
    void refreshPlayerState();
  }, [refreshPlayerState]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let destroyed = false;
    let gameInstance: import("phaser").Game | null = null;
    let resizeObserver: ResizeObserver | null = null;

    const bridge = new WorldEventBridge();
    bridgeRef.current = bridge;
    const unsubscribeTelemetry = bridge.onTelemetry((next) => {
      setTelemetry(next);
    });
    const unsubscribeInteraction = bridge.onInteraction((event) => {
      const targetModal = mapInteractionToModal(event);
      if (targetModal) {
        setActiveModal(targetModal);
      }
    });

    async function boot() {
      const [Phaser, { createPhaserConfig, getEffectiveDpr }] =
        await Promise.all([
          import("phaser"),
          import("@/world/config/phaserConfig"),
        ]);

      if (destroyed || !container) return;

      const config = createPhaserConfig(container);
      gameInstance = new Phaser.Game(config);
      gameInstance.registry.set("bridge", bridge);

      const syncHiDpiSize = () => {
        if (!gameInstance || !container) return;
        const dpr = getEffectiveDpr();
        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        gameInstance.registry.set("dpr", dpr);
        gameInstance.scale.resize(Math.round(w * dpr), Math.round(h * dpr));
        if (gameInstance.canvas) {
          gameInstance.canvas.style.width = "100%";
          gameInstance.canvas.style.height = "100%";
          gameInstance.canvas.dataset.dpr = String(dpr);
        }
      };

      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(() => syncHiDpiSize());
        resizeObserver.observe(container);
      }
    }

    void boot();

    return () => {
      destroyed = true;
      resizeObserver?.disconnect();
      unsubscribeTelemetry();
      unsubscribeInteraction();
      bridgeRef.current = null;
      if (gameInstance) {
        gameInstance.destroy(true);
        gameInstance = null;
      }
    };
  }, []);

  const fpsColor =
    telemetry.fps >= 55
      ? "text-emerald-700 bg-emerald-100"
      : telemetry.fps >= 40
        ? "text-amber-700 bg-amber-100"
        : "text-rose-700 bg-rose-100";

  const isHaedeun = telemetry.mapId === "haedeun-village";

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#f3ead8] select-none">
      {/* Phaser 3 2.5D Isometric Canvas */}
      <div
        ref={containerRef}
        className="h-full w-full touch-none"
        aria-label={`${telemetry.mapName} 2.5D 아이소메트릭 월드`}
      />

      {/* Top-Left: Village Title, Quick Travel Toggle, Wallet HUD & Landmark Hover Badge */}
      <div className="pointer-events-none absolute top-3 left-3 flex max-w-[300px] flex-col gap-2">
        <div className="pointer-events-auto flex items-center gap-2.5 rounded-2xl border border-[#d9c3a3] bg-[#fffaf0]/92 px-3.5 py-2 shadow-sm backdrop-blur-xs">
          <span
            className={`inline-flex h-7 w-7 items-center justify-center rounded-xl text-sm font-bold text-white shadow-xs transition-colors ${
              isHaedeun ? "bg-[#529b79]" : "bg-[#e35d49]"
            }`}
          >
            {isHaedeun ? "H" : "B"}
          </span>
          <div>
            <div className="text-sm font-bold leading-tight text-[#3f2818]">
              {telemetry.mapName}
            </div>
            <div className="text-[11px] font-medium text-[#8a6a4d]">
              {telemetry.mapSubtitle}
            </div>
          </div>
        </div>

        {/* Quick-Travel Toggle (Dev/Test & Convenience) */}
        <div
          className="pointer-events-auto flex w-fit items-center gap-1 rounded-xl border border-[#d9c3a3] bg-[#fffaf0]/92 p-1 shadow-sm backdrop-blur-xs"
          role="group"
          aria-label="지역 빠른 이동"
        >
          {QUICK_TRAVEL_OPTIONS.map((option) => {
            const active = telemetry.mapId === option.id;
            return (
              <button
                key={option.id}
                type="button"
                disabled={active || telemetry.isTransitioning}
                onClick={() =>
                  bridgeRef.current?.sendCommand({
                    type: "travelToMap",
                    mapId: option.id,
                  })
                }
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  active
                    ? option.id === "haedeun-village"
                      ? "bg-[#529b79] text-white shadow-xs"
                      : "bg-[#e35d49] text-white shadow-xs"
                    : "text-[#5c4028] hover:bg-[#f5e7cf] disabled:opacity-50"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <WalletHud
          wallet={wallet}
          inventory={inventory}
          effects={effects}
          apiMode={api.mode}
          authSession={authSession}
          onOpenModal={(modal) => setActiveModal(modal)}
        />

        {telemetry.hoveredLabel && (
          <div className="w-fit rounded-xl border border-[#e3c89e] bg-[#3f2818]/90 px-3 py-1.5 text-xs font-medium text-[#fff6e5] shadow-sm">
            {telemetry.hoveredLabel}
          </div>
        )}
      </div>

      {/* Top-Right: 60fps & Culling Telemetry HUD */}
      <div className="absolute top-3 right-3 flex flex-col items-end gap-1.5">
        <button
          type="button"
          onClick={() => setShowPerfPanel((v) => !v)}
          className="flex items-center gap-2 rounded-full border border-[#d9c3a3] bg-[#fffaf0]/92 px-3 py-1.5 text-xs font-semibold text-[#4a3220] shadow-sm backdrop-blur-xs transition hover:bg-[#fff3dc]"
        >
          <span className={`rounded-full px-2 py-0.5 font-mono text-[11px] ${fpsColor}`}>
            {telemetry.fps} FPS
          </span>
          <span>{showPerfPanel ? "성능 숨기기" : "성능 보기"}</span>
        </button>

        {showPerfPanel && (
          <div className="w-56 rounded-2xl border border-[#d9c3a3] bg-[#fffaf0]/92 p-3 text-[11px] text-[#593e2a] shadow-sm backdrop-blur-xs">
            <div className="mb-1.5 flex items-center justify-between border-b border-[#ead9be] pb-1 font-semibold text-[#3f2818]">
              <span>2.5D 렌더 계측</span>
              <span className="font-mono text-[#8a6a4d]">
                {telemetry.frameTimeMs}ms
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-y-1 font-mono text-[11px]">
              <dt className="font-sans text-[#7a5d43]">타일 컬링</dt>
              <dd className="text-right">
                {telemetry.visibleTiles}/{telemetry.totalTiles}
              </dd>
              <dt className="font-sans text-[#7a5d43]">오브젝트</dt>
              <dd className="text-right">
                {telemetry.visibleProps}/{telemetry.totalProps}
              </dd>
              <dt className="font-sans text-[#7a5d43]">파티클 상한</dt>
              <dd className="text-right">
                {telemetry.activeParticles}/{MAX_ACTIVE_PARTICLES}
              </dd>
              <dt className="font-sans text-[#7a5d43]">캐릭터 타일</dt>
              <dd className="text-right">
                ({telemetry.playerTile.gx}, {telemetry.playerTile.gy})
              </dd>
              <dt className="font-sans text-[#7a5d43]">Y-Sort 깊이</dt>
              <dd className="text-right">{telemetry.playerDepth}</dd>
              <dt className="font-sans text-[#7a5d43]">줌 배율</dt>
              <dd className="text-right">{telemetry.zoom.toFixed(2)}x</dd>
            </dl>
          </div>
        )}
      </div>

      {/* Bottom-Left: Minimal Controls Guide */}
      <div className="pointer-events-none absolute bottom-3 left-3 hidden rounded-xl border border-[#d9c3a3] bg-[#fffaf0]/88 px-3 py-1.5 text-[11px] text-[#6d5038] shadow-xs sm:block">
        타일 클릭/탭 이동 · 건물 클릭 인터랙션 · WASD/방향키 · 드래그 카메라 · 휠 줌
      </div>

      {/* Bottom-Right: Camera Controls */}
      <div className="absolute right-3 bottom-3 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => bridgeRef.current?.sendCommand({ type: "zoom", delta: 0.2 })}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#d9c3a3] bg-[#fffaf0]/92 text-base font-bold text-[#3f2818] shadow-sm transition hover:bg-[#fff0d4]"
          aria-label="확대"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => bridgeRef.current?.sendCommand({ type: "zoom", delta: -0.2 })}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#d9c3a3] bg-[#fffaf0]/92 text-base font-bold text-[#3f2818] shadow-sm transition hover:bg-[#fff0d4]"
          aria-label="축소"
        >
          −
        </button>
        <button
          type="button"
          onClick={() => bridgeRef.current?.sendCommand({ type: "toggleFollow" })}
          className={`h-9 rounded-xl border px-3 text-xs font-semibold shadow-sm transition ${
            telemetry.cameraFollow
              ? "border-[#489b86] bg-[#4f9d8f] text-white"
              : "border-[#d9c3a3] bg-[#fffaf0]/92 text-[#3f2818] hover:bg-[#fff0d4]"
          }`}
        >
          {telemetry.cameraFollow ? "추적 ON" : "추적 OFF"}
        </button>
        <button
          type="button"
          onClick={() => bridgeRef.current?.sendCommand({ type: "resetCamera" })}
          className="h-9 rounded-xl border border-[#d9c3a3] bg-[#fffaf0]/92 px-3 text-xs font-semibold text-[#3f2818] shadow-sm transition hover:bg-[#fff0d4]"
        >
          중앙
        </button>
      </div>

      {/* Life-Loop Modals */}
      {activeModal === "order-board" && (
        <OrderBoardModal
          api={api}
          craftRuns={craftRuns}
          usedRunIds={usedRunIds}
          onMarkRunUsed={(runId) =>
            setUsedRunIds((prev) => new Set(prev).add(runId))
          }
          onStateChanged={refreshPlayerState}
          onOpenWorkshop={() => setActiveModal("workshop")}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "workshop" && (
        <WorkshopModal
          api={api}
          inventory={inventory}
          effects={effects}
          craftRuns={craftRuns}
          usedRunIds={usedRunIds}
          onCraftCompleted={(run) => setCraftRuns((prev) => [run, ...prev])}
          onStateChanged={refreshPlayerState}
          onOpenOrderBoard={() => setActiveModal("order-board")}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "kitchen-dining" && (
        <KitchenDiningModal
          api={api}
          inventory={inventory}
          gatherings={gatherings}
          onGatheringUpserted={(g) =>
            setGatherings((prev) => {
              const exists = prev.some((item) => item.id === g.id);
              return exists
                ? prev.map((item) => (item.id === g.id ? g : item))
                : [g, ...prev];
            })
          }
          onStateChanged={refreshPlayerState}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "gather-wood" && (
        <GatherWoodModal
          api={api}
          inventory={inventory}
          effects={effects}
          cooldownUntilMs={gatherCooldownUntilMs}
          todayGatherCoins={todayGatherCoins}
          dailyCapReached={gatherDailyCapReached}
          onGatherSuccess={(_run, earnedCoins) => {
            setGatherCooldownUntilMs(
              Date.now() + GATHER_WOOD_COOLDOWN_SECONDS * 1000
            );
            setTodayGatherCoins((prev) => {
              const next = prev + earnedCoins;
              if (next >= GATHER_WOOD_DAILY_CAP_COINS) {
                setGatherDailyCapReached(true);
              }
              return next;
            });
          }}
          onCooldownUpdated={(untilMs, capReached) => {
            setGatherCooldownUntilMs(untilMs);
            if (capReached) {
              setGatherDailyCapReached(true);
              setTodayGatherCoins(GATHER_WOOD_DAILY_CAP_COINS);
            }
          }}
          onStateChanged={refreshPlayerState}
          onOpenWorkshop={() => setActiveModal("workshop")}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "receipt-sim" && (
        <ReceiptSimulatorPanel
          api={api}
          onStateChanged={refreshPlayerState}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "auth-login" && (
        <AuthLoginModal
          apiMode={api.mode}
          session={authSession}
          onSessionChanged={async (next) => {
            setAuthSession(next);
            if (next) {
              await refreshPlayerState();
            }
          }}
          onClose={() => setActiveModal(null)}
        />
      )}
    </div>
  );
}
