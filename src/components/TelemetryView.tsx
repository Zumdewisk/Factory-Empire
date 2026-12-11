import React, { useState } from 'react';
import { getItemName } from '../i18n/gameContent';
import { useI18n } from '../i18n/translations';
import { GameState, ItemId } from '../types/game';

interface TelemetryViewProps {
  state: GameState;
}

export const TelemetryView: React.FC<TelemetryViewProps> = ({ state }) => {
  const { lang, t } = useI18n();
  const [rangeSec, setRangeSec] = useState<number>(300);

  const maxTime = state.simTimeSec;
  const pts =
    rangeSec === 0
      ? state.history
      : state.history.filter((pt) => pt.simTimeSec >= maxTime - rangeSec);
  const series = pts.length > 1 ? pts : state.history;

  const renderChart = (
    title: string,
    getter: (p: (typeof series)[number]) => number,
    stroke: string,
    unit: string
  ) => {
    const vals = series.map(getter);
    const minV = Math.min(0, ...vals);
    const maxV = Math.max(10, ...vals);
    const poly =
      series.length < 2
        ? ''
        : series
            .map((p, idx) => {
              const x = (idx / (series.length - 1)) * 360;
              const y = 90 - ((getter(p) - minV) / Math.max(1, maxV - minV)) * 80;
              return `${x.toFixed(1)},${y.toFixed(1)}`;
            })
            .join(' ');
    const latest = vals[vals.length - 1] ?? 0;

    return (
      <div className="bg-[#1D252D] border border-[#35414B] rounded-sm p-4 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[#E5E9EC]">{title}</span>
          <span className="font-mono-num font-semibold" style={{ color: stroke }}>
            {Math.round(latest)} {unit}
          </span>
        </div>
        <svg viewBox="0 0 360 95" className="w-full h-24">
          <line x1="0" y1="90" x2="360" y2="90" stroke="#35414B" strokeWidth="1" />
          {poly && <polyline fill="none" stroke={stroke} strokeWidth="1.75" points={poly} />}
        </svg>
      </div>
    );
  };

  const producedEntries = (Object.keys(state.producedLifetime) as ItemId[])
    .filter((k) => (state.producedLifetime[k] || 0) > 0)
    .sort((a, b) => (state.producedLifetime[b] || 0) - (state.producedLifetime[a] || 0));

  return (
    <div className="h-full w-full overflow-y-auto bg-[#101419] p-5 md:p-6">
      <div className="max-w-7xl mx-auto space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#35414B] pb-4">
          <div>
            <div className="font-mono-num text-[11px] uppercase tracking-wider text-[#687580]">
              {t('telKicker')}
            </div>
            <h1 className="font-tech text-xl font-semibold text-[#E5E9EC] mt-0.5">
              {t('telTitle')}
            </h1>
          </div>
          <div className="flex items-center border border-[#35414B] rounded-sm overflow-hidden text-xs font-mono-num">
            {[
              { sec: 300, label: '5m' },
              { sec: 1800, label: '30m' },
              { sec: 3600, label: '1h' },
              { sec: 0, label: t('all') },
            ].map((r) => (
              <button
                key={r.label}
                onClick={() => setRangeSec(r.sec)}
                className={`px-2.5 py-1 cursor-pointer ${
                  rangeSec === r.sec
                    ? 'bg-[#242E38] text-[#86B88A] font-semibold'
                    : 'bg-[#171D24] text-[#9BA6AF] hover:text-[#E5E9EC]'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {/* KPI Bar */}
        <div className="bg-[#1D252D] border border-[#35414B] rounded-sm grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[#35414B] text-xs">
          <div className="p-3.5">
            <div className="text-[#9BA6AF]">{t('logisticsThroughput')}</div>
            <div className="font-mono-num text-base font-semibold text-[#86B88A] mt-0.5">
              {state.logistics.itemsMovedPerMin}/min
            </div>
            <div className="text-[11px] font-mono-num text-[#687580] mt-0.5">
              {state.logistics.activeBelts} {t('belts')} · {state.logistics.blockedBelts}{' '}
              {t('blocked')}
            </div>
          </div>
          <div className="p-3.5">
            <div className="text-[#9BA6AF]">{t('workforceUtil')}</div>
            <div className="font-mono-num text-base font-semibold text-[#E5E9EC] mt-0.5">
              {Math.floor(state.population.employed)} / {state.population.jobsAvailable} {t('jobs')}
            </div>
            <div className="text-[11px] font-mono-num text-[#687580] mt-0.5">
              {Math.floor(state.population.unemployed)} {t('unemployed')}
            </div>
          </div>
          <div className="p-3.5">
            <div className="text-[#9BA6AF]">{t('citizenSatisfaction')}</div>
            <div className="font-mono-num text-base font-semibold text-[#78A987] mt-0.5">
              {Math.round(state.population.happiness)}%
            </div>
            <div className="text-[11px] font-mono-num text-[#687580] mt-0.5">
              {t('foodSupply')} {Math.round(state.population.foodSatisfaction)}% · {t('water')}{' '}
              {Math.round(state.population.waterSatisfaction)}%
            </div>
          </div>
          <div className="p-3.5">
            <div className="text-[#9BA6AF]">{t('haltedFacilities')}</div>
            <div className="font-mono-num text-base font-semibold text-[#C49A57] mt-0.5">
              {state.logistics.unconnectedBuildings}
            </div>
            <div className="text-[11px] font-mono-num text-[#687580] mt-0.5">
              {t('avgTransit')} {state.logistics.avgTransitSec}s
            </div>
          </div>
        </div>

        {/* Time Series Charts */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {renderChart(t('treasuryChart'), (p) => p.money, '#C49A57', '$')}
          {renderChart(t('populationChart'), (p) => p.population, '#86B88A', 'res')}
          {renderChart(t('conveyorChart'), (p) => p.itemsMovedPerMin, '#9BA6AF', '/min')}
          {renderChart(t('powerOutput'), (p) => p.powerProducedMW, '#78A987', 'MW')}
        </div>

        {/* Lifetime Production Table */}
        <div className="bg-[#1D252D] border border-[#35414B] rounded-sm p-4">
          <h2 className="font-tech text-sm font-semibold text-[#E5E9EC] mb-3 border-b border-[#35414B] pb-2">
            {t('lifetimeVolume')}
          </h2>
          {producedEntries.length === 0 ? (
            <p className="text-xs text-[#687580]">{t('noItemsProduced')}</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 text-xs">
              {producedEntries.map((id) => (
                <div
                  key={id}
                  className="flex items-center justify-between bg-[#171D24] border border-[#35414B] rounded-sm px-2.5 py-1.5"
                >
                  <span className="truncate text-[#E5E9EC]">{getItemName(id, lang)}</span>
                  <span className="font-mono-num text-[#C49A57]">
                    {state.producedLifetime[id]}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
