import { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { BottomStrip } from './components/BottomStrip';
import { BuildDock } from './components/BuildDock';
import { CommandSidebar, WorkspaceView } from './components/CommandSidebar';
import { DashboardView } from './components/DashboardView';
import { EconomyView } from './components/EconomyView';
import { ExpansionView } from './components/ExpansionView';
import { GameViewport } from './components/GameViewport';
import { InspectorPanel } from './components/InspectorPanel';
import { LogicCenterView } from './components/LogicCenterView';
import { LoginScreen } from './components/LoginScreen';
import { MainMenu } from './components/MainMenu';
import { Minimap } from './components/Minimap';
import { MissionsView } from './components/MissionsView';
import { OreDiscoveryView } from './components/OreDiscoveryView';
import { PlotPurchaseModal } from './components/PlotPurchaseModal';
import { ResearchView } from './components/ResearchView';
import { SaveLoadModal } from './components/SaveLoadModal';
import { SettingsModal } from './components/SettingsModal';
import { TelemetryView } from './components/TelemetryView';
import { TopBar } from './components/TopBar';
import { useAuth } from './contexts/AuthContext';
import { BUILDINGS } from './data/buildings';
import { RECIPE_MAP } from './data/recipes';
import { TECH_MAP } from './data/technologies';
import { migrateGameState, purchasePlot } from './engine/landExpansion';
import {
  demolishBuilding,
  getTile,
  placeBuilding,
  relocateBuilding,
  removePlacedBuildingForUndo,
  restoreDemolishedBuildingForUndo,
  upgradeBuilding,
} from './engine/placement';
import { createTrainAtStation } from './engine/railway';
import { updatePollutionGrid } from './engine/pollution';
import {
  createNewGameState,
  pushAlert,
  sellItemFromMarket,
  stepRealtimeSimulation,
  syncBuildingStaffAndHousing,
} from './engine/simulation';
import {
  findTutorialTargetTile,
  getTutorialHighlight,
  TUTORIAL_STEP_SPECS,
  TutorialLocateKind,
  TutorialSignals,
} from './engine/tutorial';
import { syncFullSaveToCloud } from './firebase';
import { getBuildingName } from './i18n/gameContent';
import { LanguageProvider, matchesControlEvent, TRANSLATIONS } from './i18n/translations';
import { loadSettings, saveGameToSlot, saveSettings } from './storage/saveManager';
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

type UtilityDialog = 'none' | 'save' | 'settings';

type UndoOp =
  | { kind: 'place'; buildingId: string; costPaid: number }
  | { kind: 'demolish'; snapshot: BuildingInstance; refundPaid: number }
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
  const { user, authReady, logout } = useAuth();
  const [screen, setScreen] = useState<'menu' | 'playing'>('menu');
  const [hasSession, setHasSession] = useState(false);

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const stateRef = useRef<GameState>(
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

  const cameraRef = useRef<CameraState>({
    x: 24,
    y: 24,
    zoom: 1.0,
    rotation: 0,
  });

  const [, setHudTick] = useState(0);
  const [activeView, setActiveView] = useState<WorkspaceView>('city');
  const [activeBuildDefId, setActiveBuildDefId] = useState<string | null>(null);
  const [buildRotation, setBuildRotation] = useState<Direction>(1);
  const [toolMode, setToolMode] = useState<'build' | 'demolish' | 'relocate' | 'eyedropper'>('build');
  const [relocatingBuildingId, setRelocatingBuildingId] = useState<string | null>(null);
  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(null);
  const [selectedTileCoords, setSelectedTileCoords] = useState<{ x: number; y: number } | null>(
    null
  );
  const [overlayMode, setOverlayMode] = useState<OverlayMode>('none');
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
      cameraRef.current.zoom = Math.max(
        0.4,
        Math.min(2.2, cameraRef.current.zoom * factor)
      );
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

  const handleEyedropTile = useCallback((defId: string, rot: Direction) => {
    soundEngine.playClick();
    setActiveBuildDefId(defId);
    setBuildRotation(rot);
    setToolMode('build');
    const sv = settings.language === 'sv';
    const bName = getBuildingName(defId, settings.language);
    pushAlert(stateRef.current, 'info', sv ? `Kopierade ${bName}` : `Copied ${bName}`);
    forceHudRefresh();
  }, [forceHudRefresh, settings.language]);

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
    soundEngine.updateSettings(settings);
    saveSettings(settings);
  }, [settings]);

  // Reset active session if user logs out
  useEffect(() => {
    if (authReady && !user) {
      setHasSession(false);
      setScreen('menu');
      setUtilityDialog('none');
    }
  }, [authReady, user]);

  // Smooth 60 FPS simulation driver + throttled React HUD refresh
  useEffect(() => {
    if (!user || screen !== 'playing') return;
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
      if (hudAccumSec >= 0.38) {
        hudAccumSec = 0;
        forceHudRefresh();
      }

      raf = requestAnimationFrame(tickFrame);
    };

    raf = requestAnimationFrame(tickFrame);
    return () => cancelAnimationFrame(raf);
  }, [user, screen, forceHudRefresh]);

  // Periodic Auto-Save to IndexedDB (local, offline, and zero-quota usage)
  useEffect(() => {
    if (!user || screen !== 'playing') return;
    const intervalMs = Math.max(30000, settings.autoSaveIntervalSec * 1000);
    const timer = window.setInterval(() => {
      const st = stateRef.current;
      saveGameToSlot(st, `autosave_${st.mode}`, `${st.saveName}`, true, user.uid)
        .catch(() => {});
    }, intervalMs);
    return () => clearInterval(timer);
  }, [user, screen, settings.autoSaveIntervalSec]);

  // Keyboard shortcuts using customizable keyBindings
  useEffect(() => {
    if (screen !== 'playing') return;
    const kb = settings.keyBindings;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        (e.target as HTMLElement)?.tagName === 'INPUT' ||
        (e.target as HTMLElement)?.tagName === 'SELECT' ||
        (e.target as HTMLElement)?.tagName === 'TEXTAREA'
      ) {
        return;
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
      } else if (e.shiftKey && e.code === 'Digit1') {
        stateRef.current.simSpeed = 1;
        forceHudRefresh();
      } else if (e.shiftKey && e.code === 'Digit2') {
        stateRef.current.simSpeed = 2;
        forceHudRefresh();
      } else if (e.shiftKey && e.code === 'Digit3') {
        stateRef.current.simSpeed = 4;
        forceHudRefresh();
      } else if (e.shiftKey && e.code === 'Digit4') {
        stateRef.current.simSpeed = 8;
        forceHudRefresh();
      } else if (!e.shiftKey && activeView === 'city' && utilityDialog === 'none' && e.code.startsWith('Digit')) {
        const num = parseInt(e.code.replace('Digit', ''), 10);
        const slotIdx = num - 1;
        if (slotIdx >= 0 && slotIdx < 9) {
          const hotbarDefId = settings.hotbarSlots?.[slotIdx];
          if (hotbarDefId) {
            e.preventDefault();
            soundEngine.playClick();
            setActiveBuildDefId((prev) => (prev === hotbarDefId && toolMode === 'build' ? null : hotbarDefId));
            setToolMode('build');
            setRelocatingBuildingId(null);
            forceHudRefresh();
          }
        }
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
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, activeView, utilityDialog, settings.keyBindings, toggleAllMenus, forceHudRefresh, handleUndo, markTutorialSignal]);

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
    if (!tile) return;

    if (toolMode === 'demolish') {
      let targetId: string | null = null;
      if (overlayMode === 'power' && tile.powerLineId) {
        targetId = tile.powerLineId;
      } else if (overlayMode === 'water' && tile.waterPipeId) {
        targetId = tile.waterPipeId;
      } else if (overlayMode === 'logistics' && tile.undergroundBeltId) {
        targetId = tile.undergroundBeltId;
      } else if (tile.buildingId) {
        targetId = tile.buildingId;
      } else if (tile.bridgeBeltId) {
        targetId = tile.bridgeBeltId;
      } else if (tile.undergroundBeltId) {
        targetId = tile.undergroundBeltId;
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
        }
      }
      return;
    }

    if (toolMode === 'relocate') {
      if (!relocatingBuildingId) {
        if (tile.buildingId) {
          setRelocatingBuildingId(tile.buildingId);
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
          pushAlert(st, 'warning', res.reason || 'Cannot relocate here');
        }
        forceHudRefresh();
      }
      return;
    }

    if (activeBuildDefId) {
      const rot = opts?.rotation ?? buildRotation;
      const res = placeBuilding(st, activeBuildDefId, gx, gy, rot);
      if (res.ok && res.building) {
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
          if (res.reason) pushAlert(st, 'warning', res.reason);
        }
      }
      forceHudRefresh();
      return;
    }

    // Selection mode
    const pickId =
      overlayMode === 'logistics' && tile.undergroundBeltId && st.buildings[tile.undergroundBeltId]
        ? tile.undergroundBeltId
        : tile.buildingId && st.buildings[tile.buildingId]
        ? tile.buildingId
        : tile.bridgeBeltId && st.buildings[tile.bridgeBeltId]
        ? tile.bridgeBeltId
        : tile.undergroundBeltId && st.buildings[tile.undergroundBeltId]
        ? tile.undergroundBeltId
        : null;

    if (pickId && st.buildings[pickId]) {
      const clickedB = st.buildings[pickId];
      setSelectedBuildingId(pickId);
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
      cameraRef.current.x = target.x;
      cameraRef.current.y = target.y;
      cameraRef.current.zoom = Math.max(cameraRef.current.zoom, 1.1);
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
  const selectedTile: Tile | null =
    !selectedBuilding && selectedTileCoords
      ? getTile(state, selectedTileCoords.x, selectedTileCoords.y)
      : null;

  const handleLogout = async () => {
    setHasSession(false);
    setScreen('menu');
    setUtilityDialog('none');
    await logout();
  };

  if (!authReady) {
    return (
      <div className="h-screen w-screen bg-[#101419] text-[#E5E9EC] flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="font-tech text-lg font-semibold tracking-wider text-[#E5E9EC]">
            EMPIRE.IO
          </div>
          <div className="text-xs font-mono-num text-[#687580]">
            VERIFYING SESSION CREDENTIALS...
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LanguageProvider lang={settings.language}>
        <LoginScreen language={settings.language} onChangeLanguage={handleLanguageChange} />
      </LanguageProvider>
    );
  }

  if (screen === 'menu') {
    return (
      <LanguageProvider lang={settings.language}>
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

  const userLabel = user.displayName || user.email?.split('@')[0] || 'Operator';

  return (
    <LanguageProvider lang={settings.language}>
      <div
        className="h-screen w-screen overflow-hidden flex bg-[#101419] text-[#E5E9EC]"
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
          onOpenMenu={() => {
            soundEngine.playClick();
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
              setOverlayMode(mode);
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
            {activeView === 'city' && (
              <>
                <GameViewport
                  stateRef={stateRef}
                  cameraRef={cameraRef}
                  activeBuildDefId={activeBuildDefId}
                  buildRotation={buildRotation}
                  toolMode={toolMode}
                  relocatingBuildingId={relocatingBuildingId}
                  selectedBuildingId={selectedBuildingId}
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
                />

                <BuildDock
                  state={state}
                  activeBuildDefId={activeBuildDefId}
                  buildRotation={buildRotation}
                  toolMode={toolMode}
                  collapsed={buildDockCollapsed}
                  tutorialHighlight={tutorialHighlight}
                  onToggleCollapse={() => {
                    soundEngine.playClick();
                    setBuildDockCollapsed((c) => !c);
                  }}
                  onSelectBuilding={(defId) => {
                    soundEngine.playClick();
                    setActiveBuildDefId(defId);
                  }}
                  onRotateBuilding={() => {
                    soundEngine.playClick();
                    setBuildRotation((r) => ((r + 1) % 4) as Direction);
                  }}
                  onSetToolMode={(mode) => {
                    soundEngine.playClick();
                    setToolMode(mode);
                    setRelocatingBuildingId(null);
                    if (mode !== 'build') setActiveBuildDefId(null);
                  }}
                  canUndo={undoStackRef.current.length > 0}
                  onUndo={handleUndo}
                />

                <InspectorPanel
                  state={state}
                  selectedBuilding={selectedBuilding}
                  selectedTile={selectedTile}
                  collapsed={inspectorCollapsed}
                  onToggleCollapse={() => {
                    soundEngine.playClick();
                    setInspectorCollapsed((c) => !c);
                  }}
                  onClose={() => {
                    setSelectedBuildingId(null);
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
                      `Upgraded facility to Level ${state.buildings[bid]?.level}`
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
                  }
                  syncBuildingStaffAndHousing(state);
                  markTutorialSignal('usedDemolishOrUndo');
                  setSelectedBuildingId(null);
                  soundEngine.playDemolish();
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
                    soundEngine.playClick();
                    forceHudRefresh();
                  }
                }}
                onUpdateSplitter={(bid, patch) => {
                  const b = state.buildings[bid];
                  if (b) {
                    b.splitterConfig = {
                      ...(b.splitterConfig || {
                        mode: b.defId === 'filter_belt' ? 'filter' : 'equal',
                        filterDirection: 'left',
                        toggleIndex: 0,
                      }),
                      ...patch,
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
                onSellFromBuilding={(itemId, qty) => {
                  if (itemId === 'bread') {
                    soundEngine.playError();
                    pushAlert(state, 'warning', TRANSLATIONS[settings.language].breadBakeryOnlyAlert);
                    forceHudRefresh();
                    return;
                  }
                  const res = sellItemFromMarket(state, itemId, qty);
                  if (res.sold > 0) {
                    soundEngine.playSell();
                    pushAlert(
                      state,
                      'success',
                      `Sold ${res.sold}× ${itemId} for $${res.revenue.toFixed(0)}`
                    );
                    forceHudRefresh();
                  }
                }}
                onBuildTrain={(stationId) => {
                  const res = createTrainAtStation(state, stationId, 2);
                  if (res.ok) {
                    soundEngine.playTrainWhistle();
                    pushAlert(state, 'success', `Deployed ${res.train?.name}`);
                  } else {
                    soundEngine.playError();
                    if (res.reason) pushAlert(state, 'warning', res.reason);
                  }
                  forceHudRefresh();
                }}
                onAddTrainStop={(trainId, stationId, action) => {
                  const tr = state.trains[trainId];
                  const stn = state.buildings[stationId];
                  if (tr && stn) {
                    tr.route.push({
                      stationId,
                      stationName: stn.stationConfig?.name || `Station (${stn.x},${stn.y})`,
                      action,
                      itemIds: [],
                      waitSec: 2,
                    });
                    soundEngine.playClick();
                    forceHudRefresh();
                  }
                }}
                onRemoveTrainStop={(trainId, idx) => {
                  const tr = state.trains[trainId];
                  if (tr) {
                    tr.route.splice(idx, 1);
                    tr.currentStopIndex = 0;
                    soundEngine.playClick();
                    forceHudRefresh();
                  }
                }}
                onUpdateTrainStop={(trainId, idx, patch) => {
                  const tr = state.trains[trainId];
                  if (tr && tr.route[idx]) {
                    tr.route[idx] = { ...tr.route[idx], ...patch };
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

              <Minimap
                stateRef={stateRef}
                cameraRef={cameraRef}
                overlayMode={overlayMode}
                onCenterCamera={() => {
                  markTutorialSignal('cameraMoved');
                  forceHudRefresh();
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
              onSellItem={(itemId: ItemId, qty: number) => {
                if (itemId === 'bread') {
                  soundEngine.playError();
                  pushAlert(state, 'warning', TRANSLATIONS[settings.language].breadBakeryOnlyAlert);
                  forceHudRefresh();
                  return;
                }
                const res = sellItemFromMarket(state, itemId, qty);
                if (res.sold > 0) {
                  soundEngine.playSell();
                  pushAlert(
                    state,
                    'success',
                    `Sold ${res.sold}× ${itemId} for $${res.revenue.toFixed(0)}`
                  );
                  forceHudRefresh();
                }
              }}
              onToggleAutoSell={(itemId, autoSell) => {
                if (itemId === 'bread') {
                  if (state.market.bread) state.market.bread.autoSell = false;
                  soundEngine.playError();
                  pushAlert(state, 'warning', TRANSLATIONS[settings.language].breadBakeryOnlyAlert);
                  forceHudRefresh();
                  return;
                }
                if (state.market[itemId]) {
                  state.market[itemId].autoSell = autoSell;
                  soundEngine.playClick();
                  forceHudRefresh();
                }
              }}
              onSetReserve={(itemId, reserve) => {
                if (state.market[itemId]) {
                  state.market[itemId].reserveQty = reserve;
                  forceHudRefresh();
                }
              }}
              onSetTaxRate={(rate) => {
                state.population.taxRate = rate;
                forceHudRefresh();
              }}
            />
          )}

          {activeView === 'research' && (
            <ResearchView
              state={state}
              onSelectTech={(techId) => {
                const t = TECH_MAP[techId];
                if (!t) return;
                const prereqsMet =
                  state.sandboxOptions.unlockAllTech ||
                  t.prerequisites.every((p) => state.unlockedTechs.includes(p));
                if (!prereqsMet) {
                  soundEngine.playError();
                  return;
                }
                state.activeTechId = techId;
                if (state.researchPoints >= t.costRP) {
                  state.researchPoints -= t.costRP;
                  state.unlockedTechs.push(t.id);
                  if (t.era > state.currentEra) state.currentEra = t.era;
                  state.activeTechId = null;
                  soundEngine.playResearchComplete();
                  pushAlert(state, 'success', `Technology Researched: ${t.name}`);
                } else {
                  soundEngine.playClick();
                }
                forceHudRefresh();
              }}
            />
          )}

          {activeView === 'logic' && <LogicCenterView state={state} />}

          {activeView === 'expansion' && (
            <ExpansionView
              state={state}
              onInspectPlot={(plotId) => {
                soundEngine.playClick();
                setInspectedPlotId(plotId);
              }}
              onFocusPlot={(px, py) => {
                cameraRef.current.x = px;
                cameraRef.current.y = py;
                cameraRef.current.zoom = Math.min(cameraRef.current.zoom, 0.85);
                setActiveView('city');
                soundEngine.playClick();
                forceHudRefresh();
              }}
              onOpenResearch={() => {
                soundEngine.playClick();
                setActiveView('research');
              }}
            />
          )}

          {activeView === 'minerals' && (
            <OreDiscoveryView
              state={state}
              onOpenExpansion={() => {
                soundEngine.playClick();
                setActiveView('expansion');
              }}
              onOpenResearch={() => {
                soundEngine.playClick();
                setActiveView('research');
              }}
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
    </div>
    </LanguageProvider>
  );
}
