import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ChevronDown, ChevronUp, MapPin, Eye, EyeOff, Layers } from 'lucide-react';
import { GameState, CameraState, OverlayMode, ExpansionDepositType } from '../types/game';
import { BUILDINGS } from '../data/buildings';
import { EXPANSION_MINERALS, EXPANSION_REGION_MAP } from '../data/expansions';
import { isTileOwned } from '../engine/landExpansion';
import { useI18n } from '../i18n/translations';

interface MinimapProps {
  stateRef: React.MutableRefObject<GameState>;
  cameraRef: React.MutableRefObject<CameraState>;
  overlayMode: OverlayMode;
  onCenterCamera?: (gx: number, gy: number) => void;
}

export const Minimap: React.FC<MinimapProps> = ({
  stateRef,
  cameraRef,
  overlayMode,
  onCenterCamera,
}) => {
  const { lang } = useI18n();
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [showPollution, setShowPollution] = useState<boolean>(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDraggingRef = useRef<boolean>(false);

  const sv = lang === 'sv';
  const MAP_PX = 148;

  // Jump camera to tile coords from mouse event on minimap canvas
  const handleMapPointer = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const clickX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const clickY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));

      const st = stateRef.current;
      const targetGx = Math.max(0, Math.min(st.width - 1, (clickX / rect.width) * st.width));
      const targetGy = Math.max(0, Math.min(st.height - 1, (clickY / rect.height) * st.height));

      cameraRef.current.x = targetGx;
      cameraRef.current.y = targetGy;
      onCenterCamera?.(targetGx, targetGy);
    },
    [cameraRef, stateRef, onCenterCamera]
  );

  const terrainCacheRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);

  useEffect(() => {
    if (collapsed) return;

    let raf = 0;
    let lastDrawTs = 0;
    let lastCamKey = '';

    const render = (ts: number) => {
      const canvas = canvasRef.current;
      if (!canvas) {
        raf = requestAnimationFrame(render);
        return;
      }
      const st = stateRef.current;
      const cam = cameraRef.current;
      const camKey = `${cam.x.toFixed(2)}|${cam.y.toFixed(2)}|${cam.zoom.toFixed(2)}`;
      const cameraMoved = camKey !== lastCamKey;
      if (!cameraMoved && ts - lastDrawTs < 66) {
        raf = requestAnimationFrame(render);
        return;
      }
      lastDrawTs = ts;
      lastCamKey = camKey;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        raf = requestAnimationFrame(render);
        return;
      }

      const w = st.width;
      const h = st.height;

      // Ensure canvas pixel density
      if (canvas.width !== MAP_PX || canvas.height !== MAP_PX) {
        canvas.width = MAP_PX;
        canvas.height = MAP_PX;
      }

      const scaleX = MAP_PX / w;
      const scaleY = MAP_PX / h;

      // 1. Cached Static Terrain & Deposits
      const terrainKey = `${st.seed}|${w}x${h}|${st.terrainRevision ?? 0}|${MAP_PX}`;
      if (!terrainCacheRef.current || terrainCacheRef.current.key !== terrainKey) {
        const off = terrainCacheRef.current?.canvas || document.createElement('canvas');
        off.width = MAP_PX;
        off.height = MAP_PX;
        const offCtx = off.getContext('2d');
        if (offCtx) {
          offCtx.fillStyle = '#101419';
          offCtx.fillRect(0, 0, MAP_PX, MAP_PX);
          const cw = Math.ceil(scaleX);
          const ch = Math.ceil(scaleY);
          for (let y = 0; y < h; y++) {
            const rowOffset = y * w;
            const py = y * scaleY;
            for (let x = 0; x < w; x++) {
              const tile = st.tiles[rowOffset + x];
              let col = '#507542';
              if (tile.regionId && EXPANSION_REGION_MAP[tile.regionId] && tile.biome !== 'water') {
                col = EXPANSION_REGION_MAP[tile.regionId].terrainTopHex;
              } else {
                switch (tile.biome) {
                  case 'water':
                    col = '#28608A';
                    break;
                  case 'sand':
                    col = '#D0BC88';
                    break;
                  case 'fertile':
                    col = '#548646';
                    break;
                  case 'forest':
                    col = '#365E34';
                    break;
                  case 'rock':
                  case 'hill':
                    col = '#707478';
                    break;
                  case 'mountain':
                    col = '#8A8F95';
                    break;
                  default:
                    col = '#507542';
                    break;
                }
              }

              if (tile.deposit && tile.depositAmount > 0) {
                if (tile.deposit === 'iron') col = '#A65D3B';
                else if (tile.deposit === 'copper') col = '#C47E4D';
                else if (tile.deposit === 'coal') col = '#22252A';
                else if (tile.deposit === 'oil') col = '#15171A';
                else if (tile.deposit === 'stone') col = '#9AA1A8';
                else if (tile.deposit in EXPANSION_MINERALS) {
                  col = EXPANSION_MINERALS[tile.deposit as ExpansionDepositType].accentColor;
                }
              }

              offCtx.fillStyle = col;
              offCtx.fillRect(x * scaleX, py, cw, ch);

              if (!isTileOwned(st, x, y)) {
                offCtx.fillStyle = 'rgba(10, 14, 18, 0.58)';
                offCtx.fillRect(x * scaleX, py, cw, ch);
              }
            }
          }

          // Plot borders for expansion plots
          if (st.expansion) {
            offCtx.lineWidth = 1;
            for (const plot of Object.values(st.expansion.plots)) {
              const reg = EXPANSION_REGION_MAP[plot.regionId];
              offCtx.strokeStyle = plot.purchased
                ? 'rgba(134, 184, 138, 0.45)'
                : reg?.borderHex || 'rgba(196, 154, 87, 0.45)';
              offCtx.strokeRect(
                plot.x * scaleX + 0.5,
                plot.y * scaleY + 0.5,
                plot.w * scaleX - 1,
                plot.h * scaleY - 1
              );
            }
          }

          terrainCacheRef.current = { key: terrainKey, canvas: off };
        }
      }

      if (terrainCacheRef.current) {
        ctx.drawImage(terrainCacheRef.current.canvas, 0, 0);
      } else {
        ctx.fillStyle = '#101419';
        ctx.fillRect(0, 0, MAP_PX, MAP_PX);
      }

      // 2. Pollution overlay (if active in game or minimap filter toggled)
      const shouldDrawPollution = showPollution || overlayMode === 'pollution';
      if (shouldDrawPollution && st.pollutionGrid) {
        const cw = Math.ceil(scaleX);
        const ch = Math.ceil(scaleY);
        for (let y = 0; y < h; y++) {
          const rowOffset = y * w;
          const py = y * scaleY;
          for (let x = 0; x < w; x++) {
            const p = st.pollutionGrid[rowOffset + x];
            if (p && p > 0.04) {
              const alpha = Math.min(0.65, p * 0.7);
              ctx.fillStyle = `rgba(196, 111, 101, ${alpha.toFixed(2)})`;
              ctx.fillRect(x * scaleX, py, cw, ch);
            }
          }
        }
      }

      // 3. Buildings & Belts
      const now = ts / 1000;
      const blink = Math.sin(now * 6) > 0;

      for (const b of Object.values(st.buildings)) {
        const def = BUILDINGS[b.defId];
        const isTransport = Boolean(def?.isTransport);
        const isWarning = b.status === 'no_power' || b.status === 'no_water' || b.status === 'missing_input';

        if (isWarning && blink) {
          ctx.fillStyle = '#C46F65';
        } else if (isTransport) {
          ctx.fillStyle = '#7E8B98';
        } else if (def?.powerOutputMW || def?.isPowerLine || def?.waterOutputL || def?.isWaterPipe) {
          ctx.fillStyle = '#5CA4D6';
        } else if (b.defId.includes('house') || b.defId.includes('apartment') || b.defId.includes('housing')) {
          ctx.fillStyle = '#86B88A';
        } else {
          ctx.fillStyle = '#C49A57';
        }

        const bw = Math.max(1.8, (def?.width || 1) * scaleX);
        const bh = Math.max(1.8, (def?.height || 1) * scaleY);
        ctx.fillRect(b.x * scaleX, b.y * scaleY, bw, bh);
      }

      // 4. Moving Trains
      for (const tr of Object.values(st.trains)) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(tr.x * scaleX - 1.5, tr.y * scaleY - 1.5, 3.5, 3.5);
      }

      // 5. Camera Viewport Box Indicator
      const camX = cam.x * scaleX;
      const camY = cam.y * scaleY;
      const viewSizeTiles = 24 / cam.zoom;
      const camBoxW = Math.max(14, viewSizeTiles * scaleX);
      const camBoxH = Math.max(10, viewSizeTiles * 0.6 * scaleY);

      ctx.strokeStyle = '#E5E9EC';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(camX - camBoxW / 2, camY - camBoxH / 2, camBoxW, camBoxH);

      ctx.fillStyle = 'rgba(229, 233, 236, 0.12)';
      ctx.fillRect(camX - camBoxW / 2, camY - camBoxH / 2, camBoxW, camBoxH);

      // Center crosshair
      ctx.fillStyle = '#86B88A';
      ctx.fillRect(camX - 1.5, camY - 1.5, 3, 3);

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [collapsed, showPollution, overlayMode, stateRef, cameraRef]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isDraggingRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    handleMapPointer(e);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isDraggingRef.current) {
      handleMapPointer(e);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isDraggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
  };

  const st = stateRef.current;

  return (
    <aside
      aria-label="Sektorkarta"
      className="absolute right-2 sm:right-3 bottom-2 sm:bottom-3 z-20 flex flex-col items-end pointer-events-auto select-none"
    >
      <div className="bg-[#171D24] border border-[#35414B] rounded-sm shadow-2xl overflow-hidden backdrop-blur-xs flex flex-col">
        {/* Header bar */}
        <div className="flex items-center justify-between px-2 py-1 bg-[#1D252D] border-b border-[#35414B] gap-2 text-[10px] font-mono-num text-[#9BA6AF]">
          <div className="flex items-center gap-1.5 font-semibold text-[#E5E9EC]">
            <Layers className="w-3.5 h-3.5 text-[#86B88A]" />
            <span>{sv ? 'KARTA' : 'RADAR'}</span>
            <span className="text-[#687580] text-[9px]">
              {st.width}×{st.height}
            </span>
          </div>

          <div className="flex items-center gap-1">
            {/* Pollution overlay toggle */}
            <button
              onClick={() => setShowPollution((p) => !p)}
              className={`p-1 rounded-xs cursor-pointer ${
                showPollution ? 'bg-[#C46F65]/20 text-[#C46F65]' : 'hover:bg-[#242E38] text-[#9BA6AF]'
              }`}
              title={sv ? 'Växla smogvy' : 'Toggle pollution overlay'}
            >
              {showPollution ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            </button>

            {/* Collapse toggle */}
            <button
              onClick={() => setCollapsed((c) => !c)}
              className="p-1 hover:bg-[#242E38] rounded-xs text-[#9BA6AF] hover:text-[#E5E9EC] cursor-pointer"
              title={collapsed ? (sv ? 'Fäll ut' : 'Expand') : sv ? 'Minimera' : 'Collapse'}
            >
              {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Minimap Body */}
        {!collapsed && (
          <div className="p-1.5 flex flex-col items-center bg-[#101419]/90">
            <div className="relative border border-[#35414B] bg-[#101419] rounded-xs overflow-hidden cursor-crosshair">
              <canvas
                ref={canvasRef}
                width={MAP_PX}
                height={MAP_PX}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="block touch-none"
                style={{ width: `${MAP_PX}px`, height: `${MAP_PX}px` }}
              />
            </div>

            {/* Quick telemetry coordinates footer */}
            <div className="w-full flex items-center justify-between mt-1 px-0.5 text-[9px] font-mono-num text-[#687580]">
              <span className="flex items-center gap-0.5">
                <MapPin className="w-2.5 h-2.5 text-[#C49A57]" />
                {Math.round(cameraRef.current.x)}, {Math.round(cameraRef.current.y)}
              </span>
              <span>
                {st.buildings ? Object.keys(st.buildings).length : 0} {sv ? 'byggn.' : 'bldgs'}
              </span>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
