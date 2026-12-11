import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowUpCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coins,
  Info,
  Move,
  Plus,
  RotateCw,
  TrainFront,
  Trash2,
  X,
} from 'lucide-react';
import { BUILDINGS } from '../data/buildings';
import { ITEM_LIST, ITEMS } from '../data/items';
import { getRecipesForBuilding, RECIPE_MAP } from '../data/recipes';
import { getBuildingDiagnostic } from '../engine/diagnostics';
import {
  getMachinePowerMultiplier,
  getMachineSpeedMultiplier,
  getUpgradeCost,
} from '../engine/placement';
import { getTilePollution } from '../engine/pollution';
import {
  getBiomeName,
  getBuildingName,
  getDepositName,
  getItemName,
  getLocalizedStatusLabel,
  getLocalizedUpgradeBenefit,
  getRecipeName,
} from '../i18n/gameContent';
import { TranslationKey, useI18n } from '../i18n/translations';
import {
  BuildingInstance,
  BuildingStatus,
  GameState,
  ItemId,
  SplitterMode,
  Tile,
  TrainRouteStop,
} from '../types/game';
import { ItemIcon } from './ItemIcon';

interface InspectorPanelProps {
  state: GameState;
  selectedBuilding: BuildingInstance | null;
  selectedTile: Tile | null;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onClose: () => void;
  onSelectRecipe: (buildingId: string, recipeId: string) => void;
  onUpgrade: (buildingId: string) => void;
  onDemolish: (buildingId: string) => void;
  onStartRelocate: (buildingId: string) => void;
  onRotate: (buildingId: string) => void;
  onUpdateSplitter: (
    buildingId: string,
    patch: Partial<NonNullable<BuildingInstance['splitterConfig']>>
  ) => void;
  onSetStorageLimit: (buildingId: string, limit: number) => void;
  onSellFromBuilding: (itemId: ItemId, qty: number) => void;
  onBuildTrain: (stationId: string) => void;
  onAddTrainStop: (
    trainId: string,
    stationId: string,
    action: 'load' | 'unload' | 'both',
    itemIds?: ItemId[],
    waitSec?: number
  ) => void;
  onUpdateTrainStop?: (
    trainId: string,
    stopIdx: number,
    patch: Partial<TrainRouteStop>
  ) => void;
  onRemoveTrainStop: (trainId: string, stopIdx: number) => void;
}

