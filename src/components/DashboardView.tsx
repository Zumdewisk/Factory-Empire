import React from 'react';
import { AlertTriangle, ArrowUpRight, CheckCircle2, Info } from 'lucide-react';
import { ITEM_LIST } from '../data/items';
import { TECH_MAP } from '../data/technologies';
import { getBuildingDiagnostic } from '../engine/diagnostics';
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
import { GameState } from '../types/game';
import { WorkspaceView } from './CommandSidebar';

interface DashboardViewProps {
  state: GameState;
  onNavigate: (view: WorkspaceView) => void;
  onJumpToBuilding: (x: number, y: number, buildingId: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  onNavigate,
  onJumpToBuilding,
}) => {
  const { lang, t } = useI18n();
  const buildings = Object.values(state.buildings);
  const operationalCount = buildings.filter((b) => b.status === 'running').length;
  const idleCount = buildings.filter((b) => b.status === 'idle').length;

  const diagnosticList = buildings
    .map((b) => ({
      building: b,
      diag: getBuildingDiagnostic(state, b, lang),
    }))
    .filter((item) => item.diag !== null);

  const activeTech = state.activeTechId ? TECH_MAP[state.activeTechId] : null;
  const activeMission =
    state.mode === 'campaign' ? state.missions[state.activeMissionIndex] : null;

  const stockedItems = ITEM_LIST.filter(
    (it) => (state.globalStock[it.id] || 0) > 0 || (state.producedLifetime[it.id] || 0) > 0
  ).slice(0, 12);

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

  return (
    <div className="h-full w-full overflow-y-auto bg-[#101419] p-5 md:p-6">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Workspace Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#35414B] pb-4">
          <div>
            <div className="font-mono-num text-[11px] uppercase tracking-wider text-[#687580]">
              {t('dashKicker')} // {state.mode.toUpperCase()} · SEED {state.seed}
            </div>
            <h1 className="font-tech text-xl font-semibold text-[#E5E9EC] mt-0.5">
              {t('dashTitle')}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => onNavigate('city')}
              className="px-3 py-1.5 rounded-sm bg-[#86B88A] hover:bg-[#78A987] text-[#101419] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {t('openCityMap')}
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Core Financial & Operations KPI Bar */}
        <section className="bg-[#1D252D] border border-[#35414B] rounded-sm grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 divide-y md:divide-y-0 md:divide-x divide-[#35414B]">
          <div className="p-3.5">
            <div className="text-[11px] text-[#9BA6AF]">{t('treasury')}</div>
            <div className="font-mono-num text-base font-medium text-[#E5E9EC] mt-1">
              {state.sandboxOptions.unlimitedMoney
                ? t('unlimited')
                : `$${Math.floor(state.economy.money).toLocaleString()}`}
            </div>
            <div className="font-mono-num text-[11px] text-[#687580] mt-0.5">
              +${Math.round(state.economy.incomePerMin)}/m
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] text-[#9BA6AF]">{t('netCashflow')}</div>
            <div
              className={`font-mono-num text-base font-medium mt-1 ${
                net >= 0 ? 'text-[#78A987]' : 'text-[#C46F65]'
              }`}
            >
              {net >= 0 ? '+' : ''}${Math.round(net)}/m
            </div>
            <div className="font-mono-num text-[11px] text-[#687580] mt-0.5">
              -${Math.round(state.economy.expensesPerMin)}/m
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] text-[#9BA6AF]">{t('population')}</div>
            <div className="font-mono-num text-base font-medium text-[#E5E9EC] mt-1">
              {Math.floor(state.population.total)} / {state.population.housingCapacity}
            </div>
            <div className="font-mono-num text-[11px] text-[#687580] mt-0.5">
              {Math.floor(state.population.employed)}/{state.population.jobsAvailable} {t('jobs')}
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] text-[#9BA6AF]">{t('powerOutput')}</div>
            <div
              className={`font-mono-num text-base font-medium mt-1 ${
                state.utilities.powerEfficiency < 0.99 ? 'text-[#C49A57]' : 'text-[#E5E9EC]'
              }`}
            >
              {Math.round(state.utilities.powerConsumedMW)} /{' '}
              {Math.round(state.utilities.powerProducedMW)} MW
            </div>
            <div className="font-mono-num text-[11px] text-[#687580] mt-0.5">
              {Math.round(state.utilities.powerEfficiency * 100)}%
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] text-[#9BA6AF]">{t('waterSupply')}</div>
            <div
              className={`font-mono-num text-base font-medium mt-1 ${
                state.utilities.waterEfficiency < 0.99 ? 'text-[#C49A57]' : 'text-[#E5E9EC]'
              }`}
            >
              {Math.round(state.utilities.waterConsumedL)} /{' '}
              {Math.round(state.utilities.waterProducedL)} L
            </div>
            <div className="font-mono-num text-[11px] text-[#687580] mt-0.5">
              {Math.round(state.utilities.waterEfficiency * 100)}%
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] text-[#9BA6AF]">{t('logisticsFacilities')}</div>
            <div className="font-mono-num text-base font-medium text-[#E5E9EC] mt-1">
              {operationalCount}/{buildings.length} {t('active')}
            </div>
            <div className="font-mono-num text-[11px] text-[#687580] mt-0.5">
              {state.logistics.itemsMovedPerMin}/m · {idleCount} {t('idle')}
            </div>
          </div>
        </section>

        {/* Main 2-Column Operations Matrix */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column (7 cols): Production Ledger & Active Facility Diagnostics */}
          <div className="lg:col-span-7 space-y-5">
            {/* Production & Reserve Ledger */}
            <div className="bg-[#1D252D] border border-[#35414B] rounded-sm">
              <div className="px-4 py-3 border-b border-[#35414B] flex items-center justify-between">
                <h2 className="font-tech text-sm font-semibold text-[#E5E9EC]">
                  {t('prodReservesTitle')}
                </h2>
                <button
                  onClick={() => onNavigate('economy')}
                  className="text-xs text-[#86B88A] hover:underline cursor-pointer"
                >
                  {t('openMarketLedger')}
                </button>
              </div>
              {stockedItems.length === 0 ? (
                <div className="p-4 text-xs text-[#687580]">{t('noResourcesYet')}</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#171D24] border-b border-[#35414B] text-[#9BA6AF]">
                      <tr>
                        <th className="py-2 px-3 font-medium">{t('commodity')}</th>
                        <th className="py-2 px-3 font-medium text-right">{t('inStock')}</th>
                        <th className="py-2 px-3 font-medium text-right">{t('lifetime')}</th>
                        <th className="py-2 px-3 font-medium text-right">{t('market')}</th>
                        <th className="py-2 px-3 font-medium text-right">{t('autoSell')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#35414B]">
                      {stockedItems.map((it) => {
                        const m = state.market[it.id];
                        return (
                          <tr key={it.id} className="hover:bg-[#242E38]/60">
                            <td className="py-2 px-3 text-[#E5E9EC] flex items-center gap-2">
                              <span
                                className="w-2 h-2 shrink-0"
                                style={{ backgroundColor: it.color }}
                              />
                              {getItemName(it.id, lang)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num text-[#E5E9EC]">
                              {state.globalStock[it.id] || 0}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num text-[#9BA6AF]">
                              {state.producedLifetime[it.id] || 0}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num text-[#C49A57]">
                              ${m.currentPrice.toFixed(1)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num text-[#687580]">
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

            {/* Facility Alerts & Halted Structures */}
            <div className="bg-[#1D252D] border border-[#35414B] rounded-sm">
              <div className="px-4 py-3 border-b border-[#35414B] flex items-center justify-between">
                <h2 className="font-tech text-sm font-semibold text-[#E5E9EC]">
                  {t('activeFacilityAlerts')} ({diagnosticList.length})
                </h2>
                <span className="font-mono-num text-[11px] text-[#687580]">
                  {t('clickToLocate')}
                </span>
              </div>
              {diagnosticList.length === 0 ? (
                <div className="p-4 text-xs text-[#78A987] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {t('allNominal')}
                </div>
              ) : (
                <div className="divide-y divide-[#35414B] max-h-72 overflow-y-auto">
                  {diagnosticList.slice(0, 15).map(({ building, diag }) => (
                    <button
                      key={building.id}
                      onClick={() => onJumpToBuilding(building.x, building.y, building.id)}
                      className="w-full text-left px-4 py-2.5 hover:bg-[#242E38] flex items-start justify-between gap-3 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <AlertTriangle
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            diag!.severity === 'error' ? 'text-[#C46F65]' : 'text-[#C49A57]'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[#E5E9EC]">
                            {getBuildingName(building.defId, lang)}{' '}
                            <span className="text-[#9BA6AF]">— {diag!.title}</span>
                          </div>
                          <div className="text-[11px] text-[#9BA6AF] mt-0.5">
                            {diag!.fixText}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-num text-[11px] text-[#687580] shrink-0">
                        ({building.x}, {building.y})
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column (5 cols): City Efficiency, Research Status, Objectives & Activity */}
          <div className="lg:col-span-5 space-y-5">
            {/* City Efficiency & Utilities */}
            <div className="bg-[#1D252D] border border-[#35414B] rounded-sm p-4 space-y-3">
              <h2 className="font-tech text-sm font-semibold text-[#E5E9EC] border-b border-[#35414B] pb-2">
                {t('cityEfficiency')}
              </h2>
              <div className="space-y-2.5">
                {efficiencyMetrics.map((m) => {
                  const pct = Math.max(0, Math.min(100, Math.round(m.val)));
                  const barColor =
                    pct >= 75 ? '#86B88A' : pct >= 45 ? '#C49A57' : '#C46F65';
                  return (
                    <div key={m.label} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-[#9BA6AF]">{m.label}</span>
                        <span className="font-mono-num text-[#E5E9EC]">{pct}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-[#101419] overflow-hidden">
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
            <div className="bg-[#1D252D] border border-[#35414B] rounded-sm p-4 space-y-2.5">
              <div className="flex items-center justify-between border-b border-[#35414B] pb-2">
                <h2 className="font-tech text-sm font-semibold text-[#E5E9EC]">
                  {t('researchDirectorate')}
                </h2>
                <button
                  onClick={() => onNavigate('research')}
                  className="text-xs text-[#86B88A] hover:underline cursor-pointer"
                >
                  {t('techTree')}
                </button>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[#9BA6AF]">{t('industrialEra')}</span>
                <span className="font-mono-num text-[#E5E9EC]">
                  {t('eraPrefix')} {state.currentEra} · {getEraName(state.currentEra, lang)}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[#9BA6AF]">{t('researchOutput')}</span>
                <span className="font-mono-num text-[#86B88A]">
                  {Math.floor(state.researchPoints)} RP (+{state.researchRatePerMin}/m)
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[#9BA6AF]">{t('activeProject')}</span>
                <span className="font-mono-num text-[#C49A57]">
                  {activeTech
                    ? `${getTechName(activeTech.id, lang)} (${Math.floor(state.researchPoints)}/${activeTech.costRP})`
                    : t('noneSelected')}
                </span>
              </div>
            </div>

            {/* Current Objectives */}
            {(activeMission || state.activeChallenge) && (
              <div className="bg-[#1D252D] border border-[#35414B] rounded-sm p-4 space-y-2.5">
                <div className="flex items-center justify-between border-b border-[#35414B] pb-2">
                  <h2 className="font-tech text-sm font-semibold text-[#E5E9EC]">
                    {activeMission
                      ? `${t('directive')} ${activeMission.number}: ${getMissionTitle(activeMission, lang)}`
                      : state.activeChallenge
                      ? getChallengeMeta(state.activeChallenge.def, lang).title
                      : null}
                  </h2>
                  <button
                    onClick={() => onNavigate('missions')}
                    className="text-xs text-[#86B88A] hover:underline cursor-pointer"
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
                          o.completed ? 'line-through text-[#687580]' : 'text-[#E5E9EC]'
                        }
                      >
                        {getObjectiveDesc(o.id, o.description, lang)}
                      </span>
                      <span className="font-mono-num text-[#9BA6AF] shrink-0">
                        {Math.min(o.currentQty, o.targetQty)}/{o.targetQty}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Recent System Activity */}
            <div className="bg-[#1D252D] border border-[#35414B] rounded-sm">
              <div className="px-4 py-2.5 border-b border-[#35414B]">
                <h2 className="font-tech text-sm font-semibold text-[#E5E9EC]">
                  {t('recentOpsLog')}
                </h2>
              </div>
              <div className="divide-y divide-[#35414B] max-h-48 overflow-y-auto">
                {state.alerts.length === 0 ? (
                  <div className="p-3 text-xs text-[#687580]">{t('noRecentEvents')}</div>
                ) : (
                  state.alerts.slice(0, 8).map((a) => (
                    <div
                      key={a.id}
                      className="px-4 py-2 text-xs flex items-center justify-between gap-2"
                    >
                      <span className="flex items-center gap-2 min-w-0 text-[#9BA6AF]">
                        <Info
                          className={`w-3.5 h-3.5 shrink-0 ${
                            a.type === 'error'
                              ? 'text-[#C46F65]'
                              : a.type === 'warning'
                              ? 'text-[#C49A57]'
                              : a.type === 'success'
                              ? 'text-[#78A987]'
                              : 'text-[#687580]'
                          }`}
                        />
                        <span className="truncate text-[#E5E9EC]">{a.message}</span>
                      </span>
                      <span className="font-mono-num text-[10px] text-[#687580] shrink-0">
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
