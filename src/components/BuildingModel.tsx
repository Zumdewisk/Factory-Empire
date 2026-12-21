import { industryHeight, industryImage } from '../engine/industryModels';
import React, { useLayoutEffect, useRef } from 'react';
import { drawDetailedBuilding } from '../engine/buildingRenderer';
import type { BuildingDef, BuildingInstance, Direction } from '../types/game';
import { getRenderEffectsConfig, setRenderEffectsConfig } from '../engine/stateCache';
import { palette } from '../engine/artDirection';

interface Props {
  def: BuildingDef;
  level?: number;
  size?: number;
  rotation?: Direction;
  status?: BuildingInstance['status'];
}

function TransportIcon({ def, size = 66 }: Props) {
  const turn = def.id === 'conveyor_belt_ltr' || def.id === 'conveyor_belt_rtl';
  const ramp = def.id.endsWith('ramp');
  const split = def.id === 'splitter' || def.id === 'filter_belt';
  const route = turn
    ? 'M12 46V33Q12 17 28 17H52'
    : ramp
      ? 'M6 48L20 48 43 23H57'
      : split
        ? 'M6 32H56M32 12V52'
        : 'M7 45L57 20';
  return (
    <svg aria-hidden className="build-model" width={size} height={size * 0.88} viewBox="0 0 64 64">
      {def.isPlatform ? (
        <>
          <path stroke={palette.alloy} strokeWidth="5" d="M10 31v15m22-4v16m22-28v15" />
          <path fill={palette.steel} stroke={palette.amber} strokeWidth="2" d="m4 28 28-14 28 14-28 14z" />
        </>
      ) : def.isPowerLine || def.isWaterPipe ? (
        <>
          <path
            d="M9 49 32 37V16h22"
            stroke={def.isPowerLine ? palette.amber : palette.blue}
            strokeWidth="7"
            strokeLinejoin="round"
            fill="none"
          />
          <path
            d={
              def.isPowerLine
                ? 'M38 5 21 29h10l-6 15 19-24H33Z'
                : 'M33 8Q16 32 16 39a17 17 0 0 0 34 0Q50 32 33 8'
            }
            fill={def.isPowerLine ? palette.gold : palette.blue}
            stroke={palette.ink}
            strokeWidth="2"
          />
        </>
      ) : (
        <g fill="none" transform={def.id === 'conveyor_belt_rtl' ? 'translate(64 0) scale(-1 1)' : undefined}>
          <path d={route} stroke={palette.ink} strokeWidth="21" transform="translate(0 4)" />
          <path d={route} stroke={palette.alloy} strokeWidth="20" />
          <path d={route} stroke={palette.steel} strokeWidth="14" />
          <path
            d={route}
            stroke={
              def.isRail
                ? palette.copper
                : def.isRoad
                  ? palette.white
                  : def.isUnderground
                    ? palette.blue
                    : palette.amber
            }
            strokeDasharray={def.isRail ? '4 5' : '6 5'}
            strokeWidth={def.isRail ? 15 : def.isRoad ? 2 : 6}
          />
          {split && (
            <rect
              x="22"
              y="22"
              width="20"
              height="20"
              fill={def.id === 'splitter' ? palette.orange : palette.blue}
              rx="4"
            />
          )}
          {def.isBridge && <path d="M12 44v13m39-34v13" stroke={palette.alloy} strokeWidth="4" />}
        </g>
      )}
    </svg>
  );
}

// Draw only on a change of identity, stage, status or orientation.
export const BuildingModel = React.memo(function BuildingModel({
  def,
  level = 1,
  size = 66,
  rotation = 0,
  status = 'idle',
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const height = Math.round(size * 0.88);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext('2d');
    if (!canvas || !c) return;
    const b: BuildingInstance = {
      id: '__preview__',
      defId: def.id,
      x: 0,
      y: 0,
      rotation,
      level,
      constructionProgress: 1,
      recipeId: null,
      craftProgress: 0,
      inputInventory: {},
      outputInventory: {},
      storageInventory: {},
      storageLimit: def.storageCapacity,
      status,
      efficiency: 1,
      hasPower: true,
      hasWater: true,
      assignedWorkers: 0,
      producedTotal: 0,
      producedLastMin: 0,
      consumedLastMin: 0,
      idleTicks: 0,
      activeTicks: 0,
      beltItems: [],
    };
    function paint() {
      if (!canvas || !c) return;
      const previous = getRenderEffectsConfig();
      try {
        setRenderEffectsConfig({
          ...previous,
          showParticlesAndSmoke: false,
          showAnimatedMachinery: false,
          showAmbientAnimations: false,
        });
        const span = def.width + def.height;
        const roof = Math.max(level > 1 ? 60 : def.id === 'wind_turbine' ? 66 : 45,
          industryHeight(def.id, def.width) - span * 8);
        const z = Math.min(canvas.width / (span * 32 + 16), canvas.height / (span * 16 + roof + 12));
        c.clearRect(0, 0, canvas.width, canvas.height);
        drawDetailedBuilding(c, canvas.width / 2, canvas.height / 2 + z * roof * 0.5, z, b, false, 0, 0);
      } finally {
        setRenderEffectsConfig(previous);
      }
    }
    paint();
    const image = industryImage(def.id);
    if (image && !image.complete) {
      image.addEventListener('load', paint);
      return () => image.removeEventListener('load', paint);
    }
  }, [def, level, rotation, status, size]);
  if (
    def.isPowerLine ||
    def.isWaterPipe ||
    def.isPlatform ||
    def.isRoad ||
    def.isBelt ||
    def.id === 'railway' ||
    def.id === 'bridge_rail'
  ) {
    return <TransportIcon def={def} size={size} />;
  }
  return (
    <canvas
      aria-hidden
      ref={ref}
      className="build-model"
      width={size * 2}
      height={height * 2}
      style={{ width: size, height }}
    />
  );
});