const STATUS_META: Record<BuildingStatus, { labelKey: TranslationKey; color: string }> = {
  constructing: { labelKey: 'statusConstructing', color: 'text-[#C49A57]' },
  running: { labelKey: 'statusRunning', color: 'text-[#78A987]' },
  idle: { labelKey: 'statusIdle', color: 'text-[#9BA6AF]' },
  missing_input: { labelKey: 'statusMissingInput', color: 'text-[#C49A57]' },
  output_full: { labelKey: 'statusOutputFull', color: 'text-[#C49A57]' },
  no_power: { labelKey: 'statusNoPower', color: 'text-[#C46F65]' },
  no_water: { labelKey: 'statusNoWater', color: 'text-[#C46F65]' },
  no_workers: { labelKey: 'statusNoWorkers', color: 'text-[#C49A57]' },
  no_deposit: { labelKey: 'statusNoDeposit', color: 'text-[#C46F65]' },
  blocked: { labelKey: 'statusBlocked', color: 'text-[#C49A57]' },
};

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  state,
  selectedBuilding,
  selectedTile,
  collapsed: controlledCollapsed,
  onToggleCollapse,
  onClose,
  onSelectRecipe,
  onUpgrade,
  onDemolish,
  onStartRelocate,
  onRotate,
  onUpdateSplitter,
  onSetStorageLimit,
  onSellFromBuilding,
  onBuildTrain,
  onAddTrainStop,
  onUpdateTrainStop,
  onRemoveTrainStop,
}) => {
  const { lang, t } = useI18n();
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const [confirmUpgradeKey, setConfirmUpgradeKey] = useState<string | null>(null);

  const collapsed = controlledCollapsed ?? localCollapsed;
  const toggleCollapsed = onToggleCollapse ?? (() => setLocalCollapsed((c) => !c));

  if (!selectedBuilding && !selectedTile) return null;

  if (collapsed) {
    const title = selectedBuilding
      ? BUILDINGS[selectedBuilding.defId]?.name || t('inspector')
      : t('terrainTitle');
    return (
      <div className="absolute right-2 bottom-2 sm:bottom-auto sm:right-3 sm:top-3 z-10">
        <button
          onClick={toggleCollapsed}
          title={t('expandInspector')}
          className="flex items-center gap-1.5 px-3 py-2 rounded-sm bg-[#1D252D] border border-[#35414B] text-xs font-medium text-[#E5E9EC] hover:border-[#86B88A] cursor-pointer shadow-lg"
        >
          <ChevronLeft className="w-3.5 h-3.5 text-[#9BA6AF]" />
          <Info className="w-3.5 h-3.5 text-[#86B88A]" />
          <span className="max-w-[140px] truncate">{title}</span>
        </button>
      </div>
    );
  }

  if (!selectedBuilding && selectedTile) {
    const tilePollution = getTilePollution(state, selectedTile.x, selectedTile.y);
    const pollutionBadge =
      tilePollution < 15
        ? t('pollutionClear')
        : tilePollution < 55
        ? t('pollutionModerate')
        : t('pollutionHeavy');

    return (
      <aside className="absolute inset-x-2 bottom-2 max-h-[45vh] sm:inset-x-auto sm:right-3 sm:top-3 sm:w-72 sm:max-h-none bg-[#1D252D] border border-[#35414B] rounded-sm p-4 z-20 space-y-3 shadow-2xl overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[#35414B] pb-2">
          <div>
            <h3 className="font-tech font-semibold text-sm text-[#E5E9EC] capitalize">
              {getBiomeName(selectedTile.biome, lang)} {t('terrainTitle')}
            </h3>
            <div className="text-[11px] font-mono-num text-[#687580]">
              ({selectedTile.x}, {selectedTile.y}) · Elev {selectedTile.elevation}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={toggleCollapsed}
              title={t('collapseInspector')}
              className="text-[#9BA6AF] hover:text-[#E5E9EC] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              title={t('close')}
              className="text-[#9BA6AF] hover:text-[#E5E9EC] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-[#9BA6AF]">{t('soilFertility')}</span>
            <span className="font-mono-num text-[#E5E9EC]">
              {Math.round(selectedTile.fertileQuality * 100)}%
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9BA6AF]">{t('resourceDeposit')}</span>
            <span className="font-mono-num text-[#C49A57] capitalize">
              {selectedTile.deposit
                ? `${getDepositName(selectedTile.deposit, lang)} (${selectedTile.depositAmount})`
                : t('none')}
            </span>
          </div>
          <div className="flex justify-between items-center pt-1 border-t border-[#35414B]/60">
            <span className="text-[#9BA6AF]">{t('airPollution')}</span>
            <span
              className={`font-mono-num text-[11px] ${
                tilePollution < 15
                  ? 'text-[#78A987]'
                  : tilePollution < 55
                  ? 'text-[#C49A57]'
                  : 'text-[#C46F65]'
              }`}
            >
              {tilePollution}% · {pollutionBadge}
            </span>
          </div>
        </div>
      </aside>
    );
  }

  const b = selectedBuilding!;
  const def = BUILDINGS[b.defId];
  if (!def) return null;

  const allRecipes = getRecipesForBuilding(b.defId);
  const recipes =
    b.defId === 'advanced_ore_extractor' && b.boundDeposit
      ? allRecipes.filter((r) => r.id === `extract_${b.boundDeposit}`)
      : allRecipes;
  const activeRecipe = b.recipeId ? RECIPE_MAP[b.recipeId] : null;
  const statusInfo = STATUS_META[b.status] || STATUS_META.idle;
  const diagnostic = getBuildingDiagnostic(state, b, lang);
  const upgradeCost = getUpgradeCost(def, b.level);
  const canUpgrade =
    b.level < 5 && (state.sandboxOptions.unlimitedMoney || state.economy.money >= upgradeCost);
  const scaledPowerMW = Math.round(def.powerDemandMW * getMachinePowerMultiplier(def, b.level));
  const machineSpeedMult = getMachineSpeedMultiplier(def, b.level);
  const effectiveSpeed = Math.max(0.05, machineSpeedMult * Math.max(0.1, b.efficiency));
  const totalTicks = b.activeTicks + b.idleTicks;
  const uptimePct = totalTicks > 0 ? Math.round((b.activeTicks / totalTicks) * 100) : 100;
  const stations = Object.values(state.buildings).filter((s) => s.defId === 'train_station');
  const trainsHere = Object.values(state.trains);

  const renderInventoryMap = (
    title: string,
    inv: Partial<Record<ItemId, number>>,
    allowSell = false
  ) => {
    const entries = (Object.keys(inv) as ItemId[]).filter((k) => (inv[k] || 0) > 0);
    return (
      <div className="space-y-1">
        <div className="text-[11px] font-medium text-[#9BA6AF]">{title}</div>
        {entries.length === 0 ? (
          <div className="text-[11px] text-[#687580]">{t('empty')}</div>
        ) : (
          <div className="space-y-1">
            {entries.map((itemId) => {
              const qty = inv[itemId] || 0;
              return (
                <div
                  key={itemId}
                  className="flex items-center justify-between gap-2 bg-[#171D24] border border-[#35414B] rounded-sm px-2 py-1 text-xs"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <ItemIcon itemId={itemId} size={15} className="shrink-0" />
                    <span className="truncate text-[#E5E9EC]">{getItemName(itemId, lang)}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono-num text-[#E5E9EC]">{qty}</span>
                    {allowSell && itemId !== 'bread' && (
                      <button
                        onClick={() => onSellFromBuilding(itemId, Math.min(qty, 10))}
                        className="px-1.5 py-0.5 rounded-sm bg-[#242E38] hover:bg-[#86B88A] text-[#C49A57] hover:text-[#101419] text-[10px] font-medium cursor-pointer"
                        title={t('sell10')}
                      >
                        <Coins className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="absolute inset-x-2 bottom-2 max-h-[60vh] sm:inset-x-auto sm:right-3 sm:top-3 sm:bottom-auto sm:w-80 sm:max-h-[calc(100%-13.25rem)] bg-[#1D252D] border border-[#35414B] rounded-sm flex flex-col overflow-hidden z-20 shadow-2xl">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#35414B] bg-[#171D24] flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-tech font-semibold text-sm text-[#E5E9EC]">
              {getBuildingName(def.id, lang)}
            </h3>
            <span className="text-[11px] font-mono-num text-[#C49A57]">LV.{b.level}</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs mt-1">
            {b.status === 'running' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-[#78A987]" />
            ) : (
              <AlertCircle className={`w-3.5 h-3.5 ${statusInfo.color}`} />
            )}
            <span className={statusInfo.color}>
              {getLocalizedStatusLabel(b.status, lang)}
              {b.status === 'missing_input' && b.missingItem
                ? `: ${getItemName(b.missingItem, lang)}`
                : ''}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={toggleCollapsed}
            title={t('collapseInspector')}
            className="text-[#9BA6AF] hover:text-[#E5E9EC] cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            onClick={onClose}
            title={t('close')}
            className="text-[#9BA6AF] hover:text-[#E5E9EC] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {diagnostic && (
          <div
            className={`rounded-sm border p-2.5 text-xs space-y-1 bg-[#171D24] ${
              diagnostic.severity === 'error' ? 'border-[#C46F65]' : 'border-[#C49A57]'
            }`}
          >
            <div
              className={`font-semibold ${
                diagnostic.severity === 'error' ? 'text-[#C46F65]' : 'text-[#C49A57]'
              }`}
            >
              {diagnostic.title}
            </div>
            <div className="text-[11px] text-[#E5E9EC] leading-relaxed">
              {diagnostic.fixText}
            </div>
          </div>
        )}

        {/* Core Metrics */}
        <div className="grid grid-cols-2 gap-2 text-xs bg-[#171D24] border border-[#35414B] rounded-sm p-2.5">
          <div>
            <div className="text-[#9BA6AF] text-[11px]">{t('efficiency')}</div>
            <div className="font-mono-num text-[#E5E9EC]">{Math.round(b.efficiency * 100)}%</div>
          </div>
          <div>
            <div className="text-[#9BA6AF] text-[11px]">{t('uptime')}</div>
            <div className="font-mono-num text-[#E5E9EC]">{uptimePct}%</div>
          </div>
          {def.workersRequired > 0 && (
            <div>
              <div className="text-[#9BA6AF] text-[11px]">{t('workers')}</div>
              <div
                className={`font-mono-num ${
                  b.assignedWorkers === 0
                    ? 'text-[#C46F65]'
                    : b.assignedWorkers < def.workersRequired
                    ? 'text-[#C49A57]'
                    : 'text-[#E5E9EC]'
                }`}
              >
                {b.assignedWorkers}/{def.workersRequired}
              </div>
            </div>
          )}
          {(def.housingCapacity ?? 0) > 0 && (
            <div>
              <div className="text-[#9BA6AF] text-[11px]">{t('residentsLabel')}</div>
              <div className="font-mono-num text-[#E5E9EC]">
                {b.assignedResidents ?? 0}/
                {b.effectiveHousingCapacity && b.effectiveHousingCapacity > 0
                  ? b.effectiveHousingCapacity
                  : def.housingCapacity ?? 0}
                {b.effectiveHousingCapacity !== undefined &&
                b.effectiveHousingCapacity > 0 &&
                b.effectiveHousingCapacity < (def.housingCapacity ?? 0) ? (
                  <span className="text-[#C49A57] text-[10px] ml-1">
                    (/{def.housingCapacity ?? 0})
                  </span>
                ) : null}
              </div>
            </div>
          )}
          <div>
            <div className="text-[#9BA6AF] text-[11px]">{t('upkeep')}</div>
            <div className="font-mono-num text-[#E5E9EC]">${def.upkeepPerMin}/m</div>
          </div>
          {def.powerDemandMW > 0 && (
            <div>
              <div className="text-[#9BA6AF] text-[11px]">{t('power')}</div>
              <div
                className={`font-mono-num ${
                  b.hasPower ? 'text-[#78A987]' : 'text-[#C46F65]'
                }`}
              >
                {b.hasPower ? `${scaledPowerMW}MW OK` : `${scaledPowerMW}MW · ${t('disconnected')}`}
              </div>
            </div>
          )}
          {def.isExpansionMachine && (
            <div>
              <div className="text-[#9BA6AF] text-[11px]">{t('speed')}</div>
              <div className="font-mono-num text-[#86B88A]">{machineSpeedMult.toFixed(2)}×</div>
            </div>
          )}
          {def.waterDemandL > 0 && (
            <div>
              <div className="text-[#9BA6AF] text-[11px]">{t('water')}</div>
              <div
                className={`font-mono-num ${
                  b.hasWater ? 'text-[#86B88A]' : 'text-[#C46F65]'
                }`}
              >
                {b.hasWater ? `${def.waterDemandL}L/s OK` : t('noWaterShort')}
              </div>
            </div>
          )}
          {def.pollutionOutput ? (
            <div>
              <div className="text-[#9BA6AF] text-[11px]">{t('pollutionOutputLabel')}</div>
              <div className="font-mono-num text-[#C49A57]">
                +{def.pollutionOutput} {t('overlayPollution')}
              </div>
            </div>
          ) : null}
        </div>

        {/* Locked Regional Deposit Badge for Advanced Ore Extractor */}
        {b.defId === 'advanced_ore_extractor' && b.boundDeposit && (
          <div className="bg-[#171D24] border border-[#C49A57]/60 rounded-sm px-2.5 py-2 flex items-center justify-between text-xs">
            <span className="text-[#9BA6AF]">{t('inspectorBoundMineral')}</span>
            <span className="font-semibold text-[#C49A57]">
              {getDepositName(b.boundDeposit, lang)}
            </span>
          </div>
        )}

        {/* Recipe Selector & Progress */}
        {recipes.length > 0 && (
          <div className="space-y-2 border-t border-[#35414B] pt-3">
            <label className="block text-xs font-medium text-[#9BA6AF]">
              {t('productionRecipe')}
            </label>
            <select
              value={b.recipeId || ''}
              onChange={(e) => onSelectRecipe(b.id, e.target.value)}
              className="w-full bg-[#101419] border border-[#35414B] rounded-sm px-2.5 py-1.5 text-xs text-[#E5E9EC] focus:outline-none focus:border-[#86B88A]"
            >
              {recipes.map((r) => {
                const unlocked =
                  state.sandboxOptions.unlockAllTech ||
                  !r.techRequired ||
                  state.unlockedTechs.includes(r.techRequired);
                return (
                  <option key={r.id} value={r.id} disabled={!unlocked}>
                    {getRecipeName(r.id, lang)} {unlocked ? `(${r.durationSec}s)` : `(${t('locked')})`}
                  </option>
                );
              })}
            </select>
            {activeRecipe && (
              <div className="space-y-2 text-[11px]">
                {/* Detailed Input Requirements & Deficit Indicator */}
                {activeRecipe.inputs.length === 0 ? (
                  <div className="text-[#9BA6AF]">
                    {t('inputsLabel')}: {t('naturalDeposit')}
                  </div>
                ) : (
                  <div className="space-y-1 bg-[#171D24] border border-[#35414B] rounded-sm p-2">
                    <div className="text-[10px] font-mono-num uppercase tracking-wider text-[#687580]">
                      {t('inspectorMissingBreakdown')}
                    </div>
                    {activeRecipe.inputs.map((inp) => {
                      const have = b.inputInventory[inp.itemId] || 0;
                      const missing = Math.max(0, inp.qty - have);
                      return (
                        <div key={inp.itemId} className="space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <ItemIcon itemId={inp.itemId} size={14} className="shrink-0" />
                              <span className="truncate text-[#E5E9EC]">
                                {getItemName(inp.itemId, lang)}
                              </span>
                            </div>
                            <span
                              className={`font-mono-num shrink-0 ${
                                missing > 0 ? 'text-[#C49A57]' : 'text-[#86B88A]'
                              }`}
                            >
                              {have}/{inp.qty}
                            </span>
                          </div>
                          <div className="w-full h-1 bg-[#101419] overflow-hidden">
                            <div
                              className={missing > 0 ? 'h-full bg-[#C49A57]' : 'h-full bg-[#86B88A]'}
                              style={{ width: `${Math.min(100, Math.round((have / inp.qty) * 100))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="text-[#C49A57]">
                  {t('outputsLabel')}:{' '}
                  {activeRecipe.outputs
                    .map((o) => `${o.qty}× ${getItemName(o.itemId, lang)}`)
                    .join(', ')}
                </div>

                {/* Live Cycle Progress & Effective Output/Min */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between font-mono-num text-[10px] text-[#9BA6AF]">
                    <span>
                      {t('inspectorProductionRate')}:{' '}
                      <span className="text-[#86B88A]">
                        {(
                          ((activeRecipe.outputs[0]?.qty || 1) * 60 * effectiveSpeed) /
                          Math.max(0.1, activeRecipe.durationSec)
                        ).toFixed(1)}
                        /m
                      </span>
                    </span>
                    <span>
                      {t('inspectorRemainingSec')}:{' '}
                      <span className="text-[#E5E9EC]">
                        {Math.max(
                          0,
                          ((1 - b.craftProgress) * activeRecipe.durationSec) / effectiveSpeed
                        ).toFixed(1)}
                        s
                      </span>
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-[#101419] overflow-hidden">
                    <div
                      className="h-full bg-[#86B88A]"
                      style={{ width: `${Math.min(100, Math.round(b.craftProgress * 100))}%` }}
                    />
                  </div>
                </div>

                <div className="text-[#687580] font-mono-num">
                  {t('lifetimeOutput')}: {b.producedTotal}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Splitter / Filter Configuration */}
        {(b.defId === 'splitter' || b.defId === 'filter_belt') && b.splitterConfig && (
          <div className="space-y-2.5 border-t border-[#35414B] pt-3">
            <div className="text-xs font-semibold text-[#C49A57]">{t('splitterLogic')}</div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'equal', label: t('equalSplit') },
                  { id: 'left_priority', label: t('leftPriority') },
                  { id: 'right_priority', label: t('rightPriority') },
                  { id: 'filter', label: t('itemFilter') },
                ] as { id: SplitterMode; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => onUpdateSplitter(b.id, { mode: m.id })}
                  className={`py-1.5 px-2 rounded-sm text-[11px] font-medium border cursor-pointer ${
                    b.splitterConfig?.mode === m.id
                      ? 'bg-[#86B88A] border-[#86B88A] text-[#101419]'
                      : 'bg-[#171D24] border-[#35414B] text-[#9BA6AF]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {(b.splitterConfig.mode === 'filter' || b.defId === 'filter_belt') && (
              <div className="space-y-2">
                <select
                  value={b.splitterConfig.filterItem || ''}
                  onChange={(e) =>
                    onUpdateSplitter(b.id, {
                      filterItem: (e.target.value || undefined) as ItemId | undefined,
                    })
                  }
                  className="w-full bg-[#101419] border border-[#35414B] rounded-sm px-2 py-1.5 text-xs text-[#E5E9EC]"
                >
                  <option value="">{t('selectItemRoute')}</option>
                  {ITEM_LIST.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name}
                    </option>
                  ))}
                </select>
                <div className="flex gap-1.5">
                  {(
                    [
                      { id: 'left', label: t('dirLeft') },
                      { id: 'straight', label: t('dirStraight') },
                      { id: 'right', label: t('dirRight') },
                    ] as const
                  ).map((dir) => (
                    <button
                      key={dir.id}
                      onClick={() => onUpdateSplitter(b.id, { filterDirection: dir.id })}
                      className={`flex-1 py-1 rounded-sm text-[11px] border cursor-pointer ${
                        b.splitterConfig?.filterDirection === dir.id
                          ? 'bg-[#242E38] border-[#86B88A] text-[#E5E9EC]'
                          : 'bg-[#171D24] border-[#35414B] text-[#9BA6AF]'
                      }`}
                    >
                      {dir.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Storage Limit Config */}
        {def.category === 'storage' && !state.sandboxOptions.unlimitedStorage && (
          <div className="space-y-1.5 border-t border-[#35414B] pt-3">
            <div className="flex justify-between text-xs">
              <span className="text-[#9BA6AF]">{t('storageLimit')}</span>
              <span className="font-mono-num text-[#E5E9EC]">
                {b.storageLimit} / {def.storageCapacity * (b.level >= 4 ? 1.6 : 1)}
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={Math.round(def.storageCapacity * (b.level >= 4 ? 1.6 : 1))}
              step={10}
              value={b.storageLimit}
              onChange={(e) => onSetStorageLimit(b.id, Number(e.target.value))}
              className="w-full accent-[#86B88A]"
            />
          </div>
        )}

        {/* Commercial Assortment */}
        {def.category === 'commercial' && def.commercialGoods && def.commercialGoods.length > 0 && (
          <div className="border-t border-[#35414B] pt-3 text-[11px] text-[#9BA6AF]">
            <span>{t('retailGoodsLabel')}: </span>
            <span className="text-[#E5E9EC]">
              {def.commercialGoods.map((g) => getItemName(g, lang)).join(', ')}
            </span>
          </div>
        )}

        {/* Inventories */}
        {(def.category === 'storage' ||
          def.category === 'commercial' ||
          b.defId === 'train_station') && (
          <div className="border-t border-[#35414B] pt-3">
            {renderInventoryMap(t('storedInventory'), b.storageInventory, true)}
          </div>
        )}

        {recipes.length > 0 && (
          <div className="space-y-3 border-t border-[#35414B] pt-3">
            {renderInventoryMap(t('inputBuffer'), b.inputInventory, false)}
            {renderInventoryMap(t('outputBuffer'), b.outputInventory, true)}
          </div>
        )}

        {/* Train Station Dispatch & Route Scheduler */}
        {b.defId === 'train_station' && (
          <div className="space-y-3 border-t border-[#35414B] pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#C49A57] flex items-center gap-1.5">
                <TrainFront className="w-3.5 h-3.5" />
                {t('freightTrains')}
              </span>
              <button
                onClick={() => onBuildTrain(b.id)}
                className="px-2.5 py-1 rounded-sm bg-[#86B88A] hover:bg-[#78A987] text-[#101419] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                {t('trainBtn')}
              </button>
            </div>
            {trainsHere.length === 0 ? (
              <p className="text-[11px] text-[#687580]">{t('trainHint')}</p>
            ) : (
              <div className="space-y-2">
                {trainsHere.map((tr) => (
                  <div
                    key={tr.id}
                    className="bg-[#171D24] border border-[#35414B] rounded-sm p-2 space-y-2 text-[11px]"
                  >
                    <div className="flex justify-between font-medium text-[#E5E9EC]">
                      <span>{tr.name}</span>
                      <span className="text-[#C49A57] capitalize">
                        {tr.state.replace('_', ' ')}
                      </span>
                    </div>

                    {/* Route Stops List */}
                    <div className="space-y-1.5">
                      {tr.route.map((st, idx) => {
                        const isCurrent = tr.currentStopIndex === idx;
                        return (
                          <div
                            key={idx}
                            className={`p-1.5 rounded-sm border ${
                              isCurrent
                                ? 'bg-[#242E38] border-[#86B88A]/60'
                                : 'bg-[#101419]/70 border-[#35414B]'
                            } space-y-1`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-semibold text-[#E5E9EC] truncate">
                                {idx + 1}. {st.stationName}
                              </span>
                              <button
                                onClick={() => onRemoveTrainStop(tr.id, idx)}
                                className="text-[#C46F65] hover:underline cursor-pointer text-[10px]"
                              >
                                {t('remove')}
                              </button>
                            </div>

                            {/* Action toggle + wait timer */}
                            <div className="flex items-center justify-between gap-1 text-[10px]">
                              <div className="flex gap-0.5">
                                {(
                                  [
                                    { id: 'load', label: t('stopActionLoad') },
                                    { id: 'unload', label: t('stopActionUnload') },
                                    { id: 'both', label: t('stopActionBoth') },
                                  ] as const
                                ).map((act) => (
                                  <button
                                    key={act.id}
                                    type="button"
                                    onClick={() =>
                                      onUpdateTrainStop?.(tr.id, idx, { action: act.id })
                                    }
                                    className={`px-1.5 py-0.5 rounded-xs border cursor-pointer ${
                                      st.action === act.id
                                        ? 'bg-[#86B88A] border-[#86B88A] text-[#101419] font-semibold'
                                        : 'bg-[#171D24] border-[#35414B] text-[#9BA6AF]'
                                    }`}
                                  >
                                    {act.label}
                                  </button>
                                ))}
                              </div>
                              <div className="flex items-center gap-1 font-mono-num text-[#9BA6AF]">
                                <span>{t('waitSecLabel')}:</span>
                                <select
                                  value={st.waitSec || 2}
                                  onChange={(e) =>
                                    onUpdateTrainStop?.(tr.id, idx, {
                                      waitSec: Number(e.target.value),
                                    })
                                  }
                                  className="bg-[#101419] border border-[#35414B] rounded-xs px-1 text-[10px] text-[#E5E9EC]"
                                >
                                  <option value={2}>2s</option>
                                  <option value={5}>5s</option>
                                  <option value={10}>10s</option>
                                  <option value={15}>15s</option>
                                </select>
                              </div>
                            </div>

                            {/* Cargo item filters */}
                            <div className="pt-0.5 space-y-1">
                              <div className="text-[10px] text-[#687580] flex items-center justify-between">
                                <span>{t('stopCargoFilter')}</span>
                                {st.itemIds.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateTrainStop?.(tr.id, idx, { itemIds: [] })
                                    }
                                    className="text-[#C49A57] hover:underline cursor-pointer"
                                  >
                                    {t('clear')}
                                  </button>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {st.itemIds.length === 0 ? (
                                  <span className="text-[10px] text-[#86B88A] font-medium">
                                    ✓ {t('stopAllCargo')}
                                  </span>
                                ) : (
                                  st.itemIds.map((itId) => (
                                    <span
                                      key={itId}
                                      className="inline-flex items-center gap-1 bg-[#171D24] border border-[#35414B] rounded-xs px-1.5 py-0.5 text-[10px] text-[#E5E9EC]"
                                    >
                                      <span>{getItemName(itId, lang)}</span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onUpdateTrainStop?.(tr.id, idx, {
                                            itemIds: st.itemIds.filter((x) => x !== itId),
                                          })
                                        }
                                        className="text-[#C46F65] hover:text-[#E5E9EC] cursor-pointer"
                                      >
                                        ×
                                      </button>
                                    </span>
                                  ))
                                )}
                              </div>
                              {/* Add filter item dropdown */}
                              <select
                                value=""
                                onChange={(e) => {
                                  const val = e.target.value as ItemId;
                                  if (val && !st.itemIds.includes(val)) {
                                    onUpdateTrainStop?.(tr.id, idx, {
                                      itemIds: [...st.itemIds, val],
                                    });
                                  }
                                }}
                                className="w-full bg-[#101419] border border-[#35414B] rounded-xs px-1.5 py-0.5 text-[10px] text-[#9BA6AF]"
                              >
                                <option value="">+ {t('itemFilter')}</option>
                                {ITEM_LIST.map((it) => (
                                  <option key={it.id} value={it.id}>
                                    {getItemName(it.id, lang)}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Add Stop controls */}
                    {stations.length > 0 && (
                      <div className="flex gap-1 pt-1 border-t border-[#35414B]/60">
                        <select
                          id={`stop_${tr.id}`}
                          className="flex-1 bg-[#101419] border border-[#35414B] rounded-sm px-1.5 py-1 text-[11px] text-[#E5E9EC]"
                        >
                          {stations.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.stationConfig?.name || `Station (${s.x},${s.y})`}
                            </option>
                          ))}
                        </select>
                        <button
                          onClick={() => {
                            const sel = document.getElementById(
                              `stop_${tr.id}`
                            ) as HTMLSelectElement | null;
                            if (sel) onAddTrainStop(tr.id, sel.value, 'load');
                          }}
                          className="px-2 py-1 rounded-sm bg-[#242E38] hover:bg-[#35414B] text-[#E5E9EC] text-[10px] font-semibold cursor-pointer"
                        >
                          + {t('stopActionLoad')}
                        </button>
                        <button
                          onClick={() => {
                            const sel = document.getElementById(
                              `stop_${tr.id}`
                            ) as HTMLSelectElement | null;
                            if (sel) onAddTrainStop(tr.id, sel.value, 'unload');
                          }}
                          className="px-2 py-1 rounded-sm bg-[#242E38] hover:bg-[#35414B] text-[#E5E9EC] text-[10px] font-semibold cursor-pointer"
                        >
                          + {t('stopActionUnload')}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Upgrades */}
        {!def.isRoad && !def.isPowerLine && !def.isWaterPipe && !def.isBelt && (
          <div className="space-y-2 border-t border-[#35414B] pt-3">
            <div className="text-xs font-medium text-[#9BA6AF]">{t('facilityUpgrade')}</div>
            <div className="text-[11px] text-[#E5E9EC]">
              {getLocalizedUpgradeBenefit(b.level, lang, Boolean(def.isExpansionMachine))}
            </div>
            {b.level < 5 && (() => {
              const upgradeKey = `${b.id}_${b.level}`;
              const needsConfirm = upgradeCost >= 25000 && confirmUpgradeKey === upgradeKey;
              return (
                <div className="space-y-1.5">
                  <button
                    onClick={() => {
                      if (upgradeCost >= 25000 && confirmUpgradeKey !== upgradeKey) {
                        setConfirmUpgradeKey(upgradeKey);
                        return;
                      }
                      setConfirmUpgradeKey(null);
                      onUpgrade(b.id);
                    }}
                    disabled={!canUpgrade}
                    className={`w-full py-2 px-3 rounded-sm text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                      !canUpgrade
                        ? 'bg-[#242E38] text-[#687580] cursor-not-allowed'
                        : needsConfirm
                        ? 'bg-[#C49A57] hover:bg-[#B88B44] text-[#101419] cursor-pointer'
                        : 'bg-[#86B88A] hover:bg-[#78A987] text-[#101419] cursor-pointer'
                    }`}
                  >
                    <ArrowUpCircle className="w-3.5 h-3.5" />
                    {needsConfirm
                      ? `${t('inspectorUpgradeConfirm')} ($${upgradeCost.toLocaleString()})`
                      : `${t('upgradeToLevel')} ${b.level + 1} ($${upgradeCost.toLocaleString()})`}
                  </button>
                  {needsConfirm && (
                    <button
                      type="button"
                      onClick={() => setConfirmUpgradeKey(null)}
                      className="w-full py-1 rounded-sm bg-[#171D24] border border-[#35414B] text-[11px] text-[#9BA6AF] hover:text-[#E5E9EC] cursor-pointer"
                    >
                      {t('cancel')}
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="p-2.5 border-t border-[#35414B] bg-[#171D24] flex items-center gap-1.5">
        <button
          onClick={() => onRotate(b.id)}
          className="flex-1 py-1.5 px-2 rounded-sm bg-[#242E38] hover:bg-[#35414B] border border-[#35414B] text-xs font-medium text-[#E5E9EC] flex items-center justify-center gap-1 cursor-pointer"
        >
          <RotateCw className="w-3.5 h-3.5" />
          {t('rotate')}
        </button>
        <button
          onClick={() => onStartRelocate(b.id)}
          className="flex-1 py-1.5 px-2 rounded-sm bg-[#242E38] hover:bg-[#35414B] border border-[#35414B] text-xs font-medium text-[#E5E9EC] flex items-center justify-center gap-1 cursor-pointer"
        >
          <Move className="w-3.5 h-3.5" />
          {t('move')}
        </button>
        <button
          onClick={() => onDemolish(b.id)}
          className="py-1.5 px-3 rounded-sm bg-[#1D252D] hover:bg-[#C46F65] hover:text-[#101419] border border-[#C46F65]/70 text-[#C46F65] text-xs font-medium flex items-center justify-center gap-1 cursor-pointer"
          title={t('clickDemolish')}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </aside>
  );
};
