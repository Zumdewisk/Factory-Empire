import { islandRail } from './engine/siteArea';
import { seaText } from './i18n/seaText';
import {gate} from './engine/maritime';
import { placementMessage } from './i18n/placementMessage';
import { markConstruction } from './engine/visualMotion';
import { focusCamera, zoomCamera, stopCamera } from './engine/cameraMotion';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import { BottomStrip } from './components/BottomStrip';
import { CommandSidebar, WorkspaceView } from './components/CommandSidebar';
import { DashboardView } from './components/DashboardView';
import { EconomyView } from './components/EconomyView';
import { ExpansionView } from './components/ExpansionView';
import { JobPrioritiesView } from './components/JobPrioritiesView';
import { LoginScreen } from './components/LoginScreen';
import { MainMenu } from './components/MainMenu';
import { MissionsView } from './components/MissionsView';
import { OreDiscoveryView } from './components/OreDiscoveryView';
import { PlotPurchaseModal } from './components/PlotPurchaseModal';
import { ResearchView } from './components/ResearchView';
import { SaveLoadModal } from './components/SaveLoadModal';
import { SettingsModal } from './components/SettingsModal';
import { TelemetryView } from './components/TelemetryView';
import { TopBar } from './components/TopBar';
import { useAuth } from './contexts/AuthContext';
import { onGameBackground } from './hooks/onGameBackground';
import { usePWAUpdate } from './hooks/usePWAUpdate';
import { BUILDINGS } from './data/buildings';
import { RECIPE_MAP } from './data/recipes';
import { TECH_MAP } from './data/technologies';
import { migrateGameState, purchasePlot } from './engine/landExpansion';
import {
  type DemolitionSnapshot,
  demolishBuilding,
  getTile,
  placeBuilding,
  relocateBuilding,
  removePlacedBuildingForUndo,
  restoreDemolishedBuildingForUndo,
  upgradeBuilding,
} from './engine/placement';
import { createTrainAtStation, removeTrain } from './engine/railway';
import { updatePollutionGrid } from './engine/pollution';
import {
  createNewGameState,
  pushAlert,
  sellItemFromMarket,
  stepRealtimeSimulation,
  syncBuildingStaffAndHousing,
} from './engine/simulation';
import { bumpLayoutRevision } from './engine/stateCache';
import {
  findTutorialTargetTile,
  getTutorialHighlight,
  TUTORIAL_STEP_SPECS,
  TutorialLocateKind,
  TutorialSignals,
} from './engine/tutorial';
import { isQuotaError } from './firebase';
import { getBuildingName, getStoreRetailerNames } from './i18n/gameContent';
import { LanguageProvider, matchesControlEvent, TRANSLATIONS } from './i18n/translations';
import { loadSettings, retryPendingSaves, saveCheckpoint, saveSettings, syncCheckpoint } from './storage/saveManager';
import {
  AppLanguage,
  BuildingInstance,
  CameraState,
  Direction,
  GameSettings,
  GameState,
  ItemId,
  NewGameConfig,
  OverlayMode,
  Tile,
} from './types/game';

const GameViewport = lazy(() => import('./components/GameViewport').then(m => ({ default: m.GameViewport })));

const LogicCenterView = lazy(() => import('./components/LogicCenterView').then(m => ({ default: m.LogicCenterView })));

const BuildDock = lazy(() => import('./components/BuildDock').then(m => ({ default: m.BuildDock })));

const InspectorPanel = lazy(() => import('./components/InspectorPanel').then(m => ({ default: m.InspectorPanel })));

type UtilityDialog = 'none' | 'save' | 'settings';

type UndoOp =
  | { kind: 'place'; buildingId: string; costPaid: number }
  | { kind: 'demolish'; snapshot: DemolitionSnapshot; refundPaid: number }
  | {
      kind: 'relocate';
      buildingId: string;
      prevX: number;
      prevY: number;
      prevRotation: Direction;
    }
  | {
      kind: 'upgrade';
      buildingId: string;
      costPaid: number;
      prevLevel: number;
      prevStorageLimit: number;
    };

interface UndoEntry {
  batchId?: number;
  kind: UndoOp['kind'];
  ops: UndoOp[];
}

