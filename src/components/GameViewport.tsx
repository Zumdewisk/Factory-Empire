import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Hammer,
  Move,
  Pipette,
  RotateCcw,
  RotateCw,
  Target,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { BUILDINGS } from '../data/buildings';
import { EXPANSION_MINERALS, EXPANSION_REGION_MAP } from '../data/expansions';
import { getBuildingDiagnostic } from '../engine/diagnostics';
import {
  getTilePlot,
  isExpansionTechUnlocked,
  isRegionUnlocked,
} from '../engine/landExpansion';
import { getBridgeRampDirection, getUndergroundRampDirection } from '../engine/logistics';
import { getTile, validatePlacement } from '../engine/placement';
import { DragPreviewStep, RenderInputState, screenToGrid, TrainHitbox, WarningBadgeHitbox } from '../engine/renderer';
import { Canvas2DWorldRenderer, WorldRenderer } from '../engine/worldRenderer';
import { getBuildingName, getItemName } from '../i18n/gameContent';
import { matchesHeldKeys, useI18n } from '../i18n/translations';
import { CameraState, Direction, GameSettings, GameState, ItemId, OverlayMode } from '../types/game';

interface GameViewportProps {
  stateRef: React.MutableRefObject<GameState>;
  cameraRef: React.MutableRefObject<CameraState>;
  activeBuildDefId: string | null;
  buildRotation: Direction;
  toolMode: 'build' | 'demolish' | 'relocate' | 'eyedropper';
  relocatingBuildingId: string | null;
  selectedBuildingId: string | null;
  selectedTrainId?: string | null;
  overlayMode: OverlayMode;
  settings: GameSettings;
  onTileAction: (
    gx: number,
    gy: number,
    opts?: {
      rotation?: Direction;
      silentIfOccupied?: boolean;
      batchId?: number;
      isDragMove?: boolean;
    }
  ) => void;
  onRightClickCancel: () => void;
  onRotateBuilding?: () => void;
  onZoomCamera?: (factor: number) => void;
  onRotateCamera?: (delta: 1 | -1) => void;
  onCameraActivity?: () => void;
  onDepositInspected?: () => void;
  onEyedropTile?: (defId: string, rot: Direction) => void;
  onInspectPlot?: (plotId: string) => void;
  onSelectTrain?: (trainId: string) => void;
  onSetRendererMode: (mode: '2.5d' | '3d') => void;
}

