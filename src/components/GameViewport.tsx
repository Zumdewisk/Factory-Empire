import {coneScale, hitsCone} from '../engine/volcano';
import {areaOf, contains, islandRail} from '../engine/siteArea';
import {seaText} from '../i18n/seaText';
import {ocean,position,planSite,terrain,type Point} from '../engine/maritime';
import {drawOcean, drawSiteArea, OVERVIEW_ZOOM} from '../engine/oceanRenderer';
import {SeaPanel} from './SeaPanel';
function bounds(s:GameState){
 const map=ocean(s);return {width:map.width,height:Math.max(s.height,map.height)}
}
import { placementMessage } from '../i18n/placementMessage';
import { MIN_ZOOM, advanceCamera, stopCamera, zoomCamera } from '../engine/cameraMotion';
import { detail } from '../engine/artDirection';
import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Hammer,
  Move,
  Pipette,
  RotateCcw,
  RotateCw,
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
import { DragPreviewStep, renderWorld, gridToScreen, screenToGrid, TrainHitbox, WarningBadgeHitbox } from '../engine/renderer';
import { getBuildingName, getItemName } from '../i18n/gameContent';
import { matchesHeldKeys, useI18n } from '../i18n/translations';
import { CameraState, Direction, GameSettings, GameState, ItemId, OverlayMode } from '../types/game';

interface GameViewportProps {
  maritimeSite: string | null;toggleSea:(v:boolean)=>void;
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
}