export default function App() {
  const { user, authReady, localMode, logout } = useAuth();
  const [screen, setScreen] = useState<'menu' | 'playing'>('menu');
  const [hasSession, setHasSession] = useState(false);

  const [settings, setSettings] = useState<GameSettings>(() => {
    const saved = loadSettings();
    return document.documentElement.lang === 'sv' ? { ...saved, language: 'sv' } : saved;
  });

  const saveActiveGame = useCallback(async () => {
    if (screen !== 'playing') return;
    if ((!user && !localMode) || !stateRef.current) throw new Error('No active save target');
    const st = stateRef.current;
    const checkpoint = await saveCheckpoint(st, user?.uid);
    if (!user?.emailVerified) return;
    try {
      await syncCheckpoint(user, checkpoint);
    } catch (cloudError) {
      return { cloudError };
    }
  }, [screen, user, localMode]);

  const {
    needRefresh,
    isUpdating: isPWAUpdating,
    saveFailed,
    applyUpdate,
    dismissUpdate,
  } = usePWAUpdate({
    isSafeToReload: screen === 'menu',
    onSaveBeforeReload: async () => { await saveActiveGame(); },
  });
  const languageRef = useRef(settings.language);
  languageRef.current = settings.language;
  const [initialWorld] = useState(() =>
    createNewGameState({
      mode: 'campaign',
      mapSize: 'small',
      seed: 'IRONVALLEY',
      difficulty: 'balanced',
      startingMoney: 1800,
      abundance: 'standard',
      initialSpeed: 1,
      startingEra: 1,
      sandboxOptions: {
        unlimitedMoney: false,
        instantBuild: false,
        unlockAllTech: false,
        unlimitedStorage: false,
      },
      enableTutorial: true,
    })
  );

  const stateRef = useRef<GameState>(initialWorld);
  const cameraRef = useRef<CameraState>({
    x: 24,
    y: 24,
    zoom: 1.0,
    rotation: 0,
  });

  const [, setHudTick] = useState(0);
  const [activeView, setActiveView] = useState<WorkspaceView>('city');
  const [activeBuildDefId, setBuildSelection] = useState<string | null>(null);
  const [heldShiftSide, setHeldShiftSide] = useState<'left' | 'right' | null>(null);
  const heldShiftsRef = useRef<Set<'left' | 'right'>>(new Set());
  const [buildRotation, setBuildRotation] = useState<Direction>(1);
  const [toolMode, setToolMode] = useState<'build' | 'demolish' | 'relocate' | 'eyedropper'>('build');

  const effectiveBuildDefId =
    toolMode === 'build' && activeBuildDefId === 'conveyor_belt'
      ? heldShiftSide === 'left'
        ? 'conveyor_belt_rtl'
        : heldShiftSide === 'right'
          ? 'conveyor_belt_ltr'
          : activeBuildDefId
      : activeBuildDefId;
  const [relocatingBuildingId, setRelocatingBuildingId] = useState<string | null>(null);
  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(null);
  const [selectedTrainId, setSelectedTrainId] = useState<string | null>(null);
  const [selectedTileCoords, setSelectedTileCoords] = useState<{ x: number; y: number } | null>(
    null
  );
  const [manualOverlay, setManualOverlay] = useState<OverlayMode>('none');
  const [buildOverlay, setBuildOverlay] = useState<OverlayMode | null>(null);
  const overlayMode = buildOverlay ?? manualOverlay;
  const [utilityDialog, setUtilityDialog] = useState<UtilityDialog>('none');
  const [menuSettingsOpen, setMenuSettingsOpen] = useState(false);
  const [inspectedPlotId, setInspectedPlotId] = useState<string | null>(null);
  const undoStackRef = useRef<UndoEntry[]>([]);
  const tutorialSignalsRef = useRef<TutorialSignals>({
    cameraMoved: false,
    tileInspected: false,
    usedUtilityOverlay: false,
    inspectedWarehouse: false,
    visitedEconomy: false,
    usedDemolishOrUndo: false,
  });
  const tutorialAdvanceTimerRef = useRef<number | null>(null);

  // Collapsible Menu States
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [maritimeSite, setMaritimeSite] = useState<string | null>(null);
  const [buildDockCollapsed, setBuildDockCollapsed] = useState(false);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [bottomStripCollapsed, setBottomStripCollapsed] = useState(false);

  const allMenusCollapsed =
    sidebarCollapsed && buildDockCollapsed && inspectorCollapsed && bottomStripCollapsed;

  const toggleAllMenus = useCallback(() => {
    const next = !allMenusCollapsed;
    setSidebarCollapsed(next);
    setBuildDockCollapsed(next);
    setInspectorCollapsed(next);
    setBottomStripCollapsed(next);
    soundEngine.playClick();
  }, [allMenusCollapsed]);

  const forceHudRefresh = useCallback(() => setHudTick((t) => (t + 1) % 1000000), []);

  const clearTutorialAdvanceTimer = useCallback(() => {
    if (tutorialAdvanceTimerRef.current !== null) {
      window.clearTimeout(tutorialAdvanceTimerRef.current);
      tutorialAdvanceTimerRef.current = null;
    }
  }, []);

  const resetTutorialSignals = useCallback(() => {
    clearTutorialAdvanceTimer();
    tutorialSignalsRef.current = {
      cameraMoved: false,
      tileInspected: false,
      usedUtilityOverlay: false,
      inspectedWarehouse: false,
      visitedEconomy: false,
      usedDemolishOrUndo: false,
    };
  }, [clearTutorialAdvanceTimer]);

  const markTutorialSignal = useCallback(
    (key: keyof TutorialSignals) => {
      if (!tutorialSignalsRef.current[key]) {
        tutorialSignalsRef.current[key] = true;
        forceHudRefresh();
      }
    },
    [forceHudRefresh]
  );

  const handleZoomCamera = useCallback(
    (factor: number) => {
      zoomCamera(cameraRef.current, factor);
      markTutorialSignal('cameraMoved');
      soundEngine.playClick();
    },
    [markTutorialSignal]
  );

  const handleLanguageChange = useCallback((language: AppLanguage) => {
    setSettings((prev) => ({ ...prev, language }));
  }, []);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleRotateCamera = useCallback(
    (delta: 1 | -1) => {
      stopCamera(cameraRef.current);
      cameraRef.current.rotation = ((cameraRef.current.rotation + delta + 4) % 4) as Direction;
      markTutorialSignal('cameraMoved');
      soundEngine.playClick();
      forceHudRefresh();
    },
    [forceHudRefresh, markTutorialSignal]
  );

  const handleRotateBuilding = useCallback(() => {
    soundEngine.playClick();
    setBuildRotation((r) => ((r + 1) % 4) as Direction);
  }, []);

  const handleToggleBuildDock = useCallback(() => {
    soundEngine.playClick();
    setBuildDockCollapsed((c) => !c);
  }, []);

  // The dock and eyedropper share this selection path. Cancelling a tool
  // restores the player's last manual map layer.
  const setActiveBuildDefId = useCallback((id: string | null) => {
    const def = id ? BUILDINGS[id] : undefined;
    const layer = def?.isPowerLine ? 'power' : def?.isWaterPipe ? 'water' : null;
    if (id) setMaritimeSite(null);
    setBuildSelection(id);
    setBuildOverlay(layer);
    if (layer) markTutorialSignal('usedUtilityOverlay');
  }, [markTutorialSignal]);

  const handleSelectDockBuilding = useCallback((defId: string | null) => {
    soundEngine.playClick();
    setActiveBuildDefId(defId);
  }, [setActiveBuildDefId]);

  const handleSetToolMode = useCallback((mode: 'build' | 'demolish' | 'relocate' | 'eyedropper') => {
    soundEngine.playClick();
    setToolMode(mode);
    setRelocatingBuildingId(null);
    if (mode !== 'build') setActiveBuildDefId(null);
  }, [setActiveBuildDefId]);

  const handleSellMarketItem = useCallback(
    (itemId: ItemId, qty: number) => {
      const st = stateRef.current;
      const res = sellItemFromMarket(st, itemId, qty);
      if (res.sold > 0) {
        soundEngine.playSell();
        pushAlert(st, 'success', `Sold ${res.sold}× ${itemId} for $${res.revenue.toFixed(0)}`);
        forceHudRefresh();
        return;
      }
      const retailerNames = getStoreRetailerNames(itemId, languageRef.current);
      if (retailerNames && qty > 0) {
        soundEngine.playError();
        const msgKey =
          Math.floor(st.population.total) < 1 ? 'storeNoCitizensAlert' : 'storeNoStockAlert';
        pushAlert(
          st,
          'warning',
          TRANSLATIONS[languageRef.current][msgKey].replace('{store}', retailerNames)
        );
        forceHudRefresh();
      }
    },
    [forceHudRefresh]
  );

  const handleToggleAutoSell = useCallback(
    (itemId: ItemId, autoSell: boolean) => {
      const st = stateRef.current;
      if (st.market[itemId]) {
        st.market[itemId].autoSell = autoSell;
        soundEngine.playClick();
        forceHudRefresh();
      }
    },
    [forceHudRefresh]
  );

  const handleSetMarketReserve = useCallback(
    (itemId: ItemId, reserve: number) => {
      const st = stateRef.current;
      if (st.market[itemId]) {
        st.market[itemId].reserveQty = reserve;
        forceHudRefresh();
      }
    },
    [forceHudRefresh]
  );

  const handleSetTaxRate = useCallback(
    (rate: number) => {
      stateRef.current.population.taxRate = rate;
      forceHudRefresh();
    },
    [forceHudRefresh]
  );

  const handleSelectTech = useCallback(
    (techId: string) => {
      const st = stateRef.current;
      const t = TECH_MAP[techId];
      if (!t) return;
      const prereqsMet =
        st.sandboxOptions.unlockAllTech ||
        t.prerequisites.every((p) => st.unlockedTechs.includes(p));
      if (!prereqsMet || gate(st,techId) || st.unlockedTechs.includes(techId)) {
        soundEngine.playError();
        return;
      }
      st.activeTechId = techId;
      if (st.researchPoints >= t.costRP) {
        st.researchPoints -= t.costRP;
        st.unlockedTechs.push(t.id);
        if (t.era > st.currentEra) st.currentEra = t.era;
        st.activeTechId = null;
        soundEngine.playResearchComplete();
        pushAlert(st, 'success', `Era ${t.era} · ${t.name}`);
      } else {
        soundEngine.playClick();
      }
      forceHudRefresh();
    },
    [forceHudRefresh]
  );

  const handleInspectPlot = useCallback((plotId: string) => {
    soundEngine.playClick();
    setInspectedPlotId(plotId);
  }, []);

  const handleFocusPlot = useCallback(
    (px: number, py: number) => {
      cameraRef.current.x = px;
      cameraRef.current.y = py;
      cameraRef.current.zoom = Math.min(cameraRef.current.zoom, 0.85);
      setActiveView('city');
      soundEngine.playClick();
      forceHudRefresh();
    },
    [forceHudRefresh]
  );

  const handleOpenResearchView = useCallback(() => {
    soundEngine.playClick();
    setActiveView('research');
  }, []);

  const handleOpenExpansionView = useCallback(() => {
    soundEngine.playClick();
    setActiveView('expansion');
  }, []);

  const handleEyedropTile = useCallback((defId: string, rot: Direction) => {
    soundEngine.playClick();
    setActiveBuildDefId(defId);
    setBuildRotation(rot);
    setToolMode('build');
    const sv = settings.language === 'sv';
    const bName = getBuildingName(defId, settings.language);
    pushAlert(stateRef.current, 'info', sv ? `Kopierade ${bName}` : `Copied ${bName}`);
    forceHudRefresh();
  }, [forceHudRefresh, settings.language, setActiveBuildDefId]);

  const pushUndoOp = useCallback((op: UndoOp, batchId?: number) => {
    const stack = undoStackRef.current;
    const top = stack[stack.length - 1];
    if (batchId !== undefined && top && top.batchId === batchId && top.kind === op.kind) {
      top.ops.push(op);
      return;
    }
    stack.push({ batchId, kind: op.kind, ops: [op] });
    if (stack.length > 60) {
      stack.shift();
    }
  }, []);

  const handleUndo = useCallback(() => {
    const st = stateRef.current;
    const stack = undoStackRef.current;
    if (stack.length === 0) return;

    const entry = stack.pop()!;
    let changed = false;
    let refunded = 0;

    for (let i = entry.ops.length - 1; i >= 0; i--) {
      const op = entry.ops[i];
      if (op.kind === 'place') {
        if (removePlacedBuildingForUndo(st, op.buildingId, op.costPaid)) {
          changed = true;
          refunded += op.costPaid;
          setSelectedBuildingId((prev) => (prev === op.buildingId ? null : prev));
        }
      } else if (op.kind === 'demolish') {
        if (restoreDemolishedBuildingForUndo(st, op.snapshot, op.refundPaid)) {
          changed = true;
        }
      } else if (op.kind === 'relocate') {
        const res = relocateBuilding(st, op.buildingId, op.prevX, op.prevY, op.prevRotation);
        if (res.valid) changed = true;
      } else if (op.kind === 'upgrade') {
        const b = st.buildings[op.buildingId];
        if (b) {
          b.level = op.prevLevel;
          b.storageLimit = op.prevStorageLimit;
          if (op.costPaid > 0 && !st.sandboxOptions.unlimitedMoney) {
            st.economy.money += op.costPaid;
            st.economy.totalSpent = Math.max(0, st.economy.totalSpent - op.costPaid);
            refunded += op.costPaid;
          }
          changed = true;
        }
      }
    }

    if (changed) {
      syncBuildingStaffAndHousing(st);
      markTutorialSignal('usedDemolishOrUndo');
      soundEngine.playClick();
      const sv = settings.language === 'sv';
      if (entry.kind === 'place' || entry.kind === 'upgrade') {
        pushAlert(
          st,
          'info',
          refunded > 0
            ? sv
              ? `Ångrade (${entry.ops.length}) · +$${refunded} återbetalat`
              : `Undid action (${entry.ops.length}) · +$${refunded} refunded`
            : sv
            ? 'Ångrade placering'
            : 'Undid placement'
        );
      } else if (entry.kind === 'demolish') {
        pushAlert(
          st,
          'info',
          sv
            ? `Återställde ${entry.ops.length} riven struktur`
            : `Restored ${entry.ops.length} demolished structure(s)`
        );
      }
      forceHudRefresh();
    } else {
      soundEngine.playError();
      forceHudRefresh();
    }
  }, [forceHudRefresh, markTutorialSignal, settings.language]);

  // Sync audio engine with settings
  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', !!settings.reducedMotion);
    document.documentElement.classList.toggle('steady-lights', !!settings.noFlashes);
    document.documentElement.classList.toggle('few-particles', !!settings.fewerParticles);
    soundEngine.updateSettings(settings);
    saveSettings(settings);
  }, [settings]);

  // Reset active session if user logs out
  useEffect(() => {
    if (authReady && !user && !localMode) {
      setHasSession(false);
      setScreen('menu');
      setUtilityDialog('none');
    }
  }, [authReady, user, localMode]);

  // Smooth 60 FPS simulation driver + throttled React HUD refresh
  useEffect(() => {
    if ((!user && !localMode) || screen !== 'playing') return;
    let prevUnlockedCount = stateRef.current.unlockedTechs.length;
    let raf = 0;
    let lastTs = performance.now();
    let hudAccumSec = 0;

    const tickFrame = (ts: number) => {
      const dt = Math.min(0.08, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;

      const st = stateRef.current;
      if (st.simSpeed > 0 && dt > 0) {
        stepRealtimeSimulation(st, dt);
        if (st.unlockedTechs.length > prevUnlockedCount) {
          prevUnlockedCount = st.unlockedTechs.length;
          soundEngine.playResearchComplete();
        }
      }

      hudAccumSec += dt;
      if (st.simSpeed > 0 && hudAccumSec >= 0.45) {
        hudAccumSec = 0;
        forceHudRefresh();
      }

      raf = requestAnimationFrame(tickFrame);
    };

    raf = requestAnimationFrame(tickFrame);
    return () => cancelAnimationFrame(raf);
  }, [user, localMode, screen, forceHudRefresh]);

  useEffect(() => {
    if (!user?.emailVerified) return;
    const retry = () => void retryPendingSaves(user).catch(() => {});
    retry();
    window.addEventListener('online', retry);
    window.addEventListener('focus', retry);
    return () => {
      window.removeEventListener('online', retry);
      window.removeEventListener('focus', retry);
    };
  }, [user, user?.emailVerified]);

  useEffect(() => {
    if ((!user && !localMode) || screen !== 'playing') return;
    let cancelled = false;
    let notifiedCloudFailure = false;
    const runAutoSave = async () => {
      const dict = TRANSLATIONS[languageRef.current] || TRANSLATIONS.en;
      try {
        const failed = await saveActiveGame();
        if (cancelled) return;
        if (failed && !notifiedCloudFailure) {
          pushAlert(stateRef.current, 'warning',
            isQuotaError(failed.cloudError) ? dict.cloudSyncQuotaWarning : dict.autoSaveCloudFailedAlert);
          forceHudRefresh();
        }
        notifiedCloudFailure = Boolean(failed);
      } catch {
        if (cancelled) return;
        pushAlert(stateRef.current, 'warning', dict.autoSaveLocalFailedAlert);
        forceHudRefresh();
      }
    };
    const stopBackgroundSave = onGameBackground(runAutoSave);
    const timer = window.setInterval(() => {
      // The hide handler already captured this session. A background tab
      // must not keep publishing over another device's progress.
      if (!document.hidden) void runAutoSave();
    }, Math.max(30000, settings.autoSaveIntervalSec * 1000));
    return () => {
      cancelled = true;
      stopBackgroundSave();
      window.clearInterval(timer);
    };
  }, [user, localMode, screen, settings.autoSaveIntervalSec, forceHudRefresh, saveActiveGame]);

  // Keyboard shortcuts using customizable keyBindings
  useEffect(() => {
    if (screen !== 'playing') {
      heldShiftsRef.current.clear();
      setHeldShiftSide(null);
      return;
    }
    const kb = settings.keyBindings;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        (e.target as HTMLElement)?.tagName === 'INPUT' ||
        (e.target as HTMLElement)?.tagName === 'SELECT' ||
        (e.target as HTMLElement)?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      if (e.code === 'ShiftLeft') {
        heldShiftsRef.current.add('left');
        setHeldShiftSide('left');
      } else if (e.code === 'ShiftRight') {
        heldShiftsRef.current.add('right');
        setHeldShiftSide('right');
      } else if (!e.shiftKey && heldShiftsRef.current.size > 0) {
        heldShiftsRef.current.clear();
        setHeldShiftSide(null);
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
        if (e.code === 'KeyZ' || e.key.toLowerCase() === 'z') {
          if (activeView === 'city' && utilityDialog === 'none') {
            e.preventDefault();
            handleUndo();
          }
          return;
        }
      }
      if (matchesControlEvent(e, 'rotateCameraLeft', kb) && activeView === 'city') {
        cameraRef.current.rotation = ((cameraRef.current.rotation + 3) % 4) as Direction;
        markTutorialSignal('cameraMoved');
        soundEngine.playClick();
      } else if (matchesControlEvent(e, 'rotateCameraRight', kb) && activeView === 'city') {
        cameraRef.current.rotation = ((cameraRef.current.rotation + 1) % 4) as Direction;
        markTutorialSignal('cameraMoved');
        soundEngine.playClick();
      } else if (matchesControlEvent(e, 'rotateBuilding', kb) && activeView === 'city') {
        setBuildRotation((r) => ((r + 1) % 4) as Direction);
        soundEngine.playClick();
      } else if (matchesControlEvent(e, 'togglePause', kb) && activeView === 'city') {
        e.preventDefault();
        stateRef.current.simSpeed = stateRef.current.simSpeed === 0 ? 1 : 0;
        soundEngine.playClick();
        forceHudRefresh();
      } else if (matchesControlEvent(e, 'toggleMenus', kb)) {
        e.preventDefault();
        toggleAllMenus();
      } else if (
        utilityDialog === 'none' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.code === 'Digit1' || e.code === 'Numpad1' || e.key === '1')
      ) {
        e.preventDefault();
        stateRef.current.simSpeed = 1;
        soundEngine.playClick();
        forceHudRefresh();
      } else if (
        utilityDialog === 'none' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.code === 'Digit2' || e.code === 'Numpad2' || e.key === '2')
      ) {
        e.preventDefault();
        stateRef.current.simSpeed = 2;
        soundEngine.playClick();
        forceHudRefresh();
      } else if (
        utilityDialog === 'none' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.code === 'Digit3' || e.code === 'Numpad3' || e.key === '3')
      ) {
        e.preventDefault();
        stateRef.current.simSpeed = 4;
        soundEngine.playClick();
        forceHudRefresh();
      } else if (
        utilityDialog === 'none' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.code === 'Digit4' || e.code === 'Numpad4' || e.key === '4')
      ) {
        e.preventDefault();
        stateRef.current.simSpeed = 8;
        soundEngine.playClick();
        forceHudRefresh();
      } else if (matchesControlEvent(e, 'toolEyedropper', kb) && activeView === 'city') {
        soundEngine.playClick();
        setToolMode((m) => (m === 'eyedropper' ? 'build' : 'eyedropper'));
        setActiveBuildDefId(null);
      } else if (matchesControlEvent(e, 'toolDemolish', kb) && activeView === 'city') {
        setToolMode((m) => (m === 'demolish' ? 'build' : 'demolish'));
        setActiveBuildDefId(null);
      } else if (matchesControlEvent(e, 'toolRelocate', kb) && activeView === 'city') {
        setToolMode((m) => (m === 'relocate' ? 'build' : 'relocate'));
        setActiveBuildDefId(null);
      } else if (e.code === 'Escape') {
        if (utilityDialog !== 'none') {
          setUtilityDialog('none');
        } else if (activeView !== 'city') {
          setActiveView('city');
        } else {
          setActiveBuildDefId(null);
          setToolMode('build');
          setRelocatingBuildingId(null);
          setSelectedBuildingId(null);
          setSelectedTileCoords(null);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ShiftLeft') {
        heldShiftsRef.current.delete('left');
        setHeldShiftSide(heldShiftsRef.current.has('right') ? 'right' : null);
      } else if (e.code === 'ShiftRight') {
        heldShiftsRef.current.delete('right');
        setHeldShiftSide(heldShiftsRef.current.has('left') ? 'left' : null);
      } else if (!e.shiftKey && heldShiftsRef.current.size > 0) {
        heldShiftsRef.current.clear();
        setHeldShiftSide(null);
      }
    };
    const onBlur = () => {
      if (heldShiftsRef.current.size > 0) {
        heldShiftsRef.current.clear();
        setHeldShiftSide(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [screen, activeView, utilityDialog, settings.keyBindings, toggleAllMenus, forceHudRefresh, handleUndo, markTutorialSignal, setActiveBuildDefId]);

  const startNewGame = (config: NewGameConfig) => {
    soundEngine.init();
    soundEngine.playClick();
    const fresh = createNewGameState(config);
    stateRef.current = fresh;
    cameraRef.current = {
      x: Math.floor(fresh.width / 2),
      y: Math.floor(fresh.height / 2),
      zoom: 1.0,
      rotation: 0,
    };
    setActiveBuildDefId(null);
    setSelectedBuildingId(null);
    setSelectedTileCoords(null);
    setToolMode('build');
    setUtilityDialog('none');
    setActiveView('city');
    undoStackRef.current = [];
    resetTutorialSignals();
    setHasSession(true);
    setScreen('playing');
    forceHudRefresh();
  };

  const loadExistingGame = (rawLoaded: GameState) => {
    soundEngine.init();
    soundEngine.playClick();
    const loaded = migrateGameState(rawLoaded);
    syncBuildingStaffAndHousing(loaded);
    updatePollutionGrid(loaded);
    stateRef.current = loaded;
    cameraRef.current = {
      x: Math.floor(loaded.width / 2),
      y: Math.floor(loaded.height / 2),
      zoom: 1.0,
      rotation: 0,
    };
    setActiveBuildDefId(null);
    setSelectedBuildingId(null);
    setSelectedTileCoords(null);
    setInspectedPlotId(null);
    setUtilityDialog('none');
    setActiveView('city');
    undoStackRef.current = [];
    resetTutorialSignals();
    setHasSession(true);
    setScreen('playing');
    forceHudRefresh();
  };

  const handleTileAction = (
    gx: number,
    gy: number,
    opts?: {
      rotation?: Direction;
      silentIfOccupied?: boolean;
      batchId?: number;
      isDragMove?: boolean;
    }
  ) => {
    const st = stateRef.current;
    const tile = getTile(st, gx, gy);
    if (!tile && toolMode === 'build' && effectiveBuildDefId && islandRail(effectiveBuildDefId)) {
      const result = placeBuilding(st,effectiveBuildDefId,gx,gy,opts?.rotation ?? buildRotation);
      if (result.ok && result.siteId) {
        pushUndoOp({ kind: 'place', buildingId: result.siteId, costPaid: result.costPaid ?? 0 }, opts?.batchId);
        soundEngine.playBuild();
      } else if (result.reason && !opts?.silentIfOccupied) {
        soundEngine.playError();
        pushAlert(st,'warning',seaText(placementMessage(result.reason, settings.language),settings.language));
      }
      forceHudRefresh();
      return;
    }
    if (!tile) return;

    if (toolMode === 'demolish') {
      let targetId: string | null = null;
      if (overlayMode === 'power' && tile.powerLineId) {
        targetId = tile.powerLineId;
      } else if (overlayMode === 'water' && tile.waterPipeId) {
        targetId = tile.waterPipeId;
      } else if ((overlayMode === 'logistics' || overlayMode === 'underground') && tile.undergroundBeltId) {
        targetId = tile.undergroundBeltId;
      } else if (tile.buildingId) {
        targetId = tile.buildingId;
      } else if (tile.bridgeBeltId) {
        targetId = tile.bridgeBeltId;
      } else if (tile.undergroundBeltId) {
        targetId = tile.undergroundBeltId;
      } else if (tile.platformId) {
        targetId = tile.platformId;
      } else if (!opts?.isDragMove) {
        targetId = tile.powerLineId || tile.waterPipeId || null;
      }

      if (targetId) {
        const res = demolishBuilding(st, targetId);
        if (res.ok && res.snapshot) {
          pushUndoOp(
            {
              kind: 'demolish',
              snapshot: res.snapshot,
              refundPaid: res.refundPaid ?? 0,
            },
            opts?.batchId
          );
          syncBuildingStaffAndHousing(st);
          markTutorialSignal('usedDemolishOrUndo');
          if (selectedBuildingId === targetId) setSelectedBuildingId(null);
          soundEngine.playDemolish();
          forceHudRefresh();
        } else if (!res.ok && res.reason && !opts?.isDragMove) {
          soundEngine.playError();
          pushAlert(st, 'warning', res.reason);
          forceHudRefresh();
        }
      }
      return;
    }

    if (toolMode === 'relocate') {
      if (!relocatingBuildingId) {
        const pickRelocate = tile.buildingId || tile.bridgeBeltId || tile.platformId;
        if (pickRelocate) {
          setRelocatingBuildingId(pickRelocate);
          soundEngine.playClick();
        }
      } else {
        const targetB = st.buildings[relocatingBuildingId];
        const prevX = targetB?.x ?? 0;
        const prevY = targetB?.y ?? 0;
        const prevRotation = targetB?.rotation ?? 0;
        const res = relocateBuilding(st, relocatingBuildingId, gx, gy, buildRotation);
        if (res.valid) {
          if (targetB) {
            pushUndoOp({
              kind: 'relocate',
              buildingId: relocatingBuildingId,
              prevX,
              prevY,
              prevRotation,
            });
          }
          soundEngine.playBuild();
          setRelocatingBuildingId(null);
          setToolMode('build');
        } else {
          soundEngine.playError();
          pushAlert(st, 'warning', placementMessage(res.reason || 'Cannot relocate here', settings.language));
        }
        forceHudRefresh();
      }
      return;
    }

    if (effectiveBuildDefId) {
      const rot = opts?.rotation ?? buildRotation;
      const res = placeBuilding(st, effectiveBuildDefId, gx, gy, rot);
      if (res.ok && res.building) {
        if (res.building.constructionProgress >= 1) {
          markConstruction(res.building, st.simTimeSec, performance.now() / 1000);
        }
        pushUndoOp(
          {
            kind: 'place',
            buildingId: res.building.id,
            costPaid: res.costPaid ?? 0,
          },
          opts?.batchId
        );
        syncBuildingStaffAndHousing(st);
        soundEngine.playBuild();
        if (res.building.defId === 'train_station') {
          setSelectedBuildingId(res.building.id);
        }
      } else {
        const isFundsError = Boolean(res.reason && res.reason.startsWith('Insufficient funds'));
        if (!opts?.silentIfOccupied || isFundsError) {
          soundEngine.playError();
          if (res.reason) pushAlert(st, 'warning', placementMessage(res.reason, settings.language));
        }
      }
      forceHudRefresh();
      return;
    }

    // Selection mode
    const pickId =
      (overlayMode === 'logistics' || overlayMode === 'underground') && tile.undergroundBeltId && st.buildings[tile.undergroundBeltId]
        ? tile.undergroundBeltId
        : tile.buildingId && st.buildings[tile.buildingId]
        ? tile.buildingId
        : tile.bridgeBeltId && st.buildings[tile.bridgeBeltId]
        ? tile.bridgeBeltId
        : tile.undergroundBeltId && st.buildings[tile.undergroundBeltId]
        ? tile.undergroundBeltId
        : tile.platformId && st.buildings[tile.platformId]
        ? tile.platformId
        : null;

    if (pickId && st.buildings[pickId]) {
      const clickedB = st.buildings[pickId];
      setSelectedBuildingId(pickId);
      setSelectedTrainId(null);
      setSelectedTileCoords(null);
      if (
        clickedB.defId === 'small_warehouse' ||
        clickedB.defId === 'large_warehouse' ||
        clickedB.defId === 'industrial_storage'
      ) {
        markTutorialSignal('inspectedWarehouse');
      }
      soundEngine.playClick();
    } else {
      if (tile.deposit) {
        markTutorialSignal('tileInspected');
      }
      setSelectedBuildingId(null);
      setSelectedTrainId(null);
      setSelectedTileCoords({ x: gx, y: gy });
    }
  };

  const handleRightClickCancel = () => {
    setActiveBuildDefId(null);
    setToolMode('build');
    setRelocatingBuildingId(null);
  };

  const state = stateRef.current;
  const activeTutorialSpec =
    screen === 'playing' && !state.tutorialDismissed
      ? TUTORIAL_STEP_SPECS[state.tutorialStep] || null
      : null;
  const activeTutorialCompleted = Boolean(
    activeTutorialSpec &&
      !state.tutorialDismissed &&
      activeTutorialSpec.isCompleted(state, tutorialSignalsRef.current)
  );
  const tutorialHighlight =
    activeTutorialSpec && !activeTutorialCompleted
      ? getTutorialHighlight(activeTutorialSpec, state, tutorialSignalsRef.current)
      : null;

  useEffect(() => {
    if (
      screen !== 'playing' ||
      !activeTutorialSpec ||
      stateRef.current.tutorialDismissed ||
      !activeTutorialCompleted
    ) {
      return;
    }
    const st = stateRef.current;
    if (!st.tutorialRewardedSteps) st.tutorialRewardedSteps = [];
    if (!st.tutorialRewardedSteps.includes(activeTutorialSpec.id)) {
      st.tutorialRewardedSteps.push(activeTutorialSpec.id);
      if (!st.sandboxOptions.unlimitedMoney && activeTutorialSpec.rewardCoins > 0) {
        st.economy.money += activeTutorialSpec.rewardCoins;
        st.economy.totalEarned += activeTutorialSpec.rewardCoins;
      }
      soundEngine.playSell();
      const dict = TRANSLATIONS[settings.language] || TRANSLATIONS.en;
      const stepTitle = dict[activeTutorialSpec.titleKey];
      pushAlert(
        st,
        'success',
        `${dict.tutRewardToast}: ${stepTitle} (+$${activeTutorialSpec.rewardCoins})`
      );
      forceHudRefresh();
    }

    if (tutorialAdvanceTimerRef.current === null) {
      tutorialAdvanceTimerRef.current = window.setTimeout(() => {
        tutorialAdvanceTimerRef.current = null;
        const cur = stateRef.current;
        if (cur.tutorialDismissed) return;
        if (cur.tutorialStep >= TUTORIAL_STEP_SPECS.length - 1) {
          cur.tutorialDismissed = true;
        } else {
          cur.tutorialStep++;
        }
        forceHudRefresh();
      }, 1300);
    }
  }, [
    screen,
    activeTutorialSpec,
    activeTutorialCompleted,
    settings.language,
    forceHudRefresh,
  ]);

  useEffect(() => {
    return () => clearTutorialAdvanceTimer();
  }, [clearTutorialAdvanceTimer]);

  const handleLocateTutorialTarget = useCallback(
    (kind: TutorialLocateKind) => {
      const st = stateRef.current;
      const target = findTutorialTargetTile(
        st,
        kind,
        Math.round(cameraRef.current.x),
        Math.round(cameraRef.current.y)
      );
      if (!target) {
        soundEngine.playError();
        const dict = TRANSLATIONS[settings.language] || TRANSLATIONS.en;
        pushAlert(st, 'warning', dict.tutNoTargetFound);
        forceHudRefresh();
        return;
      }
      setActiveView('city');
      focusCamera(cameraRef.current,target.x,target.y);
      if (target.rotation !== undefined) {
        setBuildRotation(target.rotation);
      }
      if (kind === 'deposit') {
        markTutorialSignal('tileInspected');
      }
      soundEngine.playClick();
      forceHudRefresh();
    },
    [forceHudRefresh, markTutorialSignal, settings.language]
  );

  const selectedBuilding: BuildingInstance | null = selectedBuildingId
    ? state.buildings[selectedBuildingId] || null
    : null;
  const selectedTrain = selectedTrainId ? state.trains[selectedTrainId] || null : null;
  const selectedTile: Tile | null =
    !selectedBuilding && !selectedTrain && selectedTileCoords
      ? getTile(state, selectedTileCoords.x, selectedTileCoords.y)
      : null;

  const canLeaveGame = async () => {
    if (screen !== 'playing') return true;
    const dict = TRANSLATIONS[languageRef.current] || TRANSLATIONS.en;
    try {
      const failed = await saveActiveGame();
      return !failed || window.confirm(dict.leaveWithLocalSave);
    } catch {
      return window.confirm(dict.leaveWithoutSaving);
    }
  };

  const handleLogout = async () => {
    if (!(await canLeaveGame())) return;
    setHasSession(false);
    setScreen('menu');
    setUtilityDialog('none');
    await logout();
  };

  if (!authReady) {
    return (
      <div className="h-screen w-screen bg-base text-ice flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="font-stencil text-lg font-bold tracking-widest text-signal uppercase">
            Factory Empire
          </div>
          <div className="text-xs font-mono-num text-dim">
            VERIFYING SESSION CREDENTIALS...
          </div>
        </div>
      </div>
    );
  }

  if (!user && !localMode) {
    return (
      <LanguageProvider lang={settings.language}>
        <LoginScreen language={settings.language} onChangeLanguage={handleLanguageChange} />
      </LanguageProvider>
    );
  }

  if (screen === 'menu') {
    return (
      <LanguageProvider lang={settings.language}>
        {needRefresh && (
          <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[100] max-w-xl w-[92%] sm:w-auto bg-base border-2 border-sun shadow-2xl p-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 text-xs select-none">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-signal animate-pulse shrink-0" />
              <RefreshCw
                className={`w-4 h-4 text-signal shrink-0 ${isPWAUpdating ? 'animate-spin' : ''}`}
              />
              <div className="min-w-0">
                <div className="font-bold text-signal uppercase tracking-wide truncate">
                  {TRANSLATIONS[settings.language]?.updateAvailable || 'Update Available'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 ml-auto">
              <button
                onClick={() => void applyUpdate()}
                disabled={isPWAUpdating}
                className="px-3 py-1.5 bg-signal hover:bg-signal text-ink font-bold uppercase tracking-wider text-[11px] border border-sun cursor-pointer active:translate-y-[1px] disabled:opacity-50"
              >
                {isPWAUpdating
                  ? '...'
                  : TRANSLATIONS[settings.language]?.updateAndReload || 'Update & Reload'}
              </button>
              <button
                onClick={dismissUpdate}
                className="px-2.5 py-1.5 bg-deck hover:bg-panel text-mist hover:text-ice text-[11px] border border-line cursor-pointer"
              >
                {TRANSLATIONS[settings.language]?.dismissUpdate || 'Later'}
              </button>
            </div>
          </div>
        )}
        <MainMenu
          onStartNewGame={startNewGame}
          onLoadState={loadExistingGame}
          onOpenSettings={() => setMenuSettingsOpen(true)}
          onLogout={handleLogout}
          hasActiveSession={hasSession}
          onResumeSession={() => setScreen('playing')}
        />
        {menuSettingsOpen && (
          <SettingsModal
            settings={settings}
            onUpdate={setSettings}
            onClose={() => setMenuSettingsOpen(false)}
          />
        )}
      </LanguageProvider>
    );
  }

  const userLabel = user?.displayName || user?.email?.split('@')[0] || (settings.language === 'sv' ? 'Lokal spelare' : 'Local player');

  return (
    <LanguageProvider lang={settings.language}>
      <div
        className="h-screen w-screen overflow-hidden flex bg-base text-ice"
        style={{ fontSize: `${settings.uiScale * 100}%` }}
      >
        {/* Mobile backdrop for drawer */}
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-black/60 z-30 md:hidden backdrop-blur-[1px]"
          />
        )}

        {/* Persistent Industrial Navigation Sidebar */}
        <CommandSidebar
          state={state}
          activeView={activeView}
          userLabel={userLabel}
          collapsed={sidebarCollapsed}
          mobileOpen={mobileMenuOpen}
          tutorialHighlight={tutorialHighlight}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onToggleCollapse={() => {
            soundEngine.playClick();
            setSidebarCollapsed((c) => !c);
          }}
          onSelectView={(view) => {
            soundEngine.playClick();
            if (view === 'economy') markTutorialSignal('visitedEconomy');
            setActiveView(view);
            setMobileMenuOpen(false);
          }}
          onOpenSaveLoad={() => {
            soundEngine.playClick();
            setUtilityDialog('save');
            setMobileMenuOpen(false);
          }}
          onOpenSettings={() => {
            soundEngine.playClick();
            setUtilityDialog('settings');
            setMobileMenuOpen(false);
          }}
          onOpenMenu={async () => {
            soundEngine.playClick();
            if (!(await canLeaveGame())) return;
            setScreen('menu');
            setMobileMenuOpen(false);
          }}
          onLogout={() => {
            setMobileMenuOpen(false);
            handleLogout();
          }}
        />

        {/* Right Main Workspace Column */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <TopBar
            state={state}
            settings={settings}
            activeView={activeView}
            overlayMode={overlayMode}
            menusCollapsed={allMenusCollapsed}
            tutorialHighlight={tutorialHighlight}
            onOpenMobileMenu={() => setMobileMenuOpen((o) => !o)}
            onSetSpeed={(spd) => {
              state.simSpeed = spd;
              soundEngine.playClick();
              forceHudRefresh();
            }}
            onRotateCamera={handleRotateCamera}
            onZoomCamera={handleZoomCamera}
            onToggleMenus={toggleAllMenus}
            onSetOverlay={(mode) => {
              setBuildOverlay(null);
              setManualOverlay(mode);
              if (mode === 'power' || mode === 'water') {
                markTutorialSignal('usedUtilityOverlay');
              }
              soundEngine.playClick();
            }}
            onSelectView={(view) => {
              soundEngine.playClick();
              if (view === 'economy') markTutorialSignal('visitedEconomy');
              setActiveView(view);
            }}
          />

          <main className="relative flex-1 overflow-hidden">
            <Suspense fallback={<div role="status" className="p-4 text-signal">{settings.language === 'sv' ? 'Laddar…' : 'Loading…'}</div>}>
            {activeView === 'city' && (
              <>
                <GameViewport
                  maritimeSite={state.unlockedTechs.includes('maritime') ? maritimeSite : null}
                  toggleSea={open => setMaritimeSite(current => open ? current ?? 'Harbor' : null)}
                  stateRef={stateRef}
                  cameraRef={cameraRef}
                  activeBuildDefId={effectiveBuildDefId}
                  buildRotation={buildRotation}
                  toolMode={toolMode}
                  relocatingBuildingId={relocatingBuildingId}
                  selectedBuildingId={selectedBuildingId}
                  selectedTrainId={selectedTrainId}
                  overlayMode={overlayMode}
                  settings={settings}
                  onTileAction={handleTileAction}
                  onRightClickCancel={handleRightClickCancel}
                  onRotateBuilding={handleRotateBuilding}
                  onZoomCamera={handleZoomCamera}
                  onRotateCamera={handleRotateCamera}
                  onCameraActivity={() => markTutorialSignal('cameraMoved')}
                  onDepositInspected={() => markTutorialSignal('tileInspected')}
                  onEyedropTile={handleEyedropTile}
                  onInspectPlot={(plotId) => {
                    soundEngine.playClick();
                    setInspectedPlotId(plotId);
                  }}
                  onSelectTrain={(trainId) => {
                    soundEngine.playClick();
                    setSelectedTrainId(trainId);
                    setSelectedBuildingId(null);
                    setSelectedTileCoords(null);
                  }}
                />

                <BuildDock
                  openSea={kind=>{handleRightClickCancel();setBuildDockCollapsed(true);setInspectorCollapsed(true);setMaritimeSite(kind)}}
                  state={state}
                  activeBuildDefId={activeBuildDefId}
                  buildRotation={buildRotation}
                  toolMode={toolMode}
                  collapsed={buildDockCollapsed}
                  tutorialHighlight={tutorialHighlight}
                  onToggleCollapse={handleToggleBuildDock}
                  onSelectBuilding={handleSelectDockBuilding}
                  onRotateBuilding={handleRotateBuilding}
                  onSetToolMode={handleSetToolMode}
                  canUndo={undoStackRef.current.length > 0}
                  onUndo={handleUndo}
                />

                <InspectorPanel
                  state={state}
                  selectedBuilding={selectedBuilding}
                  selectedTrain={selectedTrain}
                  selectedTile={selectedTile}
                  collapsed={inspectorCollapsed}
                  onToggleCollapse={() => {
                    soundEngine.playClick();
                    setInspectorCollapsed((c) => !c);
                  }}
                  onClose={() => {
                    setSelectedBuildingId(null);
                    setSelectedTrainId(null);
                    setSelectedTileCoords(null);
                  }}
                  onSelectBuilding={(bid) => {
                    soundEngine.playClick();
                    setSelectedTrainId(null);
                    setSelectedBuildingId(bid);
                    setSelectedTileCoords(null);
                  }}
                onSelectRecipe={(bid, rid) => {
                  const b = state.buildings[bid];
                  const rec = RECIPE_MAP[rid];
                  const bDef = b ? BUILDINGS[b.defId] : null;
                  if (
                    b &&
                    rec &&
                    (state.sandboxOptions.unlockAllTech ||
                      ((!rec.techRequired || state.unlockedTechs.includes(rec.techRequired)) &&
                        (!bDef?.techRequired || state.unlockedTechs.includes(bDef.techRequired))))
                  ) {
                    b.recipeId = rid;
                    b.craftProgress = 0;
                    soundEngine.playClick();
                    forceHudRefresh();
                  } else {
                    soundEngine.playError();
                  }
                }}
                onFocusBuilding={(x,y) => {
                  focusCamera(cameraRef.current,x,y);
                  if(window.innerWidth<900) {setInspectorCollapsed(true);setBuildDockCollapsed(true)}
                }}
                onUpgrade={(bid) => {
                  const res = upgradeBuilding(state, bid);
                  if (res.ok) {
                    if (res.prevLevel !== undefined && res.prevStorageLimit !== undefined) {
                      pushUndoOp({
                        kind: 'upgrade',
                        buildingId: bid,
                        costPaid: res.costPaid ?? 0,
                        prevLevel: res.prevLevel,
                        prevStorageLimit: res.prevStorageLimit,
                      });
                    }
                    soundEngine.playBuild();
                    pushAlert(
                      state,
                      'success',
                      settings.language === 'sv'
                        ? `Byggnaden har uppgraderats till nivå ${state.buildings[bid]?.level}`
                        : `Upgraded facility to Level ${state.buildings[bid]?.level}`
                    );
                  } else {
                    soundEngine.playError();
                    if (res.reason) pushAlert(state, 'warning', res.reason);
                  }
                  forceHudRefresh();
                }}
                onDemolish={(bid) => {
                  const res = demolishBuilding(state, bid);
                  if (res.ok && res.snapshot) {
                    pushUndoOp({
                      kind: 'demolish',
                      snapshot: res.snapshot,
                      refundPaid: res.refundPaid ?? 0,
                    });
                    syncBuildingStaffAndHousing(state);
                    markTutorialSignal('usedDemolishOrUndo');
                    setSelectedBuildingId(null);
                    soundEngine.playDemolish();
                  } else {
                    soundEngine.playError();
                    if (res.reason) pushAlert(state, 'warning', res.reason);
                  }
                  forceHudRefresh();
                }}
                onStartRelocate={(bid) => {
                  setToolMode('relocate');
                  setRelocatingBuildingId(bid);
                  setActiveBuildDefId(null);
                  soundEngine.playClick();
                }}
                onRotate={(bid) => {
                  const b = state.buildings[bid];
                  if (b) {
                    b.rotation = ((b.rotation + 1) % 4) as Direction;
                    bumpLayoutRevision(state);
                    soundEngine.playClick();
                    forceHudRefresh();
                  }
                }}
                onUpdateSplitter={(bid, patch) => {
                  const b = state.buildings[bid];
                  if (b) {
                    const prev = b.splitterConfig || {
                      mode: b.defId === 'filter_belt' ? 'filter' : 'equal',
                      filterDirection: 'left' as const,
                      toggleIndex: 0,
                    };
                    const mergedBatchCounts =
                      patch.batchCounts || prev.batchCounts
                        ? {
                            left: 10,
                            straight: 10,
                            right: 10,
                            ...(prev.batchCounts || {}),
                            ...(patch.batchCounts || {}),
                          }
                        : patch.mode === 'batch'
                        ? { left: 10, straight: 10, right: 10 }
                        : undefined;
                    b.splitterConfig = {
                      ...prev,
                      ...patch,
                      ...(mergedBatchCounts ? { batchCounts: mergedBatchCounts } : {}),
                      ...(patch.mode === 'batch' && !prev.batchDirection && !patch.batchDirection
                        ? { batchDirection: 'left', batchSent: 0 }
                        : {}),
                    };
                    soundEngine.playClick();
                    forceHudRefresh();
                  }
                }}
                onSetStorageLimit={(bid, limit) => {
                  const b = state.buildings[bid];
                  if (b) {
                    b.storageLimit = limit;
                    forceHudRefresh();
                  }
                }}
                onSetStorageFilter={(bid, filter) => {
                  const b = state.buildings[bid];
                  if (b) {
                    b.storageFilter = filter.length > 0 ? filter : undefined;
                    soundEngine.playClick();
                    forceHudRefresh();
                  }
                }}
                onSellFromBuilding={(buildingId, itemId, qty) => {
                  const res = sellItemFromMarket(state, itemId, qty, buildingId);
                  if (res.sold > 0) {
                    soundEngine.playSell();
                    pushAlert(
                      state,
                      'success',
                      `Sold ${res.sold}× ${itemId} for $${res.revenue.toFixed(0)}`
                    );
                    forceHudRefresh();
                    return;
                  }
                  const retailerNames = getStoreRetailerNames(itemId, settings.language);
                  if (retailerNames) {
                    soundEngine.playError();
                    const msgKey =
                      Math.floor(state.population.total) < 1
                        ? 'storeNoCitizensAlert'
                        : 'storeOnlySaleAlert';
                    pushAlert(
                      state,
                      'warning',
                      TRANSLATIONS[settings.language][msgKey].replace('{store}', retailerNames)
                    );
                    forceHudRefresh();
                  }
                }}
                onBuildTrain={(stationId) => {
                  const res = createTrainAtStation(state, stationId, 4);
                  if (res.ok) {
                    soundEngine.playTrainWhistle();
                    pushAlert(state, 'success', `Deployed ${res.train?.name}`);
                  } else {
                    soundEngine.playError();
                    if (res.reason) pushAlert(state, 'warning', res.reason);
                  }
                  forceHudRefresh();
                }}
                onRemoveTrain={(trainId) => {
                  const res = removeTrain(state, trainId);
                  if (res.ok) {
                    if (selectedTrainId === trainId) setSelectedTrainId(null);
                    soundEngine.playDemolish();
                    const refundMsg = res.refundPaid > 0 ? ` (+$${res.refundPaid})` : '';
                    pushAlert(
                      state,
                      'info',
                      `${TRANSLATIONS[settings.language].trainRemovedAlert}: ${res.trainName || ''}${refundMsg}`
                    );
                  } else {
                    soundEngine.playError();
                  }
                  forceHudRefresh();
                }}
                onUpdateStationConfig={(stationId, patch) => {
                  const stn = state.buildings[stationId];
                  if (stn && stn.defId === 'train_station') {
                    const prev = stn.stationConfig || {
                      name: 'Station',
                      loadItems: [],
                      unloadItems: [],
                      stationWaitSec: 15,
                      tunnelWaitSec: 15,
                      tunnelMultiplier: 1.5,
                      waitForCargo: false,
                      itemFilter: [],
                      lastSaleRevenue: 0,
                      totalSoldRevenue: 0,
                      totalSoldUnits: 0,
                    };
                    stn.stationConfig = { ...prev, ...patch };
                    soundEngine.playClick();
                    forceHudRefresh();
                  }
                }}
              />

              <BottomStrip
                state={state}
                collapsed={bottomStripCollapsed}
                tutorialStepCompleted={activeTutorialCompleted}
                onToggleCollapse={() => {
                  soundEngine.playClick();
                  setBottomStripCollapsed((c) => !c);
                }}
                onAdvanceTutorial={() => {
                  soundEngine.playClick();
                  clearTutorialAdvanceTimer();
                  if (state.tutorialStep >= TUTORIAL_STEP_SPECS.length - 1) {
                    state.tutorialDismissed = true;
                  } else {
                    state.tutorialStep++;
                  }
                  forceHudRefresh();
                }}
                onDismissTutorial={() => {
                  soundEngine.playClick();
                  clearTutorialAdvanceTimer();
                  state.tutorialDismissed = true;
                  forceHudRefresh();
                }}
                onLocateTutorial={handleLocateTutorialTarget}
                onOpenQuests={() => setActiveView('missions')}
                onJumpTo={(x, y) => {
                  cameraRef.current.x = x;
                  cameraRef.current.y = y;
                }}
              />
            </>
          )}

          {activeView === 'dashboard' && (
            <DashboardView
              state={state}
              onNavigate={(view) => {
                soundEngine.playClick();
                setActiveView(view);
              }}
              onJumpToBuilding={(x, y, buildingId) => {
                cameraRef.current.x = x;
                cameraRef.current.y = y;
                setSelectedBuildingId(buildingId);
                setSelectedTileCoords(null);
                setActiveView('city');
                soundEngine.playClick();
              }}
            />
          )}

          {activeView === 'economy' && (
            <EconomyView
              state={state}
              onSellItem={handleSellMarketItem}
              onToggleAutoSell={handleToggleAutoSell}
              onSetReserve={handleSetMarketReserve}
              onSetTaxRate={handleSetTaxRate}
            />
          )}

          {activeView === 'research' && (
            <ResearchView state={state} onSelectTech={handleSelectTech} />
          )}

          {activeView === 'logic' && <LogicCenterView state={state} />}

          {activeView === 'expansion' && (
            <ExpansionView
              state={state}
              onInspectPlot={handleInspectPlot}
              onFocusPlot={handleFocusPlot}
              onOpenResearch={handleOpenResearchView}
            />
          )}

          {activeView === 'minerals' && (
            <OreDiscoveryView
              state={state}
              onOpenExpansion={handleOpenExpansionView}
              onOpenResearch={handleOpenResearchView}
            />
          )}

          {activeView === 'telemetry' && <TelemetryView state={state} />}

          {activeView === 'missions' && (
            <MissionsView
              state={state}
              onReplayTutorial={() => {
                resetTutorialSignals();
                state.tutorialStep = 0;
                state.tutorialDismissed = false;
                setActiveView('city');
                forceHudRefresh();
              }}
            />
          )}

          {activeView === 'job-priorities' && (
            <JobPrioritiesView
              state={state}
              onChangeJobPriority={(order) => {
                const activeJobTypes = new Set(order);
                state.jobPriorityOrder = [
                  ...order,
                  ...(state.jobPriorityOrder || []).filter((id) => !activeJobTypes.has(id)),
                ];
                syncBuildingStaffAndHousing(state);
                soundEngine.playClick();
                forceHudRefresh();
              }}
            />
          )}
          </Suspense>
        </main>
      </div>

      {/* System Dialogs */}
      {inspectedPlotId && (
        <PlotPurchaseModal
          state={state}
          plotId={inspectedPlotId}
          onConfirmPurchase={(plotId) => {
            const res = purchasePlot(state, plotId);
            if (res.ok) {
              soundEngine.playBuild();
              setInspectedPlotId(null);
            } else {
              soundEngine.playError();
              if (res.reason) pushAlert(state, 'warning', res.reason);
            }
            forceHudRefresh();
          }}
          onOpenResearch={() => {
            soundEngine.playClick();
            setInspectedPlotId(null);
            setActiveView('research');
          }}
          onClose={() => setInspectedPlotId(null)}
        />
      )}

      {utilityDialog === 'save' && (
        <SaveLoadModal
          state={state}
          onLoadState={loadExistingGame}
          onNotify={(type, msg) => pushAlert(state, type, msg)}
          onClose={() => setUtilityDialog('none')}
        />
      )}

      {utilityDialog === 'settings' && (
        <SettingsModal
          settings={settings}
          onUpdate={setSettings}
          onClose={() => setUtilityDialog('none')}
        />
      )}

      {needRefresh && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[100] max-w-xl w-[92%] sm:w-auto bg-base border-2 border-sun shadow-2xl p-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 text-xs select-none">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-signal animate-pulse shrink-0" />
            <RefreshCw
              className={`w-4 h-4 text-signal shrink-0 ${isPWAUpdating ? 'animate-spin' : ''}`}
            />
            <div className="min-w-0">
              <div className="font-bold text-signal uppercase tracking-wide truncate">
                {TRANSLATIONS[settings.language]?.updateAvailable || 'Update Available'}
              </div>
              <div role="status" className="text-mist text-[11px]">
                {TRANSLATIONS[settings.language][saveFailed ? 'updateSaveFailed' : 'updateSaveNotice']}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 ml-auto">
            <button
              onClick={() => void applyUpdate()}
              disabled={isPWAUpdating}
              className="px-3 py-1.5 bg-signal hover:bg-signal text-ink font-bold uppercase tracking-wider text-[11px] border border-sun cursor-pointer active:translate-y-[1px] disabled:opacity-50"
            >
              {isPWAUpdating
                ? '...'
                : TRANSLATIONS[settings.language]?.updateAndReload || 'Update & Reload'}
            </button>
            <button
              onClick={dismissUpdate}
              className="px-2.5 py-1.5 bg-deck hover:bg-panel text-mist hover:text-ice text-[11px] border border-line cursor-pointer"
            >
              {TRANSLATIONS[settings.language]?.dismissUpdate || 'Later'}
            </button>
          </div>
        </div>
      )}
    </div>
    </LanguageProvider>
  );
}
