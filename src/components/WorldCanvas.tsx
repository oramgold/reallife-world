"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiClientError,
  formatApiError,
  BAKERY_SPACE_ID,
  BEACH_WALK_SPACE_ID,
  BURGER_SHOP_SPACE_ID,
  createIdempotencyKey,
  DECORATE_FURNITURE_ASSETS,
  FARM_HARVEST_WAIT_SECONDS,
  FARM_SPACE_ID,
  FISH_CAST_COOLDOWN_SECONDS,
  FISHING_PIER_SPACE_ID,
  FOREST_TRAIL_SPACE_ID,
  formatAssetLabel,
  GATHER_WOOD_COOLDOWN_SECONDS,
  GATHER_WOOD_DAILY_CAP_COINS,
  getApiClient,
  getAuthSession,
  getSkillKoreanLabel,
  HAEDEUN_MARKET_SPACE_ID,
  HOME_TIER_SPECS,
  PLAZA_STAGE_SPACE_ID,
  subscribeAuthSession,
  type ActionRun,
  type AuthSession,
  type Effect,
  type FestivalProgress,
  type Gathering,
  type GrowthHome,
  type Pet,
  type Quantity,
  type Quest,
  type SkillSummary,
  type Wallet,
  type WardrobeState,
} from "@/lib/api";
import {
  WorldEventBridge,
  type FieldActionKind,
  type HomeActionKind,
  type WorldTelemetry,
} from "@/world/bridge/worldEvents";
import { BASE_ZOOM, MAX_ACTIVE_PARTICLES } from "@/world/config/worldConstants";
import type { RoomId } from "@/world/maps/interiors";
import type { OutdoorZoneId } from "@/world/maps/villageMap";
import {
  getAtmosphereVisuals,
  getNextTimeOfDay,
  getNextWeather,
  resolveRealtimeTimeOfDay,
  type TimeOfDay,
  type WeatherKind,
} from "@/world/systems/atmosphere";
import {
  HOME_BOOKS,
  HOME_DISHES,
  HOME_THEME_PRESETS,
  INITIAL_HOME_LIVING,
  type HomeBookKey,
  type HomeDishKey,
  type HomeLivingState,
} from "@/world/systems/homeLiving";
import type { SetHomeThemeRequest } from "@/lib/api";
import {
  advanceFirstTenState,
  carePlazaProp,
  getEffectiveKstDay,
  getFirstTenActiveSpec,
  INITIAL_FIRST_TEN,
  loadFirstTenState,
  observeAdventureDay,
  recordRealLifeConnection,
  saveFirstTenState,
  startOtherBranch,
  type FirstTenBranch,
  type FirstTenState,
} from "@/world/systems/firstTenMin";
import {
  INITIAL_LANTERN_STORY,
  loadLanternStory,
  saveLanternStory,
  type LanternStoryState,
} from "@/world/systems/lanternStory";
import { soundEngine } from "@/world/systems/soundEngine";
import { ActivityModal, type ActivityTab } from "./ActivityModal";
import { AuthLoginModal } from "./AuthLoginModal";
import { BulletinModal } from "./BulletinModal";
import { CodexModal } from "./CodexModal";
import { CouponModal } from "./CouponModal";
import { FirstTenGuideBar } from "./FirstTenGuideBar";
import { FleaMarketModal } from "./FleaMarketModal";
import { GatherWoodModal } from "./GatherWoodModal";
import { HomeLivingModal, type HomeModalTab } from "./HomeLivingModal";
import { KitchenDiningModal } from "./KitchenDiningModal";
import { LanternStoryModal } from "./LanternStoryModal";
import { NeighborVisitsModal } from "./NeighborVisitsModal";
import { NpcModal } from "./NpcModal";
import { O2oMissionModal } from "./O2oMissionModal";
import { OrderBoardModal } from "./OrderBoardModal";
import { PetPlayBar } from "./PetPlayBar";
import { PetModal } from "./PetModal";
import { ProfileModal } from "./ProfileModal";
import { VillageLife, LifeEcho, lifeRoom } from "./VillageLife";
import { MissionReminder, ReturnMissions } from "./ReturnMissions";
import { QuestModal } from "./QuestModal";
import { QuestTrackerHud } from "./QuestTrackerHud";
import { ReceiptSimulatorPanel } from "./ReceiptSimulatorPanel";
import {
  BottomGameDock,
  WalletHud,
  type ActiveModalKind,
} from "./WalletHud";
import {
  hasFriendshipGarland,
  hasUnreadLetterToday,
  INITIAL_POSTBOX_STATE,
  loadPostboxState,
  savePostboxState,
  submitLetterReply,
  type DailyVillagerLetter,
  type PostboxState,
} from "@/world/systems/villagerPostbox";
import {
  capturePhotoSpot,
  hasAllFivePhotos,
  INITIAL_COZY_EXTRAS,
  loadCozyExtrasState,
  PHOTO_SPOTS,
  recordCampfireRoundResult,
  saveCozyExtrasState,
  type CozyExtrasState,
} from "@/world/systems/photoSpots";
import {
  CHARACTER_ROSTER,
  loadSelectedCharacterId,
  saveSelectedCharacterId,
  type CharacterId,
} from "@/world/assets/characterSprites";
import {
  EMOTE_OPTIONS,
  hasBeachBottleToday,
  hasFortuneCookieToday,
  INITIAL_WORLD_EVENTS_PLAY,
  loadWorldEventsPlayState,
  makeShootingStarWish,
  openFortuneCookie,
  pickupBeachBottle,
  saveWorldEventsPlayState,
  soakInOnsen,
  type BeachBottleNote,
  type EmoteSpec,
  type WorldEventsPlayState,
} from "@/world/systems/worldEventsPlay";
import { CampfireMiniGameModal } from "./CampfireMiniGameModal";
import { CharacterPickerModal } from "./CharacterPickerModal";
import { PhotoAlbumModal } from "./PhotoAlbumModal";
import { VillagerPostboxModal } from "./VillagerPostboxModal";
import { WardrobeModal } from "./WardrobeModal";
import { WorkshopModal } from "./WorkshopModal";
import { WorldMapModal } from "./WorldMapModal";

const INITIAL_TELEMETRY: WorldTelemetry = {
  locationKind: "outdoor",
  locationId: "haedeun-town-2d",
  zoneId: "haedeun-town-2d",
  locationName: "해든 마을 광장",
  locationSubtitle: "동: 솔숲 · 남: 해변 · 북: 달빛 언덕 · 서: 강변 시장 연결",
  canDecorate: false,
  decorateMode: false,
  isTransitioning: true,
  fps: 60,
  frameTimeMs: 16.7,
  visibleProps: 0,
  totalProps: 0,
  activeParticles: 0,
  playerTile: { tx: 13, ty: 9 },
  playerDepth: 480,
  zoom: BASE_ZOOM,
  cameraFollow: true,
  hoveredLabel: null,
};

const QUICK_ZONES: Array<{ id: OutdoorZoneId; label: string }> = [
  { id: "haedeun-town-2d", label: "🏘️ 광장" },
  { id: "moonlight-hill-2d", label: "🏕️ 달빛언덕" },
  { id: "riverside-market-2d", label: "🏮 강변시장" },
  { id: "pine-forest-2d", label: "🌲 솔숲" },
  { id: "coastal-walk-2d", label: "🐚 해변" },
  { id: "sakura-onsen-2d", label: "♨️ 옆동네" },
  { id: "starlight-station-2d", label: "🚂 별빛역" },
];

const QUICK_ROOMS: Array<{ id: RoomId; label: string }> = [
  { id: "interior_my_home", label: "마이홈" },
  { id: "interior_workshop", label: "목공방" },
  { id: "interior_burger_shop", label: "버거집" },
  { id: "interior_bakery", label: "베이커리" },
  { id: "interior_cafe", label: "카페" },
];

function isActivityTab(kind: ActiveModalKind): kind is ActivityTab {
  return (
    kind === "farm" ||
    kind === "fish" ||
    kind === "cook" ||
    kind === "errand" ||
    kind === "market" ||
    kind === "forest" ||
    kind === "beach"
  );
}

