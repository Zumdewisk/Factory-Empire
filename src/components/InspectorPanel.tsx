import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowUpCircle,
  CheckCircle2,
  ChevronDown,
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
import { ITEM_LIST, ITEMS, STORE_RETAILER_ALLOWLIST } from '../data/items';
import { getRecipesForBuilding, RECIPE_MAP } from '../data/recipes';
import { getBuildingDiagnostic } from '../engine/diagnostics';
import { getSplitterConnectedDirections } from '../engine/logistics';
import { COURIER_JOB_ID } from '../engine/workforce';
import {
  getMachinePowerMultiplier,
  getMachineSpeedMultiplier,
  getUpgradeCost,
} from '../engine/placement';
import { getTilePollution } from '../engine/pollution';
import {
  findConnectedSalesTunnel,
  findConnectedStationForTunnel,
  getStationTrain,
  getTrainCargoTotal,
} from '../engine/railway';
import {
  getBiomeName,
  getBuildingName,
  getDepositName,
  getItemName,
  getLocalizedStatusLabel,
  getLocalizedUpgradeBenefit,
  getRecipeName,
  getStoreRetailerNames,
} from '../i18n/gameContent';
import { TranslationKey, useI18n } from '../i18n/translations';
import {
  BuildingInstance,
  BuildingStatus,
  GameState,
  ItemId,
  SplitterDirection,
  SplitterMode,
  Tile,
  TrainEntity,
} from '../types/game';
import { ItemIcon } from './ItemIcon';

interface InspectorPanelProps {
  state: GameState;
  selectedBuilding: BuildingInstance | null;
  selectedTrain?: TrainEntity | null;
  selectedTile: Tile | null;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onClose: () => void;
  onSelectBuilding?: (buildingId: string) => void;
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
  onSetStorageFilter: (buildingId: string, filter: ItemId[]) => void;
  onSellFromBuilding: (buildingId: string, itemId: ItemId, qty: number) => void;
  onBuildTrain: (stationId: string) => void;
  onRemoveTrain?: (trainId: string) => void;
  onUpdateStationConfig: (
    stationId: string,
    patch: Partial<NonNullable<BuildingInstance['stationConfig']>>
  ) => void;
}

