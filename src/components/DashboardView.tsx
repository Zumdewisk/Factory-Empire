import { adsReady, subscribeToAds, testAds } from '../rewardAd';
import React, { useMemo, useState, useSyncExternalStore } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Info,
  PackageX,
  Route,
  Zap,
} from 'lucide-react';
import { ITEM_LIST } from '../data/items';
import { TECH_MAP } from '../data/technologies';
import { getBuildingDiagnostic } from '../engine/diagnostics';
import { getBeltForwardTarget } from '../engine/logistics';
import { getLayoutCache, getLayoutRevision } from '../engine/stateCache';
import {
  getBuildingName,
  getChallengeMeta,
  getEraName,
  getItemName,
  getMissionTitle,
  getObjectiveDesc,
  getTechName,
} from '../i18n/gameContent';
import { useI18n } from '../i18n/translations';
import { BuildingInstance, GameState } from '../types/game';
import { WorkspaceView } from './CommandSidebar';

interface DashboardViewProps {
  onReward: (choice: 'cash' | 'research', finish: (result: 'earned' | 'skipped' | 'unavailable') => void) => void;
  state: GameState;
  onNavigate: (view: WorkspaceView) => void;
  onJumpToBuilding: (x: number, y: number, buildingId: string) => void;
}

type BottleneckCategory = 'inputs' | 'outputs' | 'belts' | 'utilities';
type BottleneckFilter = 'all' | BottleneckCategory;

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  onReward,
  onNavigate,
  onJumpToBuilding,
}) => {
  const { lang, t } = useI18n();
  const [bottleneckFilter, setBottleneckFilter] = useState<BottleneckFilter>('all');

  const ready = useSyncExternalStore(subscribeToAds, adsReady);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const sv = lang === 'sv';
  const rewards = { cash: sv ? '50 000 spelpengar' : '$50,000 in game', research: sv ? '80 forskningspoäng' : '80 research points' };
  function watch(choice: keyof typeof rewards) {
    setBusy(true);
    setNotice(sv ? 'Hämtar reklam…' : 'Loading ad…');
    onReward(choice, result => {
      setBusy(false);
      setNotice(result === 'earned' ? '+' + rewards[choice] : result === 'skipped'
        ? (sv ? 'Avbruten reklam. Ingen belöning.' : 'Ad skipped. No reward.')
        : (sv ? 'Ingen reklam tillgänglig. Försök senare.' : 'No ad available. Try again later.'));
    });
  }

  const layoutRev = getLayoutRevision(state);
  const simHalfSec = Math.floor(state.simTimeSec * 2);

  const {
    totalCount,
    operationalCount,
    idleCount,
    counts,
    displayedDiagnostics,
  } = useMemo(() => {
    const cache = getLayoutCache(state);
    let running = 0;
    let idle = 0;
    for (let i = 0; i < cache.all.length; i++) {
      const st = cache.all[i].status;
      if (st === 'running') running++;
      else if (st === 'idle') idle++;
    }

    const entries: Array<{ building: BuildingInstance; category: BottleneckCategory }> = [];
    const catCounts: Record<BottleneckFilter, number> = {
      all: 0,
      inputs: 0,
      outputs: 0,
      belts: 0,
      utilities: 0,
    };

    for (let i = 0; i < cache.completedNonInfra.length; i++) {
      const b = cache.completedNonInfra[i];
      if (b.status === 'running' || b.status === 'constructing') continue;
      if (b.status === 'idle' && b.defId !== 'water_wheel') continue;

      let category: BottleneckCategory | null = null;
      if (b.status === 'missing_input' || b.status === 'no_workers') category = 'inputs';
      else if (b.status === 'output_full') category = 'outputs';
      else if (
        b.status === 'no_power' ||
        b.status === 'no_water' ||
        b.status === 'no_deposit' ||
        b.status === 'idle'
      ) {
        category = 'utilities';
      } else if (b.status === 'blocked') {
        category = 'belts';
      }
      if (!category) continue;

      // Verify building actually produces a diagnostic (filters harmless idle states)
      const diag = getBuildingDiagnostic(state, b, lang);
      if (!diag) continue;
      entries.push({ building: b, category });
      catCounts[category]++;
      catCounts.all++;
    }

    for (let i = 0; i < cache.belts.length; i++) {
      const belt = cache.belts[i];
      if (belt.status !== 'blocked') continue;
      const fwd = getBeltForwardTarget(state, belt);
      if (fwd && fwd.status === 'blocked') continue; // Report jam-heads cleanly
      entries.push({ building: belt, category: 'belts' });
      catCounts.belts++;
      catCounts.all++;
    }

    const filtered =
      bottleneckFilter === 'all'
        ? entries
        : entries.filter((e) => e.category === bottleneckFilter);

    const sliced = filtered.slice(0, 20).map((entry) => {
      if (entry.building.status === 'blocked') {
        const diag = getBuildingDiagnostic(state, entry.building, lang);
        return {
          building: entry.building,
          category: entry.category,
          title: diag?.title || t('statusBlocked'),
          fixText: diag?.fixText || t('highlightBlockedBelts'),
          severity: 'error' as const,
        };
      }
      const diag = getBuildingDiagnostic(state, entry.building, lang)!;
      return {
        building: entry.building,
        category: entry.category,
        title: diag.title,
        fixText: diag.fixText,
        severity: diag.severity,
      };
    });

    return {
      totalCount: cache.all.length,
      operationalCount: running,
      idleCount: idle,
      counts: catCounts,
      displayedDiagnostics: sliced,
    };
  }, [layoutRev, simHalfSec, lang, bottleneckFilter]);

  const stockedItems = useMemo(
    () =>
      ITEM_LIST.filter(
        (it) => (state.globalStock[it.id] || 0) > 0 || (state.producedLifetime[it.id] || 0) > 0
      ).slice(0, 12),
    [simHalfSec, layoutRev]
  );

  const activeTech = state.activeTechId ? TECH_MAP[state.activeTechId] : null;
  const activeMission =
    state.mode === 'campaign' ? state.missions[state.activeMissionIndex] : null;

  const net = state.economy.netProfitPerMin;

  const airQualityPct = Math.max(0, Math.min(100, Math.round(100 - (state.pollutionAvg || 0) * 1.4)));
  const efficiencyMetrics = [
    { label: t('citizenHappiness'), val: state.population.happiness },
    { label: t('foodSupply'), val: state.population.foodSatisfaction },
    { label: t('waterSatisfaction'), val: state.population.waterSatisfaction },
    { label: t('publicHealth'), val: state.population.health },
    { label: t('airPollution'), val: airQualityPct, subtitle: `${Math.round(state.pollutionAvg || 0)}% smog` },
    { label: t('powerGridLoad'), val: state.utilities.powerEfficiency * 100 },
    { label: t('waterNetworkPressure'), val: state.utilities.waterEfficiency * 100 },
  ];

  const filterTabs: Array<{
    id: BottleneckFilter;
    label: string;
    count: number;
    accent: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'all',
      label: t('bottleneckAll'),
      count: counts.all,
      accent: 'text-[#f6e7cb]',
      icon: null,
    },
    {
      id: 'utilities',
      label: t('bottleneckUtilities'),
      count: counts.utilities,
      accent: 'text-[#d9624d]',
      icon: <Zap className="w-3 h-3" />,
    },
    {
      id: 'inputs',
      label: t('bottleneckInputs'),
      count: counts.inputs,
      accent: 'text-[#f2b632]',
      icon: <PackageX className="w-3 h-3" />,
    },
    {
      id: 'outputs',
      label: t('bottleneckOutputs'),
      count: counts.outputs,
      accent: 'text-[#e4864b]',
      icon: <AlertTriangle className="w-3 h-3" />,
    },
    {
      id: 'belts',
      label: t('bottleneckBelts'),
      count: counts.belts,
      accent: 'text-[#d9624d]',
      icon: <Route className="w-3 h-3" />,
    },
  ];

  return (
    <div className="h-full w-full overflow-y-auto bg-[#18110e] p-5 md:p-6">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Workspace Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#6e574e] pb-4">
          <div>
            <div className="font-mono-num text-[11px] uppercase tracking-wider text-[#937a65]">
              {t('dashKicker')} // {state.mode.toUpperCase()} · SEED {state.seed}
            </div>
            <h1 className="font-stencil text-xl font-bold tracking-wider uppercase text-[#f2b632] mt-0.5">
              {t('dashTitle')}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => onNavigate('city')}
              className="px-3 py-1.5 rounded-sm bg-[#eaa828] hover:bg-[#f2b632] border border-[#f6c744] text-[#24160b] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {t('openCityMap')}
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {ready && (
          <section className="flex flex-wrap items-center gap-3 bg-[#2f201a] border border-[#6e574e] p-3 text-xs rounded-sm">
            <strong>{testAds && (sv ? 'Testannons · ' : 'Test ad · ')}{sv ? 'Se klart en reklamfilm och få en belöning' : 'Watch a full ad for one reward'}</strong>
            {(['cash', 'research'] as const).map(choice => (
              <button type="button" key={choice} disabled={busy} onClick={() => watch(choice)}
                className="rounded-sm bg-[#eaa828] hover:bg-[#f2b632] text-[#24160b] font-bold py-2 px-3 disabled:opacity-50">
                {sv ? 'Se reklam' : 'Watch ad'} · +{rewards[choice]}
              </button>
            ))}
            <span role="status">{notice}</span>
          </section>
        )}
        {/* Core Financial & Operations KPI Bar */}
        <section className="bg-[#2f201a] border border-[#6e574e] rounded-sm grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 divide-y md:divide-y-0 md:divide-x divide-[#6e574e]">
          <div className="p-3.5">
            <div className="text-[11px] text-[#c6b092]">{t('treasury')}</div>
            <div className="font-mono-num text-base font-medium text-[#f6e7cb] mt-1">
              {state.sandboxOptions.unlimitedMoney
                ? t('unlimited')
                : `$${Math.floor(state.economy.money).toLocaleString()}`}
            </div>
            <div className="font-mono-num text-[11px] text-[#937a65] mt-0.5">
              +${Math.round(state.economy.incomePerMin)}/m
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] text-[#c6b092]">{t('netCashflow')}</div>
            <div
              className={`font-mono-num text-base font-medium mt-1 ${
                net >= 0 ? 'text-[#9ac96b]' : 'text-[#d9624d]'
              }`}
            >
              {net >= 0 ? '+' : ''}${Math.round(net)}/m
            </div>
            <div className="font-mono-num text-[11px] text-[#937a65] mt-0.5">
              -${Math.round(state.economy.expensesPerMin)}/m
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] text-[#c6b092]">{t('population')}</div>
            <div className="font-mono-num text-base font-medium text-[#f6e7cb] mt-1">
              {Math.floor(state.population.total)} / {state.population.housingCapacity}
            </div>
            <div className="font-mono-num text-[11px] text-[#937a65] mt-0.5">
              {Math.floor(state.population.employed)}/{state.population.jobsAvailable} {t('jobs')}
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] text-[#c6b092]">{t('powerOutput')}</div>
            <div
              className={`font-mono-num text-base font-medium mt-1 ${
                state.utilities.powerEfficiency < 0.99 ? 'text-[#e4a124]' : 'text-[#f6e7cb]'
              }`}
            >
              {Math.round(state.utilities.powerConsumedMW)} /{' '}
              {Math.round(state.utilities.powerProducedMW)} MW
            </div>
            <div className="font-mono-num text-[11px] text-[#937a65] mt-0.5">
              {Math.round(state.utilities.powerEfficiency * 100)}%
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] text-[#c6b092]">{t('waterSupply')}</div>
            <div
              className={`font-mono-num text-base font-medium mt-1 ${
                state.utilities.waterEfficiency < 0.99 ? 'text-[#e4a124]' : 'text-[#f6e7cb]'
              }`}
            >
              {Math.round(state.utilities.waterConsumedL)} /{' '}
              {Math.round(state.utilities.waterProducedL)} L
            </div>
            <div className="font-mono-num text-[11px] text-[#937a65] mt-0.5">
              {Math.round(state.utilities.waterEfficiency * 100)}%
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] text-[#c6b092]">{t('logisticsFacilities')}</div>
            <div className="font-mono-num text-base font-medium text-[#f6e7cb] mt-1">
              {operationalCount}/{totalCount} {t('active')}
            </div>
            <div className="font-mono-num text-[11px] text-[#937a65] mt-0.5">
              {state.logistics.itemsMovedPerMin}/m · {idleCount} {t('idle')}
            </div>
          </div>
        </section>

        {/* Main 2-Column Operations Matrix */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column (7 cols): Production Ledger & Active Facility Diagnostics */}
          <div className="lg:col-span-7 space-y-5">
            {/* Production & Reserve Ledger */}
            <div className="bg-[#2f201a] border border-[#6e574e] rounded-sm">
              <div className="px-4 py-3 border-b border-[#6e574e] flex items-center justify-between">
                <h2 className="font-tech text-sm font-semibold text-[#f6e7cb]">
                  {t('prodReservesTitle')}
                </h2>
                <button
                  onClick={() => onNavigate('economy')}
                  className="text-xs text-[#f2b632] hover:underline cursor-pointer"
                >
                  {t('openMarketLedger')}
                </button>
              </div>
              {stockedItems.length === 0 ? (
                <div className="p-4 text-xs text-[#937a65]">{t('noResourcesYet')}</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#251b17] border-b border-[#6e574e] text-[#c6b092]">
                      <tr>
                        <th className="py-2 px-3 font-medium">{t('commodity')}</th>
                        <th className="py-2 px-3 font-medium text-right">{t('inStock')}</th>
                        <th className="py-2 px-3 font-medium text-right">{t('lifetime')}</th>
                        <th className="py-2 px-3 font-medium text-right">{t('market')}</th>
                        <th className="py-2 px-3 font-medium text-right">{t('autoSell')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#6e574e]/60">
                      {stockedItems.map((it) => {
                        const m = state.market[it.id];
                        return (
                          <tr key={it.id} className="hover:bg-[#3e2d26]/60">
                            <td className="py-2 px-3 text-[#f6e7cb] flex items-center gap-2">
                              <span
                                className="w-2 h-2 shrink-0"
                                style={{ backgroundColor: it.color }}
                              />
                              {getItemName(it.id, lang)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num text-[#f6e7cb]">
                              {state.globalStock[it.id] || 0}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num text-[#c6b092]">
                              {state.producedLifetime[it.id] || 0}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num text-[#e4a124]">
                              ${m.currentPrice.toFixed(1)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num text-[#937a65]">
                              {m.autoSell ? 'ON' : 'OFF'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Facility Alerts & Production Bottlenecks */}
            <div className="bg-[#2f201a] border border-[#6e574e] rounded-sm">
              <div className="px-4 py-3 border-b border-[#6e574e] flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-tech text-sm font-semibold text-[#f6e7cb]">
                    {t('bottleneckSummaryTitle')} ({counts.all})
                  </h2>
                  <div className="text-[10px] text-[#937a65] mt-0.5">
                    {t('activeFacilityAlerts')}
                  </div>
                </div>
                <span className="font-mono-num text-[11px] text-[#937a65]">
                  {t('clickToLocate')}
                </span>
              </div>

              {counts.all > 0 && (
                <div className="px-3 py-2 border-b border-[#6e574e] bg-[#251b17] flex flex-wrap gap-1.5">
                  {filterTabs.map((tab) => {
                    const active = bottleneckFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setBottleneckFilter(tab.id)}
                        className={`px-2 py-1 rounded-sm border text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#3e2d26] border-[#f2b632] text-[#f6e7cb] font-semibold'
                            : 'bg-[#18110e] border-[#6e574e] text-[#c6b092] hover:border-[#937a65]'
                        }`}
                      >
                        {tab.icon && <span className={tab.accent}>{tab.icon}</span>}
                        <span>{tab.label}</span>
                        <span className={`font-mono-num ${tab.count > 0 ? tab.accent : 'text-[#937a65]'}`}>
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {displayedDiagnostics.length === 0 ? (
                <div className="p-4 text-xs text-[#9ac96b] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {t('allNominal')}
                </div>
              ) : (
                <div className="divide-y divide-[#6e574e]/60 max-h-72 overflow-y-auto">
                  {displayedDiagnostics.map((item) => {
                    const accentCol =
                      item.severity === 'error'
                        ? 'text-[#d9624d]'
                        : item.category === 'outputs'
                        ? 'text-[#e4864b]'
                        : 'text-[#f2b632]';
                    const IconComp =
                      item.category === 'belts'
                        ? Route
                        : item.category === 'utilities'
                        ? Zap
                        : item.category === 'inputs'
                        ? PackageX
                        : AlertTriangle;
                    return (
                      <button
                        key={item.building.id}
                        onClick={() =>
                          onJumpToBuilding(item.building.x, item.building.y, item.building.id)
                        }
                        className="w-full text-left px-4 py-2.5 hover:bg-[#3e2d26] flex items-start justify-between gap-3 transition-colors cursor-pointer"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <IconComp className={`w-4 h-4 shrink-0 mt-0.5 ${accentCol}`} />
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-[#f6e7cb]">
                              {getBuildingName(item.building.defId, lang)}{' '}
                              <span className={accentCol}>— {item.title}</span>
                            </div>
                            <div className="text-[11px] text-[#c6b092] mt-0.5">
                              {item.fixText}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono-num text-[11px] text-[#937a65] shrink-0">
                          ({item.building.x}, {item.building.y})
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Column (5 cols): City Efficiency, Research Status, Objectives & Activity */}
          <div className="lg:col-span-5 space-y-5">
            {/* City Efficiency & Utilities */}
            <div className="bg-[#2f201a] border border-[#6e574e] rounded-sm p-4 space-y-3">
              <h2 className="font-tech text-sm font-semibold text-[#f6e7cb] border-b border-[#6e574e] pb-2">
                {t('cityEfficiency')}
              </h2>
              <div className="space-y-2.5">
                {efficiencyMetrics.map((m) => {
                  const pct = Math.max(0, Math.min(100, Math.round(m.val)));
                  const barColor =
                    pct >= 75 ? '#9ac96b' : pct >= 45 ? '#f2b632' : '#d9624d';
                  return (
                    <div key={m.label} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-[#c6b092]">{m.label}</span>
                        <span className="font-mono-num text-[#f6e7cb]">{pct}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-[#18110e] overflow-hidden">
                        <div
                          className="h-full"
                          style={{ width: `${pct}%`, backgroundColor: barColor }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Active Research & Era Status */}
            <div className="bg-[#2f201a] border border-[#6e574e] rounded-sm p-4 space-y-2.5">
              <div className="flex items-center justify-between border-b border-[#6e574e] pb-2">
                <h2 className="font-tech text-sm font-semibold text-[#f6e7cb]">
                  {t('researchDirectorate')}
                </h2>
                <button
                  onClick={() => onNavigate('research')}
                  className="text-xs text-[#f2b632] hover:underline cursor-pointer"
                >
                  {t('techTree')}
                </button>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[#c6b092]">{t('industrialEra')}</span>
                <span className="font-mono-num text-[#f6e7cb]">
                  {t('eraPrefix')} {state.currentEra} · {getEraName(state.currentEra, lang)}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[#c6b092]">{t('researchOutput')}</span>
                <span className="font-mono-num text-[#9ac96b]">
                  {Math.floor(state.researchPoints)} RP (+{state.researchRatePerMin}/m)
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[#c6b092]">{t('activeProject')}</span>
                <span className="font-mono-num text-[#e4a124]">
                  {activeTech
                    ? `${getTechName(activeTech.id, lang)} (${Math.floor(state.researchPoints)}/${activeTech.costRP})`
                    : t('noneSelected')}
                </span>
              </div>
            </div>

            {/* Current Objectives */}
            {(activeMission || state.activeChallenge) && (
              <div className="bg-[#2f201a] border border-[#6e574e] rounded-sm p-4 space-y-2.5">
                <div className="flex items-center justify-between border-b border-[#6e574e] pb-2">
                  <h2 className="font-tech text-sm font-semibold text-[#f6e7cb]">
                    {activeMission
                      ? `${t('directive')} ${activeMission.number}: ${getMissionTitle(activeMission, lang)}`
                      : state.activeChallenge
                      ? getChallengeMeta(state.activeChallenge.def, lang).title
                      : null}
                  </h2>
                  <button
                    onClick={() => onNavigate('missions')}
                    className="text-xs text-[#f2b632] hover:underline cursor-pointer"
                  >
                    {t('allMissions')}
                  </button>
                </div>
                <div className="space-y-1.5">
                  {(activeMission
                    ? activeMission.objectives
                    : state.activeChallenge?.def.objectives || []
                  ).map((o) => (
                    <div key={o.id} className="flex items-center justify-between text-xs gap-2">
                      <span
                        className={
                          o.completed ? 'line-through text-[#937a65]' : 'text-[#f6e7cb]'
                        }
                      >
                        {getObjectiveDesc(o.id, o.description, lang)}
                      </span>
                      <span className="font-mono-num text-[#c6b092] shrink-0">
                        {Math.min(o.currentQty, o.targetQty)}/{o.targetQty}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Recent System Activity */}
            <div className="bg-[#2f201a] border border-[#6e574e] rounded-sm">
              <div className="px-4 py-2.5 border-b border-[#6e574e]">
                <h2 className="font-tech text-sm font-semibold text-[#f6e7cb]">
                  {t('recentOpsLog')}
                </h2>
              </div>
              <div className="divide-y divide-[#6e574e]/60 max-h-48 overflow-y-auto">
                {state.alerts.length === 0 ? (
                  <div className="p-3 text-xs text-[#937a65]">{t('noRecentEvents')}</div>
                ) : (
                  state.alerts.slice(0, 8).map((a) => (
                    <div
                      key={a.id}
                      className="px-4 py-2 text-xs flex items-center justify-between gap-2"
                    >
                      <span className="flex items-center gap-2 min-w-0 text-[#c6b092]">
                        <Info
                          className={`w-3.5 h-3.5 shrink-0 ${
                            a.type === 'error'
                              ? 'text-[#d9624d]'
                              : a.type === 'warning'
                              ? 'text-[#e4a124]'
                              : a.type === 'success'
                              ? 'text-[#9ac96b]'
                              : 'text-[#937a65]'
                          }`}
                        />
                        <span className="truncate text-[#f6e7cb]">{a.message}</span>
                      </span>
                      <span className="font-mono-num text-[10px] text-[#937a65] shrink-0">
                        {Math.floor(a.simTimeSec)}s
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