export const GameViewport: React.FC<GameViewportProps> = ({
  maritimeSite,toggleSea,stateRef,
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
}) => {
  const { lang, t } = useI18n();
  const [point,setPoint]=useState<Point|null>(null)
  const sitePreview = useRef<ReturnType<typeof planSite> | null>(null);
  const maritimeOpen = maritimeSite !== null;
  const marine=useRef({point,maritimeOpen,follow:''})
  marine.current.point=point;marine.current.maritimeOpen=maritimeOpen
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const hoveredRef = useRef<{ gx: number; gy: number } | null>(null);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);
  const warningHitboxesRef = useRef<WarningBadgeHitbox[]>([]);
  const trainHitboxesRef = useRef<TrainHitbox[]>([]);
  const hoveredWarningIdRef = useRef<string | null>(null);
  const pinnedWarningIdRef = useRef<string | null>(null);
  const pinnedCardRef = useRef<HTMLDivElement | null>(null);
  const lastPinnedStyleRef = useRef<{ left: number; top: number; opacity: string }>({
    left: -9999,
    top: -9999,
    opacity: '',
  });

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
    let bestDistSq = Infinity;
    for (const hb of warningHitboxesRef.current) {
      const dx = sx - hb.x;
      const dy = sy - hb.y;
      const distSq = dx * dx + dy * dy;
      const maxR = hb.r + 3;
      if (distSq <= maxR * maxR && distSq < bestDistSq) {
        best = hb;
        bestDistSq = distSq;
      }
    }
    return best;
  };

  const findTrainHitboxAt = (sx: number, sy: number): TrainHitbox | null => {
    let best: TrainHitbox | null = null;
    let bestDistSq = Infinity;
    for (const hb of trainHitboxesRef.current) {
      const dx = sx - hb.x;
      const dy = sy - hb.y;
      const distSq = dx * dx + dy * dy;
      if (distSq <= hb.r * hb.r && distSq < bestDistSq) {
        best = hb;
        bestDistSq = distSq;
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

  const refreshHover = useRef<() => void>(()=>{});
  refreshHover.current=()=>{
    const pointer=lastPointerRef.current;
    if(pointer && !dragRef.current.active)updateHover(pointer.x,pointer.y);
  };

  // Render & camera smooth pan loop (never restarted on selection/tool changes)
  useEffect(() => {
    let raf = 0;
    let lastTs = performance.now();
    let lastRenderTs = 0;
    let vx=0,vy=0;
    let lastRotation=cameraRef.current.rotation;

    const frame = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;

      const rp = renderPropsRef.current;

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

      const world=stateRef.current;
      const reduced=!!rp.settings.reducedMotion;
      const rotated=lastRotation!==cameraRef.current.rotation;
      lastRotation=cameraRef.current.rotation;
      if(rotated || moveScreenX || moveScreenY)stopCamera(cameraRef.current);
      const limits=bounds(world);
      const moving=advanceCamera(cameraRef.current,dt,limits.width,limits.height,reduced);
      const follow=marine.current.follow && world.maritime?.ships.find(v=>v.id===marine.current.follow)
      if(follow)Object.assign(cameraRef.current,position(world,follow));
      const easing=reduced?1:1-Math.exp(-dt*16);
      vx+=(moveScreenX-vx)*easing;
      vy+=(moveScreenY-vy)*easing;
      moveScreenX=Math.abs(vx)>.01?vx:0;
      moveScreenY=Math.abs(vy)>.01?vy:0;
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
        cameraRef.current.x = Math.max(0, Math.min(bounds(st).width - 1, cameraRef.current.x + dGx * panSpeed));
        cameraRef.current.y = Math.max(0, Math.min(bounds(st).height - 1, cameraRef.current.y + dGy * panSpeed));
        rp.onCameraActivity?.();
      }

      // Smooth keyboard zoom in / zoom out
      const zoomingIn = matchesHeldKeys(codes, chars, 'zoomIn', kb);
      const zoomingOut = matchesHeldKeys(codes, chars, 'zoomOut', kb);
      if(zoomingIn || zoomingOut)stopCamera(cameraRef.current);
      if (zoomingIn && !zoomingOut) {
        cameraRef.current.zoom = Math.min(2.2, cameraRef.current.zoom * Math.pow(2.1, dt));
        rp.onCameraActivity?.();
      } else if (zoomingOut && !zoomingIn) {
        cameraRef.current.zoom = Math.max(MIN_ZOOM, cameraRef.current.zoom / Math.pow(2.1, dt));
        rp.onCameraActivity?.();
      }

      if (moving||rotated||moveScreenX||moveScreenY||zoomingIn||zoomingOut)refreshHover.current();
      const canvas = canvasRef.current;
      const quality = rp.settings.graphicsQuality || 'balanced';
      const renderInterval = quality === 'ultra_low' ? 32 : 0;
      if (canvas && (renderInterval === 0 || ts - lastRenderTs >= renderInterval)) {
        lastRenderTs = ts;
        const rawDpr = window.devicePixelRatio || 1;
        const resScale = rp.settings.resolutionScale ?? 'auto';
        const dpr =
          typeof resScale === 'number'
            ? resScale
            : quality === 'ultra_low'
            ? 0.75
            : quality === 'performance'
            ? 1
            : Math.min(detail[quality].density, rawDpr);
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        const targetW = Math.floor(w * dpr);
        const targetH = Math.floor(h * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
          ctxRef.current = canvas.getContext('2d', { alpha: false });
        }
        const ctx = ctxRef.current || (ctxRef.current = canvas.getContext('2d', { alpha: false }));
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          const previewDefId =
            rp.toolMode === 'relocate' && rp.relocatingBuildingId
              ? stateRef.current.buildings[rp.relocatingBuildingId]?.defId || null
              : rp.toolMode === 'build'
              ? rp.activeBuildDefId
              : null;

          const activeHighlightId = hoveredWarningIdRef.current || pinnedWarningIdRef.current;
          const isUltra = quality === 'ultra_low';
          const isPerf = quality === 'performance' || isUltra;

          const cam=cameraRef.current;
          const offshore=cam.x-(w/64+h/32+4)/cam.zoom>world.width;
          if(cam.zoom < OVERVIEW_ZOOM || offshore){
            warningHitboxesRef.current.length=trainHitboxesRef.current.length=0;
            ctx.fillStyle='#1c678a';
            ctx.fillRect(0,0,w,h);
          }else renderWorld(
            ctx,
            stateRef.current,
            cameraRef.current,
            {
              hoveredTile: hoveredRef.current,
              activeBuildDefId: previewDefId,
              buildRotation: rp.buildRotation,
              selectedBuildingId: rp.selectedBuildingId,
              selectedTrainId: rp.selectedTrainId,
              overlayMode: rp.overlayMode,
              showGridLines: rp.settings.showGridLines,
              showBottlenecks: rp.settings.showBottlenecks,
              graphicsQuality: quality,
              reducedMotion: rp.settings.reducedMotion,
              fewerParticles: rp.settings.fewerParticles,
              noFlashes: rp.settings.noFlashes,
              relocatingBuildingId: rp.relocatingBuildingId,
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
            },
            w,
            h,
            ts / 1000
          );
          drawOcean(
            ctx, world, cam, w, h, marine.current.point, marine.current.maritimeOpen,
            !!rp.settings.reducedMotion, rp.settings.language, quality, rp.settings
          );
          const plan = sitePreview.current;
          if (plan && marine.current.maritimeOpen) drawSiteArea(ctx,world,cam,w,h,plan.area,!plan.error);
          const hover = hoveredRef.current;
          if (previewDefId && islandRail(previewDefId) && hover && hover.gx >= world.width) {
            const drag = dragPreviewRef.current;
            if (drag?.steps.length) {
              for (const step of drag.steps) {
                drawSiteArea(ctx,world,cam,w,h,{x:step.gx,y:step.gy,w:1,h:1},step.valid);
              }
            } else {
              const rail = planSite(world,hover.gx,hover.gy,previewDefId,rp.buildRotation);
              drawSiteArea(ctx,world,cam,w,h,rail.area,!rail.error);
            }
          }
          ctx.restore();
        }

        // Keep pinned warning popover anchored smoothly above its warning badge
        const pId = pinnedWarningIdRef.current;
        if (pId) {
          const b = stateRef.current.buildings[pId];
          if (!b || !getBuildingDiagnostic(stateRef.current, b, rp.lang)) {
            pinnedWarningIdRef.current = null;
            setPinnedWarningId(null);
          } else if (pinnedCardRef.current) {
            const hb = warningHitboxesRef.current.find(
              (item: WarningBadgeHitbox) => item.buildingId === pId
            );
            const lastSt = lastPinnedStyleRef.current;
            if (hb) {
              const cardW = pinnedCardRef.current.offsetWidth || 260;
              const cardH = pinnedCardRef.current.offsetHeight || 88;
              const left = Math.round(Math.max(12, Math.min(w - cardW - 12, hb.x - cardW / 2)));
              const top = Math.round(Math.max(12, hb.y - hb.r - cardH - 10));
              if (lastSt.left !== left) {
                lastSt.left = left;
                pinnedCardRef.current.style.left = `${left}px`;
              }
              if (lastSt.top !== top) {
                lastSt.top = top;
                pinnedCardRef.current.style.top = `${top}px`;
              }
              if (lastSt.opacity !== '1') {
                lastSt.opacity = '1';
                pinnedCardRef.current.style.opacity = '1';
              }
            } else if (lastSt.opacity !== '0') {
              lastSt.opacity = '0';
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

  useEffect(() => {
    if (lastPointerRef.current) {
      updateHover(lastPointerRef.current.x, lastPointerRef.current.y);
    }
    const d = dragRef.current;
    if (
      d.active &&
      d.paintingBelt &&
      d.moved &&
      hoveredRef.current &&
      d.lastGx !== null &&
      d.lastGy !== null
    ) {
      const steps = computeDragSteps(
        d.lastGx,
        d.lastGy,
        hoveredRef.current.gx,
        hoveredRef.current.gy,
        d.paintingDemolish
      );
      dragPreviewRef.current = {
        steps,
        isDemolish: d.paintingDemolish,
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBuildDefId, buildRotation, toolMode]);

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

    const { gx, gy } = screenToGrid(sx, sy, cameraRef.current, st, rect.width, rect.height);
    const tile = getTile(st, gx, gy);

    if (!tile && activeBuildDefId && islandRail(activeBuildDefId) && terrain(st,gx,gy)) {
      hoveredRef.current = {gx,gy};
      commitHoveredCoords(null);
      const check = validatePlacement(st,activeBuildDefId,gx,gy,buildRotation);
      commitTooltip({
        x: clientX + 14, y: clientY + 14, valid: check.valid,
        text: getBuildingName(activeBuildDefId,lang),
        subtext: check.valid ? t('clickToPlace') : seaText(check.reason ?? '',lang),
      });
      return;
    }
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
        subtext: check.valid ? t('clickToPlace') : placementMessage(check.reason ?? '', lang),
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
      if (!tile && defId === 'railway' && !isDemolish && terrain(st,x,y)) {
        const check = validatePlacement(st,defId,x,y,dir);
        steps.push({gx:x,gy:y,dir,valid:check.valid});
        return;
      }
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
    marine.current.follow=''
    stopCamera(cameraRef.current);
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
        const pt = screenToGrid(
          e.clientX - rect.left,
          e.clientY - rect.top,
          cameraRef.current,
          stateRef.current,
          rect.width,
          rect.height
        );
        if (getTile(stateRef.current, pt.gx, pt.gy) ||
            (activeBuildDefId === 'railway' && terrain(stateRef.current,pt.gx,pt.gy))) {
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
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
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
        MIN_ZOOM,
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
      cameraRef.current.x = Math.max(0, Math.min(bounds(st).width - 1, pinchRef.current.camStartX + dGx));
      cameraRef.current.y = Math.max(0, Math.min(bounds(st).height - 1, pinchRef.current.camStartY + dGy));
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
      cameraRef.current.x = Math.max(0, Math.min(bounds(st).width - 1, d.camStartX + dGx));
      cameraRef.current.y = Math.max(0, Math.min(bounds(st).height - 1, d.camStartY + dGy));
      onCameraActivity?.();
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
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
        const pt = screenToGrid(
          sx,
          sy,
          cameraRef.current,
          st,
          rect.width,
          rect.height
        );
        const cone = ocean(st).volcano;
        if (maritimeOpen && cone) {
          const cam = cameraRef.current;
          const center = gridToScreen(cone.x, cone.y, 3, cam, st, rect.width, rect.height);
          if (hitsCone(sx - center.sx, sy - center.sy, coneScale(cone.radius, cam.zoom))) {
            setPoint({x: cone.x, y: cone.y});
            d.active = false;
            return;
          }
        }
        if(maritimeOpen || (!activeBuildDefId && st.maritime?.buildings.some(b => contains(areaOf(b),pt.gx,pt.gy)))){
          setPoint({x:pt.gx,y:pt.gy});toggleSea(true);d.active=false;return
        }
        if (getTile(st, pt.gx, pt.gy) ||
            (activeBuildDefId && islandRail(activeBuildDefId) && terrain(st,pt.gx,pt.gy))) {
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
    const rect=e.currentTarget.getBoundingClientRect();
    const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?rect.height:1);
    zoomCamera(cameraRef.current,Math.exp(-Math.max(-320,Math.min(320,delta))*.0014),
      e.clientX-rect.left-rect.width/2,e.clientY-rect.top-rect.height/2);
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
    <div className="relative w-full h-full overflow-hidden bg-base">
      {maritimeSite && <SeaPanel preview={sitePreview} key={maritimeSite} initialKind={maritimeSite} state={stateRef.current} camera={cameraRef.current} point={point} select={setPoint} close={()=>{toggleSea(false);setPoint(null);marine.current.follow=''}} follow={id=>marine.current.follow=id}/>}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          lastPointerRef.current = null;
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

      {/* Floating Active Tool Banner (Essential for mobile touch & desktop convenience) */}
      {isToolActive && (
        <div className="absolute top-2 sm:top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-deck border-2 border-signal rounded-lg px-2.5 sm:px-3 py-1.5 shadow-xl text-xs max-w-[94%]">
          <div className="flex items-center gap-1.5 font-semibold text-ice truncate">
            {toolMode === 'demolish' ? (
              <>
                <Trash2 className="w-4 h-4 text-failure shrink-0" />
                <span className="text-failure truncate">{t('mobileDemolishing')}</span>
              </>
            ) : toolMode === 'eyedropper' ? (
              <>
                <Pipette className="w-4 h-4 text-signal shrink-0" />
                <span className="text-signal truncate">
                  {lang === 'sv' ? 'Pipett (klicka för att kopiera struktur)' : 'Eyedropper (click to copy structure)'}
                </span>
              </>
            ) : toolMode === 'relocate' ? (
              <>
                <Move className="w-4 h-4 text-signal shrink-0" />
                <span className="text-signal truncate">{t('mobileRelocating')}</span>
              </>
            ) : activeDef ? (
              <>
                <Hammer className="w-4 h-4 text-signal shrink-0" />
                <span className="truncate">{getBuildingName(activeDef.id, lang)}</span>
                <span className="text-signal font-mono-num shrink-0">(${activeDef.cost})</span>
                {(activeDef.id === 'conveyor_belt' ||
                  activeDef.id === 'conveyor_belt_ltr' ||
                  activeDef.id === 'conveyor_belt_rtl') && (
                  <span className="hidden md:inline font-mono-num text-[10px] text-mist border-l border-line pl-2 ml-0.5 whitespace-nowrap">
                    {lang === 'sv'
                      ? 'V-Shift: H→V · H-Shift: V→H'
                      : 'L-Shift: R→L · R-Shift: L→R'}
                  </span>
                )}
              </>
            ) : null}
          </div>

          {/* Rotate button for placing */}
          {(activeBuildDefId || relocatingBuildingId) && onRotateBuilding && (
            <button
              onClick={onRotateBuilding}
              className="px-2 py-1 rounded-lg bg-raised hover:bg-hovered border border-line text-[11px] font-mono-num text-ice flex items-center gap-1 cursor-pointer shrink-0"
              title={t('actRotateBuilding')}
            >
              <RotateCw className="w-3.5 h-3.5 text-signal" />
              <span className="hidden sm:inline">{t('rotate')}</span>
            </button>
          )}

          {/* Cancel button */}
          <button
            onClick={onRightClickCancel}
            className="px-2 py-1 rounded-lg bg-raised hover:bg-failure hover:text-base border border-line text-xs font-medium text-ice flex items-center gap-1 cursor-pointer shrink-0"
            title={t('cancelTool')}
          >
            <X className="w-3.5 h-3.5 text-failure" />
            <span className="hidden sm:inline">{t('cancelTool')}</span>
          </button>
        </div>
      )}

      {/* Floating Camera Controls (Zoom In/Out, Rotate) */}
      <div className="absolute right-2.5 top-14 sm:top-16 z-10 flex flex-col items-center bg-deck/95 border-2 border-line rounded-lg overflow-hidden backdrop-blur-xs shadow-lg">
        <button
          onClick={() => {
            if (onZoomCamera) onZoomCamera(1.22);
            else cameraRef.current.zoom = Math.min(2.2, cameraRef.current.zoom * 1.22);
          }}
          className="p-2 text-mist hover:text-signal hover:bg-raised border-b border-line/70 cursor-pointer"
          title={t('zoomInTitle')}
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          onClick={() => {
            if (onZoomCamera) onZoomCamera(0.82);
            else cameraRef.current.zoom = Math.max(MIN_ZOOM, cameraRef.current.zoom * 0.82);
          }}
          className="p-2 text-mist hover:text-signal hover:bg-raised border-b border-line/70 cursor-pointer"
          title={t('zoomOutTitle')}
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          onClick={() => {
            if (onRotateCamera) onRotateCamera(-1);
            else cameraRef.current.rotation = ((cameraRef.current.rotation - 1 + 4) % 4) as Direction;
          }}
          className="p-2 text-mist hover:text-signal hover:bg-raised border-b border-line/70 cursor-pointer"
          title={t('rotateLeftTitle')}
        >
          <RotateCcw className="w-4 h-4" />
        </button>
        <button
          onClick={() => {
            if (onRotateCamera) onRotateCamera(1);
            else cameraRef.current.rotation = ((cameraRef.current.rotation + 1) % 4) as Direction;
          }}
          className="p-2 text-mist hover:text-signal hover:bg-raised cursor-pointer"
          title={t('rotateRightTitle')}
        >
          <RotateCw className="w-4 h-4" />
        </button>
      </div>

      {/* Coordinate & Terrain Telemetry Indicator */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 pointer-events-none hidden sm:flex items-center gap-3 bg-deck border border-line rounded-lg px-3 py-1 text-[11px] font-mono-num text-mist">
        {hoveredCoords ? (
          <>
            <span className="text-ice">
              ({hoveredCoords.gx}, {hoveredCoords.gy})
            </span>
            <span className="text-line">|</span>
            <span className="uppercase">{hoveredCoords.biome}</span>
            <span className="text-line">|</span>
            <span>ELEV {hoveredCoords.elev}</span>
            {hoveredCoords.deposit && (
              <>
                <span className="text-line">|</span>
                <span className="text-signal uppercase">{hoveredCoords.deposit}</span>
              </>
            )}
          </>
        ) : (
          <span>
            SECTOR {stateRef.current.width}×{stateRef.current.height}
          </span>
        )}
      </div>

      {/* Pinned Warning Guidance Popover (when clicking a warning icon) */}
      {pinnedBuilding && pinnedDiag && (
        <div
          ref={pinnedCardRef}
          className="absolute z-30 w-72 bg-deck border-2 rounded-lg p-3 pointer-events-auto transition-opacity duration-75 shadow-2xl"
          style={{
            borderColor: pinnedDiag.severity === 'error' ? 'var(--color-failure)' : 'var(--color-signal)',
            left: -9999,
            top: -9999,
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle
                className={`w-4 h-4 shrink-0 ${
                  pinnedDiag.severity === 'error' ? 'text-failure' : 'text-signal'
                }`}
              />
              <div>
                <div className="text-xs font-semibold text-ice">
                  {pinnedDef?.name || pinnedBuilding.defId}
                </div>
                <div
                  className={`text-[11px] font-medium ${
                    pinnedDiag.severity === 'error' ? 'text-failure' : 'text-signal'
                  }`}
                >
                  {pinnedDiag.title}
                </div>
              </div>
            </div>
            <button
              onClick={() => setPinnedWarningId(null)}
              className="p-0.5 rounded-lg hover:bg-raised text-mist cursor-pointer"
              title="Close"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="mt-2 text-xs text-ice leading-relaxed">{pinnedDiag.fixText}</p>
        </div>
      )}

      {/* Hover Tooltip (shows immediately when hovering warning icon or building) */}
      {cursorTooltip && !(pinnedWarningId && hoveredWarningId === pinnedWarningId) && (
        <div
          ref={tooltipRef}
          className="fixed z-30 pointer-events-none bg-deck border rounded-lg px-3 py-2 text-xs max-w-xs shadow-xl"
          style={{
            left: Math.min(window.innerWidth - 280, tooltipPosRef.current.x),
            top: Math.min(window.innerHeight - 100, tooltipPosRef.current.y),
            borderColor: cursorTooltip.valid === false ? 'var(--color-failure)' : 'var(--color-line)',
          }}
        >
          <div className="font-semibold text-ice flex items-center gap-1.5">
            {cursorTooltip.isWarning && (
              <AlertTriangle className="w-3.5 h-3.5 text-signal shrink-0" />
            )}
            <span>{cursorTooltip.text}</span>
          </div>
          {cursorTooltip.subtext && (
            <div
              className={`text-[11px] mt-0.5 leading-snug ${
                cursorTooltip.valid === false ? 'text-failure' : 'text-mist'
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
          className="fixed z-40 pointer-events-none bg-deck border border-line rounded-lg px-2.5 py-1 text-xs font-mono-num shadow-2xl flex items-center gap-2"
          style={{
            left: Math.min(window.innerWidth - 220, dragPreviewBadge.x + 16),
            top: Math.max(16, dragPreviewBadge.y - 32),
          }}
        >
          <span className="text-ice font-medium">
            {dragPreviewBadge.stepsCount} {lang === 'sv' ? 'rutor' : 'tiles'}
          </span>
          <span className="text-line">|</span>
          {dragPreviewBadge.isDemolish ? (
            <span className="text-failure font-semibold">
              +${dragPreviewBadge.refund} {lang === 'sv' ? 'återbäring' : 'refund'}
            </span>
          ) : (
            <span
              className={`font-semibold ${
                stateRef.current.economy.money >= dragPreviewBadge.cost ||
                stateRef.current.sandboxOptions.unlimitedMoney
                  ? 'text-success'
                  : 'text-failure'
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