export function WorldCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const bridgeRef = useRef<WorldEventBridge | null>(null);
  const prevSkillLevelsRef = useRef<Map<string, number>>(new Map());
  const api = useMemo(() => getApiClient(), []);

  const [telemetry, setTelemetry] = useState<WorldTelemetry>(INITIAL_TELEMETRY);
  const [showPerfPanel, setShowPerfPanel] = useState(false);

  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [inventory, setInventory] = useState<Quantity[]>([]);
  const [effects, setEffects] = useState<Effect[]>([]);
  const [myHomeSpaceId, setMyHomeSpaceId] = useState<string | null>(null);

  // 0007 QuestPage state (GET /v1/quests)
  const [questDay, setQuestDay] = useState("");
  const [quests, setQuests] = useState<Quest[]>([]);
  const [totalXp, setTotalXp] = useState(0);
  const [characterLevel, setCharacterLevel] = useState(1);
  const [skills, setSkills] = useState<SkillSummary[]>([]);
  const [pet, setPet] = useState<Pet | null>(null);
  const [home, setHome] = useState<GrowthHome>({
    id: "",
    tier: 1,
    width: HOME_TIER_SPECS[1].width,
    height: HOME_TIER_SPECS[1].height,
    next_cost: {
      coins: HOME_TIER_SPECS[2].costCoins,
      wood: HOME_TIER_SPECS[2].costWood,
    },
  });
  const [festival, setFestival] = useState<FestivalProgress | null>(null);

  const [claimingQuestId, setClaimingQuestId] = useState<string | null>(null);
  const [contributingFestival, setContributingFestival] = useState(false);
  const [questErrorMsg, setQuestErrorMsg] = useState<string | null>(null);
  const [upgradingHome, setUpgradingHome] = useState(false);
  const [celebrationToast, setCelebrationToast] = useState<string | null>(null);

  const [activeModal, setActiveModal] = useState<ActiveModalKind>(null);
  const [guestbookSpaceId, setGuestbookSpaceId] = useState<string | null>(null);
  const [selectedNpcKey, setSelectedNpcKey] = useState<string | null>(null);
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>("morning");
  const [weather, setWeather] = useState<WeatherKind>("clear");
  const [soundMuted, setSoundMuted] = useState<boolean>(false);
  const [bgmOff, setBgmOff] = useState<boolean>(false);
  const [homeLiving, setHomeLiving] = useState<HomeLivingState>(
    INITIAL_HOME_LIVING
  );
  const [homeLivingBusy, setHomeLivingBusy] = useState(false);
  const [homeLivingError, setHomeLivingError] = useState<string | null>(null);
  const [homeLivingRetry, setHomeLivingRetry] = useState<
    | { kind: "rest"; spaceId: string | null; idempotencyKey: string }
    | {
        kind: "read";
        spaceId: string | null;
        bookKey: HomeBookKey;
        idempotencyKey: string;
      }
    | {
        kind: "cook";
        spaceId: string | null;
        dishKey: HomeDishKey;
        idempotencyKey: string;
      }
    | {
        kind: "theme";
        spaceId: string | null;
        body: SetHomeThemeRequest;
        idempotencyKey: string;
      }
    | { kind: "undo"; spaceId: string | null; idempotencyKey: string }
    | null
  >(null);
  const homeLivingGenRef = useRef(0);
  const homeLivingWriteRevision = useRef(0);
  const homeLivingInFlightRef = useRef(false);
  const pendingHomeActionRef = useRef<{
    gen: number;
    idempotencyKey: string;
  } | null>(null);

  const [hudCompact, setHudCompact] = useState(false);

  const toggleHudCompact = useCallback(() => {
    soundEngine.playClick();
    setHudCompact((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("vica_hud_compact_v1", next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  // Client-only hydration for sound toggles, auth session & compact HUD preference (prevents React #418 SSR/CSR mismatch)
  useEffect(() => {
    setSoundMuted(soundEngine.isMuted());
    setBgmOff(soundEngine.isBgmOff());
    setAuthSession(getAuthSession());
    try {
      setHudCompact(window.localStorage.getItem("vica_hud_compact_v1") === "1");
    } catch {
      // ignore storage errors
    }
  }, []);

  // Account switch / logout safety: invalidate in-flight living requests & clear state
  useEffect(() => {
    homeLivingGenRef.current += 1;
    homeLivingInFlightRef.current = false;
    pendingHomeActionRef.current = null;
    setHomeLivingBusy(false);
    setHomeLivingError(null);
    setHomeLivingRetry(null);
    setPet(null);
    setMyHomeSpaceId(null);
    setHomeLiving(INITIAL_HOME_LIVING);
    setActiveModal((cur) =>
      cur === "pet" || cur === "home-study" || cur === "home-kitchen" || cur === "home-theme"
        ? null
        : cur
    );
    bridgeRef.current?.sendCommand({
      type: "setHomeVisuals",
      floorTintHex: INITIAL_HOME_LIVING.floorTintHex,
      lightingId: INITIAL_HOME_LIVING.lightingId,
      platedDish: null,
    });
  }, [api, authSession?.userId, authSession?.accessToken]);
  const [lanternStory, setLanternStory] = useState<LanternStoryState>(
    INITIAL_LANTERN_STORY
  );
  const [firstTen, setFirstTen] = useState<FirstTenState>(INITIAL_FIRST_TEN);
  const [postbox, setPostbox] = useState<PostboxState>(INITIAL_POSTBOX_STATE);
  const [cozyExtras, setCozyExtras] = useState<CozyExtrasState>(
    INITIAL_COZY_EXTRAS
  );
  const [selectedCharId, setSelectedCharId] = useState<CharacterId>("sora");
  const [worldEventsPlay, setWorldEventsPlay] = useState<WorldEventsPlayState>(
    INITIAL_WORLD_EVENTS_PLAY
  );
  const [activeBottleNote, setActiveBottleNote] =
    useState<BeachBottleNote | null>(null);
  const [activeFortune, setActiveFortune] = useState<string | null>(null);
  const [todayKst, setTodayKst] = useState<string>("");

  useEffect(() => {
    setLanternStory(loadLanternStory());
    setFirstTen(loadFirstTenState());
    setPostbox(loadPostboxState());
    setCozyExtras(loadCozyExtrasState());
    setSelectedCharId(loadSelectedCharacterId());
    setWorldEventsPlay(loadWorldEventsPlayState());
    return observeAdventureDay(setTodayKst);
  }, []);
  const [craftRuns, setCraftRuns] = useState<ActionRun[]>([]);
  const [usedRunIds, setUsedRunIds] = useState<Set<string>>(() => new Set());
  const [gatherings, setGatherings] = useState<Gathering[]>([]);
  const [gatherCooldownUntilMs, setGatherCooldownUntilMs] = useState(0);
  const [todayGatherCoins, setTodayGatherCoins] = useState(0);
  const [gatherDailyCapReached, setGatherDailyCapReached] = useState(false);
  const [fishCooldownUntilMs, setFishCooldownUntilMs] = useState(0);
  const [farmHarvestReadyAtMs, setFarmHarvestReadyAtMs] = useState(0);
  const [errandDeliverReadyAtMs, setErrandDeliverReadyAtMs] = useState(0);

  // My Home Decorate Mode UI state
  const [selectedFurniture, setSelectedFurniture] = useState<string>("ITEM_TABLE");
  const [decorateNotice, setDecorateNotice] = useState<string | null>(null);

  // Use the browser clock after the statically rendered HUD has hydrated.
  useEffect(() => {
    setTimeOfDay(resolveRealtimeTimeOfDay());
  }, []);

  const atmosphereVisuals = useMemo(
    () => getAtmosphereVisuals(timeOfDay, weather),
    [timeOfDay, weather]
  );

  const applyWardrobeAppearance = useCallback((state: WardrobeState) => {
    const outfit = state.items.find((i) => i.key === state.equipped.outfit_key);
    const hat = state.equipped.hat_key
      ? state.items.find((i) => i.key === state.equipped.hat_key)
      : null;
    bridgeRef.current?.sendCommand({
      type: "setAppearance",
      tintHex: outfit?.tint_hex ?? null,
      hatEmoji: hat?.badge_emoji ?? null,
      titleBadge: state.equipped.title_badge ?? null,
    });
  }, []);

  useEffect(() => {
    bridgeRef.current?.sendCommand({
      type: "setAtmosphere",
      timeOfDay,
      weather,
    });
    soundEngine.setTimeOfDay(timeOfDay);
    soundEngine.setWeatherAmbience(weather);
  }, [timeOfDay, weather]);

  useEffect(() => {
    bridgeRef.current?.sendCommand({
      type: "setInputBlocked",
      blocked: activeModal !== null,
    });
  }, [activeModal]);

  useEffect(() => {
    if (telemetry.locationId !== "interior_my_home") return;
    bridgeRef.current?.sendCommand({
      type: "setHomeVisuals",
      floorTintHex: homeLiving.floorTintHex,
      lightingId: homeLiving.lightingId,
      platedDish: homeLiving.platedDish
        ? {
            label: homeLiving.platedDish.label,
            emoji: homeLiving.platedDish.emoji,
          }
        : null,
    });
  }, [
    homeLiving.floorTintHex,
    homeLiving.lightingId,
    homeLiving.platedDish,
    telemetry.locationId,
  ]);

  useEffect(() => {
    if (telemetry.isTransitioning) return;
    bridgeRef.current?.sendCommand({
      type: "setLanternStoryState",
      step: lanternStory.step,
      lanternColor: lanternStory.lanternColor,
    });
  }, [lanternStory.step, lanternStory.lanternColor, telemetry.locationId, telemetry.isTransitioning]);

  useEffect(() => {
    if (!todayKst || telemetry.isTransitioning) return;
    bridgeRef.current?.sendCommand({
      type: "setFirstTenState",
      state: firstTen,
      todayKst,
    });
  }, [firstTen, todayKst, telemetry.locationId, telemetry.zoneId, telemetry.isTransitioning]);

  useEffect(() => {
    if (!todayKst || telemetry.isTransitioning) return;
    bridgeRef.current?.sendCommand({
      type: "setPostboxState",
      hasUnread: hasUnreadLetterToday(postbox, todayKst),
      hasGarland: hasFriendshipGarland(postbox),
    });
  }, [postbox, todayKst, telemetry.locationId, telemetry.zoneId, telemetry.isTransitioning]);

  useEffect(() => {
    if (telemetry.isTransitioning) return;
    bridgeRef.current?.sendCommand({
      type: "setCozyExtrasState",
      capturedSpotIds: Object.keys(cozyExtras.capturedPhotos),
      hasGalleryBoard: hasAllFivePhotos(cozyExtras),
    });
  }, [cozyExtras, telemetry.locationId, telemetry.zoneId, telemetry.isTransitioning]);

  useEffect(() => {
    if (telemetry.isTransitioning) return;
    bridgeRef.current?.sendCommand({
      type: "setPetAdopted",
      adopted: Boolean(pet),
      species: pet?.species ?? "dog",
    });
  }, [pet?.id, pet?.species, telemetry.locationId, telemetry.zoneId, telemetry.isTransitioning]);

  useEffect(() => {
    if (telemetry.isTransitioning) return;
    bridgeRef.current?.sendCommand({
      type: "setPlayerCharacter",
      characterId: selectedCharId,
    });
  }, [selectedCharId, telemetry.locationId, telemetry.zoneId, telemetry.isTransitioning]);

  useEffect(() => {
    bridgeRef.current?.sendCommand({
      type: "setBeachBottleVisible",
      visible: hasBeachBottleToday(worldEventsPlay, todayKst),
    });
  }, [worldEventsPlay, todayKst, telemetry.locationId, telemetry.zoneId]);

  const triggerCelebration = useCallback((message: string) => {
    setCelebrationToast(message);
    bridgeRef.current?.sendCommand({ type: "playCelebration" });
    bridgeRef.current?.sendCommand({
      type: "showFloatingText",
      text: message.length > 26 ? `${message.slice(0, 26)}…` : message,
    });
    if (message.includes("PERFECT")) {
      soundEngine.playPerfect();
    } else {
      soundEngine.playCelebration();
    }
    window.setTimeout(() => {
      setCelebrationToast((cur) => (cur === message ? null : cur));
    }, 3200);
  }, []);

  useEffect(() => {
    return subscribeAuthSession((next) => setAuthSession(next));
  }, []);

  const refreshPlayerState = useCallback(async () => {
    const generation = homeLivingGenRef.current;
    try {
      const [nextWallet, nextInv, nextEffects, questPage, wardrobeState] =
        await Promise.all([
          api.getWallet(),
          api.getInventory(),
          api.listEffects(),
          api.listQuests().catch(() => null),
          api.getWardrobe().catch(() => null),
        ]);
      if (generation !== homeLivingGenRef.current) return;
      setWallet(nextWallet);
      setInventory(nextInv.items);
      setEffects(nextEffects.items);
      if (wardrobeState) {
        applyWardrobeAppearance(wardrobeState);
      }

      if (questPage) {
        setQuestDay(questPage.day);
        setQuests(questPage.items);
        setTotalXp(questPage.xp);
        setCharacterLevel(questPage.level);
        setFestival(questPage.festival);
        setPet(questPage.pet ?? null);

        if (questPage.home?.id) {
          const homeId = questPage.home.id;
          setMyHomeSpaceId(homeId);
          setHome(questPage.home);
          bridgeRef.current?.sendCommand({
            type: "setHomeLayout",
            tier: questPage.home.tier,
            width: questPage.home.width,
            height: questPage.home.height,
          });
          const gen = homeLivingGenRef.current;
          const revision = homeLivingWriteRevision.current;
          void api
            .getHomeLiving(homeId)
            .then((living) => {
              if (gen !== homeLivingGenRef.current || revision !== homeLivingWriteRevision.current) return;
              setHomeLiving(living);
              setHomeLivingError(null);
            })
            .catch(() => {
              // Surfaced when entering My Home or attempting an action
            });
        }

        // Detect skill level-ups and celebrate with sparkle particles + floating toast
        if (questPage.skills.length > 0) {
          const prevMap = prevSkillLevelsRef.current;
          if (prevMap.size > 0) {
            for (const s of questPage.skills) {
              const prevLv = prevMap.get(s.skill) ?? s.level;
              if (s.level > prevLv) {
                triggerCelebration(
                  `🎉 LEVEL UP! ${getSkillKoreanLabel(s.skill)} Lv.${s.level} 달성!`
                );
              }
            }
          }
          const updatedMap = new Map<string, number>();
          for (const s of questPage.skills) {
            updatedMap.set(s.skill, s.level);
          }
          prevSkillLevelsRef.current = updatedMap;
          setSkills(questPage.skills);
        }
      }
    } catch {
      // Errors are surfaced inline inside action modals
    }
  }, [api, applyWardrobeAppearance, triggerCelebration]);

  const handleClaimQuest = useCallback(
    async (questId: string) => {
      setQuestErrorMsg(null);
      setClaimingQuestId(questId);
      try {
        const claimed = await api.claimQuest(questId, {
          idempotencyKey: createIdempotencyKey(),
        });
        triggerCelebration(
          `✨ 퀘스트 완료 보상: +${claimed.reward.coins} COIN · +${claimed.reward.xp} XP${
            claimed.reward.item
              ? ` · ${formatAssetLabel(claimed.reward.item)} 1`
              : ""
          }`
        );
        await refreshPlayerState();
      } catch (err) {
        setQuestErrorMsg(
          err instanceof ApiClientError
            ? formatApiError(err)
            : "퀘스트 보상 수령 중 오류가 발생했습니다."
        );
      } finally {
        setClaimingQuestId(null);
      }
    },
    [api, refreshPlayerState, triggerCelebration]
  );

  const handleContributeFestival = useCallback(async () => {
    setQuestErrorMsg(null);
    setContributingFestival(true);
    try {
      await api.runAction(
        {
          action_key: "festival.contribute",
          space_id: PLAZA_STAGE_SPACE_ID,
        },
        { idempotencyKey: createIdempotencyKey() }
      );
      triggerCelebration("🎪 광장 축제에 솔숲 버섯 1개를 기부했습니다! (community XP +5)");
      await refreshPlayerState();
    } catch (err) {
      setQuestErrorMsg(
        err instanceof ApiClientError
          ? formatApiError(err)
          : "축제 기부 중 오류가 발생했습니다."
      );
    } finally {
      setContributingFestival(false);
    }
  }, [api, refreshPlayerState, triggerCelebration]);

  const handleUpgradeHome = useCallback(async () => {
    if (!home.next_cost) return;
    setUpgradingHome(true);
    setDecorateNotice(null);
    try {
      const expanded = await api.upgradeHome({
        idempotencyKey: createIdempotencyKey(),
      });
      setHome(expanded);
      bridgeRef.current?.sendCommand({
        type: "setHomeLayout",
        tier: expanded.tier,
        width: expanded.width,
        height: expanded.height,
      });
      triggerCelebration(
        `🏠 마이홈 ${expanded.tier}단계 확장 완료! (${expanded.width}×${expanded.height})`
      );
      await refreshPlayerState();
    } catch (err) {
      setDecorateNotice(
        err instanceof ApiClientError
          ? formatApiError(err)
          : "마이홈 확장 중 오류가 발생했습니다."
      );
    } finally {
      setUpgradingHome(false);
    }
  }, [api, home.next_cost, refreshPlayerState, triggerCelebration]);

  useEffect(() => {
    void refreshPlayerState();
  }, [refreshPlayerState, authSession?.userId, authSession?.accessToken]);

  // Sync live farm plot crop visuals (empty -> growing countdown -> ready) to Phaser WorldScene
  useEffect(() => {
    const syncFarm = () => {
      if (farmHarvestReadyAtMs <= 0) {
        bridgeRef.current?.sendCommand({
          type: "setFarmPlotState",
          status: "empty",
        });
        return;
      }
      const remSec = Math.ceil((farmHarvestReadyAtMs - Date.now()) / 1000);
      if (remSec > 0) {
        bridgeRef.current?.sendCommand({
          type: "setFarmPlotState",
          status: "growing",
          remainingSec: remSec,
        });
      } else {
        bridgeRef.current?.sendCommand({
          type: "setFarmPlotState",
          status: "ready",
          remainingSec: 0,
        });
      }
    };
    syncFarm();
    if (farmHarvestReadyAtMs <= 0) return;
    const timer = window.setInterval(syncFarm, 1000);
    return () => window.clearInterval(timer);
  }, [farmHarvestReadyAtMs]);

  const handleFieldActionComplete = useCallback(
    async (actionKind: FieldActionKind) => {
      const actionMap: Record<
        FieldActionKind,
        { actionKey: string; spaceId: string; successPrefix: string }
      > = {
        fish: {
          actionKey: "fish.cast",
          spaceId: FISHING_PIER_SPACE_ID,
          successPrefix: "🎣 낚시 대성공!",
        },
        gather_wood: {
          actionKey: "gather.wood",
          spaceId: HAEDEUN_MARKET_SPACE_ID,
          successPrefix: "🪵 목재 채집 완료!",
        },
        forage_forest: {
          actionKey: "forage.forest",
          spaceId: FOREST_TRAIL_SPACE_ID,
          successPrefix: "🌲 솔숲 채집 완료!",
        },
        forage_beach: {
          actionKey: "forage.beach",
          spaceId: BEACH_WALK_SPACE_ID,
          successPrefix: "🐚 해변 채집 완료!",
        },
        farm_plant: {
          actionKey: "farm.plant",
          spaceId: FARM_SPACE_ID,
          successPrefix: "🌱 당근 씨앗 심기 완료! (60초 후 수확)",
        },
        farm_harvest: {
          actionKey: "farm.harvest",
          spaceId: FARM_SPACE_ID,
          successPrefix: "🥕 싱싱한 당근 수확!",
        },
      };

      const spec = actionMap[actionKind];
      try {
        const run = await api.runAction(
          { action_key: spec.actionKey, space_id: spec.spaceId },
          { idempotencyKey: createIdempotencyKey() }
        );

        if (actionKind === "fish") {
          setFishCooldownUntilMs(
            Date.now() + FISH_CAST_COOLDOWN_SECONDS * 1000
          );
        } else if (actionKind === "gather_wood") {
          setGatherCooldownUntilMs(
            Date.now() + GATHER_WOOD_COOLDOWN_SECONDS * 1000
          );
          const earnedCoins =
            run.produced.find((p) => p.asset === "COIN")?.quantity ?? 0;
          setTodayGatherCoins((prev) => {
            const next = prev + earnedCoins;
            if (next >= GATHER_WOOD_DAILY_CAP_COINS) {
              setGatherDailyCapReached(true);
            }
            return next;
          });
        } else if (actionKind === "farm_plant") {
          setFarmHarvestReadyAtMs(
            Date.now() + FARM_HARVEST_WAIT_SECONDS * 1000
          );
        } else if (actionKind === "farm_harvest") {
          setFarmHarvestReadyAtMs(0);
        }

        const rewardSummary = run.produced
          .map((p) => `+${p.quantity} ${formatAssetLabel(p.asset)}`)
          .join(" · ");
        triggerCelebration(
          rewardSummary
            ? `${spec.successPrefix} ${rewardSummary}`
            : spec.successPrefix
        );
        await refreshPlayerState();
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 429) {
          const waitSec = err.retryAfterSeconds ?? 30;
          if (actionKind === "fish") {
            setFishCooldownUntilMs(Date.now() + waitSec * 1000);
          } else if (actionKind === "gather_wood") {
            setGatherCooldownUntilMs(Date.now() + waitSec * 1000);
          }
          bridgeRef.current?.sendCommand({
            type: "showFloatingText",
            text: `⏳ 잠시 휴식 중 (${waitSec}초 남음)`,
            color: "#ffd080",
          });
        } else {
          bridgeRef.current?.sendCommand({
            type: "showFloatingText",
            text:
              err instanceof ApiClientError
                ? err.message
                : "활동을 완료하지 못했습니다.",
            color: "#ff9b85",
          });
        }
      }
    },
    [api, refreshPlayerState, triggerCelebration]
  );

  const fieldActionHandlerRef = useRef(handleFieldActionComplete);
  useEffect(() => {
    fieldActionHandlerRef.current = handleFieldActionComplete;
  }, [handleFieldActionComplete]);

  const formatHomeLivingError = useCallback((err: unknown): string => {
    if (err instanceof ApiClientError) {
      if (err.status === 401) {
        return "로그인이 필요합니다. 로그인 후 다시 시도해 주세요.";
      }
      if (err.status === 403) {
        return "본인 마이홈에서만 저장할 수 있습니다.";
      }
      if (err.code === "missing_skill") {
        return "요리 Lv.3(100 XP) 달성 후 버섯 수프를 조리할 수 있습니다.";
      }
      if (err.status === 429) {
        return "공동부엌과 공유하는 조리 쿨다운 중입니다. 잠시 후 다시 시도해 주세요.";
      }
      if (err.code === "invalid_facility") {
        return "마을 공동부엌 시설을 이용할 수 없어 조리하지 못했습니다.";
      }
      if (err.code === "insufficient_balance") {
        return "재료가 부족해 조리할 수 없습니다. 재료를 모은 뒤 다시 시도해 주세요.";
      }
      return formatApiError(err);
    }
    return "서버에 저장하지 못했습니다. 네트워크를 확인한 뒤 같은 요청으로 재시도해 주세요.";
  }, []);

  const executeHomeLivingCommand = useCallback(
    async (
      cmd:
        | { kind: "rest"; spaceId: string | null; idempotencyKey: string }
        | {
            kind: "read";
            spaceId: string | null;
            bookKey: HomeBookKey;
            idempotencyKey: string;
          }
        | {
            kind: "cook";
            spaceId: string | null;
            dishKey: HomeDishKey;
            idempotencyKey: string;
          }
        | {
            kind: "theme";
            spaceId: string | null;
            body: SetHomeThemeRequest;
            idempotencyKey: string;
          }
        | { kind: "undo"; spaceId: string | null; idempotencyKey: string }
    ) => {
      if (homeLivingInFlightRef.current) return;
      const gen = homeLivingGenRef.current;
      homeLivingInFlightRef.current = true;
      setHomeLivingBusy(true);
      setHomeLivingError(null);
      setDecorateNotice(null);

      let resolvedSpaceId = cmd.spaceId ?? myHomeSpaceId;
      try {
        if (!resolvedSpaceId) {
          resolvedSpaceId = await api.resolveMyHomeSpaceId();
          if (gen !== homeLivingGenRef.current) return;
          setMyHomeSpaceId(resolvedSpaceId);
        }

        const writeOpts = {
          idempotencyKey: cmd.idempotencyKey,
          preserveKeyOnRetry: true,
        };
        let updated: HomeLivingState;
        if (cmd.kind === "rest") {
          updated = await api.restAtHome(resolvedSpaceId, writeOpts);
        } else if (cmd.kind === "read") {
          updated = await api.readAtHome(
            resolvedSpaceId,
            { book_key: cmd.bookKey },
            writeOpts
          );
        } else if (cmd.kind === "cook") {
          // Home cooking ONLY calls /v1/spaces/{spaceId}/living/cook (no communal kitchen /v1/actions call or fallback)
          updated = await api.cookAtHome(
            resolvedSpaceId,
            { dish_key: cmd.dishKey },
            writeOpts
          );
        } else if (cmd.kind === "theme") {
          updated = await api.setHomeTheme(resolvedSpaceId, cmd.body, writeOpts);
        } else {
          updated = await api.undoHomeTheme(resolvedSpaceId, writeOpts);
        }

        if (gen !== homeLivingGenRef.current) return;
        // Reads started before this settlement can still arrive afterwards.
        homeLivingWriteRevision.current += 1;
        setHomeLiving(updated);
        setHomeLivingRetry(null);
        setHomeLivingError(null);

        if (cmd.kind === "rest") {
          triggerCelebration(
            "🛏️ 꿀잠 휴식 완료! 🌿 휴식 기운 +1 (0 COIN · 계정 저장)"
          );
        } else if (cmd.kind === "read") {
          const book =
            HOME_BOOKS.find((b) => b.key === cmd.bookKey) ?? HOME_BOOKS[0];
          triggerCelebration(
            `📚 [${book.title}] 독서 완료! 지식 +10 (0 COIN · 계정 저장)`
          );
        } else if (cmd.kind === "cook") {
          const plated = updated.platedDish;
          const spec = HOME_DISHES.find((d) => d.key === cmd.dishKey);
          if (plated) {
            triggerCelebration(
              spec?.displayOnly
                ? `${plated.emoji} [${plated.label}] 완성! 마이홈 식탁에 전시했어요! (식탁 전시 전용 · 인벤토리 미지급)`
                : `${plated.emoji} [${plated.label}] 완성! 인벤토리 지급 + 마이홈 식탁에 올렸어요!`
            );
          } else {
            triggerCelebration("🍳 마이홈 요리 완성!");
          }
          await refreshPlayerState();
        }
      } catch (err) {
        if (gen !== homeLivingGenRef.current) return;
        const msg = formatHomeLivingError(err);
        setHomeLivingError(msg);
        setDecorateNotice(msg);
        setHomeLivingRetry({ ...cmd, spaceId: resolvedSpaceId });
      } finally {
        if (gen === homeLivingGenRef.current) {
          homeLivingInFlightRef.current = false;
          setHomeLivingBusy(false);
        }
      }
    },
    [
      api,
      formatHomeLivingError,
      myHomeSpaceId,
      refreshPlayerState,
      triggerCelebration,
    ]
  );

  const handleHomeActionComplete = useCallback(
    async (actionKind: HomeActionKind, metaKey?: string) => {
      const pending = pendingHomeActionRef.current;
      pendingHomeActionRef.current = null;
      const idempotencyKey =
        pending && pending.gen === homeLivingGenRef.current
          ? pending.idempotencyKey
          : createIdempotencyKey();

      if (actionKind === "rest") {
        await executeHomeLivingCommand({
          kind: "rest",
          spaceId: myHomeSpaceId,
          idempotencyKey,
        });
        return;
      }

      if (actionKind === "read") {
        const book = HOME_BOOKS.find((b) => b.key === metaKey) ?? HOME_BOOKS[0];
        await executeHomeLivingCommand({
          kind: "read",
          spaceId: myHomeSpaceId,
          bookKey: book.key,
          idempotencyKey,
        });
        return;
      }

      if (actionKind === "cook") {
        const dish =
          HOME_DISHES.find((d) => d.key === metaKey) ?? HOME_DISHES[0];
        await executeHomeLivingCommand({
          kind: "cook",
          spaceId: myHomeSpaceId,
          dishKey: dish.key,
          idempotencyKey,
        });
      }
    },
    [executeHomeLivingCommand, myHomeSpaceId]
  );

  const homeActionHandlerRef = useRef(handleHomeActionComplete);
  useEffect(() => {
    homeActionHandlerRef.current = handleHomeActionComplete;
  }, [handleHomeActionComplete]);
  const handleChooseFirstTenBranch = useCallback(
    (branch: FirstTenBranch) => {
      soundEngine.playClick();
      setFirstTen((prev) => {
        const next: FirstTenState = {
          ...prev,
          branch,
          step: "clue_1",
          dismissed: false,
          day1CompletedKstDay: null,
          day2CompletedKstDay: null,
        };
        saveFirstTenState(next);
        return next;
      });
      triggerCelebration(
        branch === "feast"
          ? "🍲 소라의 첫 잔치상 시작! 강변 시장에서 허브 쪽지를 찾아봐요."
          : "🏮 도윤의 첫 등불길 시작! 해변 산책로에서 조개 반사경을 찾아봐요."
      );
    },
    [triggerCelebration]
  );

  const handleCarePlaza = useCallback(() => {
    soundEngine.playClick();
    const day = getEffectiveKstDay();
    setFirstTen((prev) => {
      const { next, toast } = carePlazaProp(prev, day);
      if (next !== prev) {
        saveFirstTenState(next);
        const isFeast = prev.branch === "feast";
        bridgeRef.current?.sendCommand({
          type: "walkToFirstTenBeacon",
          tx: isFeast ? 12 : 15,
          ty: 10,
          label: isFeast ? "🍲 광장 온기 +1" : "✨ 광장 온기 +1",
        });
        if (toast) {
          window.setTimeout(() => triggerCelebration(toast), 0);
        }
      }
      return next;
    });
  }, [triggerCelebration]);

  const handleStartOtherBranch = useCallback(() => {
    soundEngine.playClick();
    setFirstTen((prev) => {
      const next = startOtherBranch(prev);
      if (next !== prev) {
        saveFirstTenState(next);
        const msg =
          next.branch === "lantern_path"
            ? "🏮 도윤의 첫 등불길도 이어서 시작해요! 해변 산책로로 가볼까요?"
            : "🍲 소라의 첫 잔치상도 이어서 시작해요! 강변 시장으로 가볼까요?";
        window.setTimeout(() => triggerCelebration(msg), 0);
      }
      return next;
    });
  }, [triggerCelebration]);

  const handleRecordRealLifeConnection = useCallback(() => {
    soundEngine.playClick();
    const day = todayKst || getEffectiveKstDay();
    setFirstTen((prev) => {
      const { next, toast } = recordRealLifeConnection(prev, day);
      if (next !== prev) {
        saveFirstTenState(next);
        bridgeRef.current?.sendCommand({ type: "playCelebration" });
        if (toast) {
          window.setTimeout(() => triggerCelebration(toast), 0);
        }
      }
      return next;
    });
  }, [todayKst, triggerCelebration]);

  const handleAdvanceFirstTen = useCallback(() => {
    soundEngine.playClick();
    const day = getEffectiveKstDay();
    setFirstTen((prev) => {
      const spec = getFirstTenActiveSpec(prev, day);
      const { next, toast } = advanceFirstTenState(prev, day);
      if (next !== prev) {
        saveFirstTenState(next);
        if (spec) {
          bridgeRef.current?.sendCommand({
            type: "walkToFirstTenBeacon",
            tx: spec.tx,
            ty: spec.ty,
            label: spec.objectLabel,
          });
        }
        if (toast) {
          window.setTimeout(() => triggerCelebration(toast), 0);
        }
      }
      return next;
    });
  }, [triggerCelebration]);

  const firstTenTapHandlerRef = useRef(
    (target: "choose_feast" | "choose_lantern" | "advance") => {
      if (target === "choose_feast") {
        handleChooseFirstTenBranch("feast");
      } else if (target === "choose_lantern") {
        handleChooseFirstTenBranch("lantern_path");
      } else {
        handleAdvanceFirstTen();
      }
    }
  );
  useEffect(() => {
    firstTenTapHandlerRef.current = (target) => {
      if (target === "choose_feast") {
        handleChooseFirstTenBranch("feast");
      } else if (target === "choose_lantern") {
        handleChooseFirstTenBranch("lantern_path");
      } else {
        handleAdvanceFirstTen();
      }
    };
  }, [handleAdvanceFirstTen, handleChooseFirstTenBranch]);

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
      if (event.kind === "activity") {
        if (event.activity === "npc") {
          setSelectedNpcKey(event.npcKey ?? null);
        }
        setActiveModal(event.activity);
      } else if (event.kind === "fieldActionComplete") {
        void fieldActionHandlerRef.current(event.actionKind);
      } else if (event.kind === "homeActionComplete") {
        void homeActionHandlerRef.current(event.actionKind, event.metaKey);
      } else if (event.kind === "firstTenObjectTap") {
        firstTenTapHandlerRef.current(event.target);
      } else if (event.kind === "openPostbox") {
        setActiveModal("postbox");
      } else if (event.kind === "openCampfire") {
        setActiveModal("campfire");
      } else if (event.kind === "pickupBeachBottle") {
        const day = getEffectiveKstDay();
        setWorldEventsPlay((prev) => {
          const { next, note } = pickupBeachBottle(prev, day);
          if (note) {
            saveWorldEventsPlayState(next);
            window.setTimeout(() => {
              setActiveBottleNote(note);
              triggerCelebration(`🍾 해변 유리병 발견! [${note.title}]`);
            }, 0);
          }
          return next;
        });
      } else if (event.kind === "capturePhotoSpot") {
        const day = getEffectiveKstDay();
        setCozyExtras((prev) => {
          const { next, isNew, unlockedGalleryBoard, spot } = capturePhotoSpot(
            prev,
            event.spotId,
            day
          );
          if (isNew && spot) {
            saveCozyExtrasState(next);
            window.setTimeout(() => {
              triggerCelebration(
                unlockedGalleryBoard
                  ? "🖼️ 5구역 완주! 해든 광장에 [해든 5구역 풍경 전시판]이 세워졌어요!"
                  : `📸 [${spot.title}] 풍경 찰칵! (${Object.keys(next.capturedPhotos).length}/${PHOTO_SPOTS.length})`
              );
            }, 0);
          } else if (spot) {
            window.setTimeout(() => setActiveModal("photo-album"), 0);
          }
          return next;
        });
      } else if (event.kind === "roomEntered") {
        void (async () => {
          const gen = homeLivingGenRef.current;
          try {
            const targetSpaceId =
              event.spaceId ?? (await api.resolveMyHomeSpaceId());
            if (!event.spaceId && gen === homeLivingGenRef.current) {
              setMyHomeSpaceId(targetSpaceId);
            }
            const space = await api.getSpace(targetSpaceId);
            if (destroyed || gen !== homeLivingGenRef.current) return;
            bridge.sendCommand({
              type: "syncRoomPlacements",
              roomId: event.roomId,
              spaceId: targetSpaceId,
              placements: space.placements.map((p) => ({
                id: p.id,
                asset: p.asset,
                tx: p.tile.x,
                ty: p.tile.y,
              })),
            });

            // Only load personal living state for the owner's own My Home (never neighbor houses)
            if (event.roomId === "interior_my_home") {
              const revision = homeLivingWriteRevision.current;
              try {
                const living = await api.getHomeLiving(targetSpaceId);
                if (destroyed || gen !== homeLivingGenRef.current || revision !== homeLivingWriteRevision.current) return;
                setHomeLiving(living);
                setHomeLivingError(null);
                bridge.sendCommand({
                  type: "setHomeVisuals",
                  floorTintHex: living.floorTintHex,
                  lightingId: living.lightingId,
                  platedDish: living.platedDish
                    ? {
                        label: living.platedDish.label,
                        emoji: living.platedDish.emoji,
                      }
                    : null,
                });
              } catch (livingErr) {
                if (destroyed || gen !== homeLivingGenRef.current || revision !== homeLivingWriteRevision.current) return;
                const msg = formatHomeLivingError(livingErr);
                setHomeLivingError(msg);
                setDecorateNotice(msg);
              }
            }
          } catch {
            // Room keeps its default seed layout if getSpace fails (e.g. unauthenticated live mode)
          }
        })();
      } else if (event.kind === "placeFurniture") {
        void (async () => {
          setDecorateNotice(null);
          try {
            const placed = await api.placeItem(
              event.spaceId,
              {
                asset: event.asset,
                tile: { x: event.tx, y: event.ty, rotation: 0 },
              },
              { idempotencyKey: createIdempotencyKey() }
            );
            bridge.sendCommand({
              type: "furniturePlaced",
              spaceId: event.spaceId,
              placement: {
                id: placed.id,
                asset: placed.asset,
                tx: placed.tile.x,
                ty: placed.tile.y,
              },
            });
            setDecorateNotice(
              `${formatAssetLabel(placed.asset)}을(를) (${placed.tile.x}, ${placed.tile.y})에 배치했습니다!`
            );
            await refreshPlayerState();
          } catch (err) {
            setDecorateNotice(
              err instanceof ApiClientError
                ? formatApiError(err)
                : "가구 배치 중 오류가 발생했습니다."
            );
          }
        })();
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
  }, [api, refreshPlayerState]);

  const fpsColor =
    telemetry.fps >= 55
      ? "text-emerald-700 bg-emerald-100"
      : telemetry.fps >= 40
        ? "text-amber-700 bg-amber-100"
        : "text-rose-700 bg-rose-100";

  const isInterior = telemetry.locationKind === "interior";
  const lifeEcho = lifeRoom(telemetry.locationId);

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#d7e6c8] select-none">
      {/* Phaser 3 2D Top-Down Orthographic Canvas */}
      <div
        ref={containerRef}
        className="h-full w-full touch-none"
        aria-label={`${telemetry.locationName} 2D 탑다운 월드`}
      />

      {/* Floating Level-Up / Quest Reward Celebration Toast */}
      {celebrationToast && (
        <div className="pointer-events-none absolute top-4 left-1/2 z-50 -translate-x-1/2 animate-bounce rounded-2xl border border-amber-300 bg-[#3f2818]/95 px-4 py-2 text-xs font-bold text-amber-200 shadow-lg">
          {celebrationToast}
        </div>
      )}

      {/* Top-Left: Location Badge, Multi-Zone Switcher, Quick Room Strip, Wallet HUD & Hover Badge */}
      <div className="pointer-events-none absolute top-3 left-3 z-20 flex max-w-[320px] flex-col gap-2">
        <div className="pointer-events-auto flex items-center justify-between gap-2 rounded-2xl border border-[#d9c3a3] bg-[#fffaf0]/94 px-3.5 py-2 shadow-sm backdrop-blur-xs">
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex h-7 w-7 items-center justify-center rounded-xl text-sm font-bold text-white shadow-xs ${
                isInterior ? "bg-[#7f5539]" : "bg-[#529b79]"
              }`}
            >
              {isInterior ? "IN" : "2D"}
            </span>
            <div>
              <div className="text-sm font-bold leading-tight text-[#3f2818]">
                {telemetry.locationName}
              </div>
              <div className="text-[11px] font-medium text-[#8a6a4d]">
                {telemetry.locationSubtitle}
              </div>
            </div>
          </div>
          {!isInterior && (
            <button
              type="button"
              data-testid="hud-compact-toggle"
              aria-expanded={!hudCompact}
              onClick={toggleHudCompact}
              className="shrink-0 rounded-lg border border-[#d9c3a3] bg-[#f7ecda] px-2 py-1 text-[11px] font-bold text-[#5c4028] transition hover:bg-[#ead9be]"
              title={
                hudCompact
                  ? "빠른 활동·실내 바로가기 메뉴 펼치기"
                  : "마을 화면을 넓게 보도록 퀵메뉴 접기"
              }
            >
              {hudCompact ? "▼ 퀵메뉴" : "▲ 접기"}
            </button>
          )}
          {isInterior && (
            <div className="flex items-center gap-1">
              {telemetry.activeInteriorSpaceId &&
                (telemetry.locationId === "interior_my_home" ||
                  telemetry.locationId === "interior_neighbor_house") && (
                  <button
                    type="button"
                    onClick={() => {
                      setGuestbookSpaceId(telemetry.activeInteriorSpaceId ?? null);
                      setActiveModal("neighbor-visits");
                    }}
                    className="rounded-lg bg-[#529b79] px-2 py-1 text-[11px] font-bold text-white hover:bg-[#418464]"
                  >
                    📖 방명록
                  </button>
                )}
              <button
                type="button"
                disabled={telemetry.isTransitioning}
                onClick={() => bridgeRef.current?.sendCommand({ type: "exitRoom" })}
                className="rounded-lg bg-[#e35d49] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#c94735] disabled:opacity-50"
              >
                야외로
              </button>
            </div>
          )}
        </div>

        {isInterior && !activeModal && myHomeSpaceId && lifeEcho && (
          <LifeEcho key={myHomeSpaceId + lifeEcho} id={lifeEcho} homeId={myHomeSpaceId} day={todayKst} />
        )}
        {!isInterior && !activeModal && myHomeSpaceId && (
          <MissionReminder key={myHomeSpaceId} homeId={myHomeSpaceId} open={() => setActiveModal("village-missions")} />
        )}
        {/* Multi-Zone Quick Switcher / Mini-Map Bar (when outdoors) */}
        {!isInterior && (
          <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-xl border border-[#c8a97e] bg-[#f7ecda]/94 p-1 shadow-sm backdrop-blur-xs">
            {QUICK_ZONES.map((z) => {
              const active = (telemetry.zoneId ?? "haedeun-town-2d") === z.id;
              return (
                <button
                  key={z.id}
                  type="button"
                  disabled={telemetry.isTransitioning || active}
                  onClick={() =>
                    bridgeRef.current?.sendCommand({
                      type: "switchZone",
                      zoneId: z.id,
                    })
                  }
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                    active
                      ? "bg-[#529b79] text-white shadow-2xs"
                      : "text-[#5c4028] hover:bg-[#ead9be]"
                  }`}
                >
                  {z.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Mobile-First One-Tap Auto-Walk & Live Field Action Strip */}
        {!isInterior && !hudCompact && (
          <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-xl border border-[#84b89c] bg-[#eef8f2]/94 p-1 shadow-sm backdrop-blur-xs">
            <button
              type="button"
              disabled={telemetry.isTransitioning}
              onClick={() => {
                soundEngine.playClick();
                bridgeRef.current?.sendCommand({
                  type: "walkToAndAct",
                  zoneId: "haedeun-town-2d",
                  tx: 20,
                  ty: 17,
                  onArrive: {
                    mode: "fieldAction",
                    actionKind: "fish",
                    durationMs: 3600,
                    label: "🎣 입질 기다리는 중",
                  },
                });
              }}
              className="rounded-lg bg-sky-100 px-2 py-1 text-[11px] font-bold text-sky-900 transition hover:bg-sky-200 disabled:opacity-50"
            >
              🎣 낚시하기
            </button>
            <button
              type="button"
              disabled={telemetry.isTransitioning}
              onClick={() => {
                soundEngine.playClick();
                const now = Date.now();
                const isGrowing = farmHarvestReadyAtMs > now;
                const isReady =
                  farmHarvestReadyAtMs > 0 && farmHarvestReadyAtMs <= now;
                bridgeRef.current?.sendCommand({
                  type: "walkToAndAct",
                  zoneId: "haedeun-town-2d",
                  tx: 5,
                  ty: 6,
                  onArrive: isGrowing
                    ? { mode: "modal", activity: "farm" }
                    : isReady
                      ? {
                          mode: "fieldAction",
                          actionKind: "farm_harvest",
                          durationMs: 2200,
                          label: "🥕 당근 수확 중",
                        }
                      : {
                          mode: "fieldAction",
                          actionKind: "farm_plant",
                          durationMs: 2200,
                          label: "🌱 씨앗 심는 중",
                        },
                });
              }}
              className="rounded-lg bg-emerald-100 px-2 py-1 text-[11px] font-bold text-emerald-900 transition hover:bg-emerald-200 disabled:opacity-50"
            >
              {farmHarvestReadyAtMs > 0 && farmHarvestReadyAtMs <= Date.now()
                ? "🥕 수확하기!"
                : "🌱 텃밭가기"}
            </button>
            <button
              type="button"
              disabled={telemetry.isTransitioning}
              onClick={() => {
                soundEngine.playClick();
                bridgeRef.current?.sendCommand({
                  type: "walkToAndAct",
                  zoneId: "haedeun-town-2d",
                  tx: 12,
                  ty: 11,
                  onArrive: {
                    mode: "fieldAction",
                    actionKind: "gather_wood",
                    durationMs: 2500,
                    label: "🪵 목재 채집 중",
                  },
                });
              }}
              className="rounded-lg bg-amber-100 px-2 py-1 text-[11px] font-bold text-amber-950 transition hover:bg-amber-200 disabled:opacity-50"
            >
              🪵 목재
            </button>
            <button
              type="button"
              disabled={telemetry.isTransitioning}
              onClick={() => {
                soundEngine.playClick();
                bridgeRef.current?.sendCommand({
                  type: "walkToAndAct",
                  zoneId: "pine-forest-2d",
                  tx: 11,
                  ty: 8,
                  onArrive: {
                    mode: "fieldAction",
                    actionKind: "forage_forest",
                    durationMs: 2600,
                    label: "🍄 솔숲 채집 중",
                  },
                });
              }}
              className="rounded-lg bg-lime-100 px-2 py-1 text-[11px] font-bold text-lime-950 transition hover:bg-lime-200 disabled:opacity-50"
            >
              🍄 솔숲
            </button>
            <button
              type="button"
              disabled={telemetry.isTransitioning}
              onClick={() => {
                soundEngine.playClick();
                bridgeRef.current?.sendCommand({
                  type: "walkToAndAct",
                  zoneId: "coastal-walk-2d",
                  tx: 11,
                  ty: 10,
                  onArrive: {
                    mode: "fieldAction",
                    actionKind: "forage_beach",
                    durationMs: 2600,
                    label: "🐚 조개 줍는 중",
                  },
                });
              }}
              className="rounded-lg bg-cyan-100 px-2 py-1 text-[11px] font-bold text-cyan-950 transition hover:bg-cyan-200 disabled:opacity-50"
            >
              🐚 해변
            </button>
            <button
              type="button"
              disabled={telemetry.isTransitioning}
              onClick={() => {
                soundEngine.playClick();
                setActiveModal("lantern-story");
              }}
              className="rounded-lg border border-amber-400 bg-amber-200/90 px-2 py-1 text-[11px] font-bold text-amber-950 transition hover:bg-amber-300 disabled:opacity-50"
            >
              {lanternStory.step === "not_started"
                ? "🏮 등불 이야기"
                : lanternStory.step === "found_letter"
                  ? "🏮 솔숲 단서"
                  : lanternStory.step === "met_yeonwoo"
                    ? "🏮 달빛 점화"
                    : "🏮 등불 켜짐✨"}
            </button>
            <button
              type="button"
              disabled={telemetry.isTransitioning}
              onClick={() => {
                soundEngine.playClick();
                setActiveModal("postbox");
              }}
              className="rounded-lg border border-orange-300 bg-orange-100/95 px-2 py-1 text-[11px] font-bold text-orange-950 transition hover:bg-orange-200 disabled:opacity-50"
            >
              {hasUnreadLetterToday(postbox, todayKst)
                ? "📮 우체통 · 💌"
                : `📮 우체통 (${postbox.unlockedStamps.length}/6)`}
            </button>
            <button
              type="button"
              disabled={telemetry.isTransitioning}
              onClick={() => {
                soundEngine.playClick();
                setActiveModal("photo-album");
              }}
              className="rounded-lg border border-sky-300 bg-sky-100/95 px-2 py-1 text-[11px] font-bold text-sky-950 transition hover:bg-sky-200 disabled:opacity-50"
            >
              📸 풍경첩 ({Object.keys(cozyExtras.capturedPhotos).length}/
              {PHOTO_SPOTS.length})
            </button>
            <button
              type="button"
              disabled={telemetry.isTransitioning}
              onClick={() => {
                soundEngine.playClick();
                setActiveModal("campfire");
              }}
              className="rounded-lg border border-rose-300 bg-rose-100/95 px-2 py-1 text-[11px] font-bold text-rose-950 transition hover:bg-rose-200 disabled:opacity-50"
            >
              🔥 모닥불
            </button>
            <button
              type="button"
              disabled={telemetry.isTransitioning}
              onClick={() => {
                soundEngine.playClick();
                setActiveModal("character-picker");
              }}
              className="rounded-lg border border-violet-300 bg-violet-100/95 px-2 py-1 text-[11px] font-bold text-violet-950 transition hover:bg-violet-200 disabled:opacity-50"
            >
              🧑 캐릭터 ({CHARACTER_ROSTER.length}종)
            </button>
          </div>
        )}

        {/* Quick Indoor Entry Strip (when in Haedeun Town Plaza) */}
        {!isInterior &&
          !hudCompact &&
          (telemetry.zoneId ?? "haedeun-town-2d") === "haedeun-town-2d" && (
          <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-xl border border-[#d9c3a3] bg-[#fffaf0]/92 p-1 shadow-sm backdrop-blur-xs">
            {QUICK_ROOMS.map((room) => (
              <button
                key={room.id}
                type="button"
                disabled={telemetry.isTransitioning}
                onClick={() =>
                  bridgeRef.current?.sendCommand({
                    type: "enterRoom",
                    roomId: room.id,
                  })
                }
                className="rounded-lg px-2 py-1 text-[11px] font-semibold text-[#5c4028] transition hover:bg-[#f5e7cf] disabled:opacity-50"
              >
                {room.label}
              </button>
            ))}
          </div>
        )}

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

      {/* Top-Right: Day/Night & Weather Chips + Sound/BGM + 60fps Telemetry HUD + Collapsible Mini Quest Tracker */}
      <div className="pointer-events-none absolute top-3 right-3 flex flex-col items-end gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
          {!isInterior && (
            <>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setTimeOfDay((cur) => getNextTimeOfDay(cur));
                }}
                className="flex items-center gap-1 rounded-full border border-[#d9c3a3] bg-[#fffaf0]/92 px-2.5 py-1.5 text-xs font-semibold text-[#4a3220] shadow-sm backdrop-blur-xs transition hover:bg-[#fff3dc]"
                title="클릭하여 아침 / 오후 / 노을 / 밤 전환"
              >
                <span>{atmosphereVisuals.timeEmoji}</span>
                <span>{atmosphereVisuals.timeLabel}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setWeather((cur) => getNextWeather(cur));
                }}
                className="flex items-center gap-1 rounded-full border border-[#d9c3a3] bg-[#fffaf0]/92 px-2.5 py-1.5 text-xs font-semibold text-[#4a3220] shadow-sm backdrop-blur-xs transition hover:bg-[#fff3dc]"
                title="클릭하여 맑음 / 산들바람 / 보슬비 전환"
              >
                <span>{atmosphereVisuals.weatherEmoji}</span>
                <span>{atmosphereVisuals.weatherLabel}</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              const nextBgmOff = !bgmOff;
              soundEngine.setBgmOff(nextBgmOff);
              setBgmOff(nextBgmOff);
            }}
            className="flex items-center gap-1 rounded-full border border-[#d9c3a3] bg-[#fffaf0]/92 px-2.5 py-1.5 text-xs font-semibold text-[#4a3220] shadow-sm backdrop-blur-xs transition hover:bg-[#fff3dc]"
            title="잔잔한 마을 BGM 켜기/끄기"
          >
            <span>{bgmOff || soundMuted ? "🎵 OFF" : "🎵 BGM"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const nextMuted = !soundMuted;
              soundEngine.setMuted(nextMuted);
              setSoundMuted(nextMuted);
              if (!nextMuted) soundEngine.playClick();
            }}
            className="flex items-center gap-1 rounded-full border border-[#d9c3a3] bg-[#fffaf0]/92 px-2.5 py-1.5 text-xs font-semibold text-[#4a3220] shadow-sm backdrop-blur-xs transition hover:bg-[#fff3dc]"
            title="감성 효과음 및 날씨 소리 켜기/끄기"
          >
            <span>{soundMuted ? "🔇" : "🔊"}</span>
            <span>{soundMuted ? "음소거" : "소리 ON"}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPerfPanel((v) => !v)}
            className="flex items-center gap-2 rounded-full border border-[#d9c3a3] bg-[#fffaf0]/92 px-3 py-1.5 text-xs font-semibold text-[#4a3220] shadow-sm backdrop-blur-xs transition hover:bg-[#fff3dc]"
          >
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[11px] ${fpsColor}`}
            >
              {telemetry.fps} FPS
            </span>
            <span>{showPerfPanel ? "숨기기" : "성능"}</span>
          </button>
        </div>

        {showPerfPanel && (
          <div className="pointer-events-auto w-56 rounded-2xl border border-[#d9c3a3] bg-[#fffaf0]/92 p-3 text-[11px] text-[#593e2a] shadow-sm backdrop-blur-xs">
            <div className="mb-1.5 flex items-center justify-between border-b border-[#ead9be] pb-1 font-semibold text-[#3f2818]">
              <span>2D 탑다운 렌더 계측</span>
              <span className="font-mono text-[#8a6a4d]">
                {telemetry.frameTimeMs}ms
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-y-1 font-mono text-[11px]">
              <dt className="font-sans text-[#7a5d43]">오브젝트 컬링</dt>
              <dd className="text-right">
                {telemetry.visibleProps}/{telemetry.totalProps}
              </dd>
              <dt className="font-sans text-[#7a5d43]">파티클 상한</dt>
              <dd className="text-right">
                {telemetry.activeParticles}/{MAX_ACTIVE_PARTICLES}
              </dd>
              <dt className="font-sans text-[#7a5d43]">캐릭터 타일</dt>
              <dd className="text-right">
                ({telemetry.playerTile.tx}, {telemetry.playerTile.ty})
              </dd>
              <dt className="font-sans text-[#7a5d43]">Y-Sort 깊이</dt>
              <dd className="text-right">{telemetry.playerDepth}</dd>
              <dt className="font-sans text-[#7a5d43]">줌 배율</dt>
              <dd className="text-right">{telemetry.zoom.toFixed(2)}x</dd>
            </dl>
          </div>
        )}

        <QuestTrackerHud
          quests={quests}
          festival={festival}
          claimingId={claimingQuestId}
          onClaimQuest={(id) => void handleClaimQuest(id)}
          onOpenQuestModal={() => setActiveModal("quests")}
        />
      </div>

      {/* Bottom-Center: Cozy Main Game Dock (or My Home Decorate Toolbar above it) */}
      {!telemetry.canDecorate && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-[31] -translate-x-1/2">
          <BottomGameDock
            apiMode={api.mode}
            authSession={authSession}
            petAdopted={Boolean(pet)}
            petSpecies={pet?.species ?? null}
            petHearts={pet ? Math.min(5, Math.floor(pet.affinity / 20)) : 0}
            onOpenModal={(modal) => {
              soundEngine.playClick();
              setActiveModal(modal);
            }}
          />
        </div>
      )}

      {/* Neighbor House Read-Only Visitor Banner */}
      {isInterior && telemetry.locationId === "interior_neighbor_house" && (
        <div className="pointer-events-none absolute bottom-16 left-1/2 z-30 -translate-x-1/2 rounded-2xl border border-[#84b89c] bg-[#eef8f2]/95 px-3.5 py-1.5 text-xs font-bold text-[#245940] shadow-sm">
          🏡 이웃집 방문 중 (읽기 전용 · 내 집 꾸미기/활동은 마이홈에서 가능)
        </div>
      )}

      {/* Bottom-Center: My Home Living Activities, Theme, Decorate & Home Expansion Toolbar */}
      {telemetry.canDecorate && (
        <div className="absolute bottom-14 left-1/2 z-30 flex max-w-[96vw] -translate-x-1/2 flex-col items-center gap-1.5">
          {(decorateNotice || homeLivingError) && (
            <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[#d9c3a3] bg-[#3f2818]/92 px-3 py-1.5 text-xs font-medium text-[#fff6e5] shadow-sm">
              <span>{decorateNotice ?? homeLivingError}</span>
              {homeLivingRetry && (
                <button
                  type="button"
                  disabled={homeLivingBusy}
                  onClick={() => void executeHomeLivingCommand(homeLivingRetry)}
                  className="rounded-lg bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-[#3f2818] hover:bg-amber-400 disabled:opacity-50"
                >
                  🔄 같은 요청 재시도
                </button>
              )}
            </div>
          )}
          {/* My Home Living Quick Actions (Bed Rest / Study Read / Kitchen Cook / Theme) */}
          <div className="flex flex-wrap items-center justify-center gap-1 rounded-2xl border border-amber-300 bg-[#fffaf0]/95 px-2.5 py-1.5 shadow-md backdrop-blur-xs">
            <button
              type="button"
              disabled={homeLivingBusy || Boolean(telemetry.activeFieldActionLabel)}
              onClick={() => {
                if (homeLivingInFlightRef.current || telemetry.activeFieldActionLabel) return;
                setDecorateNotice(null);
                setHomeLivingError(null);
                pendingHomeActionRef.current = {
                  gen: homeLivingGenRef.current,
                  idempotencyKey: createIdempotencyKey(),
                };
                bridgeRef.current?.sendCommand({
                  type: "startHomeAction",
                  actionKind: "rest",
                  durationMs: 2600,
                  label: "침대에서 휴식 중",
                });
              }}
              className="rounded-xl bg-sky-100 px-2.5 py-1 text-[11px] font-bold text-sky-950 transition hover:bg-sky-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              🛏️ 침대 눕기 ({homeLiving.restCount})
            </button>
            <button
              type="button"
              disabled={homeLivingBusy || Boolean(telemetry.activeFieldActionLabel)}
              onClick={() => {
                soundEngine.playClick();
                setActiveModal("home-study");
              }}
              className="rounded-xl bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-950 transition hover:bg-emerald-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              📚 독서 (지식 {homeLiving.knowledgeXp})
            </button>
            <button
              type="button"
              disabled={homeLivingBusy || Boolean(telemetry.activeFieldActionLabel)}
              onClick={() => {
                soundEngine.playClick();
                setActiveModal("home-kitchen");
              }}
              className="rounded-xl bg-orange-100 px-2.5 py-1 text-[11px] font-bold text-orange-950 transition hover:bg-orange-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              🍳 부엌 요리
            </button>
            <button
              type="button"
              disabled={homeLivingBusy}
              onClick={() => {
                soundEngine.playClick();
                setActiveModal("home-theme");
              }}
              className="rounded-xl bg-purple-100 px-2.5 py-1 text-[11px] font-bold text-purple-950 transition hover:bg-purple-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              🎨 테마·조명
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-[#d9c3a3] bg-[#fffaf0]/95 px-3 py-2 shadow-md backdrop-blur-xs">
            <span className="rounded-lg bg-[#f7ecda] px-2 py-1 font-mono text-[11px] font-bold text-[#5c4028]">
              🏠 {home.tier}단계 ({home.width}×{home.height})
            </span>

            {home.next_cost && (
              <button
                type="button"
                disabled={upgradingHome}
                onClick={() => void handleUpgradeHome()}
                className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-amber-600 disabled:opacity-50"
              >
                {upgradingHome
                  ? "확장 중..."
                  : `집 확장 Lv.${home.tier + 1} (${home.next_cost.coins}C + 목재 ${home.next_cost.wood})`}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const nextEnabled = !telemetry.decorateMode;
                setDecorateNotice(
                  nextEnabled
                    ? "꾸미기 ON: 빈 타일을 클릭해 가구 배치, 기존 가구를 클릭해 이동할 수 있습니다."
                    : null
                );
                bridgeRef.current?.sendCommand({
                  type: "setDecorateMode",
                  enabled: nextEnabled,
                  asset: selectedFurniture,
                });
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                telemetry.decorateMode
                  ? "bg-[#529b79] text-white shadow-xs"
                  : "bg-[#7f5539] text-white hover:bg-[#68432b]"
              }`}
            >
              {telemetry.decorateMode ? "꾸미기 모드 ON" : "마이홈 꾸미기"}
            </button>

            {telemetry.decorateMode &&
              DECORATE_FURNITURE_ASSETS.map((asset) => {
                const qty =
                  inventory.find((i) => i.asset === asset)?.quantity ?? 0;
                const active = selectedFurniture === asset;
                return (
                  <button
                    key={asset}
                    type="button"
                    onClick={() => {
                      setSelectedFurniture(asset);
                      bridgeRef.current?.sendCommand({
                        type: "setDecorateMode",
                        enabled: true,
                        asset,
                      });
                    }}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                      active
                        ? "border-[#529b79] bg-emerald-100 text-emerald-900"
                        : "border-[#e5d2b5] bg-white text-[#5c4028] hover:bg-[#fcf4e6]"
                    }`}
                  >
                    {formatAssetLabel(asset)} ({qty})
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {/* First-10-Min Diegetic Guide Bar (non-blocking, skippable/resumable) */}
      {!isInterior && activeModal === null && todayKst && (
        <FirstTenGuideBar
          state={firstTen}
          todayKst={todayKst}
          currentZoneId={telemetry.zoneId ?? "haedeun-town-2d"}
          onChooseBranch={handleChooseFirstTenBranch}
          onGoToZone={(zoneId) => {
            soundEngine.playClick();
            bridgeRef.current?.sendCommand({ type: "switchZone", zoneId });
          }}
          onAdvance={handleAdvanceFirstTen}
          onCarePlaza={handleCarePlaza}
          onStartOtherBranch={handleStartOtherBranch}
          isTransitioning={telemetry.isTransitioning}
          onGoHome={() =>
            bridgeRef.current?.sendCommand({ type: "enterRoom", roomId: "interior_my_home" })
          }
          onDismiss={() => {
            soundEngine.playClick();
            setFirstTen((prev) => {
              const next = { ...prev, dismissed: true };
              saveFirstTenState(next);
              return next;
            });
          }}
          onResume={() => {
            soundEngine.playClick();
            setFirstTen((prev) => {
              const next = { ...prev, dismissed: false };
              saveFirstTenState(next);
              return next;
            });
          }}
          onOpenLanternStory={() => {
            soundEngine.playClick();
            setActiveModal("lantern-story");
          }}
          onOpenO2oMissions={() => {
            soundEngine.playClick();
            setActiveModal("o2o-missions");
          }}
        />
      )}

      {/* Living World Interactions: 4-Emote Quick Bar + Shooting Star Wish + Beach Bottle */}
      {!isInterior && activeModal === null && (
        <div className="pointer-events-none fixed bottom-[210px] left-3 z-30 flex flex-col items-start gap-1.5">
          {/* 4-Emote Bar (nearby village NPCs wave back) */}
          <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-[#d9c3a3] bg-[#fffaf0]/95 px-2 py-1 shadow-sm backdrop-blur-xs">
            {EMOTE_OPTIONS.map((em: EmoteSpec) => (
              <button
                key={em.id}
                type="button"
                title={`${em.label} 감정표현`}
                onClick={() => {
                  soundEngine.playClick();
                  bridgeRef.current?.sendCommand({
                    type: "triggerPlayerEmote",
                    emoji: em.emoji,
                    npcReplyEmoji: em.npcReplyEmoji,
                    npcReplyLine: em.npcReplyLine,
                  });
                  setWorldEventsPlay((prev) => {
                    const next = {
                      ...prev,
                      emotesSentCount: prev.emotesSentCount + 1,
                    };
                    saveWorldEventsPlayState(next);
                    return next;
                  });
                }}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-50 text-sm transition hover:scale-110 hover:bg-amber-100 active:scale-95"
              >
                {em.emoji}
              </button>
            ))}
          </div>

          {/* Shooting Star Wish Pill (Moonlight Hill anytime, or anywhere at sunset/night) */}
          {(telemetry.zoneId === "moonlight-hill-2d" ||
            timeOfDay === "sunset" ||
            timeOfDay === "night") && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                const day = todayKst || getEffectiveKstDay();
                bridgeRef.current?.sendCommand({ type: "playMeteorWish" });
                setWorldEventsPlay((prev) => {
                  const { next, toast } = makeShootingStarWish(prev, day);
                  saveWorldEventsPlayState(next);
                  window.setTimeout(() => triggerCelebration(toast), 0);
                  return next;
                });
              }}
              className="pointer-events-auto animate-pulse rounded-full border border-indigo-300 bg-indigo-950/90 px-3 py-1 text-[11px] font-bold text-amber-200 shadow-md hover:bg-indigo-900"
            >
              🌠 별똥별 소원 빌기 ({worldEventsPlay.starWishesCount})
            </button>
          )}

          {/* Beach Message-in-a-Bottle Quick Pickup (on Coastal Walk when today's bottle is ready) */}
          {telemetry.zoneId === "coastal-walk-2d" &&
            hasBeachBottleToday(worldEventsPlay, todayKst) && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  const day = todayKst || getEffectiveKstDay();
                  setWorldEventsPlay((prev) => {
                    const { next, note } = pickupBeachBottle(prev, day);
                    if (note) {
                      saveWorldEventsPlayState(next);
                      bridgeRef.current?.sendCommand({
                        type: "playCelebration",
                      });
                      window.setTimeout(() => {
                        setActiveBottleNote(note);
                        triggerCelebration(`🍾 해변 유리병 발견! [${note.title}]`);
                      }, 0);
                    }
                    return next;
                  });
                }}
                className="pointer-events-auto rounded-full border border-sky-300 bg-sky-100/95 px-3 py-1 text-[11px] font-bold text-sky-950 shadow-sm hover:bg-sky-200"
              >
                🍾 파도 유리병 줍기!
              </button>
            )}

          {/* Sakura Onsen Hot Spring Footbath (in neighboring Sakura Onsen Town) */}
          {telemetry.zoneId === "sakura-onsen-2d" && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                bridgeRef.current?.sendCommand({
                  type: "walkToFirstTenBeacon",
                  tx: 12,
                  ty: 11,
                  label: "♨️ 온천 족욕 힐링!",
                });
                setWorldEventsPlay((prev) => {
                  const { next, toast } = soakInOnsen(prev);
                  saveWorldEventsPlayState(next);
                  window.setTimeout(() => triggerCelebration(toast), 0);
                  return next;
                });
              }}
              className="pointer-events-auto rounded-full border border-pink-300 bg-pink-100/95 px-3 py-1 text-[11px] font-bold text-pink-950 shadow-sm hover:bg-pink-200"
            >
              ♨️ 노천 온천 족욕 ({worldEventsPlay.onsenSoaksCount})
            </button>
          )}

          {/* Starlight Station Daily Fortune Cookie */}
          {telemetry.zoneId === "starlight-station-2d" && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                const day = todayKst || getEffectiveKstDay();
                setWorldEventsPlay((prev) => {
                  const { next, fortune, isNew } = openFortuneCookie(prev, day);
                  saveWorldEventsPlayState(next);
                  bridgeRef.current?.sendCommand({ type: "playCelebration" });
                  window.setTimeout(() => {
                    setActiveFortune(fortune);
                    if (isNew) {
                      triggerCelebration("🔮 오늘의 별빛 포춘쿠키를 열었어요!");
                    }
                  }, 0);
                  return next;
                });
              }}
              className="pointer-events-auto rounded-full border border-indigo-300 bg-indigo-100/95 px-3 py-1 text-[11px] font-bold text-indigo-950 shadow-sm hover:bg-indigo-200"
            >
              {hasFortuneCookieToday(worldEventsPlay, todayKst)
                ? "🔮 오늘의 별빛 포춘쿠키!"
                : "🔮 오늘의 포춘쿠키 다시 보기"}
            </button>
          )}

          {pet && (
            <PetPlayBar key={pet.id} pet={pet} onPlay={(emoji, line, toast) => {
              soundEngine.playClick();
              bridgeRef.current?.sendCommand({ type: "triggerPetReaction", emoji, line });
              triggerCelebration(toast);
            }} />
          )}
        </div>
      )}

      {/* Starlight Station Fortune Cookie Card */}
      {activeFortune && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rounded-3xl border-2 border-indigo-300 bg-[#f5f3ff] p-5 text-[#312e81] shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-bold text-indigo-900">
                🔮 별빛 기차역 오늘의 포춘쿠키
              </span>
              <button
                type="button"
                onClick={() => setActiveFortune(null)}
                className="rounded-lg border border-indigo-200 bg-white px-2.5 py-0.5 text-xs font-semibold hover:bg-indigo-50"
              >
                닫기
              </button>
            </div>
            <p className="mt-3 rounded-2xl bg-white/90 p-4 text-center text-sm font-bold leading-relaxed text-[#312e81]">
              {activeFortune}
            </p>
            <div className="mt-2 text-center text-[10px] text-indigo-700">
              하루 1회(KST) · 스토리 운세 기록 (교환 불가)
            </div>
          </div>
        </div>
      )}

      {/* Beach Bottle Note Card */}
      {activeBottleNote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rounded-3xl border-2 border-sky-300 bg-[#f4fbff] p-5 text-[#0c4a6e] shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-[10px] font-bold text-sky-900">
                🍾 해변 유리병 쪽지 ({worldEventsPlay.collectedBottleIds.length}/6)
              </span>
              <button
                type="button"
                onClick={() => setActiveBottleNote(null)}
                className="rounded-lg border border-sky-200 bg-white px-2.5 py-0.5 text-xs font-semibold hover:bg-sky-50"
              >
                닫기
              </button>
            </div>
            <h3 className="mt-3 text-base font-bold">
              {activeBottleNote.title}
            </h3>
            <p className="mt-2 rounded-2xl bg-white/90 p-3 text-xs leading-relaxed text-[#334155]">
              &ldquo;{activeBottleNote.message}&rdquo;
            </p>
            <div className="mt-2 text-right text-[11px] font-bold text-sky-800">
              — {activeBottleNote.author}
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Left: Minimal Controls Guide */}
      <div className="pointer-events-none absolute bottom-3 left-3 hidden rounded-xl border border-[#d9c3a3] bg-[#fffaf0]/88 px-3 py-1.5 text-[11px] text-[#6d5038] shadow-xs lg:block">
        WASD 이동 · Space 점프 · E 상호작용
      </div>

      {/* Bottom-Right: Mobile Thumb Action Buttons + Camera Controls */}
      <div className="absolute right-3 bottom-3 flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5">
          {telemetry.nearbyPromptLabel && !isInterior && (
            <button
              type="button"
              onClick={() =>
                bridgeRef.current?.sendCommand({ type: "triggerInteract" })
              }
              className="flex h-10 items-center gap-1 rounded-2xl border-2 border-emerald-400 bg-emerald-600 px-3.5 text-xs font-bold text-white shadow-md transition active:scale-95 hover:bg-emerald-700"
            >
              <span>✋</span>
              <span>{telemetry.nearbyPromptLabel}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              bridgeRef.current?.sendCommand({ type: "triggerJump" })
            }
            className="flex h-10 items-center gap-1 rounded-2xl border-2 border-amber-300 bg-[#fffaf0]/95 px-3 text-xs font-bold text-[#3f2818] shadow-md transition active:scale-95 hover:bg-[#fff0d4]"
            aria-label="점프"
          >
            <span>⬆️</span>
            <span>점프</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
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
        {!isInterior && (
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
        )}
        <button
          type="button"
          onClick={() => bridgeRef.current?.sendCommand({ type: "resetCamera" })}
          className="h-9 rounded-xl border border-[#d9c3a3] bg-[#fffaf0]/92 px-3 text-xs font-semibold text-[#3f2818] shadow-sm transition hover:bg-[#fff0d4]"
        >
          중앙
        </button>
        </div>
      </div>

      {/* Life-Loop & Activity Modals */}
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
          onPerfectMiniGame={(label) =>
            triggerCelebration(`✨ PERFECT! ${label} 손맛 대성공!`)
          }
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

      {isActivityTab(activeModal) && (
        <ActivityModal
          api={api}
          initialTab={activeModal}
          inventory={inventory}
          myHomeSpaceId={myHomeSpaceId}
          fishCooldownUntilMs={fishCooldownUntilMs}
          farmHarvestReadyAtMs={farmHarvestReadyAtMs}
          errandDeliverReadyAtMs={errandDeliverReadyAtMs}
          onFishCooldownUpdated={(untilMs) => setFishCooldownUntilMs(untilMs)}
          onFarmHarvestReadyUpdated={(readyAtMs) =>
            setFarmHarvestReadyAtMs(readyAtMs)
          }
          onErrandDeliverReadyUpdated={(readyAtMs) =>
            setErrandDeliverReadyAtMs(readyAtMs)
          }
          onPerfectMiniGame={(label) =>
            triggerCelebration(`✨ PERFECT! ${label} 손맛 대성공!`)
          }
          onStateChanged={refreshPlayerState}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "codex" && (
        <CodexModal
          api={api}
          onMilestoneClaimed={async (m) => {
            triggerCelebration(
              `📖 도감 달성! +${m.reward.coins} COIN · +${m.reward.xp} XP${
                m.reward.title_badge ? ` · 🏅 [${m.reward.title_badge}]` : ""
              }`
            );
            await refreshPlayerState();
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "npc" && (
        <NpcModal
          api={api}
          inventory={inventory}
          initialNpcKey={selectedNpcKey}
          onAffinityCelebration={(msg) => triggerCelebration(msg)}
          onStateChanged={refreshPlayerState}
          onClose={() => {
            setSelectedNpcKey(null);
            setActiveModal(null);
          }}
        />
      )}

      {activeModal === "wardrobe" && (
        <WardrobeModal
          api={api}
          onWardrobeChanged={async (state, notice) => {
            applyWardrobeAppearance(state);
            if (notice) triggerCelebration(notice);
            await refreshPlayerState();
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "bulletin" && (
        <BulletinModal
          api={api}
          onFestivalCheered={(msg) => triggerCelebration(msg)}
          onStateChanged={refreshPlayerState}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "world-map" && (
        <WorldMapModal
          currentZoneId={telemetry.zoneId ?? "haedeun-town-2d"}
          onSelectZone={(zoneId) => {
            soundEngine.playClick();
            if (isInterior) {
              bridgeRef.current?.sendCommand({ type: "exitRoom" });
              window.setTimeout(() => {
                bridgeRef.current?.sendCommand({ type: "switchZone", zoneId });
              }, 260);
            } else {
              bridgeRef.current?.sendCommand({ type: "switchZone", zoneId });
            }
          }}
          onOpenO2oMissions={() => setActiveModal("o2o-missions")}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "o2o-missions" && (
        <O2oMissionModal
          api={api}
          serverPreview={process.env.NEXT_PUBLIC_LOCAL_O2O_PREVIEW === "1" && api.mode === "http" && Boolean(authSession)}
          isLocalExperience={
            process.env.NEXT_PUBLIC_LOCAL_HOME_PREVIEW === "1" ||
            api.mode !== "http" ||
            !authSession
          }
          firstTenState={firstTen}
          todayKst={todayKst}
          onCompleteHomeStoryHook={handleRecordRealLifeConnection}
          onMissionCheckedIn={(msg) => {
            triggerCelebration(msg);
            handleRecordRealLifeConnection();
          }}
          onOpenCoupons={() => setActiveModal("coupons")}
          onStateChanged={refreshPlayerState}
          onClose={() => setActiveModal(null)}
        />
      )}

      {(activeModal === "home-study" ||
        activeModal === "home-kitchen" ||
        activeModal === "home-theme") && (() => {
        const cookingSkill = skills.find((s) => s.skill === "cooking");
        return (
        <HomeLivingModal
          tab={activeModal as HomeModalTab}
          state={homeLiving}
          inventory={inventory}
          cookingLevel={cookingSkill?.level ?? 1}
          cookingXp={cookingSkill?.xp ?? 0}
          busy={homeLivingBusy || Boolean(telemetry.activeFieldActionLabel)}
          errorMessage={homeLivingError}
          canRetry={Boolean(homeLivingRetry)}
          onRetry={() => {
            if (homeLivingRetry) {
              void executeHomeLivingCommand(homeLivingRetry);
            }
          }}
          onStartRead={(bookKey, bookTitle) => {
            if (homeLivingInFlightRef.current || telemetry.activeFieldActionLabel) return;
            setHomeLivingError(null);
            setDecorateNotice(null);
            pendingHomeActionRef.current = {
              gen: homeLivingGenRef.current,
              idempotencyKey: createIdempotencyKey(),
            };
            bridgeRef.current?.sendCommand({
              type: "startHomeAction",
              actionKind: "read",
              durationMs: 2400,
              label: `[${bookTitle}] 독서 중`,
              metaKey: bookKey,
            });
          }}
          onStartCook={(dish) => {
            if (homeLivingInFlightRef.current || telemetry.activeFieldActionLabel) return;
            setHomeLivingError(null);
            setDecorateNotice(null);
            pendingHomeActionRef.current = {
              gen: homeLivingGenRef.current,
              idempotencyKey: createIdempotencyKey(),
            };
            bridgeRef.current?.sendCommand({
              type: "startHomeAction",
              actionKind: "cook",
              durationMs: 2800,
              label: `${dish.title} 조리 중`,
              metaKey: dish.key,
            });
          }}
          onGoGatherMushroom={() => {
            setActiveModal(null);
            bridgeRef.current?.sendCommand({ type: "exitRoom" });
            window.setTimeout(() => {
              bridgeRef.current?.sendCommand({
                type: "walkToAndAct",
                zoneId: "pine-forest-2d",
                tx: 11,
                ty: 8,
                onArrive: {
                  mode: "fieldAction",
                  actionKind: "forage_forest",
                  durationMs: 2600,
                  label: "🍄 솔숲 버섯 채집 중",
                },
              });
            }, 260);
          }}
          onApplyThemePreset={(presetId) => {
            const preset = HOME_THEME_PRESETS[presetId];
            soundEngine.playClick();
            void executeHomeLivingCommand({
              kind: "theme",
              spaceId: myHomeSpaceId,
              body: {
                themePreset: preset.id,
                floorTintHex: preset.floorTintHex,
                lightingId: preset.lightingId,
              },
              idempotencyKey: createIdempotencyKey(),
            });
          }}
          onSetFloorTint={(floorTintHex) => {
            soundEngine.playClick();
            void executeHomeLivingCommand({
              kind: "theme",
              spaceId: myHomeSpaceId,
              body: { floorTintHex },
              idempotencyKey: createIdempotencyKey(),
            });
          }}
          onSetLighting={(lightingId) => {
            soundEngine.playClick();
            void executeHomeLivingCommand({
              kind: "theme",
              spaceId: myHomeSpaceId,
              body: { lightingId },
              idempotencyKey: createIdempotencyKey(),
            });
          }}
          onUndoTheme={() => {
            if (!homeLiving.prevSnapshot) return;
            soundEngine.playClick();
            void executeHomeLivingCommand({
              kind: "undo",
              spaceId: myHomeSpaceId,
              idempotencyKey: createIdempotencyKey(),
            });
          }}
          onClose={() => setActiveModal(null)}
        />
        );
      })()}
      {activeModal === "postbox" && (
        <VillagerPostboxModal
          postbox={postbox}
          firstTenState={firstTen}
          todayKst={todayKst}
          onReply={(letter: DailyVillagerLetter, replyId: string) => {
            soundEngine.playClick();
            const day = getEffectiveKstDay();
            if (todayKst !== day) {
              setTodayKst(day);
              return;
            }
            setPostbox((prev) => {
              const { next, responseText, unlockedNewGarland } =
                submitLetterReply(prev, day, letter, replyId);
              if (next !== prev) {
                savePostboxState(next);
                bridgeRef.current?.sendCommand({ type: "playCelebration" });
                if (unlockedNewGarland) {
                  window.setTimeout(
                    () =>
                      triggerCelebration(
                        "🎐 우표 3개 달성! 해든 광장에 [해든 우정 가랜드]가 걸렸어요!"
                      ),
                    0
                  );
                } else if (responseText) {
                  window.setTimeout(
                    () => triggerCelebration(`💌 ${responseText}`),
                    0
                  );
                }
              }
              return next;
            });
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "photo-album" && (
        <PhotoAlbumModal
          extras={cozyExtras}
          currentZoneId={telemetry.zoneId ?? "haedeun-town-2d"}
          onCaptureSpot={(spotId) => {
            soundEngine.playClick();
            const day = todayKst || getEffectiveKstDay();
            setCozyExtras((prev) => {
              const { next, isNew, unlockedGalleryBoard, spot } =
                capturePhotoSpot(prev, spotId, day);
              if (isNew && spot) {
                saveCozyExtrasState(next);
                bridgeRef.current?.sendCommand({ type: "playCelebration" });
                window.setTimeout(() => {
                  triggerCelebration(
                    unlockedGalleryBoard
                      ? "🖼️ 5구역 완주! 해든 광장에 [해든 5구역 풍경 전시판]이 세워졌어요!"
                      : `📸 [${spot.title}] 풍경 찰칵! (${Object.keys(next.capturedPhotos).length}/${PHOTO_SPOTS.length})`
                  );
                }, 0);
              }
              return next;
            });
          }}
          onGoToZone={(zoneId) => {
            soundEngine.playClick();
            bridgeRef.current?.sendCommand({ type: "switchZone", zoneId });
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "campfire" && (
        <CampfireMiniGameModal
          extras={cozyExtras}
          onFinishGame={(score) => {
            soundEngine.playClick();
            const day = todayKst || getEffectiveKstDay();
            setCozyExtras((prev) => {
              const { next, isNewBest } = recordCampfireRoundResult(
                prev,
                score,
                day
              );
              saveCozyExtrasState(next);
              bridgeRef.current?.sendCommand({ type: "playCelebration" });
              window.setTimeout(() => {
                triggerCelebration(
                  isNewBest
                    ? `🔥 모닥불 마시멜로 신기록 ${score}점 달성! ✨`
                    : `🔥 모닥불 마시멜로 ${score}점 완성! 따뜻하게 쉬어갔어요.`
                );
              }, 0);
              return next;
            });
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "character-picker" && (
        <CharacterPickerModal
          selectedId={selectedCharId}
          onSelect={(id) => {
            soundEngine.playClick();
            setSelectedCharId(id);
            saveSelectedCharacterId(id);
            const picked = CHARACTER_ROSTER.find((c) => c.id === id);
            if (picked) {
              triggerCelebration(
                `${picked.emoji} [${picked.name}] 캐릭터로 변신했어요!`
              );
            }
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "lantern-story" && (
        <LanternStoryModal
          story={lanternStory}
          currentZoneId={telemetry.zoneId ?? "haedeun-town-2d"}
          onUpdateStory={(next, msg) => {
            setLanternStory(next);
            saveLanternStory(next);
            if (msg) triggerCelebration(msg);
          }}
          onGoToZone={(zoneId) => {
            soundEngine.playClick();
            if (isInterior) {
              bridgeRef.current?.sendCommand({ type: "exitRoom" });
              window.setTimeout(() => {
                bridgeRef.current?.sendCommand({ type: "switchZone", zoneId });
              }, 260);
            } else {
              bridgeRef.current?.sendCommand({ type: "switchZone", zoneId });
            }
          }}
          onEnterMyHome={() => {
            soundEngine.playDoor();
            if (isInterior) {
              bridgeRef.current?.sendCommand({ type: "exitRoom" });
              window.setTimeout(() => {
                bridgeRef.current?.sendCommand({
                  type: "enterRoom",
                  roomId: "interior_my_home",
                });
              }, 260);
            } else {
              bridgeRef.current?.sendCommand({
                type: "enterRoom",
                roomId: "interior_my_home",
              });
            }
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "coupons" && (
        <CouponModal
          api={api}
          wallet={wallet}
          onStateChanged={refreshPlayerState}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "flea-market" && (
        <FleaMarketModal
          api={api}
          inventory={inventory}
          onStateChanged={refreshPlayerState}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "neighbor-visits" && (
        <NeighborVisitsModal
          api={api}
          initialGuestbookSpaceId={guestbookSpaceId}
          onVisitHome={(target) => {
            setActiveModal(null);
            setGuestbookSpaceId(null);
            if (isInterior) {
              bridgeRef.current?.sendCommand({ type: "exitRoom" });
              window.setTimeout(() => {
                bridgeRef.current?.sendCommand(
                  target.is_mine
                    ? { type: "enterRoom", roomId: "interior_my_home" }
                    : {
                        type: "enterRoom",
                        roomId: "interior_neighbor_house",
                        visitTarget: {
                          spaceId: target.space_id,
                          ownerName: target.owner_name,
                          title: target.title,
                          width: target.width,
                          height: target.height,
                        },
                      }
                );
              }, 260);
            } else {
              bridgeRef.current?.sendCommand(
                target.is_mine
                  ? { type: "enterRoom", roomId: "interior_my_home" }
                  : {
                      type: "enterRoom",
                      roomId: "interior_neighbor_house",
                      visitTarget: {
                        spaceId: target.space_id,
                        ownerName: target.owner_name,
                        title: target.title,
                        width: target.width,
                        height: target.height,
                      },
                    }
              );
            }
          }}
          onClose={() => {
            setGuestbookSpaceId(null);
            setActiveModal(null);
          }}
        />
      )}

      {(activeModal === "quests" || activeModal === "village-missions") && (
        <QuestModal
          villageLife={myHomeSpaceId ? <VillageLife key={myHomeSpaceId} homeId={myHomeSpaceId} day={todayKst}
            pet={pet ? (pet.species === "cat" ? "내 고양이" : "내 강아지") : "이웃 강아지"} /> : <p>캐릭터의 집 정보를 불러오는 중이에요.</p>}
          startWithVillage={activeModal === "village-missions"}
          villageStories={myHomeSpaceId ? <ReturnMissions
            key={myHomeSpaceId}
            homeId={myHomeSpaceId}
            day={todayKst}
            zone={isInterior ? null : telemetry.zoneId ?? null}
            moving={telemetry.isTransitioning}
            travel={zoneId => {
              setActiveModal(null);
              bridgeRef.current?.sendCommand({ type: "switchZone", zoneId });
            }}
          /> : <p>캐릭터의 마이홈 정보를 불러온 뒤 의뢰를 시작할 수 있어요.</p>}
          day={questDay}
          quests={quests}
          festival={festival}
          mushroomQty={
            inventory.find((i) => i.asset === "ITEM_MUSHROOM")?.quantity ?? 0
          }
          claimingId={claimingQuestId}
          contributingFestival={contributingFestival}
          errorMsg={questErrorMsg}
          onClaimQuest={(id) => void handleClaimQuest(id)}
          onContributeFestival={() => void handleContributeFestival()}
          onClose={() => {
            setQuestErrorMsg(null);
            setActiveModal(null);
          }}
        />
      )}

      {activeModal === "profile" && (
        <ProfileModal
          skills={skills}
          totalXp={totalXp}
          characterLevel={characterLevel}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === "pet" && (
        <PetModal
          api={api}
          pet={pet}
          mealQty={
            inventory.find((i) => i.asset === "ITEM_MEAL")?.quantity ?? 0
          }
          onPetUpdated={refreshPlayerState}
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
          onSessionChanged={async (next) => setAuthSession(next)}
          onClose={() => setActiveModal(null)}
        />
      )}
    </div>
  );
}
