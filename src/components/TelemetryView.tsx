import React, { useMemo, useState } from 'react';
import { getItemName } from '../i18n/gameContent';
import { useI18n } from '../i18n/translations';
import { GameState, ItemId } from '../types/game';

type HistoryPoint = GameState['history'][number];

interface TelemetryViewProps {
  state: GameState;
}

interface TelemetryChartProps {
  title: string;
  stroke: string;
  unit: string;
  poly: string;
  latest: number;
}

const TelemetryChart = React.memo<TelemetryChartProps>(({ title, stroke, unit, poly, latest }) => (
  <div className="bg-[#2f201a] border border-[#6e574e] rounded-sm p-4 space-y-2">
    <div className="flex items-center justify-between text-xs">
      <span className="font-medium text-[#f6e7cb]">{title}</span>
      <span className="font-mono-num font-semibold" style={{ color: stroke }}>
        {Math.round(latest)} {unit}
      </span>
    </div>
    <svg viewBox="0 0 360 95" className="w-full h-24">
      <line x1="0" y1="90" x2="360" y2="90" stroke="#6e574e" strokeWidth="1" />
      {poly && <polyline fill="none" stroke={stroke} strokeWidth="1.75" points={poly} />}
    </svg>
  </div>
));

function buildChartSeries(
  series: HistoryPoint[],
  getter: (p: HistoryPoint) => number
): { poly: string; latest: number } {
  if (series.length === 0) return { poly: '', latest: 0 };
  const vals = series.map(getter);
  const minV = Math.min(0, ...vals);
  const maxV = Math.max(10, ...vals);
  const span = Math.max(1, maxV - minV);
  const poly =
    series.length < 2
      ? ''
      : vals
          .map((v, idx) => {
            const x = (idx / (series.length - 1)) * 360;
            const y = 90 - ((v - minV) / span) * 80;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ');
  return { poly, latest: vals[vals.length - 1] ?? 0 };
}

export const TelemetryView: React.FC<TelemetryViewProps> = ({ state }) => {
  const { lang, t } = useI18n();
  const [rangeSec, setRangeSec] = useState<number>(300);

  const histLen = state.history.length;
  const lastHistTime = histLen > 0 ? state.history[histLen - 1].simTimeSec : -1;

  const charts = useMemo(() => {
    const pts =
      rangeSec === 0
        ? state.history
        : state.history.filter((pt) => pt.simTimeSec >= lastHistTime - rangeSec);
    const series = pts.length > 1 ? pts : state.history;
    return {
      money: buildChartSeries(series, (p) => p.money),
      population: buildChartSeries(series, (p) => p.population),
      conveyor: buildChartSeries(series, (p) => p.itemsMovedPerMin),
      power: buildChartSeries(series, (p) => p.powerProducedMW),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [histLen, lastHistTime, rangeSec]);

  const simHalfSec = Math.floor(state.simTimeSec * 2);
  const producedKeyCount = Object.keys(state.producedLifetime).length;
  const producedEntries = useMemo(() => {
    return (Object.keys(state.producedLifetime) as ItemId[])
      .filter((k) => (state.producedLifetime[k] || 0) > 0)
      .sort((a, b) => (state.producedLifetime[b] || 0) - (state.producedLifetime[a] || 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simHalfSec, producedKeyCount]);

  return (
    <div className="h-full w-full overflow-y-auto bg-[#18110e] p-5 md:p-6">
      <div className="max-w-7xl mx-auto space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#6e574e] pb-4">
          <div>
            <div className="font-mono-num text-[11px] uppercase tracking-wider text-[#937a65]">
              {t('telKicker')}
            </div>
            <h1 className="font-stencil text-xl font-bold tracking-wider uppercase text-[#f2b632] mt-0.5">
              {t('telTitle')}
            </h1>
          </div>
          <div className="flex items-center border border-[#6e574e] rounded-sm overflow-hidden text-xs font-mono-num">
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
                    ? 'bg-[#3e2d26] text-[#f2b632] font-semibold'
                    : 'bg-[#251b17] text-[#c6b092] hover:text-[#f6e7cb]'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {/* KPI Bar */}
        <div className="bg-[#2f201a] border border-[#6e574e] rounded-sm grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[#6e574e] text-xs">
          <div className="p-3.5">
            <div className="text-[#c6b092]">{t('logisticsThroughput')}</div>
            <div className="font-mono-num text-base font-semibold text-[#9ac96b] mt-0.5">
              {state.logistics.itemsMovedPerMin}/min
            </div>
            <div className="text-[11px] font-mono-num text-[#937a65] mt-0.5">
              {state.logistics.activeBelts} {t('belts')} · {state.logistics.blockedBelts}{' '}
              {t('blocked')}
            </div>
          </div>
          <div className="p-3.5">
            <div className="text-[#c6b092]">{t('workforceUtil')}</div>
            <div className="font-mono-num text-base font-semibold text-[#f6e7cb] mt-0.5">
              {Math.floor(state.population.employed)} / {state.population.jobsAvailable} {t('jobs')}
            </div>
            <div className="text-[11px] font-mono-num text-[#937a65] mt-0.5">
              {Math.floor(state.population.unemployed)} {t('unemployed')}
            </div>
          </div>
          <div className="p-3.5">
            <div className="text-[#c6b092]">{t('citizenSatisfaction')}</div>
            <div className="font-mono-num text-base font-semibold text-[#9ac96b] mt-0.5">
              {Math.round(state.population.happiness)}%
            </div>
            <div className="text-[11px] font-mono-num text-[#937a65] mt-0.5">
              {t('foodSupply')} {Math.round(state.population.foodSatisfaction)}% · {t('water')}{' '}
              {Math.round(state.population.waterSatisfaction)}%
            </div>
          </div>
          <div className="p-3.5">
            <div className="text-[#c6b092]">{t('haltedFacilities')}</div>
            <div className="font-mono-num text-base font-semibold text-[#e4a124] mt-0.5">
              {state.logistics.unconnectedBuildings}
            </div>
            <div className="text-[11px] font-mono-num text-[#937a65] mt-0.5">
              {t('avgTransit')} {state.logistics.avgTransitSec}s
            </div>
          </div>
        </div>

        {/* Time Series Charts */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <TelemetryChart
            title={t('treasuryChart')}
            stroke="#f2b632"
            unit="$"
            poly={charts.money.poly}
            latest={charts.money.latest}
          />
          <TelemetryChart
            title={t('populationChart')}
            stroke="#9ac96b"
            unit="res"
            poly={charts.population.poly}
            latest={charts.population.latest}
          />
          <TelemetryChart
            title={t('conveyorChart')}
            stroke="#c6b092"
            unit="/min"
            poly={charts.conveyor.poly}
            latest={charts.conveyor.latest}
          />
          <TelemetryChart
            title={t('powerOutput')}
            stroke="#e4a124"
            unit="MW"
            poly={charts.power.poly}
            latest={charts.power.latest}
          />
        </div>

        {/* Lifetime Production Table */}
        <div className="bg-[#2f201a] border border-[#6e574e] rounded-sm p-4">
          <h2 className="font-tech text-sm font-semibold text-[#f6e7cb] mb-3 border-b border-[#6e574e] pb-2">
            {t('lifetimeVolume')}
          </h2>
          {producedEntries.length === 0 ? (
            <p className="text-xs text-[#937a65]">{t('noItemsProduced')}</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 text-xs">
              {producedEntries.map((id) => (
                <div
                  key={id}
                  className="flex items-center justify-between bg-[#251b17] border border-[#6e574e] rounded-sm px-2.5 py-1.5"
                >
                  <span className="truncate text-[#f6e7cb]">{getItemName(id, lang)}</span>
                  <span className="font-mono-num text-[#e4a124]">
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