const STATUS_META: Record<BuildingStatus, { labelKey: TranslationKey; color: string }> = {
  constructing: { labelKey: 'statusConstructing', color: 'text-[#C49A57]' },
  running: { labelKey: 'statusRunning', color: 'text-[#78A987]' },
  idle: { labelKey: 'statusIdle', color: 'text-[#9BA6AF]' },
  missing_input: { labelKey: 'statusMissingInput', color: 'text-[#E5B756]' },
  output_full: { labelKey: 'statusOutputFull', color: 'text-[#E07D54]' },
  no_power: { labelKey: 'statusNoPower', color: 'text-[#E05B5B]' },
  no_water: { labelKey: 'statusNoWater', color: 'text-[#E05B5B]' },
  no_workers: { labelKey: 'statusNoWorkers', color: 'text-[#E5B756]' },
  no_deposit: { labelKey: 'statusNoDeposit', color: 'text-[#E05B5B]' },
  blocked: { labelKey: 'statusBlocked', color: 'text-[#E05B5B]' },
};

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  state,
  selectedBuilding,
  selectedTrain,
  selectedTile,
  collapsed: controlledCollapsed,
  onToggleCollapse,
  onClose,
  onSelectBuilding,
  onSelectRecipe,
  onUpgrade,
  onDemolish,
  onStartRelocate,
  onRotate,
  onUpdateSplitter,
  onSetStorageLimit,
  onSetStorageFilter,
  onSellFromBuilding,
  onBuildTrain,
  onRemoveTrain,
  onUpdateStationConfig,
}) => {
  const { lang, t } = useI18n();
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const [confirmUpgradeKey, setConfirmUpgradeKey] = useState<string | null>(null);
  const [workingExpanded, setWorkingExpanded] = useState(false);

  const collapsed = controlledCollapsed ?? localCollapsed;
  const toggleCollapsed = onToggleCollapse ?? (() => setLocalCollapsed((c) => !c));

  if (!selectedBuilding && !selectedTrain && !selectedTile) return null;

  if (collapsed) {
    const title = selectedBuilding
      ? BUILDINGS[selectedBuilding.defId]?.name || t('inspector')
      : selectedTrain
      ? selectedTrain.name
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

  if (!selectedBuilding && selectedTrain) {
    const homeStation = selectedTrain.homeStationId
      ? state.buildings[selectedTrain.homeStationId] || null
      : null;
    const cargoTotal = getTrainCargoTotal(selectedTrain);
    const cargoEntries = (Object.keys(selectedTrain.cargo) as ItemId[]).filter(
      (k) => (selectedTrain.cargo[k] || 0) > 0
    );

    let trainStatusText = t('trainStatusAtStation');
    let trainStatusTone = 'text-[#86B88A]';
    if (selectedTrain.cyclePhase === 'no_track' || selectedTrain.state === 'no_track') {
      trainStatusText = t('trainStatusNoTrack');
      trainStatusTone = 'text-[#C46F65]';
    } else if (selectedTrain.state === 'waiting_signal') {
      trainStatusText = t('trainStatusWaitingTunnel');
      trainStatusTone = 'text-[#C49A57]';
    } else if (
      selectedTrain.cyclePhase === 'to_tunnel' ||
      selectedTrain.cyclePhase === 'entering_tunnel'
    ) {
      trainStatusText = t('trainStatusToTunnel');
      trainStatusTone = 'text-[#C49A57]';
    } else if (selectedTrain.cyclePhase === 'at_depot') {
      trainStatusText = t('trainStatusSelling');
      trainStatusTone = 'text-[#86B88A]';
    } else if (
      selectedTrain.cyclePhase === 'leaving_tunnel' ||
      selectedTrain.cyclePhase === 'to_station'
    ) {
      trainStatusText = t('trainStatusReturning');
      trainStatusTone = 'text-[#E5E9EC]';
    }

    return (
      <aside className="absolute inset-x-2 bottom-2 max-h-[60vh] sm:inset-x-auto sm:right-3 sm:top-3 sm:bottom-auto sm:w-80 sm:max-h-[calc(100%-13.25rem)] bg-[#1D252D] border border-[#35414B] rounded-sm flex flex-col overflow-hidden z-20 shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#35414B] bg-[#171D24] flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <TrainFront className="w-4 h-4 text-[#C49A57]" />
              <h3 className="font-tech font-semibold text-sm text-[#E5E9EC]">
                {selectedTrain.name}
              </h3>
            </div>
            <div className="text-[11px] text-[#9BA6AF] mt-0.5">
              {t('trainInspectorTitle')} · {selectedTrain.wagons}{' '}
              {lang === 'sv' ? 'vagnar' : 'wagons'}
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
        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
          <div className="bg-[#171D24] border border-[#35414B] rounded-sm p-2.5 space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#9BA6AF]">{t('trainStatusLabel')}</span>
              <span className={`font-medium ${trainStatusTone}`}>
                {trainStatusText}
                {(selectedTrain.cyclePhase === 'at_station' ||
                  selectedTrain.cyclePhase === 'at_depot') &&
                  selectedTrain.waitTimer > 0 && (
                    <span className="font-mono-num ml-1 text-[#E5E9EC]">
                      ({Math.ceil(selectedTrain.waitTimer)}s)
                    </span>
                  )}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#9BA6AF]">{t('wagonCargoLabel')}</span>
              <span className="font-mono-num text-[#E5E9EC]">
                {cargoTotal}/{selectedTrain.cargoCapacity}
              </span>
            </div>
            {homeStation && (
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#35414B]/60">
                <span className="text-[#9BA6AF]">{t('homeStationLabel')}</span>
                {onSelectBuilding ? (
                  <button
                    onClick={() => onSelectBuilding(homeStation.id)}
                    className="text-[#C49A57] hover:text-[#E5B756] underline cursor-pointer font-medium"
                  >
                    {homeStation.stationConfig?.name || t('inspectStationBtn')}
                  </button>
                ) : (
                  <span className="text-[#E5E9EC]">
                    {homeStation.stationConfig?.name || 'Station'}
                  </span>
                )}
              </div>
            )}
          </div>

          {cargoEntries.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] font-medium text-[#9BA6AF]">{t('storedInventory')}</div>
              <div className="space-y-1">
                {cargoEntries.map((itemId) => (
                  <div
                    key={itemId}
                    className="flex items-center justify-between gap-2 bg-[#171D24] border border-[#35414B] rounded-sm px-2 py-1 text-xs"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <ItemIcon itemId={itemId} size={15} className="shrink-0" />
                      <span className="truncate text-[#E5E9EC]">{getItemName(itemId, lang)}</span>
                    </div>
                    <span className="font-mono-num text-[#E5E9EC]">
                      {selectedTrain.cargo[itemId] || 0}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {onRemoveTrain && (
            <button
              onClick={() => onRemoveTrain(selectedTrain.id)}
              className="w-full py-2 px-3 rounded-sm bg-[#C46F65]/15 hover:bg-[#C46F65] text-[#C46F65] hover:text-[#101419] border border-[#C46F65]/60 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t('removeTrainBtn')}
            </button>
          )}
        </div>
      </aside>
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
  const isHousehold = def.category === 'residential' || (def.housingCapacity ?? 0) > 0;
  const residentWorkplaces = Object.entries(b.residentWorkAssignments ?? {})
    .map(([workplaceId, residentCount]) => ({
      workplaceId,
      workplace: state.buildings[workplaceId],
      workplaceName:
        workplaceId === COURIER_JOB_ID
          ? t('courierJobName')
          : state.buildings[workplaceId]
            ? getBuildingName(state.buildings[workplaceId].defId, lang)
            : '',
      residentCount,
    }))
    .filter(
      (assignment) =>
        assignment.residentCount > 0 &&
        (assignment.workplaceId === COURIER_JOB_ID || Boolean(assignment.workplace))
    );
  const workingResidentCount = residentWorkplaces.reduce(
    (total, assignment) => total + assignment.residentCount,
    0
  );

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
  const stationTrain = b.defId === 'train_station' ? getStationTrain(state, b.id) : null;
  const connectedTunnel =
    b.defId === 'train_station'
      ? findConnectedSalesTunnel(state, b, stationTrain?.targetTunnelId)
      : null;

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
              const allowedRetailers = STORE_RETAILER_ALLOWLIST[itemId];
              const isAllowedHere = !allowedRetailers || allowedRetailers.includes(b.defId);
              const retailerNames = allowedRetailers ? getStoreRetailerNames(itemId, lang) : null;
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
                    {allowSell && isAllowedHere && (
                      <>
                        <button
                          onClick={() => onSellFromBuilding(b.id, itemId, Math.min(qty, 10))}
                          className="px-1.5 py-0.5 rounded-sm bg-[#242E38] hover:bg-[#86B88A] text-[#C49A57] hover:text-[#101419] text-[10px] font-medium cursor-pointer"
                          title={t('sell10')}
                        >
                          <Coins className="w-3 h-3" />
                        </button>
                        {def.category === 'commercial' && qty > 10 && (
                          <button
                            onClick={() => onSellFromBuilding(b.id, itemId, qty)}
                            className="px-1.5 py-0.5 rounded-sm bg-[#242E38] hover:bg-[#86B88A] text-[#86B88A] hover:text-[#101419] text-[10px] font-medium cursor-pointer"
                            title={t('sellAll')}
                          >
                            {t('sellAll')}
                          </button>
                        )}
                      </>
                    )}
                    {allowSell && !isAllowedHere && (
                      <button
                        onClick={() => onSellFromBuilding(b.id, itemId, Math.min(qty, 10))}
                        className="px-1.5 py-0.5 rounded-sm bg-[#1A2026] text-[#687580] hover:text-[#C49A57] text-[10px] font-medium cursor-pointer"
                        title={
                          retailerNames
                            ? t('storeOnlyLabel').replace('{store}', retailerNames)
                            : t('sell10')
                        }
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
            className={`rounded-sm border p-2.5 text-xs space-y-1.5 ${
              diagnostic.severity === 'error'
                ? 'border-[#E05B5B]/75 bg-[#E05B5B]/10'
                : b.status === 'output_full'
                ? 'border-[#E07D54]/75 bg-[#E07D54]/10'
                : 'border-[#E5B756]/75 bg-[#E5B756]/10'
            }`}
          >
            <div
              className={`font-semibold flex items-center gap-1.5 ${
                diagnostic.severity === 'error'
                  ? 'text-[#E05B5B]'
                  : b.status === 'output_full'
                  ? 'text-[#E07D54]'
                  : 'text-[#E5B756]'
              }`}
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{diagnostic.title}</span>
            </div>
            {b.status === 'missing_input' && b.missingItem && ITEMS[b.missingItem] && (
              <div className="flex items-center gap-1.5 text-[11px] text-[#E5E9EC] bg-[#101419]/60 border border-[#35414B] rounded-sm px-2 py-1">
                <ItemIcon itemId={b.missingItem} size={14} className="shrink-0" />
                <span>{getItemName(b.missingItem, lang)}</span>
              </div>
            )}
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
          {def.isBelt && (
            <>
              <div>
                <div className="text-[#9BA6AF] text-[11px]">{t('beltSpeedLabel')}</div>
                <div className="font-mono-num text-[#86B88A]">
                  {(def.beltSpeed || 2.3).toFixed(1)}/s
                </div>
              </div>
              <div>
                <div className="text-[#9BA6AF] text-[11px]">{t('beltLoadLabel')}</div>
                <div className="font-mono-num text-[#E5E9EC]">
                  {b.beltItems.length}/3
                </div>
              </div>
            </>
          )}
        </div>

        {isHousehold && (
          <section className="border-t border-[#35414B] pt-3">
            <button
              type="button"
              onClick={() => setWorkingExpanded((expanded) => !expanded)}
              aria-expanded={workingExpanded}
              className="w-full flex items-center justify-between gap-2 text-xs font-medium text-[#E5E9EC] hover:text-[#86B88A] cursor-pointer"
            >
              <span>{t('workingResidents')}</span>
              <span className="flex items-center gap-1.5">
                <span className="font-mono-num text-[#9BA6AF]">
                  {workingResidentCount}/{b.assignedResidents ?? 0}
                </span>
                {workingExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </span>
            </button>
            {workingExpanded && (
              <div className="mt-2 space-y-1.5">
                <p className="text-[10px] text-[#687580] leading-snug">
                  {t('householdWorkNote')}
                </p>
                {residentWorkplaces.length === 0 ? (
                  <div className="text-[11px] text-[#687580] bg-[#171D24] border border-[#35414B] rounded-sm px-2.5 py-2">
                    {t('noWorkingResidents')}
                  </div>
                ) : (
                  residentWorkplaces.map(({ workplaceId, workplaceName, residentCount }) => {
                    return (
                      <div
                        key={workplaceId}
                        className="flex items-center justify-between gap-2 bg-[#171D24] border border-[#35414B] rounded-sm px-2.5 py-2 text-xs"
                      >
                        <span className="truncate text-[#E5E9EC]">{workplaceName}</span>
                        <span className="font-mono-num shrink-0 text-[#86B88A]">
                          {residentCount}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </section>
        )}

        {/* Live Items on Conveyor Belt */}
        {def.isBelt && (() => {
          const sortedBeltItems = [...b.beltItems].sort((a, c) => c.progress - a.progress);
          return (
            <div className="space-y-2 border-t border-[#35414B] pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#9BA6AF]">{t('beltItemsTitle')}</span>
                <span className="font-mono-num text-[#E5E9EC]">
                  {sortedBeltItems.length}/3
                </span>
              </div>
              {sortedBeltItems.length === 0 ? (
                <div className="text-[11px] text-[#687580] bg-[#171D24] border border-[#35414B] rounded-sm px-2.5 py-2">
                  {t('beltEmpty')}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {sortedBeltItems.map((it) => {
                    const pct = Math.min(100, Math.max(0, Math.round(it.progress * 100)));
                    const atEnd = it.progress >= 0.96;
                    return (
                      <div
                        key={it.id}
                        className="bg-[#171D24] border border-[#35414B] rounded-sm px-2.5 py-1.5 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <ItemIcon itemId={it.itemId} size={15} className="shrink-0" />
                            <span className="truncate text-[#E5E9EC] font-medium">
                              {getItemName(it.itemId, lang)}
                            </span>
                          </div>
                          <span
                            className={`font-mono-num text-[11px] shrink-0 ${
                              atEnd ? 'text-[#C49A57]' : 'text-[#86B88A]'
                            }`}
                          >
                            {pct}%
                          </span>
                        </div>
                        <div className="w-full h-1 bg-[#101419] overflow-hidden rounded-xs">
                          <div
                            className={atEnd ? 'h-full bg-[#C49A57]' : 'h-full bg-[#86B88A]'}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* Power Generation & Required Fuel */}
        {def.powerOutputMW && def.powerOutputMW > 0 ? (() => {
          const fuelItem = def.powerFuelItem;
          const fuelStock = fuelItem
            ? (b.inputInventory[fuelItem] || 0) + (b.storageInventory[fuelItem] || 0)
            : 0;
          const levelMult = b.level > 1 ? 1 + (b.level - 1) * 0.15 : 1;
          const maxMW = Math.round(def.powerOutputMW * levelMult * 10) / 10;
          const actualMW = fuelItem && fuelStock <= 0 ? Math.round(maxMW * 0.25 * 10) / 10 : maxMW;
          return (
            <div className="space-y-2 border-t border-[#35414B] pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#9BA6AF]">{t('powerFuelSection')}</span>
                <span
                  className={`font-mono-num font-semibold ${
                    fuelItem && fuelStock <= 0 ? 'text-[#C49A57]' : 'text-[#86B88A]'
                  }`}
                >
                  +{actualMW} MW
                  {fuelItem && fuelStock <= 0 ? ` / ${maxMW} MW` : ''}
                </span>
              </div>

              {fuelItem && (
                <div className="bg-[#171D24] border border-[#35414B] rounded-sm p-2.5 space-y-1.5">
                  <div className="text-[10px] font-mono-num uppercase tracking-wider text-[#687580]">
                    {t('powerFuelRequired')}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <ItemIcon itemId={fuelItem} size={16} className="shrink-0" />
                      <span className="truncate text-[#E5E9EC] font-medium">
                        {getItemName(fuelItem, lang)}
                      </span>
                    </div>
                    <span
                      className={`font-mono-num shrink-0 ${
                        fuelStock <= 0 ? 'text-[#C49A57]' : 'text-[#86B88A]'
                      }`}
                    >
                      {fuelStock}/30
                    </span>
                  </div>
                  {fuelStock <= 0 && (
                    <div className="text-[11px] text-[#C49A57] leading-snug">
                      {t('powerPilotNote')}
                    </div>
                  )}
                  {def.waterDemandL > 0 && (
                    <div className="text-[10px] text-[#9BA6AF]">
                      {t('powerWaterAlsoReq')} ({def.waterDemandL} L/s)
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })() : null}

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
                  { id: 'batch', label: t('batchSplit') },
                  { id: 'left_priority', label: t('leftPriority') },
                  { id: 'right_priority', label: t('rightPriority') },
                  { id: 'filter', label: t('itemFilter'), fullWidth: true },
                ] as { id: SplitterMode; label: string; fullWidth?: boolean }[]
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() =>
                    onUpdateSplitter(
                      b.id,
                      m.id === 'batch'
                        ? {
                            mode: 'batch',
                            batchCounts: b.splitterConfig?.batchCounts || {
                              left: 10,
                              straight: 10,
                              right: 10,
                            },
                            batchDirection: b.splitterConfig?.batchDirection || 'left',
                            batchSent: 0,
                          }
                        : { mode: m.id }
                    )
                  }
                  className={`${
                    m.fullWidth ? 'col-span-2' : ''
                  } py-1.5 px-2 rounded-sm text-[11px] font-medium border cursor-pointer whitespace-nowrap truncate ${
                    b.splitterConfig?.mode === m.id
                      ? 'bg-[#86B88A] border-[#86B88A] text-[#101419]'
                      : 'bg-[#171D24] border-[#35414B] text-[#9BA6AF] hover:text-[#E5E9EC]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {b.splitterConfig.mode === 'batch' && (() => {
              const connected = getSplitterConnectedDirections(state, b);
              const counts = b.splitterConfig.batchCounts || {
                left: 10,
                straight: 10,
                right: 10,
              };
              const dirOrder: SplitterDirection[] = ['left', 'straight', 'right'];
              const dirLabels: Record<SplitterDirection, string> = {
                left: t('dirLeft'),
                straight: t('dirStraight'),
                right: t('dirRight'),
              };
              const eligibleDirs = dirOrder.filter(
                (d) => connected[d] && Math.max(0, Math.floor(counts[d] || 0)) > 0
              );
              const activeDir: SplitterDirection | null =
                eligibleDirs.length > 0
                  ? b.splitterConfig.batchDirection &&
                    eligibleDirs.includes(b.splitterConfig.batchDirection)
                    ? b.splitterConfig.batchDirection
                    : eligibleDirs[0]
                  : null;
              const activeQuota = activeDir ? Math.max(1, Math.floor(counts[activeDir] || 0)) : 0;
              const rawSent =
                activeDir && b.splitterConfig.batchDirection === activeDir
                  ? Math.max(0, Math.floor(b.splitterConfig.batchSent || 0))
                  : 0;
              const activeSent = Math.min(rawSent, activeQuota);
              const progressPct =
                activeQuota > 0 ? Math.min(100, Math.round((activeSent / activeQuota) * 100)) : 0;

              const setDirCount = (dir: SplitterDirection, nextRaw: number) => {
                const clamped = Math.max(0, Math.min(999, Math.floor(Number.isFinite(nextRaw) ? nextRaw : 0)));
                const nextCounts = { ...counts, [dir]: clamped };
                onUpdateSplitter(b.id, {
                  batchCounts: nextCounts,
                  ...(dir === activeDir && clamped > 0 && activeSent >= clamped ? { batchSent: 0 } : {}),
                });
              };

              return (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#E5E9EC]">
                      {t('batchScheduleTitle')}
                    </span>
                    <button
                      onClick={() =>
                        onUpdateSplitter(b.id, {
                          batchDirection: eligibleDirs[0] || 'left',
                          batchSent: 0,
                        })
                      }
                      className="px-2 py-0.5 text-[10px] font-medium rounded-sm bg-[#171D24] border border-[#35414B] text-[#9BA6AF] hover:text-[#E5E9EC] hover:border-[#86B88A] cursor-pointer whitespace-nowrap"
                    >
                      {t('batchResetCounter')}
                    </button>
                  </div>

                  {activeDir && (
                    <div className="space-y-1 bg-[#101419] border border-[#35414B] rounded-sm px-2.5 py-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#86B88A] font-medium">
                          {t('batchActiveNow')}: {dirLabels[activeDir]}
                        </span>
                        <span className="font-mono-num tabular-nums text-[#E5E9EC] font-semibold">
                          {activeSent} / {activeQuota}
                        </span>
                      </div>
                      <div className="h-1 w-full bg-[#1C242C] rounded-xs overflow-hidden">
                        <div
                          className="h-full bg-[#86B88A] transition-[width] duration-150"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    {dirOrder.map((dir) => {
                      const isConnected = connected[dir];
                      const val = Math.max(0, Math.floor(counts[dir] || 0));
                      const isActive = activeDir === dir;
                      const statusText = !isConnected
                        ? t('batchDisconnected')
                        : val <= 0
                        ? t('batchSkipped')
                        : isActive
                        ? `${t('batchActiveNow')} · ${activeSent}/${val}`
                        : t('batchQueued');

                      return (
                        <div
                          key={dir}
                          className={`rounded-sm border px-2 py-1.5 space-y-1 ${
                            isActive
                              ? 'bg-[#141E22] border-[#86B88A]/60'
                              : 'bg-[#101419] border-[#2A343D]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-[11px]">
                                <span
                                  className={`font-medium ${
                                    isConnected ? 'text-[#E5E9EC]' : 'text-[#687580]'
                                  }`}
                                >
                                  {dirLabels[dir]}
                                </span>
                                <span className="text-[#4B5864]" aria-hidden="true">
                                  ·
                                </span>
                                <span
                                  className={`text-[10px] font-mono-num tabular-nums truncate ${
                                    isActive
                                      ? 'text-[#86B88A]'
                                      : isConnected && val > 0
                                      ? 'text-[#9BA6AF]'
                                      : 'text-[#687580]'
                                  }`}
                                >
                                  {statusText}
                                </span>
                              </div>
                            </div>
                            <input
                              type="number"
                              min={0}
                              max={999}
                              step={1}
                              value={val}
                              onChange={(e) => setDirCount(dir, Number(e.target.value))}
                              aria-label={dirLabels[dir]}
                              className="w-14 bg-[#171D24] border border-[#35414B] focus:border-[#86B88A] focus:outline-none rounded-sm px-1.5 py-0.5 text-right text-xs font-mono-num tabular-nums text-[#E5E9EC]"
                            />
                          </div>
                          <div className="flex items-center justify-end gap-1">
                            {[0, 5, 10, 20].map((preset) => (
                              <button
                                key={preset}
                                onClick={() => setDirCount(dir, preset)}
                                className={`px-1.5 py-0.5 text-[10px] font-mono-num tabular-nums rounded-xs border cursor-pointer ${
                                  val === preset
                                    ? 'bg-[#242E38] border-[#86B88A] text-[#E5E9EC]'
                                    : 'bg-[#171D24] border-[#2A343D] text-[#9BA6AF] hover:text-[#E5E9EC]'
                                }`}
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <p className="text-[10px] leading-snug text-[#687580]">{t('batchHint')}</p>
                </div>
              );
            })()}

            {b.splitterConfig.mode === 'filter' && (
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
                      className={`flex-1 py-1 rounded-sm text-[11px] border cursor-pointer whitespace-nowrap ${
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

        {/* Storage Limit & Item Filter Config */}
        {def.category === 'storage' && (
          <div className="space-y-3 border-t border-[#35414B] pt-3">
            {!state.sandboxOptions.unlimitedStorage && (
              <div className="space-y-1.5">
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

            {(() => {
              const storageFilter = b.storageFilter || [];
              const availableItems = ITEM_LIST.filter((it) => !storageFilter.includes(it.id));
              return (
                <div className="bg-[#171D24] border border-[#35414B] rounded-sm p-2 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[#9BA6AF] font-medium">{t('storageFilterLabel')}</span>
                    {storageFilter.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => onSetStorageFilter(b.id, [])}
                        className="text-[#C49A57] hover:underline cursor-pointer"
                      >
                        {t('clear')}
                      </button>
                    ) : (
                      <span className="text-[#687580]">{t('storageFilterHint')}</span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {storageFilter.length === 0 ? (
                      <span className="text-[10px] text-[#86B88A]">{t('allCargoAccepted')}</span>
                    ) : (
                      storageFilter.map((itId) => (
                        <span
                          key={itId}
                          className="inline-flex items-center gap-1 bg-[#101419] border border-[#35414B] rounded-xs px-1.5 py-0.5 text-[10px] text-[#E5E9EC]"
                        >
                          <ItemIcon itemId={itId} size={12} />
                          <span>{getItemName(itId, lang)}</span>
                          <button
                            type="button"
                            onClick={() =>
                              onSetStorageFilter(
                                b.id,
                                storageFilter.filter((x) => x !== itId)
                              )
                            }
                            aria-label={`${t('clear')} ${getItemName(itId, lang)}`}
                            className="text-[#C46F65] hover:text-[#E5E9EC] cursor-pointer"
                          >
                            ×
                          </button>
                        </span>
                      ))
                    )}
                  </div>

                  {availableItems.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        const val = e.target.value as ItemId;
                        if (val && !storageFilter.includes(val)) {
                          onSetStorageFilter(b.id, [...storageFilter, val]);
                        }
                      }}
                      className="w-full bg-[#101419] border border-[#35414B] rounded-xs px-1.5 py-1 text-[10px] text-[#E5E9EC]"
                    >
                      <option value="">{t('addFilterItemPlaceholder')}</option>
                      {availableItems.map((it) => (
                        <option key={it.id} value={it.id}>
                          {getItemName(it.id, lang)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              );
            })()}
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

        {/* Inventories (with Storage Fill Bar for Train Station) */}
        {(def.category === 'storage' ||
          def.category === 'commercial' ||
          b.defId === 'train_station') && (() => {
          const storedTotal = Object.values(b.storageInventory || {}).reduce((acc, v) => acc + (v || 0), 0);
          const storageCap = b.storageLimit || def.storageCapacity || 240;
          const pct = storageCap > 0 ? Math.min(100, Math.round((storedTotal / storageCap) * 100)) : 0;
          return (
            <div className="border-t border-[#35414B] pt-3 space-y-2">
              {b.defId === 'train_station' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#9BA6AF] font-medium">{t('stationStorageLabel')}</span>
                    <span className="font-mono-num text-[#E5E9EC]">
                      {storedTotal}/{storageCap}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-[#101419] border border-[#35414B] rounded-xs overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        pct >= 98
                          ? 'bg-[#C46F65]'
                          : pct >= 75
                          ? 'bg-[#C49A57]'
                          : 'bg-[#86B88A]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              )}
              {renderInventoryMap(t('storedInventory'), b.storageInventory, true)}
            </div>
          );
        })()}

        {recipes.length > 0 && (
          <div className="space-y-3 border-t border-[#35414B] pt-3">
            {renderInventoryMap(t('inputBuffer'), b.inputInventory, false)}
            {renderInventoryMap(t('outputBuffer'), b.outputInventory, true)}
          </div>
        )}

        {/* Train Station Automatic Tunnel Export Controls */}
        {b.defId === 'train_station' && (() => {
          const cfg = b.stationConfig || {
            name: 'Station',
            loadItems: [],
            unloadItems: [],
            stationWaitSec: 15,
            tunnelWaitSec: 15,
            tunnelMultiplier: 1.5,
            waitForCargo: false,
            itemFilter: [],
            lastSaleRevenue: 0,
            totalSoldRevenue: 0,
            totalSoldUnits: 0,
          };
          const stationWait = Math.max(10, Math.min(20, cfg.stationWaitSec ?? 15));
          const tunnelWait = Math.max(10, Math.min(20, cfg.tunnelWaitSec ?? 15));
          const multiplier = Math.max(1.25, Math.min(2.0, cfg.tunnelMultiplier ?? 1.5));
          const bonusPct = Math.round((multiplier - 1) * 100);
          const itemFilter = cfg.itemFilter || [];

          let statusText = t('trainStatusIdle');
          let statusTone = 'text-[#9BA6AF]';
          if (stationTrain) {
            if (stationTrain.cyclePhase === 'no_track' || stationTrain.state === 'no_track') {
              statusText = t('trainStatusNoTrack');
              statusTone = 'text-[#C46F65]';
            } else if (stationTrain.state === 'waiting_signal') {
              statusText = t('trainStatusWaitingTunnel');
              statusTone = 'text-[#C49A57]';
            } else if (!connectedTunnel && stationTrain.cyclePhase === 'at_station' && stationTrain.waitTimer <= 0) {
              statusText = t('trainStatusNoTunnel');
              statusTone = 'text-[#C49A57]';
            } else if (stationTrain.cyclePhase === 'at_station') {
              statusText = t('trainStatusAtStation');
              statusTone = 'text-[#86B88A]';
            } else if (
              stationTrain.cyclePhase === 'to_tunnel' ||
              stationTrain.cyclePhase === 'entering_tunnel'
            ) {
              statusText = t('trainStatusToTunnel');
              statusTone = 'text-[#C49A57]';
            } else if (stationTrain.cyclePhase === 'at_depot') {
              statusText = t('trainStatusSelling');
              statusTone = 'text-[#86B88A]';
            } else if (
              stationTrain.cyclePhase === 'leaving_tunnel' ||
              stationTrain.cyclePhase === 'to_station'
            ) {
              statusText = t('trainStatusReturning');
              statusTone = 'text-[#E5E9EC]';
            }
          } else if (!connectedTunnel) {
            statusText = t('trainStatusNoTunnel');
            statusTone = 'text-[#C49A57]';
          }

          const cargoTotal = stationTrain ? getTrainCargoTotal(stationTrain) : 0;

          return (
            <div className="space-y-3 border-t border-[#35414B] pt-3">
              {/* Header & + Tåg dispatch */}
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-[#C49A57] flex items-center gap-1.5">
                    <TrainFront className="w-3.5 h-3.5" />
                    {t('freightTrains')}
                  </span>
                  <div className="text-[10px] text-[#687580]">{t('stationMaxTrainsNote')}</div>
                </div>
                <button
                  disabled={Boolean(stationTrain)}
                  onClick={() => onBuildTrain(b.id)}
                  className={`px-2.5 py-1 rounded-sm text-[11px] font-semibold flex items-center gap-1 ${
                    stationTrain
                      ? 'bg-[#242E38] text-[#687580] border border-[#35414B] cursor-not-allowed'
                      : 'bg-[#86B88A] hover:bg-[#78A987] text-[#101419] cursor-pointer'
                  }`}
                >
                  <Plus className="w-3 h-3" />
                  {t('addTrainBtn')}
                </button>
              </div>

              {/* Status & Wagon Cargo Box */}
              <div className="bg-[#171D24] border border-[#35414B] rounded-sm p-2.5 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#9BA6AF]">{t('trainStatusLabel')}</span>
                  <span className={`font-medium ${statusTone}`}>
                    {statusText}
                    {stationTrain &&
                      (stationTrain.cyclePhase === 'at_station' || stationTrain.cyclePhase === 'at_depot') &&
                      stationTrain.waitTimer > 0 && (
                        <span className="font-mono-num ml-1 text-[#E5E9EC]">
                          ({Math.ceil(stationTrain.waitTimer)}s)
                        </span>
                      )}
                  </span>
                </div>
                {stationTrain ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#9BA6AF]">
                        {stationTrain.name} · {t('wagonCargoLabel')}
                      </span>
                      <span className="font-mono-num text-[#E5E9EC]">
                        {cargoTotal}/{stationTrain.cargoCapacity}
                      </span>
                    </div>
                    {onRemoveTrain && (
                      <button
                        onClick={() => onRemoveTrain(stationTrain.id)}
                        className="w-full py-1 px-2 rounded-sm bg-[#C46F65]/15 hover:bg-[#C46F65] text-[#C46F65] hover:text-[#101419] border border-[#C46F65]/50 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                        {t('removeTrainBtn')}
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="text-[10px] text-[#687580] leading-relaxed">{t('trainHint')}</p>
                )}
              </div>

              {/* Wait Timers & Tunnel Multiplier */}
              <div className="bg-[#171D24] border border-[#35414B] rounded-sm p-2.5 space-y-2.5 text-[11px]">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[#9BA6AF]">{t('stationWaitLabel')}</span>
                    <span className="font-mono-num text-[#E5E9EC]">{stationWait}s</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={20}
                    step={1}
                    value={stationWait}
                    onChange={(e) =>
                      onUpdateStationConfig(b.id, { stationWaitSec: Number(e.target.value) })
                    }
                    className="w-full accent-[#86B88A] cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[#9BA6AF]">{t('tunnelWaitLabel')}</span>
                    <span className="font-mono-num text-[#E5E9EC]">{tunnelWait}s</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={20}
                    step={1}
                    value={tunnelWait}
                    onChange={(e) =>
                      onUpdateStationConfig(b.id, { tunnelWaitSec: Number(e.target.value) })
                    }
                    className="w-full accent-[#86B88A] cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[#9BA6AF]">{t('tunnelBonusLabel')}</span>
                    <span className="font-mono-num text-[#86B88A] font-medium">
                      +{bonusPct} % (×{multiplier.toFixed(2)})
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1.25}
                    max={2.0}
                    step={0.05}
                    value={multiplier}
                    onChange={(e) =>
                      onUpdateStationConfig(b.id, { tunnelMultiplier: Number(e.target.value) })
                    }
                    className="w-full accent-[#C49A57] cursor-pointer"
                  />
                </div>

                {/* Wait for cargo toggle */}
                <div className="flex items-center justify-between pt-1 border-t border-[#35414B]">
                  <span className="text-[#9BA6AF]">{t('waitForCargoLabel')}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateStationConfig(b.id, { waitForCargo: !cfg.waitForCargo })
                    }
                    className={`px-2 py-0.5 rounded-xs border text-[10px] font-mono-num cursor-pointer ${
                      cfg.waitForCargo
                        ? 'bg-[#86B88A] border-[#86B88A] text-[#101419] font-semibold'
                        : 'bg-[#101419] border-[#35414B] text-[#9BA6AF]'
                    }`}
                  >
                    {cfg.waitForCargo ? t('enabled') : 'OFF'}
                  </button>
                </div>
              </div>

              {/* Revenue Statistics */}
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                <div className="bg-[#171D24] border border-[#35414B] rounded-sm p-2">
                  <div className="text-[10px] text-[#687580]">{t('lastSaleLabel')}</div>
                  <div className="font-mono-num text-[#86B88A] font-semibold">
                    ${Math.round(cfg.lastSaleRevenue || 0).toLocaleString()}
                  </div>
                </div>
                <div className="bg-[#171D24] border border-[#35414B] rounded-sm p-2">
                  <div className="text-[10px] text-[#687580]">{t('totalSoldLabel')}</div>
                  <div className="font-mono-num text-[#E5E9EC] font-semibold">
                    ${Math.round(cfg.totalSoldRevenue || 0).toLocaleString()}
                  </div>
                  <div className="text-[9px] font-mono-num text-[#687580]">
                    {(cfg.totalSoldUnits || 0).toLocaleString()} {t('unitsSoldLabel')}
                  </div>
                </div>
              </div>

              {/* Optional Item Filter */}
              <div className="bg-[#171D24] border border-[#35414B] rounded-sm p-2 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-[#9BA6AF] font-medium">{t('itemFilter')}</span>
                  {itemFilter.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => onUpdateStationConfig(b.id, { itemFilter: [] })}
                      className="text-[#C49A57] hover:underline cursor-pointer"
                    >
                      {t('clear')}
                    </button>
                  ) : (
                    <span className="text-[#687580]">{t('itemFilterHint')}</span>
                  )}
                </div>

                <div className="flex flex-wrap gap-1">
                  {itemFilter.length === 0 ? (
                    <span className="text-[10px] text-[#86B88A]">{t('allCargoAccepted')}</span>
                  ) : (
                    itemFilter.map((itId) => (
                      <span
                        key={itId}
                        className="inline-flex items-center gap-1 bg-[#101419] border border-[#35414B] rounded-xs px-1.5 py-0.5 text-[10px] text-[#E5E9EC]"
                      >
                        <ItemIcon itemId={itId} size={12} />
                        <span>{getItemName(itId, lang)}</span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateStationConfig(b.id, {
                              itemFilter: itemFilter.filter((x) => x !== itId),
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

                <select
                  value=""
                  onChange={(e) => {
                    const val = e.target.value as ItemId;
                    if (val && !itemFilter.includes(val)) {
                      onUpdateStationConfig(b.id, { itemFilter: [...itemFilter, val] });
                    }
                  }}
                  className="w-full bg-[#101419] border border-[#35414B] rounded-xs px-1.5 py-1 text-[10px] text-[#E5E9EC]"
                >
                  <option value="">{t('addFilterItemPlaceholder')}</option>
                  {ITEM_LIST.map((it) => (
                    <option key={it.id} value={it.id}>
                      {getItemName(it.id, lang)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          );
        })()}

        {/* Sales Tunnel Info */}
        {b.defId === 'sales_tunnel' && (() => {
          const linkedStation = findConnectedStationForTunnel(state, b);
          const sellingTrain = Object.values(state.trains).find(
            (tr) => tr.targetTunnelId === b.id && tr.cyclePhase === 'at_depot'
          );
          const mult = Math.max(1.25, Math.min(2.0, linkedStation?.stationConfig?.tunnelMultiplier ?? 1.5));
          const bonusPct = Math.round((mult - 1) * 100);
          return (
            <div className="space-y-2 border-t border-[#35414B] pt-3 text-[11px]">
              <div className="text-xs font-semibold text-[#C49A57] flex items-center gap-1.5">
                <TrainFront className="w-3.5 h-3.5" />
                {t('salesDepotLabel')}
              </div>
              <div className="bg-[#171D24] border border-[#35414B] rounded-sm p-2.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[#9BA6AF]">{t('connectedStationLabel')}</span>
                  <span className={linkedStation ? 'text-[#86B88A] font-medium' : 'text-[#C49A57]'}>
                    {linkedStation
                      ? linkedStation.stationConfig?.name || `Station (${linkedStation.x},${linkedStation.y})`
                      : t('disconnected')}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#9BA6AF]">{t('tunnelBonusLabel')}</span>
                  <span className="font-mono-num text-[#86B88A]">
                    +{bonusPct} % (×{mult.toFixed(2)})
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#9BA6AF]">{t('depotStatusLabel')}</span>
                  <span className={sellingTrain ? 'text-[#86B88A]' : 'text-[#9BA6AF]'}>
                    {sellingTrain
                      ? `${t('depotOccupiedLabel')} (${Math.ceil(sellingTrain.waitTimer)}s)`
                      : t('depotClearLabel')}
                  </span>
                </div>
              </div>
              <p className="text-[10px] text-[#687580] leading-relaxed">{t('salesTunnelHint')}</p>
            </div>
          );
        })()}

        {/* Upgrades */}
        {!def.isRoad && !def.isPowerLine && !def.isWaterPipe && !def.isBelt && !def.isPlatform && (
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