export const GameViewport: React.FC<GameViewportProps> = ({
  stateRef,
  cameraRef,
  activeBuildDefId,
  buildRotation,
  toolMode,
  relocatingBuildingId,
  selectedBuildingId,
  selectedTrainId,
  overlayMode,
  settings,
  onTileAction,
  onRightClickCancel,
  onRotateBuilding,
  onZoomCamera,
  onRotateCamera,
  onCameraActivity,
  onDepositInspected,
  onEyedropTile,
  onInspectPlot,
  onSelectTrain,
  onSetRendererMode,
}) => {
  const { lang, t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const warningOverlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<WorldRenderer | null>(null);
  const orbitDragRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const [rendererError, setRendererError] = useState<string | null>(null);
  const hoveredRef = useRef<{ gx: number; gy: number } | null>(null);
  const warningHitboxesRef = useRef<WarningBadgeHitbox[]>([]);
  const trainHitboxesRef = useRef<TrainHitbox[]>([]);
  const hoveredWarningIdRef = useRef<string | null>(null);
  const pinnedWarningIdRef = useRef<string | null>(null);
  const pinnedCardRef = useRef<HTMLDivElement | null>(null);

  const dragPreviewRef = useRef<{
    steps: DragPreviewStep[];
    isDemolish: boolean;
  } | null>(null);

  const [dragPreviewBadge, setDragPreviewBadge] = useState<{
    stepsCount: number;
    cost: number;
    refund: number;
    x: number;
    y: number;
    isDemolish: boolean;
  } | null>(null);

  const [hoveredWarningId, setHoveredWarningId] = useState<string | null>(null);
  const [pinnedWarningId, setPinnedWarningId] = useState<string | null>(null);
  const [hoveredCoords, setHoveredCoords] = useState<{
    gx: number;
    gy: number;
    elev: number;
    biome: string;
    deposit?: string;
  } | null>(null);
  const [cursorTooltip, setCursorTooltip] = useState<{
    x: number;
    y: number;
    text: string;
    subtext?: string;
    valid?: boolean;
    isWarning?: boolean;
  } | null>(null);

  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const tooltipPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastHoveredCoordsKeyRef = useRef<string>('');
  const lastTooltipSigRef = useRef<string>('');

  const commitHoveredCoords = (
    next: { gx: number; gy: number; elev: number; biome: string; deposit?: string } | null
  ) => {
    const key = next ? `${next.gx},${next.gy},${next.elev},${next.biome},${next.deposit || ''}` : '';
    if (key === lastHoveredCoordsKeyRef.current) return;
    lastHoveredCoordsKeyRef.current = key;
    setHoveredCoords(next);
  };

  const commitTooltip = (
    next: {
      x: number;
      y: number;
      text: string;
      subtext?: string;
      valid?: boolean;
      isWarning?: boolean;
    } | null
  ) => {
    if (!next) {
      if (lastTooltipSigRef.current !== '') {
        lastTooltipSigRef.current = '';
        setCursorTooltip(null);
      }
      return;
    }
    tooltipPosRef.current = { x: next.x, y: next.y };
    if (tooltipRef.current) {
      tooltipRef.current.style.left = `${Math.min(window.innerWidth - 280, next.x)}px`;
      tooltipRef.current.style.top = `${Math.min(window.innerHeight - 100, next.y)}px`;
    }
    const sig = `${next.text}|${next.subtext || ''}|${next.valid ? 1 : 0}|${next.isWarning ? 1 : 0}`;
    if (sig !== lastTooltipSigRef.current) {
      lastTooltipSigRef.current = sig;
      setCursorTooltip(next);
    }
  };

  useEffect(() => {
    pinnedWarningIdRef.current = pinnedWarningId;
  }, [pinnedWarningId]);

  const batchCounterRef = useRef<number>(1);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    camStartX: number;
    camStartY: number;
    button: number;
    paintingBelt: boolean;
    paintingDemolish: boolean;
    batchId: number;
    lastPaintKey: string;
    lastGx: number | null;
    lastGy: number | null;
    lastDir: Direction | null;
    placedIds: Set<string>;
    warnedNoFunds: boolean;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    camStartX: 0,
    camStartY: 0,
    button: 0,
    paintingBelt: false,
    paintingDemolish: false,
    batchId: 0,
    lastPaintKey: '',
    lastGx: null,
    lastGy: null,
    lastDir: null,
    placedIds: new Set<string>(),
    warnedNoFunds: false,
  });

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    initialDist: number;
    initialZoom: number;
    initialMidX: number;
    initialMidY: number;
    camStartX: number;
    camStartY: number;
  } | null>(null);
  const tapInfoRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    startTime: number;
  } | null>(null);

  const keysHeld = useRef<Set<string>>(new Set());
  const keyCharsHeld = useRef<Set<string>>(new Set());

  const findWarningHitboxAt = (sx: number, sy: number): WarningBadgeHitbox | null => {
    let best: WarningBadgeHitbox | null = null;
    let bestDist = Infinity;
    for (const hb of warningHitboxesRef.current) {
      const dist = Math.hypot(sx - hb.x, sy - hb.y);
      if (dist <= hb.r + 3 && dist < bestDist) {
        best = hb;
        bestDist = dist;
      }
    }
    return best;
  };

  const findTrainHitboxAt = (sx: number, sy: number): TrainHitbox | null => {
    let best: TrainHitbox | null = null;
    let bestDist = Infinity;
    for (const hb of trainHitboxesRef.current) {
      const dist = Math.hypot(sx - hb.x, sy - hb.y);
      if (dist <= hb.r && dist < bestDist) {
        best = hb;
        bestDist = dist;
      }
    }
    return best;
  };

  const renderPropsRef = useRef({
    activeBuildDefId,
    buildRotation,
    toolMode,
    relocatingBuildingId,
    selectedBuildingId,
    selectedTrainId,
    overlayMode,
    settings,
    lang,
    onCameraActivity,
  });
  renderPropsRef.current = {
    activeBuildDefId,
    buildRotation,
    toolMode,
    relocatingBuildingId,
    selectedBuildingId,
    selectedTrainId,
    overlayMode,
    settings,
    lang,
    onCameraActivity,
  };

  useEffect(() => {
    let cancelled = false;
    let renderer: WorldRenderer | null = null;
    const canvas = canvasRef.current;
    if (!canvas) return;

    setRendererError(null);
    const initialize = async () => {
      try {
        if (settings.worldRendererMode === '3d') {
          const { ThreeWorldRenderer } = await import('../engine/renderer3d');
          renderer = new ThreeWorldRenderer();
        } else {
          renderer = new Canvas2DWorldRenderer();
        }
        await renderer.init(canvas);
        if (cancelled) {
          renderer.dispose();
          return;
        }
        rendererRef.current = renderer;
        setRendererError(null);
      } catch (error) {
        renderer?.dispose();
        if (!cancelled) {
          rendererRef.current = null;
          setRendererError(error instanceof Error ? error.message : String(error));
        }
      }
    };
    void initialize();

    return () => {
      cancelled = true;
      if (rendererRef.current === renderer) rendererRef.current = null;
      renderer?.dispose();
    };
  }, [settings.worldRendererMode]);

  const pickGrid = (
    x: number,
    y: number,
    state: GameState,
    width: number,
    height: number
  ): { gx: number; gy: number } | null => {
    const renderer = rendererRef.current;
    return renderer
      ? renderer.screenToGrid(x, y, cameraRef.current, state, width, height)
      : screenToGrid(x, y, cameraRef.current, state, width, height);
  };

  // Render & camera smooth pan loop (never restarted on selection/tool changes)
  useEffect(() => {
    let raf = 0;
    let lastTs = performance.now();
    let lastRenderTs = 0;

    const frame = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;

      const rp = renderPropsRef.current;

      const camera = cameraRef.current;
      if (camera.orbitYawTarget !== undefined) {
        if (rp.settings.worldRendererMode === '3d') {
          const yaw = camera.orbitYaw ?? camera.rotation * (Math.PI / 2);
          const velocity = camera.orbitYawVelocity ?? 0;
          const error = camera.orbitYawTarget - yaw;
          const acceleration = error * 40 - velocity * 12;
          const nextVelocity = velocity + acceleration * dt;
          camera.orbitYaw = yaw + nextVelocity * dt;
          camera.orbitYawVelocity = nextVelocity;

          if (Math.abs(error) < 0.001 && Math.abs(nextVelocity) < 0.01) {
            camera.orbitYaw = camera.orbitYawTarget;
            camera.orbitYawTarget = undefined;
            camera.orbitYawVelocity = 0;
          }
          rp.onCameraActivity?.();
        } else {
          camera.orbitYaw = camera.orbitYawTarget;
          camera.orbitYawTarget = undefined;
          camera.orbitYawVelocity = 0;
        }
      }

      // Keyboard camera pan & zoom using user keybindings (with arrow keys fallback)
      const codes = keysHeld.current;
      const chars = keyCharsHeld.current;
      const kb = rp.settings.keyBindings;

      let moveScreenX = 0;
      let moveScreenY = 0;
      if (matchesHeldKeys(codes, chars, 'panUp', kb) || codes.has('ArrowUp')) moveScreenY -= 1;
      if (matchesHeldKeys(codes, chars, 'panDown', kb) || codes.has('ArrowDown')) moveScreenY += 1;
      if (matchesHeldKeys(codes, chars, 'panLeft', kb) || codes.has('ArrowLeft')) moveScreenX -= 1;
      if (matchesHeldKeys(codes, chars, 'panRight', kb) || codes.has('ArrowRight')) moveScreenX += 1;

      if (moveScreenX !== 0 || moveScreenY !== 0) {
        const panSpeed = (20 / cameraRef.current.zoom) * dt;
        const dRx = moveScreenX * 0.5 + moveScreenY;
        const dRy = -moveScreenX * 0.5 + moveScreenY;
        const rot = cameraRef.current.rotation;
        let dGx = dRx;
        let dGy = dRy;
        if (rot === 1) {
          dGx = dRy;
          dGy = -dRx;
        } else if (rot === 2) {
          dGx = -dRx;
          dGy = -dRy;
        } else if (rot === 3) {
          dGx = -dRy;
          dGy = dRx;
        }
        const st = stateRef.current;
        cameraRef.current.x = Math.max(0, Math.min(st.width - 1, cameraRef.current.x + dGx * panSpeed));
        cameraRef.current.y = Math.max(0, Math.min(st.height - 1, cameraRef.current.y + dGy * panSpeed));
        rp.onCameraActivity?.();
      }

      // Smooth keyboard zoom in / zoom out
      const zoomingIn = matchesHeldKeys(codes, chars, 'zoomIn', kb);
      const zoomingOut = matchesHeldKeys(codes, chars, 'zoomOut', kb);
      if (zoomingIn && !zoomingOut) {
        cameraRef.current.zoom = Math.min(2.2, cameraRef.current.zoom * Math.pow(2.1, dt));
        rp.onCameraActivity?.();
      } else if (zoomingOut && !zoomingIn) {
        cameraRef.current.zoom = Math.max(0.4, cameraRef.current.zoom / Math.pow(2.1, dt));
        rp.onCameraActivity?.();
      }

      const canvas = canvasRef.current;
      const renderInterval =
        rp.settings.worldRendererMode === '3d'
          ? 0
          : rp.settings.graphicsQuality === 'ultra_low'
          ? 50
          : 32;
      if (canvas && ts - lastRenderTs >= renderInterval) {
        lastRenderTs = ts;
        const quality = rp.settings.graphicsQuality || 'balanced';
        const rawDpr = window.devicePixelRatio || 1;
        const resScale = rp.settings.resolutionScale ?? 'auto';
        const dpr =
          typeof resScale === 'number'
            ? resScale
            : quality === 'ultra_low'
            ? 0.75
            : quality === 'performance'
            ? 1
            : quality === 'high'
            ? Math.min(2, rawDpr)
            : Math.min(1.5, rawDpr);
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        const previewDefId =
          rp.toolMode === 'relocate' && rp.relocatingBuildingId
            ? stateRef.current.buildings[rp.relocatingBuildingId]?.defId || null
            : rp.toolMode === 'build'
            ? rp.activeBuildDefId
            : null;

        const activeHighlightId = hoveredWarningIdRef.current || pinnedWarningIdRef.current;
        const isUltra = quality === 'ultra_low';
        const isPerf = quality === 'performance' || isUltra;
        const input: RenderInputState = {
              hoveredTile: hoveredRef.current,
              activeBuildDefId: previewDefId,
              buildRotation: rp.buildRotation,
              selectedBuildingId: rp.selectedBuildingId,
              selectedTrainId: rp.selectedTrainId,
              overlayMode: rp.overlayMode,
              showGridLines: rp.settings.showGridLines,
              showBottlenecks: rp.settings.showBottlenecks,
              graphicsQuality: quality,
              showShadows: rp.settings.showShadows ?? !isUltra,
              showBuildingDetails: rp.settings.showBuildingDetails ?? !isPerf,
              showParticlesAndSmoke: rp.settings.showParticlesAndSmoke ?? !isUltra,
              showAmbientAnimations: rp.settings.showAmbientAnimations ?? !isPerf,
              showAnimatedMachinery: rp.settings.showAnimatedMachinery ?? !isUltra,
              showCouriers: rp.settings.showCouriers ?? true,
              showFloatingTexts: rp.settings.showFloatingTexts ?? true,
              warningHitboxes: warningHitboxesRef.current,
              trainHitboxes: trainHitboxesRef.current,
              highlightedWarningBuildingId: activeHighlightId,
              dragPreview: dragPreviewRef.current,
        };
        rendererRef.current?.render({
          state: stateRef.current,
          camera: cameraRef.current,
          input,
          width: w,
          height: h,
          pixelRatio: dpr,
          timeSec: ts / 1000,
        });

        const warningCanvas = warningOverlayCanvasRef.current;
        if (warningCanvas) {
          const targetWidth = Math.max(1, Math.floor(w * dpr));
          const targetHeight = Math.max(1, Math.floor(h * dpr));
          if (warningCanvas.width !== targetWidth) warningCanvas.width = targetWidth;
          if (warningCanvas.height !== targetHeight) warningCanvas.height = targetHeight;
          const warningCtx = warningCanvas.getContext('2d');
          if (warningCtx) {
            warningCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
            warningCtx.clearRect(0, 0, w, h);
            if (rp.settings.worldRendererMode === '3d') {
              for (const badge of warningHitboxesRef.current) {
                const building = stateRef.current.buildings[badge.buildingId];
                if (!building) continue;
                const color =
                  building.status === 'no_power' ||
                  building.status === 'no_water' ||
                  building.status === 'no_deposit'
                    ? '#E05B5B'
                    : building.status === 'output_full'
                    ? '#E07D54'
                    : '#E5B756';
                const radius = Math.max(6, Math.min(9, badge.r * 0.62));
                warningCtx.fillStyle = color;
                warningCtx.beginPath();
                warningCtx.arc(badge.x, badge.y, radius, 0, Math.PI * 2);
                warningCtx.fill();
                warningCtx.strokeStyle =
                  hoveredWarningIdRef.current === badge.buildingId ? '#E5E9EC' : '#101419';
                warningCtx.lineWidth = hoveredWarningIdRef.current === badge.buildingId ? 2 : 1.2;
                warningCtx.stroke();
                warningCtx.fillStyle = '#101419';
                warningCtx.font = '700 10px sans-serif';
                warningCtx.textAlign = 'center';
                warningCtx.textBaseline = 'middle';
                warningCtx.fillText('!', badge.x, badge.y + 0.5);
              }
            }
          }
        }

        // Keep pinned warning popover anchored smoothly above its warning badge
        const pId = pinnedWarningIdRef.current;
        if (pId) {
          const b = stateRef.current.buildings[pId];
          const diag = b ? getBuildingDiagnostic(stateRef.current, b, rp.lang) : null;
          if (!b || !diag) {
            pinnedWarningIdRef.current = null;
            setPinnedWarningId(null);
          } else if (pinnedCardRef.current) {
            const hb = warningHitboxesRef.current.find(
              (item: WarningBadgeHitbox) => item.buildingId === pId
            );
            if (hb) {
              const cardW = pinnedCardRef.current.offsetWidth || 260;
              const cardH = pinnedCardRef.current.offsetHeight || 88;
              const left = Math.max(12, Math.min(w - cardW - 12, hb.x - cardW / 2));
              const top = Math.max(12, hb.y - hb.r - cardH - 10);
              pinnedCardRef.current.style.left = `${left}px`;
              pinnedCardRef.current.style.top = `${top}px`;
              pinnedCardRef.current.style.opacity = '1';
            } else {
              pinnedCardRef.current.style.opacity = '0';
            }
          }
        }
      }

      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [stateRef, cameraRef]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'SELECT') {
        return;
      }
      if (e.code === 'Escape') {
        setPinnedWarningId(null);
      }
      keysHeld.current.add(e.code);
      if (e.key) keyCharsHeld.current.add(e.key);
    };
    const up = (e: KeyboardEvent) => {
      keysHeld.current.delete(e.code);
      if (e.key) keyCharsHeld.current.delete(e.key);
    };
    const blur = () => {
      keysHeld.current.clear();
      keyCharsHeld.current.clear();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  const updateHover = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const st = stateRef.current;

    // Prioritize hovering directly over a floating warning icon
    const hitBadge = findWarningHitboxAt(sx, sy);
    if (hitBadge && st.buildings[hitBadge.buildingId]) {
      const b = st.buildings[hitBadge.buildingId];
      const def = BUILDINGS[b.defId];
      const diag = getBuildingDiagnostic(st, b, lang);
      if (diag) {
        if (hoveredWarningIdRef.current !== b.id) {
          hoveredWarningIdRef.current = b.id;
          setHoveredWarningId(b.id);
        }
        hoveredRef.current = { gx: b.x, gy: b.y };
        const bt = getTile(st, b.x, b.y);
        if (bt) {
          commitHoveredCoords({
            gx: b.x,
            gy: b.y,
            elev: bt.elevation,
            biome: bt.biome,
            deposit: bt.deposit,
          });
        }
        commitTooltip({
          x: clientX + 14,
          y: clientY + 14,
          text: `${def?.name || b.defId}: ${diag.title}`,
          subtext: diag.fixText,
          valid: false,
          isWarning: true,
        });
        return;
      }
    }

    if (hoveredWarningIdRef.current !== null) {
      hoveredWarningIdRef.current = null;
      setHoveredWarningId(null);
    }

    const point = pickGrid(sx, sy, st, rect.width, rect.height);
    if (!point) {
      hoveredRef.current = null;
      commitHoveredCoords(null);
      commitTooltip(null);
      return;
    }
    const { gx, gy } = point;
    const tile = getTile(st, gx, gy);

    if (!tile) {
      hoveredRef.current = null;
      commitHoveredCoords(null);
      commitTooltip(null);
      return;
    }

    hoveredRef.current = { gx, gy };
    commitHoveredCoords({
      gx,
      gy,
      elev: tile.elevation,
      biome: tile.biome,
      deposit: tile.deposit,
    });

    if (toolMode === 'demolish') {
      const targetId =
        overlayMode === 'power' && tile.powerLineId
          ? tile.powerLineId
          : overlayMode === 'water' && tile.waterPipeId
          ? tile.waterPipeId
          : (overlayMode === 'logistics' || overlayMode === 'underground') && tile.undergroundBeltId
          ? tile.undergroundBeltId
          : tile.buildingId || tile.bridgeBeltId || tile.undergroundBeltId || tile.platformId || tile.powerLineId || tile.waterPipeId;
      const b = targetId ? st.buildings[targetId] : null;
      commitTooltip({
        x: clientX + 14,
        y: clientY + 14,
        text: b ? `${t('demolishTitle')}: ${getBuildingName(b.defId, lang)}` : t('demolishTitle'),
        subtext: b ? t('clickDemolish') : t('hoverDemolish'),
        valid: !!b,
      });
      return;
    }

    const previewDefId =
      toolMode === 'relocate' && relocatingBuildingId
        ? st.buildings[relocatingBuildingId]?.defId || null
        : activeBuildDefId;

    if (previewDefId) {
      const def = BUILDINGS[previewDefId];
      const check = validatePlacement(
        st,
        previewDefId,
        gx,
        gy,
        buildRotation,
        relocatingBuildingId || undefined
      );
      commitTooltip({
        x: clientX + 14,
        y: clientY + 14,
        text: `${getBuildingName(previewDefId, lang)} ($${def?.cost})`,
        subtext: check.valid ? t('clickToPlace') : check.reason,
        valid: check.valid,
      });
      return;
    }

    // Unpurchased expansion plot hover tooltip
    const plot = getTilePlot(st, gx, gy);
    if (plot && !plot.purchased) {
      const techUnlocked = isExpansionTechUnlocked(st);
      const regionUnlocked = isRegionUnlocked(st, plot.regionId);
      const unlocked = techUnlocked && regionUnlocked;
      const regionDef = EXPANSION_REGION_MAP[plot.regionId];
      const prereq = regionDef.prerequisiteRegion
        ? EXPANSION_REGION_MAP[regionDef.prerequisiteRegion]
        : null;
      const mineralNames = plot.minerals
        .map((m) => (lang === 'sv' ? EXPANSION_MINERALS[m].nameSv : EXPANSION_MINERALS[m].name))
        .join(', ');
      commitTooltip({
        x: clientX + 14,
        y: clientY + 14,
        text: `${lang === 'sv' ? plot.nameSv : plot.name} · $${plot.price.toLocaleString()}`,
        subtext: unlocked
          ? `${mineralNames} · ${lang === 'sv' ? 'Klicka för att förvärva sektor' : 'Click to inspect & acquire'}`
          : !techUnlocked
          ? lang === 'sv'
            ? 'Låst — kräver Era 08: Gränslandsexpansion & Djupborrning'
            : 'Locked — requires Era 08: Frontier Land Survey & Extraction'
          : lang === 'sv'
          ? `Låst — kräver minst 1 sektor i ${prereq?.nameSv || ''}`
          : `Locked — acquire a plot in ${prereq?.name || ''} first`,
        valid: unlocked,
        isWarning: !unlocked,
      });
      return;
    }

    // Standard hover info (prioritize underground belt in logistics overlay when present)
    const hoverTargetId =
      (overlayMode === 'logistics' || overlayMode === 'underground') && tile.undergroundBeltId
        ? tile.undergroundBeltId
        : tile.buildingId || tile.bridgeBeltId || tile.undergroundBeltId || tile.platformId;

    if (hoverTargetId && st.buildings[hoverTargetId]) {
      const b = st.buildings[hoverTargetId];
      const def = BUILDINGS[b.defId];
      const diag = getBuildingDiagnostic(st, b, lang);
      const bName = getBuildingName(b.defId, lang);
      let extraInfo = `Status: ${b.status.replace(/_/g, ' ')}`;
      if (b.defId === 'bridge_ramp') {
        const mode = getBridgeRampDirection(st, b);
        extraInfo = mode === 'up'
          ? (lang === 'sv' ? 'Upp: Mark → Bro' : 'Up: Ground → Bridge')
          : (lang === 'sv' ? 'Ner: Bro → Mark' : 'Down: Bridge → Ground');
      } else if (b.defId === 'underground_ramp') {
        const mode = getUndergroundRampDirection(st, b);
        extraInfo = mode === 'up'
          ? (lang === 'sv' ? 'Upp: Underjordisk → Mark' : 'Up: Underground → Ground')
          : (lang === 'sv' ? 'Ner: Mark → Underjordisk' : 'Down: Ground → Underground');
      } else if (tile.undergroundBeltId && tile.undergroundBeltId !== b.id) {
        extraInfo += lang === 'sv' ? ' · Underjordiskt band under' : ' · Underground belt below';
      }
      if (def?.isBelt) {
        if (b.beltItems.length > 0) {
          const counts = new Map<ItemId, number>();
          for (const it of b.beltItems) {
            counts.set(it.itemId, (counts.get(it.itemId) || 0) + 1);
          }
          const summary = Array.from(counts.entries())
            .map(([itemId, qty]) => `${qty}× ${getItemName(itemId, lang)}`)
            .join(', ');
          extraInfo = `${summary} · ${extraInfo}`;
        } else {
          extraInfo = `${lang === 'sv' ? 'Tomt band' : 'Empty belt'} · ${extraInfo}`;
        }
      }
      commitTooltip({
        x: clientX + 14,
        y: clientY + 14,
        text: diag ? `${bName} — ${diag.title}` : `${bName} (Lv.${b.level})`,
        subtext: diag ? diag.fixText : extraInfo,
        valid: !diag,
        isWarning: Boolean(diag),
      });
    } else if (tile.deposit) {
      onDepositInspected?.();
      commitTooltip({
        x: clientX + 14,
        y: clientY + 14,
        text: `${tile.deposit.toUpperCase()} (${tile.depositAmount})`,
        subtext: `${tile.biome} · ${Math.round(tile.fertileQuality * 100)}%`,
        valid: true,
      });
    } else {
      commitTooltip(null);
    }
  };

  const isAutoOrientTransport = (defId: string | null): boolean =>
    defId === 'conveyor_belt' ||
    defId === 'belt_bridge' ||
    defId === 'bridge_ramp' ||
    defId === 'underground_belt' ||
    defId === 'underground_ramp' ||
    defId === 'fast_conveyor_belt' ||
    defId === 'express_conveyor_belt' ||
    defId === 'railway';

  const computeDragSteps = (
    startGx: number,
    startGy: number,
    targetGx: number,
    targetGy: number,
    isDemolish: boolean
  ): DragPreviewStep[] => {
    const st = stateRef.current;
    const defId = activeBuildDefId;
    const steps: DragPreviewStep[] = [];
    const autoOrient = isAutoOrientTransport(defId);

    const dx = targetGx - startGx;
    const dy = targetGy - startGy;
    const preferHorizontal = Math.abs(dx) >= Math.abs(dy);

    let curX = startGx;
    let curY = startGy;
    const stepX = Math.sign(dx) || 1;
    const stepY = Math.sign(dy) || 1;

    const visited = new Set<string>();

    const addStep = (x: number, y: number, dir: Direction) => {
      const key = `${x},${y}`;
      if (visited.has(key)) return;
      visited.add(key);

      const tile = getTile(st, x, y);
      if (!tile) return;

      if (isDemolish) {
        const hasDemolishable = Boolean(
          (overlayMode === 'power' && tile.powerLineId) ||
          (overlayMode === 'water' && tile.waterPipeId) ||
          ((overlayMode === 'logistics' || overlayMode === 'underground') && tile.undergroundBeltId) ||
          tile.buildingId ||
          tile.bridgeBeltId ||
          tile.undergroundBeltId ||
          tile.platformId ||
          tile.powerLineId ||
          tile.waterPipeId
        );
        steps.push({ gx: x, gy: y, dir, valid: hasDemolishable });
      } else if (defId) {
        const check = validatePlacement(st, defId, x, y, autoOrient ? dir : buildRotation);
        steps.push({ gx: x, gy: y, dir: autoOrient ? dir : buildRotation, valid: check.valid });
      }
    };

    if (dx === 0 && dy === 0) {
      addStep(startGx, startGy, buildRotation);
      return steps;
    }

    if (preferHorizontal) {
      while (curX !== targetGx) {
        const nextDir: Direction = dx > 0 ? 1 : 3;
        addStep(curX, curY, nextDir);
        curX += stepX;
      }
      while (curY !== targetGy) {
        const nextDir: Direction = dy > 0 ? 2 : 0;
        addStep(curX, curY, nextDir);
        curY += stepY;
      }
      const finalDir: Direction = dy !== 0 ? (dy > 0 ? 2 : 0) : (dx > 0 ? 1 : 3);
      addStep(targetGx, targetGy, finalDir);
    } else {
      while (curY !== targetGy) {
        const nextDir: Direction = dy > 0 ? 2 : 0;
        addStep(curX, curY, nextDir);
        curY += stepY;
      }
      while (curX !== targetGx) {
        const nextDir: Direction = dx > 0 ? 1 : 3;
        addStep(curX, curY, nextDir);
        curX += stepX;
      }
      const finalDir: Direction = dx !== 0 ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
      addStep(targetGx, targetGy, finalDir);
    }

    return steps;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (e.button === 2) {
      setPinnedWarningId(null);
      dragPreviewRef.current = null;
      setDragPreviewBadge(null);
      onRightClickCancel();
      return;
    }

    if (settings.worldRendererMode === '3d' && e.button === 1) {
      e.preventDefault();
      orbitDragRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }

    if (pointersRef.current.size === 1) {
      tapInfoRef.current = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: performance.now(),
      };

      const activeDef = activeBuildDefId ? BUILDINGS[activeBuildDefId] : null;
      const isDragPaint = Boolean(
        e.button === 0 &&
          toolMode === 'build' &&
          activeDef &&
          (activeDef.isPowerLine ||
            activeDef.isWaterPipe ||
            (activeDef.isTransport && activeDef.id !== 'train_station' && activeDef.id !== 'sales_tunnel'))
      );
      const isDragDemolish = Boolean(e.button === 0 && toolMode === 'demolish');
      const batchId = ++batchCounterRef.current;

      dragRef.current = {
        active: true,
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
        camStartX: cameraRef.current.x,
        camStartY: cameraRef.current.y,
        button: e.button,
        paintingBelt: isDragPaint,
        paintingDemolish: isDragDemolish,
        batchId,
        lastPaintKey: '',
        lastGx: null,
        lastGy: null,
        lastDir: null,
        placedIds: new Set<string>(),
        warnedNoFunds: false,
      };

      if ((isDragPaint || isDragDemolish) && canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        const pt = pickGrid(
          e.clientX - rect.left,
          e.clientY - rect.top,
          stateRef.current,
          rect.width,
          rect.height
        );
        if (pt && getTile(stateRef.current, pt.gx, pt.gy)) {
          hoveredRef.current = pt;
          dragRef.current.lastGx = pt.gx;
          dragRef.current.lastGy = pt.gy;
          dragRef.current.lastPaintKey = `${pt.gx},${pt.gy}`;
        }
      }
    } else if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values()) as [
        { x: number; y: number },
        { x: number; y: number }
      ];
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      pinchRef.current = {
        initialDist: Math.max(10, dist),
        initialZoom: cameraRef.current.zoom,
        initialMidX: (p1.x + p2.x) / 2,
        initialMidY: (p1.y + p2.y) / 2,
        camStartX: cameraRef.current.x,
        camStartY: cameraRef.current.y,
      };
      dragRef.current.active = false;
      dragRef.current.paintingBelt = false;
      dragRef.current.paintingDemolish = false;
      dragPreviewRef.current = null;
      setDragPreviewBadge(null);
      tapInfoRef.current = null;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const orbitDrag = orbitDragRef.current;
    if (orbitDrag?.pointerId === e.pointerId) {
      const dx = e.clientX - orbitDrag.x;
      const dy = e.clientY - orbitDrag.y;
      orbitDrag.x = e.clientX;
      orbitDrag.y = e.clientY;
      cameraRef.current.orbitYawTarget = undefined;
      cameraRef.current.orbitYawVelocity = 0;
      cameraRef.current.orbitYaw = (cameraRef.current.orbitYaw || 0) + dx * 0.008;
      cameraRef.current.orbitTilt = Math.max(
        0.2,
        Math.min(1.3, (cameraRef.current.orbitTilt ?? 0.72) + dy * 0.006)
      );
      onCameraActivity?.();
      return;
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Multi-touch pinch to zoom & 2-finger pan
    if (pointersRef.current.size === 2 && pinchRef.current) {
      commitTooltip(null);
      const [p1, p2] = Array.from(pointersRef.current.values()) as [
        { x: number; y: number },
        { x: number; y: number }
      ];
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const zoomFactor = dist / pinchRef.current.initialDist;
      cameraRef.current.zoom = Math.max(
        0.4,
        Math.min(2.2, pinchRef.current.initialZoom * zoomFactor)
      );

      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const dxPx = midX - pinchRef.current.initialMidX;
      const dyPx = midY - pinchRef.current.initialMidY;
      const z = cameraRef.current.zoom;
      const dIsoX = -dxPx / (32 * z);
      const dIsoY = -dyPx / (16 * z);
      const dRx = (dIsoX + dIsoY) * 0.5;
      const dRy = (dIsoY - dIsoX) * 0.5;
      const rot = cameraRef.current.rotation;
      let dGx = dRx;
      let dGy = dRy;
      if (rot === 1) {
        dGx = dRy;
        dGy = -dRx;
      } else if (rot === 2) {
        dGx = -dRx;
        dGy = -dRy;
      } else if (rot === 3) {
        dGx = -dRy;
        dGy = dRx;
      }
      const st = stateRef.current;
      cameraRef.current.x = Math.max(0, Math.min(st.width - 1, pinchRef.current.camStartX + dGx));
      cameraRef.current.y = Math.max(0, Math.min(st.height - 1, pinchRef.current.camStartY + dGy));
      onCameraActivity?.();
      return;
    }

    const d = dragRef.current;
    if (!d.active) {
      updateHover(e.clientX, e.clientY);
      return;
    }

    const dxPx = e.clientX - d.startX;
    const dyPx = e.clientY - d.startY;
    const threshold = e.pointerType === 'touch' ? 10 : 5;
    if (Math.hypot(dxPx, dyPx) > threshold) d.moved = true;

    if (!d.moved || d.paintingBelt || d.paintingDemolish) {
      updateHover(e.clientX, e.clientY);
    } else {
      commitTooltip(null);
    }

    if ((d.paintingBelt || d.paintingDemolish) && d.button === 0) {
      if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
        d.active = false;
        d.paintingBelt = false;
        d.paintingDemolish = false;
        dragPreviewRef.current = null;
        setDragPreviewBadge(null);
        return;
      }
      if (d.moved && hoveredRef.current && d.lastGx !== null && d.lastGy !== null) {
        const startGx = d.lastGx;
        const startGy = d.lastGy;
        const curGx = hoveredRef.current.gx;
        const curGy = hoveredRef.current.gy;

        const steps = computeDragSteps(startGx, startGy, curGx, curGy, d.paintingDemolish);
        dragPreviewRef.current = {
          steps,
          isDemolish: d.paintingDemolish,
        };

        const def = activeBuildDefId ? BUILDINGS[activeBuildDefId] : null;
        const costPerTile = def ? def.cost : 0;
        const validSteps = steps.filter((s) => s.valid);
        const cost = validSteps.length * costPerTile;

        let refund = 0;
        if (d.paintingDemolish) {
          const st = stateRef.current;
          for (const s of steps) {
            const t = getTile(st, s.gx, s.gy);
            if (t) {
              const bId =
                overlayMode === 'power' && t.powerLineId
                  ? t.powerLineId
                  : overlayMode === 'water' && t.waterPipeId
                  ? t.waterPipeId
                  : (overlayMode === 'logistics' || overlayMode === 'underground') && t.undergroundBeltId
                  ? t.undergroundBeltId
                  : t.buildingId || t.bridgeBeltId || t.undergroundBeltId || t.platformId || t.powerLineId || t.waterPipeId;
              if (bId && st.buildings[bId]) {
                const b = st.buildings[bId];
                refund += Math.round((BUILDINGS[b.defId]?.cost || 0) * 0.5);
              }
            }
          }
        }

        setDragPreviewBadge({
          stepsCount: steps.length,
          cost,
          refund,
          x: e.clientX,
          y: e.clientY,
          isDemolish: d.paintingDemolish,
        });
      }
      return;
    }

    if (d.moved) {
      const z = cameraRef.current.zoom;
      const dIsoX = -dxPx / (32 * z);
      const dIsoY = -dyPx / (16 * z);
      const dRx = (dIsoX + dIsoY) * 0.5;
      const dRy = (dIsoY - dIsoX) * 0.5;
      const rot = cameraRef.current.rotation;
      let dGx = dRx;
      let dGy = dRy;
      if (rot === 1) {
        dGx = dRy;
        dGy = -dRx;
      } else if (rot === 2) {
        dGx = -dRx;
        dGy = -dRy;
      } else if (rot === 3) {
        dGx = -dRy;
        dGy = dRx;
      }
      const st = stateRef.current;
      cameraRef.current.x = Math.max(0, Math.min(st.width - 1, d.camStartX + dGx));
      cameraRef.current.y = Math.max(0, Math.min(st.height - 1, d.camStartY + dGy));
      onCameraActivity?.();
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    if (orbitDragRef.current?.pointerId === e.pointerId) {
      orbitDragRef.current = null;
      pointersRef.current.delete(e.pointerId);
      onCameraActivity?.();
      return;
    }
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchRef.current = null;
    }

    const d = dragRef.current;
    const tap = tapInfoRef.current;
    const isTouch = e.pointerType === 'touch';
    const tapThreshold = isTouch ? 14 : 7;
    const tapElapsed = tap ? performance.now() - tap.startTime : 9999;
    const tapDistance = tap ? Math.hypot(e.clientX - tap.startX, e.clientY - tap.startY) : 9999;
    const isCleanTap =
      tap && tap.id === e.pointerId && tapDistance <= tapThreshold && tapElapsed < 500;
    tapInfoRef.current = null;

    // 1. Commit drag preview batch if user dragged a path
    if (d.active && d.moved && dragPreviewRef.current && dragPreviewRef.current.steps.length > 0) {
      const batchId = d.batchId;
      for (const step of dragPreviewRef.current.steps) {
        if (d.paintingBelt) {
          if (step.valid) {
            onTileAction(step.gx, step.gy, {
              rotation: step.dir,
              silentIfOccupied: true,
              batchId,
            });
          }
        } else if (d.paintingDemolish) {
          if (step.valid) {
            onTileAction(step.gx, step.gy, { batchId, isDragMove: true });
          }
        }
      }
      dragPreviewRef.current = null;
      setDragPreviewBadge(null);
      d.active = false;
      d.paintingBelt = false;
      d.paintingDemolish = false;
      return;
    }

    dragPreviewRef.current = null;
    setDragPreviewBadge(null);

    // 2. Single Click / Tap Handling
    if (
      (isCleanTap || (d.active && !d.moved)) &&
      (d.button === 0 || e.button === 0)
    ) {
      const canvas = canvasRef.current;
      if (canvas && toolMode === 'build' && !activeBuildDefId) {
        const rect = canvas.getBoundingClientRect();
        const hitBadge = findWarningHitboxAt(e.clientX - rect.left, e.clientY - rect.top);
        if (hitBadge) {
          const b = stateRef.current.buildings[hitBadge.buildingId];
          if (b) {
            setPinnedWarningId((prev: string | null) => (prev === b.id ? null : b.id));
            onTileAction(b.x, b.y);
            d.active = false;
            d.paintingBelt = false;
            d.paintingDemolish = false;
            return;
          }
        }
        if (!relocatingBuildingId && onSelectTrain) {
          const hitTrain = findTrainHitboxAt(e.clientX - rect.left, e.clientY - rect.top);
          if (hitTrain) {
            setPinnedWarningId(null);
            onSelectTrain(hitTrain.trainId);
            d.active = false;
            d.paintingBelt = false;
            d.paintingDemolish = false;
            return;
          }
        }
      }

      const st = stateRef.current;
      let targetCoords: { gx: number; gy: number } | null = null;

      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const pt = pickGrid(
          sx,
          sy,
          st,
          rect.width,
          rect.height
        );
        if (pt && getTile(st, pt.gx, pt.gy)) {
          targetCoords = pt;
        }
      } else if (hoveredRef.current) {
        targetCoords = hoveredRef.current;
      }

      if (targetCoords) {
        const { gx, gy } = targetCoords;
        const tile = getTile(st, gx, gy);

        // Eyedropper tool check: copy hovered structure
        if (tile && (toolMode === 'eyedropper' || e.altKey)) {
          let eyedroppedDefId: string | null = null;
          let eyedroppedRot: Direction = 1;

          if ((overlayMode === 'logistics' || overlayMode === 'underground') && tile.undergroundBeltId && st.buildings[tile.undergroundBeltId]) {
            eyedroppedDefId = 'underground_belt';
            eyedroppedRot = st.buildings[tile.undergroundBeltId].rotation;
          } else if (tile.bridgeBeltId && st.buildings[tile.bridgeBeltId]) {
            eyedroppedDefId = 'belt_bridge';
            eyedroppedRot = st.buildings[tile.bridgeBeltId].rotation;
          } else if (tile.buildingId && st.buildings[tile.buildingId]) {
            eyedroppedDefId = st.buildings[tile.buildingId].defId;
            eyedroppedRot = st.buildings[tile.buildingId].rotation;
          } else if (tile.undergroundBeltId && st.buildings[tile.undergroundBeltId]) {
            eyedroppedDefId = 'underground_belt';
            eyedroppedRot = st.buildings[tile.undergroundBeltId].rotation;
          } else if (tile.platformId && st.buildings[tile.platformId]) {
            eyedroppedDefId = st.buildings[tile.platformId].defId;
            eyedroppedRot = st.buildings[tile.platformId].rotation;
          } else if (tile.powerLineId) {
            eyedroppedDefId = 'power_line';
            eyedroppedRot = 0;
          } else if (tile.waterPipeId) {
            eyedroppedDefId = 'water_pipe';
            eyedroppedRot = 0;
          }

          if (eyedroppedDefId) {
            onEyedropTile?.(eyedroppedDefId, eyedroppedRot);
            d.active = false;
            d.paintingBelt = false;
            d.paintingDemolish = false;
            return;
          }
        }

        if (toolMode === 'build' && !activeBuildDefId && !relocatingBuildingId && onInspectPlot) {
          const clickedPlot = getTilePlot(st, gx, gy);
          if (clickedPlot && !clickedPlot.purchased) {
            setPinnedWarningId(null);
            onInspectPlot(clickedPlot.id);
            d.active = false;
            d.paintingBelt = false;
            d.paintingDemolish = false;
            return;
          }
        }

        setPinnedWarningId(null);
        onTileAction(gx, gy);
      }
    }
    d.active = false;
    d.paintingBelt = false;
    d.paintingDemolish = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    cameraRef.current.zoom = Math.max(0.4, Math.min(2.2, cameraRef.current.zoom * factor));
    onCameraActivity?.();
  };

  const pinnedBuilding = pinnedWarningId ? stateRef.current.buildings[pinnedWarningId] : null;
  const pinnedDef = pinnedBuilding ? BUILDINGS[pinnedBuilding.defId] : null;
  const pinnedDiag = pinnedBuilding ? getBuildingDiagnostic(stateRef.current, pinnedBuilding, lang) : null;
  const activeDef = activeBuildDefId ? BUILDINGS[activeBuildDefId] : null;
  const isToolActive = Boolean(
    activeBuildDefId || relocatingBuildingId || toolMode !== 'build'
  );

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#101419]">
      <canvas
        key={settings.worldRendererMode ?? '2.5d'}
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          dragRef.current.active = false;
          dragRef.current.paintingBelt = false;
          dragRef.current.paintingDemolish = false;
          hoveredRef.current = null;
          commitHoveredCoords(null);
          hoveredWarningIdRef.current = null;
          setHoveredWarningId(null);
          commitTooltip(null);
          pointersRef.current.clear();
          pinchRef.current = null;
          tapInfoRef.current = null;
        }}
        onPointerCancel={() => {
          dragRef.current.active = false;
          dragRef.current.paintingBelt = false;
          dragRef.current.paintingDemolish = false;
          pointersRef.current.clear();
          orbitDragRef.current = null;
          pinchRef.current = null;
          tapInfoRef.current = null;
        }}
        onWheel={handleWheel}
        onContextMenu={(e) => {
          e.preventDefault();
          setPinnedWarningId(null);
          onRightClickCancel();
        }}
        className={`w-full h-full block touch-none ${
          hoveredWarningId ? 'cursor-pointer' : 'cursor-crosshair'
        }`}
      />
      <canvas
        ref={warningOverlayCanvasRef}
        aria-hidden="true"
        className="absolute inset-0 z-[5] w-full h-full pointer-events-none"
      />

      {rendererError && (
        <div className="absolute inset-x-3 top-3 z-30 mx-auto max-w-lg rounded-sm border border-[#C46F65] bg-[#171D24]/95 p-3 text-xs text-[#E5E9EC] shadow-xl">
          <div className="font-semibold text-[#E7A09A]">{t('rendererError')}</div>
          <div className="mt-1 break-words">{rendererError}</div>
          {settings.worldRendererMode === '3d' && (
            <button
              onClick={() => onSetRendererMode('2.5d')}
              className="mt-2 rounded-sm border border-[#86B88A] px-2.5 py-1 font-semibold text-[#A7D7AA] hover:bg-[#86B88A]/10"
            >
              {t('rendererIsometric')}
            </button>
          )}
        </div>
      )}

      {/* Floating Active Tool Banner (Essential for mobile touch & desktop convenience) */}
      {isToolActive && (
        <div className="absolute top-2 sm:top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-[#171D24] border border-[#C49A57] rounded-sm px-2.5 sm:px-3 py-1.5 shadow-xl text-xs max-w-[94%]">
          <div className="flex items-center gap-1.5 font-semibold text-[#E5E9EC] truncate">
            {toolMode === 'demolish' ? (
              <>
                <Trash2 className="w-4 h-4 text-[#C46F65] shrink-0" />
                <span className="text-[#C46F65] truncate">{t('mobileDemolishing')}</span>
              </>
            ) : toolMode === 'eyedropper' ? (
              <>
                <Pipette className="w-4 h-4 text-[#86B88A] shrink-0" />
                <span className="text-[#86B88A] truncate">
                  {lang === 'sv' ? 'Pipett (klicka för att kopiera struktur)' : 'Eyedropper (click to copy structure)'}
                </span>
              </>
            ) : toolMode === 'relocate' ? (
              <>
                <Move className="w-4 h-4 text-[#C49A57] shrink-0" />
                <span className="text-[#C49A57] truncate">{t('mobileRelocating')}</span>
              </>
            ) : activeDef ? (
              <>
                <Hammer className="w-4 h-4 text-[#86B88A] shrink-0" />
                <span className="truncate">{getBuildingName(activeDef.id, lang)}</span>
                <span className="text-[#C49A57] font-mono-num shrink-0">(${activeDef.cost})</span>
              </>
            ) : null}
          </div>

          {/* Rotate button for placing */}
          {(activeBuildDefId || relocatingBuildingId) && onRotateBuilding && (
            <button
              onClick={onRotateBuilding}
              className="px-2 py-1 rounded-sm bg-[#242E38] hover:bg-[#35414B] border border-[#35414B] text-[11px] font-mono-num text-[#E5E9EC] flex items-center gap-1 cursor-pointer shrink-0"
              title={t('actRotateBuilding')}
            >
              <RotateCw className="w-3.5 h-3.5 text-[#C49A57]" />
              <span className="hidden sm:inline">{t('rotate')}</span>
            </button>
          )}

          {/* Cancel button */}
          <button
            onClick={onRightClickCancel}
            className="px-2 py-1 rounded-sm bg-[#242E38] hover:bg-[#C46F65] hover:text-[#101419] border border-[#35414B] text-xs font-medium text-[#E5E9EC] flex items-center gap-1 cursor-pointer shrink-0"
            title={t('cancelTool')}
          >
            <X className="w-3.5 h-3.5 text-[#C46F65]" />
            <span className="hidden sm:inline">{t('cancelTool')}</span>
          </button>
        </div>
      )}

      {/* Floating Camera Controls (Zoom In/Out, Rotate) */}
      <div className="absolute right-2.5 top-14 sm:top-16 z-10 flex flex-col items-center bg-[#171D24]/90 border border-[#35414B] rounded-sm overflow-hidden backdrop-blur-xs shadow-lg">
        <button
          onClick={() => {
            if (onZoomCamera) onZoomCamera(1.22);
            else cameraRef.current.zoom = Math.min(2.2, cameraRef.current.zoom * 1.22);
          }}
          className="p-2 text-[#9BA6AF] hover:text-[#E5E9EC] hover:bg-[#242E38] border-b border-[#35414B] cursor-pointer"
          title={t('zoomInTitle')}
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          onClick={() => {
            if (onZoomCamera) onZoomCamera(0.82);
            else cameraRef.current.zoom = Math.max(0.4, cameraRef.current.zoom * 0.82);
          }}
          className="p-2 text-[#9BA6AF] hover:text-[#E5E9EC] hover:bg-[#242E38] border-b border-[#35414B] cursor-pointer"
          title={t('zoomOutTitle')}
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          onClick={() => {
            if (onRotateCamera) onRotateCamera(-1);
            else cameraRef.current.rotation = ((cameraRef.current.rotation - 1 + 4) % 4) as Direction;
          }}
          className="p-2 text-[#9BA6AF] hover:text-[#E5E9EC] hover:bg-[#242E38] border-b border-[#35414B] cursor-pointer"
          title={t('rotateLeftTitle')}
        >
          <RotateCcw className="w-4 h-4" />
        </button>
        <button
          onClick={() => {
            if (onRotateCamera) onRotateCamera(1);
            else cameraRef.current.rotation = ((cameraRef.current.rotation + 1) % 4) as Direction;
          }}
          className="p-2 text-[#9BA6AF] hover:text-[#E5E9EC] hover:bg-[#242E38] cursor-pointer"
          title={t('rotateRightTitle')}
        >
          <RotateCw className="w-4 h-4" />
        </button>
        {settings.worldRendererMode === '3d' && (
          <button
            onClick={() => {
              cameraRef.current.orbitYaw = cameraRef.current.rotation * (Math.PI / 2);
              cameraRef.current.orbitYawTarget = undefined;
              cameraRef.current.orbitYawVelocity = 0;
              cameraRef.current.orbitTilt = 0.72;
              onCameraActivity?.();
            }}
            className="p-2 text-[#9BA6AF] hover:text-[#E5E9EC] hover:bg-[#242E38] border-t border-[#35414B] cursor-pointer"
            title={t('snapIsometric')}
          >
            <Target className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Coordinate & Terrain Telemetry Indicator */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 pointer-events-none hidden sm:flex items-center gap-3 bg-[#171D24] border border-[#35414B] rounded-sm px-3 py-1 text-[11px] font-mono-num text-[#9BA6AF]">
        {hoveredCoords ? (
          <>
            <span className="text-[#E5E9EC]">
              ({hoveredCoords.gx}, {hoveredCoords.gy})
            </span>
            <span className="text-[#35414B]">|</span>
            <span className="uppercase">{hoveredCoords.biome}</span>
            <span className="text-[#35414B]">|</span>
            <span>ELEV {hoveredCoords.elev}</span>
            {hoveredCoords.deposit && (
              <>
                <span className="text-[#35414B]">|</span>
                <span className="text-[#C49A57] uppercase">{hoveredCoords.deposit}</span>
              </>
            )}
          </>
        ) : (
          <span>
            SECTOR {stateRef.current.width}×{stateRef.current.height} · SEED {stateRef.current.seed}
          </span>
        )}
      </div>

      {/* Pinned Warning Guidance Popover (when clicking a warning icon) */}
      {pinnedBuilding && pinnedDiag && (
        <div
          ref={pinnedCardRef}
          className="absolute z-30 w-72 bg-[#171D24] border rounded-sm p-3 pointer-events-auto transition-opacity duration-75"
          style={{
            borderColor: pinnedDiag.severity === 'error' ? '#C46F65' : '#C49A57',
            left: -9999,
            top: -9999,
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle
                className={`w-4 h-4 shrink-0 ${
                  pinnedDiag.severity === 'error' ? 'text-[#C46F65]' : 'text-[#C49A57]'
                }`}
              />
              <div>
                <div className="text-xs font-semibold text-[#E5E9EC]">
                  {pinnedDef?.name || pinnedBuilding.defId}
                </div>
                <div
                  className={`text-[11px] font-medium ${
                    pinnedDiag.severity === 'error' ? 'text-[#C46F65]' : 'text-[#C49A57]'
                  }`}
                >
                  {pinnedDiag.title}
                </div>
              </div>
            </div>
            <button
              onClick={() => setPinnedWarningId(null)}
              className="p-0.5 rounded-sm hover:bg-[#242E38] text-[#9BA6AF] cursor-pointer"
              title="Close"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="mt-2 text-xs text-[#E5E9EC] leading-relaxed">{pinnedDiag.fixText}</p>
        </div>
      )}

      {/* Hover Tooltip (shows immediately when hovering warning icon or building) */}
      {cursorTooltip && !(pinnedWarningId && hoveredWarningId === pinnedWarningId) && (
        <div
          ref={tooltipRef}
          className="fixed z-30 pointer-events-none bg-[#171D24] border rounded-sm px-3 py-2 text-xs max-w-xs"
          style={{
            left: Math.min(window.innerWidth - 280, tooltipPosRef.current.x),
            top: Math.min(window.innerHeight - 100, tooltipPosRef.current.y),
            borderColor: cursorTooltip.valid === false ? '#C46F65' : '#35414B',
          }}
        >
          <div className="font-semibold text-[#E5E9EC] flex items-center gap-1.5">
            {cursorTooltip.isWarning && (
              <AlertTriangle className="w-3.5 h-3.5 text-[#C49A57] shrink-0" />
            )}
            <span>{cursorTooltip.text}</span>
          </div>
          {cursorTooltip.subtext && (
            <div
              className={`text-[11px] mt-0.5 leading-snug ${
                cursorTooltip.valid === false ? 'text-[#C46F65]' : 'text-[#9BA6AF]'
              }`}
            >
              {cursorTooltip.subtext}
            </div>
          )}
        </div>
      )}

      {/* Live Drag-Build & Demolish Path Preview Cost/Refund Badge */}
      {dragPreviewBadge && (
        <div
          className="fixed z-40 pointer-events-none bg-[#171D24] border border-[#35414B] rounded-sm px-2.5 py-1 text-xs font-mono-num shadow-2xl flex items-center gap-2"
          style={{
            left: Math.min(window.innerWidth - 220, dragPreviewBadge.x + 16),
            top: Math.max(16, dragPreviewBadge.y - 32),
          }}
        >
          <span className="text-[#E5E9EC] font-medium">
            {dragPreviewBadge.stepsCount} {lang === 'sv' ? 'rutor' : 'tiles'}
          </span>
          <span className="text-[#35414B]">|</span>
          {dragPreviewBadge.isDemolish ? (
            <span className="text-[#C46F65] font-semibold">
              +${dragPreviewBadge.refund} {lang === 'sv' ? 'återbäring' : 'refund'}
            </span>
          ) : (
            <span
              className={`font-semibold ${
                stateRef.current.economy.money >= dragPreviewBadge.cost ||
                stateRef.current.sandboxOptions.unlimitedMoney
                  ? 'text-[#86B88A]'
                  : 'text-[#C46F65]'
              }`}
            >
              -${dragPreviewBadge.cost}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
