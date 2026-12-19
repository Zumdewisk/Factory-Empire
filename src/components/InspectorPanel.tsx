import { plantEfficiency } from '../engine/powerWater';
import { BuildingModel } from './BuildingModel';
import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowUpCircle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Coins,
  Crosshair,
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
  onFocusBuilding: (x:number,y:number) => void;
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
  constructing: { labelKey: 'statusConstructing', color: 'text-signal' },
  running: { labelKey: 'statusRunning', color: 'text-success' },
  idle: { labelKey: 'statusIdle', color: 'text-mist' },
  missing_input: { labelKey: 'statusMissingInput', color: 'text-signal' },
  output_full: { labelKey: 'statusOutputFull', color: 'text-safety' },
  no_power: { labelKey: 'statusNoPower', color: 'text-failure' },
  no_water: { labelKey: 'statusNoWater', color: 'text-failure' },
  no_workers: { labelKey: 'statusNoWorkers', color: 'text-signal' },
  no_deposit: { labelKey: 'statusNoDeposit', color: 'text-failure' },
  blocked: { labelKey: 'statusBlocked', color: 'text-failure' },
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
  onFocusBuilding,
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
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-panel border-2 border-line text-xs font-medium text-ice hover:border-signal hover:bg-raised cursor-pointer shadow-lg"
        >
          <ChevronLeft className="w-3.5 h-3.5 text-mist" />
          <Info className="w-3.5 h-3.5 text-signal" />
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
    let trainStatusTone = 'text-success';
    if (selectedTrain.cyclePhase === 'no_track' || selectedTrain.state === 'no_track') {
      trainStatusText = t('trainStatusNoTrack');
      trainStatusTone = 'text-failure';
    } else if (selectedTrain.state === 'waiting_signal') {
      trainStatusText = t('trainStatusWaitingTunnel');
      trainStatusTone = 'text-signal';
    } else if (
      selectedTrain.cyclePhase === 'to_tunnel' ||
      selectedTrain.cyclePhase === 'entering_tunnel'
    ) {
      trainStatusText = t('trainStatusToTunnel');
      trainStatusTone = 'text-signal';
    } else if (selectedTrain.cyclePhase === 'at_depot') {
      trainStatusText = t('trainStatusSelling');
      trainStatusTone = 'text-success';
    } else if (
      selectedTrain.cyclePhase === 'leaving_tunnel' ||
      selectedTrain.cyclePhase === 'to_station'
    ) {
      trainStatusText = t('trainStatusReturning');
      trainStatusTone = 'text-ice';
    }

    return (
      <aside className="absolute inset-x-2 bottom-2 max-h-[60vh] sm:inset-x-auto sm:right-3 sm:top-3 sm:bottom-auto sm:w-80 sm:max-h-[calc(100%-13.25rem)] bg-panel border-2 border-line rounded-lg flex flex-col overflow-hidden z-20 shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3 border-b-2 border-base bg-deck flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <TrainFront className="w-4 h-4 text-signal" />
              <h3 className="font-stencil font-bold text-sm text-ice tracking-wide uppercase">
                {selectedTrain.name}
              </h3>
            </div>
            <div className="text-[11px] text-mist mt-0.5">
              {t('trainInspectorTitle')} · {selectedTrain.wagons}{' '}
              {lang === 'sv' ? 'vagnar' : 'wagons'}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={toggleCollapsed}
              title={t('collapseInspector')}
              className="text-mist hover:text-signal cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              title={t('close')}
              className="text-mist hover:text-ice cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
          <div className="bg-deck border border-line/70 rounded-lg p-2.5 space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-mist">{t('trainStatusLabel')}</span>
              <span className={`font-medium ${trainStatusTone}`}>
                {trainStatusText}
                {(selectedTrain.cyclePhase === 'at_station' ||
                  selectedTrain.cyclePhase === 'at_depot') &&
                  selectedTrain.waitTimer > 0 && (
                    <span className="font-mono-num ml-1 text-ice">
                      ({Math.ceil(selectedTrain.waitTimer)}s)
                    </span>
                  )}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-mist">{t('wagonCargoLabel')}</span>
              <span className="font-mono-num text-ice">
                {cargoTotal}/{selectedTrain.cargoCapacity}
              </span>
            </div>
            {homeStation && (
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-line/50">
                <span className="text-mist">{t('homeStationLabel')}</span>
                {onSelectBuilding ? (
                  <button
                    onClick={() => onSelectBuilding(homeStation.id)}
                    className="text-signal hover:text-[#ffda66] underline cursor-pointer font-medium"
                  >
                    {homeStation.stationConfig?.name || t('inspectStationBtn')}
                  </button>
                ) : (
                  <span className="text-ice">
                    {homeStation.stationConfig?.name || 'Station'}
                  </span>
                )}
              </div>
            )}
          </div>

          {cargoEntries.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] font-medium text-mist">{t('storedInventory')}</div>
              <div className="space-y-1">
                {cargoEntries.map((itemId) => (
                  <div
                    key={itemId}
                    className="flex items-center justify-between gap-2 bg-deck border border-line/70 rounded-lg px-2 py-1 text-xs"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <ItemIcon itemId={itemId} size={15} className="shrink-0" />
                      <span className="truncate text-ice">{getItemName(itemId, lang)}</span>
                    </div>
                    <span className="font-mono-num text-ice">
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
              className="w-full py-2 px-3 rounded-lg bg-failure/15 hover:bg-failure text-failure hover:text-base border border-failure/60 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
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
      <aside className="absolute inset-x-2 bottom-2 max-h-[45vh] sm:inset-x-auto sm:right-3 sm:top-3 sm:w-72 sm:max-h-none bg-panel border-2 border-line rounded-lg p-4 z-20 space-y-3 shadow-2xl overflow-y-auto">
        <div className="flex items-center justify-between border-b border-line/70 pb-2">
          <div>
            <h3 className="font-stencil font-bold text-sm text-ice uppercase tracking-wide">
              {getBiomeName(selectedTile.biome, lang)} {t('terrainTitle')}
            </h3>
            <div className="text-[11px] font-mono-num text-dim">
              ({selectedTile.x}, {selectedTile.y}) · Elev {selectedTile.elevation}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={toggleCollapsed}
              title={t('collapseInspector')}
              className="text-mist hover:text-signal cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              title={t('close')}
              className="text-mist hover:text-ice cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-mist">{t('soilFertility')}</span>
            <span className="font-mono-num text-ice">
              {Math.round(selectedTile.fertileQuality * 100)}%
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-mist">{t('resourceDeposit')}</span>
            <span className="font-mono-num text-signal capitalize">
              {selectedTile.deposit
                ? `${getDepositName(selectedTile.deposit, lang)} (${selectedTile.depositAmount})`
                : t('none')}
            </span>
          </div>
          <div className="flex justify-between items-center pt-1 border-t border-line/50">
            <span className="text-mist">{t('airPollution')}</span>
            <span
              className={`font-mono-num text-[11px] ${
                tilePollution < 15
                  ? 'text-success'
                  : tilePollution < 55
                  ? 'text-signal'
                  : 'text-failure'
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
        <div className="text-[11px] font-medium text-mist">{title}</div>
        {entries.length === 0 ? (
          <div className="text-[11px] text-dim">{t('empty')}</div>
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
                  className="flex items-center justify-between gap-2 bg-deck border border-line/70 rounded-lg px-2 py-1 text-xs"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <ItemIcon itemId={itemId} size={15} className="shrink-0" />
                    <span className="truncate text-ice">{getItemName(itemId, lang)}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono-num text-ice">{qty}</span>
                    {allowSell && isAllowedHere && (
                      <>
                        <button
                          onClick={() => onSellFromBuilding(b.id, itemId, Math.min(qty, 10))}
                          className="px-1.5 py-0.5 rounded-lg bg-raised hover:bg-signal text-signal hover:text-ink text-[10px] font-medium cursor-pointer"
                          title={t('sell10')}
                        >
                          <Coins className="w-3 h-3" />
                        </button>
                        {def.category === 'commercial' && qty > 10 && (
                          <button
                            onClick={() => onSellFromBuilding(b.id, itemId, qty)}
                            className="px-1.5 py-0.5 rounded-lg bg-raised hover:bg-signal text-signal hover:text-ink text-[10px] font-semibold cursor-pointer"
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
                        className="px-1.5 py-0.5 rounded-lg bg-base text-dim hover:text-signal text-[10px] font-medium cursor-pointer"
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
    <aside className="absolute inset-x-2 bottom-2 max-h-[60vh] sm:inset-x-auto sm:right-3 sm:top-3 sm:bottom-auto sm:w-80 sm:max-h-[calc(100%-13.25rem)] bg-panel border-2 border-line rounded-lg flex flex-col overflow-hidden z-20 shadow-2xl">
      {/* Header */}
      <div className="px-4 py-3 border-b-2 border-base bg-deck flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-stencil font-bold text-sm text-ice uppercase tracking-wide">
              {getBuildingName(def.id, lang)}
            </h3>
            <span className="text-[11px] font-mono-num text-signal">{lang === "sv" ? "Nivå" : "Lv."} {b.level}</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs mt-1">
            {b.status === 'running' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-success" />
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
            onClick={()=>{
              const w=b.rotation%2?def.height:def.width;
              const h=b.rotation%2?def.width:def.height;
              onFocusBuilding(b.x+(w-1)/2,b.y+(h-1)/2);
            }}
            title={lang==='sv'?'Fokusera på byggnad':'Focus building'}
            className="p-1 text-signal hover:bg-raised cursor-pointer"
          >
            <Crosshair className="w-4 h-4"/>
          </button>
          <button
            onClick={toggleCollapsed}
            title={t('collapseInspector')}
            className="text-mist hover:text-signal cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            onClick={onClose}
            title={t('close')}
            className="text-mist hover:text-ice cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div className="flex items-center gap-3 bg-base/60 p-2 rounded-lg">
          <BuildingModel def={def} level={b.level} size={100} status={b.status} rotation={b.rotation}/>
          <div className="flex-1 text-[11px] text-mist space-y-1">
            <div className="text-signal font-semibold">{lang==='sv'?'Nivå':'Level'} {b.level} / 5</div>
            <div className="flex gap-1">{[1,2,3,4,5].map(n=><span key={n} className={`h-1 flex-1 rounded-full ${n<=b.level?'bg-signal':'bg-line'}`}/>)}</div>
            {activeRecipe && <><div>{lang==='sv'?'Effektivitet':'Efficiency'} · {Math.round(b.efficiency*100)}%</div>
              <div>{lang==='sv'?'Tillverkat':'Produced'} · {b.producedTotal.toLocaleString()}</div>
            </>}
            {b.storageLimit>0 && <div>{lang==='sv'?'Kapacitet':'Capacity'} · {b.storageLimit.toLocaleString()}</div>}
          </div>
        </div>
        {diagnostic && (
          <div
            className={`rounded-lg border p-2.5 text-xs space-y-1.5 ${
              diagnostic.severity === 'error'
                ? 'border-failure/75 bg-failure/10'
                : b.status === 'output_full'
                ? 'border-safety/75 bg-safety/10'
                : 'border-signal/75 bg-signal/10'
            }`}
          >
            <div
              className={`font-semibold flex items-center gap-1.5 ${
                diagnostic.severity === 'error'
                  ? 'text-failure'
                  : b.status === 'output_full'
                  ? 'text-safety'
                  : 'text-signal'
              }`}
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{diagnostic.title}</span>
            </div>
            {b.status === 'missing_input' && b.missingItem && ITEMS[b.missingItem] && (
              <div className="flex items-center gap-1.5 text-[11px] text-ice bg-base/70 border border-line/70 rounded-lg px-2 py-1">
                <ItemIcon itemId={b.missingItem} size={14} className="shrink-0" />
                <span>{getItemName(b.missingItem, lang)}</span>
              </div>
            )}
            <div className="text-[11px] text-ice leading-relaxed">
              {diagnostic.fixText}
            </div>
          </div>
        )}

        {/* Core Metrics */}
        <div className="grid grid-cols-2 gap-2 text-xs bg-deck border border-line/70 rounded-lg p-2.5">
          <div>
            <div className="text-mist text-[11px]">{t('efficiency')}</div>
            <div className="font-mono-num text-ice">{Math.round(b.efficiency * 100)}%</div>
          </div>
          <div>
            <div className="text-mist text-[11px]">{t('uptime')}</div>
            <div className="font-mono-num text-ice">{uptimePct}%</div>
          </div>
          {def.workersRequired > 0 && (
            <div>
              <div className="text-mist text-[11px]">{t('workers')}</div>
              <div
                className={`font-mono-num ${
                  b.assignedWorkers === 0
                    ? 'text-failure'
                    : b.assignedWorkers < def.workersRequired
                    ? 'text-signal'
                    : 'text-ice'
                }`}
              >
                {b.assignedWorkers}/{def.workersRequired}
              </div>
            </div>
          )}
          {(def.housingCapacity ?? 0) > 0 && (
            <div>
              <div className="text-mist text-[11px]">{t('residentsLabel')}</div>
              <div className="font-mono-num text-ice">
                {b.assignedResidents ?? 0}/
                {b.effectiveHousingCapacity && b.effectiveHousingCapacity > 0
                  ? b.effectiveHousingCapacity
                  : def.housingCapacity ?? 0}
                {b.effectiveHousingCapacity !== undefined &&
                b.effectiveHousingCapacity > 0 &&
                b.effectiveHousingCapacity < (def.housingCapacity ?? 0) ? (
                  <span className="text-signal text-[10px] ml-1">
                    (/{def.housingCapacity ?? 0})
                  </span>
                ) : null}
              </div>
            </div>
          )}
          <div>
            <div className="text-mist text-[11px]">{t('upkeep')}</div>
            <div className="font-mono-num text-ice">${def.upkeepPerMin}/m</div>
          </div>
          {def.powerDemandMW > 0 && (
            <div>
              <div className="text-mist text-[11px]">{t('power')}</div>
              <div
                className={`font-mono-num ${
                  b.hasPower ? 'text-success' : 'text-failure'
                }`}
              >
                {b.hasPower ? `${scaledPowerMW}MW OK` : `${scaledPowerMW}MW · ${t('disconnected')}`}
              </div>
            </div>
          )}
          {def.isExpansionMachine && (
            <div>
              <div className="text-mist text-[11px]">{t('speed')}</div>
              <div className="font-mono-num text-signal">{machineSpeedMult.toFixed(2)}×</div>
            </div>
          )}
          {def.waterDemandL > 0 && (
            <div>
              <div className="text-mist text-[11px]">{t('water')}</div>
              <div
                className={`font-mono-num ${
                  b.hasWater ? 'text-success' : 'text-failure'
                }`}
              >
                {b.hasWater ? `${def.waterDemandL}L/s OK` : t('noWaterShort')}
              </div>
            </div>
          )}
          {def.pollutionOutput ? (
            <div>
              <div className="text-mist text-[11px]">{t('pollutionOutputLabel')}</div>
              <div className="font-mono-num text-signal">
                +{def.pollutionOutput} {t('overlayPollution')}
              </div>
            </div>
          ) : null}
          {def.isBelt && (
            <>
              <div>
                <div className="text-mist text-[11px]">{t('beltSpeedLabel')}</div>
                <div className="font-mono-num text-signal">
                  {(def.beltSpeed || 2.3).toFixed(1)}/s
                </div>
              </div>
              <div>
                <div className="text-mist text-[11px]">{t('beltLoadLabel')}</div>
                <div className="font-mono-num text-ice">
                  {b.beltItems.length}/3
                </div>
              </div>
            </>
          )}
        </div>

        {isHousehold && (
          <section className="border-t border-line/70 pt-3">
            <button
              type="button"
              onClick={() => setWorkingExpanded((expanded) => !expanded)}
              aria-expanded={workingExpanded}
              className="w-full flex items-center justify-between gap-2 text-xs font-medium text-ice hover:text-signal cursor-pointer"
            >
              <span>{t('workingResidents')}</span>
              <span className="flex items-center gap-1.5">
                <span className="font-mono-num text-mist">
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
                <p className="text-[10px] text-dim leading-snug">
                  {t('householdWorkNote')}
                </p>
                {residentWorkplaces.length === 0 ? (
                  <div className="text-[11px] text-dim bg-deck border border-line/70 rounded-lg px-2.5 py-2">
                    {t('noWorkingResidents')}
                  </div>
                ) : (
                  residentWorkplaces.map(({ workplaceId, workplaceName, residentCount }) => {
                    return (
                      <div
                        key={workplaceId}
                        className="flex items-center justify-between gap-2 bg-deck border border-line/70 rounded-lg px-2.5 py-2 text-xs"
                      >
                        <span className="truncate text-ice">{workplaceName}</span>
                        <span className="font-mono-num shrink-0 text-signal">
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
            <div className="space-y-2 border-t border-line/70 pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-mist">{t('beltItemsTitle')}</span>
                <span className="font-mono-num text-ice">
                  {sortedBeltItems.length}/3
                </span>
              </div>
              {sortedBeltItems.length === 0 ? (
                <div className="text-[11px] text-dim bg-deck border border-line/70 rounded-lg px-2.5 py-2">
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
                        className="bg-deck border border-line/70 rounded-lg px-2.5 py-1.5 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <ItemIcon itemId={it.itemId} size={15} className="shrink-0" />
                            <span className="truncate text-ice font-medium">
                              {getItemName(it.itemId, lang)}
                            </span>
                          </div>
                          <span
                            className={`font-mono-num text-[11px] shrink-0 ${
                              atEnd ? 'text-signal' : 'text-success'
                            }`}
                          >
                            {pct}%
                          </span>
                        </div>
                        <div className="w-full h-1 bg-base overflow-hidden rounded-md">
                          <div
                            className={atEnd ? 'h-full bg-signal' : 'h-full bg-success'}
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
          const actualMW = fuelItem ? Math.round(maxMW * plantEfficiency(b, state.utilities.waterEfficiency) * 10) / 10 : maxMW;
          return (
            <div className="space-y-2 border-t border-line/70 pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-mist">{t('powerFuelSection')}</span>
                <span
                  className={`font-mono-num font-semibold ${
                    fuelItem && fuelStock <= 0 ? 'text-signal' : 'text-success'
                  }`}
                >
                  +{actualMW} MW
                  {fuelItem && fuelStock <= 0 ? ` / ${maxMW} MW` : ''}
                </span>
              </div>

              {fuelItem && (
                <div className="bg-deck border border-line/70 rounded-lg p-2.5 space-y-1.5">
                  <div className="text-[10px] font-mono-num uppercase tracking-wider text-dim">
                    {t('powerFuelRequired')}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <ItemIcon itemId={fuelItem} size={16} className="shrink-0" />
                      <span className="truncate text-ice font-medium">
                        {getItemName(fuelItem, lang)}
                      </span>
                    </div>
                    <span
                      className={`font-mono-num shrink-0 ${
                        fuelStock <= 0 ? 'text-signal' : 'text-success'
                      }`}
                    >
                      {fuelStock}/30
                    </span>
                  </div>
                  {fuelStock <= 0 && (
                    <div className="text-[11px] text-signal leading-snug">
                      {t('powerPilotNote')}
                    </div>
                  )}
                  {def.waterDemandL > 0 && (
                    <div className="text-[10px] text-mist">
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
          <div className="bg-deck border border-signal/60 rounded-lg px-2.5 py-2 flex items-center justify-between text-xs">
            <span className="text-mist">{t('inspectorBoundMineral')}</span>
            <span className="font-semibold text-signal">
              {getDepositName(b.boundDeposit, lang)}
            </span>
          </div>
        )}

        {/* Recipe Selector & Progress */}
        {recipes.length > 0 && (
          <div className="space-y-2 border-t border-line/70 pt-3">
            <label className="block text-xs font-medium text-mist">
              {t('productionRecipe')}
            </label>
            <select
              value={b.recipeId || ''}
              onChange={(e) => onSelectRecipe(b.id, e.target.value)}
              className="w-full bg-base border border-line rounded-lg px-2.5 py-1.5 text-xs text-ice focus:outline-none focus:border-signal"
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
                  <div className="text-mist">
                    {t('inputsLabel')}: {t('naturalDeposit')}
                  </div>
                ) : (
                  <div className="space-y-1 bg-deck border border-line/70 rounded-lg p-2">
                    <div className="text-[10px] font-mono-num uppercase tracking-wider text-dim">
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
                              <span className="truncate text-ice">
                                {getItemName(inp.itemId, lang)}
                              </span>
                            </div>
                            <span
                              className={`font-mono-num shrink-0 ${
                                missing > 0 ? 'text-signal' : 'text-success'
                              }`}
                            >
                              {have}/{inp.qty}
                            </span>
                          </div>
                          <div className="w-full h-1 bg-base overflow-hidden">
                            <div
                              className={missing > 0 ? 'h-full bg-signal' : 'h-full bg-success'}
                              style={{ width: `${Math.min(100, Math.round((have / inp.qty) * 100))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="text-signal">
                  {t('outputsLabel')}:{' '}
                  {activeRecipe.outputs
                    .map((o) => `${o.qty}× ${getItemName(o.itemId, lang)}`)
                    .join(', ')}
                </div>

                {/* Live Cycle Progress & Effective Output/Min */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between font-mono-num text-[10px] text-mist">
                    <span>
                      {t('inspectorProductionRate')}:{' '}
                      <span className="text-success">
                        {(
                          ((activeRecipe.outputs[0]?.qty || 1) * 60 * effectiveSpeed) /
                          Math.max(0.1, activeRecipe.durationSec)
                        ).toFixed(1)}
                        /m
                      </span>
                    </span>
                    <span>
                      {t('inspectorRemainingSec')}:{' '}
                      <span className="text-ice">
                        {Math.max(
                          0,
                          ((1 - b.craftProgress) * activeRecipe.durationSec) / effectiveSpeed
                        ).toFixed(1)}
                        s
                      </span>
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-base overflow-hidden">
                    <div
                      className="h-full bg-signal"
                      style={{ width: `${Math.min(100, Math.round(b.craftProgress * 100))}%` }}
                    />
                  </div>
                </div>

                <div className="text-dim font-mono-num">
                  {t('lifetimeOutput')}: {b.producedTotal}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Splitter / Filter Configuration */}
        {(b.defId === 'splitter' || b.defId === 'filter_belt') && b.splitterConfig && (
          <div className="space-y-2.5 border-t border-line/70 pt-3">
            <div className="text-xs font-semibold text-signal">{t('splitterLogic')}</div>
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
                  } py-1.5 px-2 rounded-lg text-[11px] font-medium border cursor-pointer whitespace-nowrap truncate ${
                    b.splitterConfig?.mode === m.id
                      ? 'bg-signal border-sun text-ink font-bold'
                      : 'bg-deck border-line text-mist hover:text-ice'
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
                    <span className="text-[11px] font-medium text-ice">
                      {t('batchScheduleTitle')}
                    </span>
                    <button
                      onClick={() =>
                        onUpdateSplitter(b.id, {
                          batchDirection: eligibleDirs[0] || 'left',
                          batchSent: 0,
                        })
                      }
                      className="px-2 py-0.5 text-[10px] font-medium rounded-lg bg-deck border border-line text-mist hover:text-ice hover:border-signal cursor-pointer whitespace-nowrap"
                    >
                      {t('batchResetCounter')}
                    </button>
                  </div>

                  {activeDir && (
                    <div className="space-y-1 bg-base border border-line rounded-lg px-2.5 py-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-signal font-medium">
                          {t('batchActiveNow')}: {dirLabels[activeDir]}
                        </span>
                        <span className="font-mono-num tabular-nums text-ice font-semibold">
                          {activeSent} / {activeQuota}
                        </span>
                      </div>
                      <div className="h-1 w-full bg-deck rounded-md overflow-hidden">
                        <div
                          className="h-full bg-signal transition-[width] duration-150"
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
                          className={`rounded-lg border px-2 py-1.5 space-y-1 ${
                            isActive
                              ? 'bg-raised/70 border-signal/70'
                              : 'bg-base border-line/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-[11px]">
                                <span
                                  className={`font-medium ${
                                    isConnected ? 'text-ice' : 'text-dim'
                                  }`}
                                >
                                  {dirLabels[dir]}
                                </span>
                                <span className="text-line" aria-hidden="true">
                                  ·
                                </span>
                                <span
                                  className={`text-[10px] font-mono-num tabular-nums truncate ${
                                    isActive
                                      ? 'text-signal'
                                      : isConnected && val > 0
                                      ? 'text-mist'
                                      : 'text-dim'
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
                              className="w-14 bg-deck border border-line focus:border-signal focus:outline-none rounded-lg px-1.5 py-0.5 text-right text-xs font-mono-num tabular-nums text-ice"
                            />
                          </div>
                          <div className="flex items-center justify-end gap-1">
                            {[0, 5, 10, 20].map((preset) => (
                              <button
                                key={preset}
                                onClick={() => setDirCount(dir, preset)}
                                className={`px-1.5 py-0.5 text-[10px] font-mono-num tabular-nums rounded-md border cursor-pointer ${
                                  val === preset
                                    ? 'bg-raised border-signal text-ice'
                                    : 'bg-deck border-line/60 text-mist hover:text-ice'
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

                  <p className="text-[10px] leading-snug text-dim">{t('batchHint')}</p>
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
                  className="w-full bg-base border border-line rounded-lg px-2 py-1.5 text-xs text-ice"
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
                      className={`flex-1 py-1 rounded-lg text-[11px] border cursor-pointer whitespace-nowrap ${
                        b.splitterConfig?.filterDirection === dir.id
                          ? 'bg-raised border-signal text-ice'
                          : 'bg-deck border-line text-mist'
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
          <div className="space-y-3 border-t border-line/70 pt-3">
            {!state.sandboxOptions.unlimitedStorage && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-mist">{t('storageLimit')}</span>
                  <span className="font-mono-num text-ice">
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
                  className="w-full accent-signal"
                />
              </div>
            )}

            {(() => {
              const storageFilter = b.storageFilter || [];
              const availableItems = ITEM_LIST.filter((it) => !storageFilter.includes(it.id));
              return (
                <div className="bg-deck border border-line/70 rounded-lg p-2 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-mist font-medium">{t('storageFilterLabel')}</span>
                    {storageFilter.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => onSetStorageFilter(b.id, [])}
                        className="text-signal hover:underline cursor-pointer"
                      >
                        {t('clear')}
                      </button>
                    ) : (
                      <span className="text-dim">{t('storageFilterHint')}</span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {storageFilter.length === 0 ? (
                      <span className="text-[10px] text-success">{t('allCargoAccepted')}</span>
                    ) : (
                      storageFilter.map((itId) => (
                        <span
                          key={itId}
                          className="inline-flex items-center gap-1 bg-base border border-line rounded-md px-1.5 py-0.5 text-[10px] text-ice"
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
                            className="text-failure hover:text-ice cursor-pointer"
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
                      className="w-full bg-base border border-line rounded-md px-1.5 py-1 text-[10px] text-ice"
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
          <div className="border-t border-line/70 pt-3 text-[11px] text-mist">
            <span>{t('retailGoodsLabel')}: </span>
            <span className="text-ice">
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
            <div className="border-t border-line/70 pt-3 space-y-2">
              {b.defId === 'train_station' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-mist font-medium">{t('stationStorageLabel')}</span>
                    <span className="font-mono-num text-ice">
                      {storedTotal}/{storageCap}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-base border border-line rounded-md overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        pct >= 98
                          ? 'bg-failure'
                          : pct >= 75
                          ? 'bg-signal'
                          : 'bg-success'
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
          <div className="space-y-3 border-t border-line/70 pt-3">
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
          const itemFilter = cfg.itemFilter || [];

          let statusText = t('trainStatusIdle');
          let statusTone = 'text-mist';
          if (stationTrain) {
            if (stationTrain.cyclePhase === 'no_track' || stationTrain.state === 'no_track') {
              statusText = t('trainStatusNoTrack');
              statusTone = 'text-failure';
            } else if (stationTrain.state === 'waiting_signal') {
              statusText = t('trainStatusWaitingTunnel');
              statusTone = 'text-signal';
            } else if (!connectedTunnel && stationTrain.cyclePhase === 'at_station' && stationTrain.waitTimer <= 0) {
              statusText = t('trainStatusNoTunnel');
              statusTone = 'text-signal';
            } else if (stationTrain.cyclePhase === 'at_station') {
              statusText = t('trainStatusAtStation');
              statusTone = 'text-success';
            } else if (
              stationTrain.cyclePhase === 'to_tunnel' ||
              stationTrain.cyclePhase === 'entering_tunnel'
            ) {
              statusText = t('trainStatusToTunnel');
              statusTone = 'text-signal';
            } else if (stationTrain.cyclePhase === 'at_depot') {
              statusText = t('trainStatusSelling');
              statusTone = 'text-success';
            } else if (
              stationTrain.cyclePhase === 'leaving_tunnel' ||
              stationTrain.cyclePhase === 'to_station'
            ) {
              statusText = t('trainStatusReturning');
              statusTone = 'text-ice';
            }
          } else if (!connectedTunnel) {
            statusText = t('trainStatusNoTunnel');
            statusTone = 'text-signal';
          }

          const cargoTotal = stationTrain ? getTrainCargoTotal(stationTrain) : 0;

          return (
            <div className="space-y-3 border-t border-line/70 pt-3">
              {/* Header & + Tåg dispatch */}
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-signal flex items-center gap-1.5">
                    <TrainFront className="w-3.5 h-3.5" />
                    {t('freightTrains')}
                  </span>
                  <div className="text-[10px] text-dim">{t('stationMaxTrainsNote')}</div>
                </div>
                <button
                  disabled={Boolean(stationTrain)}
                  onClick={() => onBuildTrain(b.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 ${
                    stationTrain
                      ? 'bg-raised text-dim border border-line cursor-not-allowed'
                      : 'bg-signal hover:bg-signal text-ink font-bold cursor-pointer'
                  }`}
                >
                  <Plus className="w-3 h-3" />
                  {t('addTrainBtn')}
                </button>
              </div>

              {/* Status & Wagon Cargo Box */}
              <div className="bg-deck border border-line/70 rounded-lg p-2.5 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-mist">{t('trainStatusLabel')}</span>
                  <span className={`font-medium ${statusTone}`}>
                    {statusText}
                    {stationTrain &&
                      (stationTrain.cyclePhase === 'at_station' || stationTrain.cyclePhase === 'at_depot') &&
                      stationTrain.waitTimer > 0 && (
                        <span className="font-mono-num ml-1 text-ice">
                          ({Math.ceil(stationTrain.waitTimer)}s)
                        </span>
                      )}
                  </span>
                </div>
                {stationTrain ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-mist">
                        {stationTrain.name} · {t('wagonCargoLabel')}
                      </span>
                      <span className="font-mono-num text-ice">
                        {cargoTotal}/{stationTrain.cargoCapacity}
                      </span>
                    </div>
                    {onRemoveTrain && (
                      <button
                        onClick={() => onRemoveTrain(stationTrain.id)}
                        className="w-full py-1 px-2 rounded-lg bg-failure/15 hover:bg-failure text-failure hover:text-base border border-failure/50 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                        {t('removeTrainBtn')}
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="text-[10px] text-dim leading-relaxed">{t('trainHint')}</p>
                )}
              </div>

              {/* Wait for cargo toggle */}
              <div className="bg-deck border border-line/70 rounded-lg p-2.5 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-mist">{t('waitForCargoLabel')}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateStationConfig(b.id, { waitForCargo: !cfg.waitForCargo })
                    }
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-mono-num cursor-pointer ${
                      cfg.waitForCargo
                        ? 'bg-signal border-sun text-ink font-bold'
                        : 'bg-base border-line text-mist'
                    }`}
                  >
                    {cfg.waitForCargo ? t('enabled') : 'OFF'}
                  </button>
                </div>
              </div>

              {/* Revenue Statistics */}
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                <div className="bg-deck border border-line/70 rounded-lg p-2">
                  <div className="text-[10px] text-dim">{t('lastSaleLabel')}</div>
                  <div className="font-mono-num text-success font-semibold">
                    ${Math.round(cfg.lastSaleRevenue || 0).toLocaleString()}
                  </div>
                </div>
                <div className="bg-deck border border-line/70 rounded-lg p-2">
                  <div className="text-[10px] text-dim">{t('totalSoldLabel')}</div>
                  <div className="font-mono-num text-ice font-semibold">
                    ${Math.round(cfg.totalSoldRevenue || 0).toLocaleString()}
                  </div>
                  <div className="text-[9px] font-mono-num text-dim">
                    {(cfg.totalSoldUnits || 0).toLocaleString()} {t('unitsSoldLabel')}
                  </div>
                </div>
              </div>

              {/* Optional Item Filter */}
              <div className="bg-deck border border-line/70 rounded-lg p-2 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-mist font-medium">{t('itemFilter')}</span>
                  {itemFilter.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => onUpdateStationConfig(b.id, { itemFilter: [] })}
                      className="text-signal hover:underline cursor-pointer"
                    >
                      {t('clear')}
                    </button>
                  ) : (
                    <span className="text-dim">{t('itemFilterHint')}</span>
                  )}
                </div>

                <div className="flex flex-wrap gap-1">
                  {itemFilter.length === 0 ? (
                    <span className="text-[10px] text-success">{t('allCargoAccepted')}</span>
                  ) : (
                    itemFilter.map((itId) => (
                      <span
                        key={itId}
                        className="inline-flex items-center gap-1 bg-base border border-line rounded-md px-1.5 py-0.5 text-[10px] text-ice"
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
                          className="text-failure hover:text-ice cursor-pointer"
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
                  className="w-full bg-base border border-line rounded-md px-1.5 py-1 text-[10px] text-ice"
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
          const mult = 1.5;
          const bonusPct = 50;
          return (
            <div className="space-y-2 border-t border-line/70 pt-3 text-[11px]">
              <div className="text-xs font-semibold text-signal flex items-center gap-1.5">
                <TrainFront className="w-3.5 h-3.5" />
                {t('salesDepotLabel')}
              </div>
              <div className="bg-deck border border-line/70 rounded-lg p-2.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-mist">{t('connectedStationLabel')}</span>
                  <span className={linkedStation ? 'text-success font-medium' : 'text-signal'}>
                    {linkedStation
                      ? linkedStation.stationConfig?.name || `Station (${linkedStation.x},${linkedStation.y})`
                      : t('disconnected')}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-mist">{t('tunnelBonusLabel')}</span>
                  <span className="font-mono-num text-success">
                    +{bonusPct} % (×{mult.toFixed(2)})
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-mist">{t('depotStatusLabel')}</span>
                  <span className={sellingTrain ? 'text-success' : 'text-mist'}>
                    {sellingTrain
                      ? `${t('depotOccupiedLabel')} (${Math.ceil(sellingTrain.waitTimer)}s)`
                      : t('depotClearLabel')}
                  </span>
                </div>
              </div>
              <p className="text-[10px] text-dim leading-relaxed">{t('salesTunnelHint')}</p>
            </div>
          );
        })()}

        {/* Upgrades */}
        {!def.isRoad && !def.isPowerLine && !def.isWaterPipe && !def.isBelt && !def.isPlatform && (
          <div className="space-y-2 border-t border-line/70 pt-3">
            <div className="text-xs font-medium text-mist">{t('facilityUpgrade')}</div>
            {b.level<5 && <div className="flex items-center justify-around text-signal text-xs">
              <BuildingModel def={def} level={b.level} rotation={b.rotation} size={88}/>
              <span>→ {lang === "sv" ? "Nivå" : "Lv."} {b.level+1}</span>
              <BuildingModel def={def} level={b.level+1} rotation={b.rotation} size={88}/>
            </div>}
            <div className="text-[11px] text-ice">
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
                    className={`w-full py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                      !canUpgrade
                        ? 'bg-raised text-dim cursor-not-allowed'
                        : needsConfirm
                        ? 'bg-failure hover:bg-[#e5735e] text-base cursor-pointer'
                        : 'bg-signal hover:bg-signal text-ink cursor-pointer'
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
                      className="w-full py-1 rounded-lg bg-deck border border-line text-[11px] text-mist hover:text-ice cursor-pointer"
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
      <div className="p-2.5 border-t border-line/70 bg-deck flex items-center gap-1.5">
        <button
          onClick={() => onRotate(b.id)}
          className="flex-1 py-1.5 px-2 rounded-lg bg-raised hover:bg-hovered border border-line text-xs font-medium text-ice flex items-center justify-center gap-1 cursor-pointer"
        >
          <RotateCw className="w-3.5 h-3.5 text-signal" />
          {t('rotate')}
        </button>
        <button
          onClick={() => onStartRelocate(b.id)}
          className="flex-1 py-1.5 px-2 rounded-lg bg-raised hover:bg-hovered border border-line text-xs font-medium text-ice flex items-center justify-center gap-1 cursor-pointer"
        >
          <Move className="w-3.5 h-3.5 text-signal" />
          {t('move')}
        </button>
        <button
          onClick={() => onDemolish(b.id)}
          className="py-1.5 px-3 rounded-lg bg-panel hover:bg-failure hover:text-base border border-failure/70 text-failure text-xs font-medium flex items-center justify-center gap-1 cursor-pointer"
          title={t('clickDemolish')}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </aside>
  );
};
