import React, { useCallback, useMemo, useState } from 'react';
import { ArrowRight, GitBranch, LayoutGrid, ListFilter, Lock, Search, Unlock } from 'lucide-react';
import { BUILDING_LIST, BUILDINGS } from '../data/buildings';
import { ITEM_LIST, ITEMS } from '../data/items';
import { RECIPES } from '../data/recipes';
import { TECH_MAP } from '../data/technologies';
import {
  getBuildingName,
  getItemDesc,
  getItemName,
  getRecipeName,
  getTechName,
} from '../i18n/gameContent';
import { useI18n } from '../i18n/translations';
import { AppLanguage, BuildingDef, GameState, ItemCategory, ItemId, RecipeDef } from '../types/game';
import { ItemIcon } from './ItemIcon';
import { ProductionTreeView } from './ProductionTreeView';

interface LogicCenterViewProps {
  state: GameState;
}

interface ChainNode {
  itemId: ItemId;
  recipe: RecipeDef;
  building: BuildingDef;
  stage: number;
  inputs: { itemId: ItemId; qty: number }[];
  outputQty: number;
  ratePerMin: number;
  unlocked: boolean;
  eraRequired: number;
  techRequired?: string;
  alternateCount: number;
}

const CATEGORY_ORDER: Record<ItemCategory, number> = {
  raw: 0,
  agriculture: 1,
  processed: 2,
  manufactured: 3,
  consumer: 4,
};

const UTILITY_FACILITY_IDS = [
  'water_pump',
  'water_tower',
  'water_treatment',
  'water_wheel',
  'coal_power_plant',
  'wind_turbine',
  'solar_panel',
  'hydroelectric_plant',
  'advanced_power_plant',
  'fusion_reactor',
  'research_center',
] as const;

const EMPTY_RECIPES: RecipeDef[] = [];
const EMPTY_BUILDINGS: BuildingDef[] = [];

const PRODUCING_RECIPES_MAP: Partial<Record<ItemId, RecipeDef[]>> = {};
const CONSUMING_RECIPES_MAP: Partial<Record<ItemId, RecipeDef[]>> = {};
for (const r of RECIPES) {
  for (const o of r.outputs) {
    (PRODUCING_RECIPES_MAP[o.itemId] ??= []).push(r);
  }
  for (const i of r.inputs) {
    (CONSUMING_RECIPES_MAP[i.itemId] ??= []).push(r);
  }
}

const RETAIL_BUILDINGS_MAP: Partial<Record<ItemId, BuildingDef[]>> = {};
const FUELED_PLANTS_MAP: Partial<Record<ItemId, BuildingDef[]>> = {};
for (const b of BUILDING_LIST) {
  if (b.category === 'commercial' && b.commercialGoods) {
    for (const gid of b.commercialGoods) {
      (RETAIL_BUILDINGS_MAP[gid] ??= []).push(b);
    }
  }
  if (b.powerFuelItem) {
    (FUELED_PLANTS_MAP[b.powerFuelItem] ??= []).push(b);
  }
}

function getProducingRecipes(itemId: ItemId): RecipeDef[] {
  return PRODUCING_RECIPES_MAP[itemId] || EMPTY_RECIPES;
}

function getConsumingRecipes(itemId: ItemId): RecipeDef[] {
  return CONSUMING_RECIPES_MAP[itemId] || EMPTY_RECIPES;
}

function getRetailBuildings(itemId: ItemId): BuildingDef[] {
  return RETAIL_BUILDINGS_MAP[itemId] || EMPTY_BUILDINGS;
}

function isRecipeAvailableFast(
  unlockAllTech: boolean,
  unlockedTechSet: Set<string>,
  recipe: RecipeDef
): boolean {
  if (unlockAllTech) return true;
  const building = BUILDINGS[recipe.buildingId];
  const rTechOk = !recipe.techRequired || unlockedTechSet.has(recipe.techRequired);
  const bTechOk = !building?.techRequired || unlockedTechSet.has(building.techRequired);
  return rTechOk && bTechOk;
}

function isBuildingAvailableFast(
  unlockAllTech: boolean,
  unlockedTechSet: Set<string>,
  building: BuildingDef
): boolean {
  if (unlockAllTech) return true;
  return !building.techRequired || unlockedTechSet.has(building.techRequired);
}

function getRecipeRequiredTech(recipe: RecipeDef): string | undefined {
  const building = BUILDINGS[recipe.buildingId];
  return recipe.techRequired || building?.techRequired;
}

function getRecipePrimaryOutput(recipe: RecipeDef): ItemId {
  return recipe.outputs[0]?.itemId || 'logs';
}

function buildChainForRecipe(
  rootRecipe: RecipeDef,
  unlockAllTech: boolean,
  unlockedTechSet: Set<string>,
  recipeOverrides: Partial<Record<ItemId, string>>
): { nodes: ChainNode[]; stages: ChainNode[][] } {
  const rootItemId = getRecipePrimaryOutput(rootRecipe);
  const effectiveOverrides: Partial<Record<ItemId, string>> = {
    ...recipeOverrides,
    [rootItemId]: rootRecipe.id,
  };

  const nodeMap = new Map<ItemId, ChainNode>();
  const visiting = new Set<ItemId>();

  const visit = (itemId: ItemId): number => {
    const existing = nodeMap.get(itemId);
    if (existing) return existing.stage;
    if (visiting.has(itemId)) return 0;
    visiting.add(itemId);

    const producers = getProducingRecipes(itemId);
    if (producers.length === 0) {
      visiting.delete(itemId);
      return 0;
    }

    const overrideId = effectiveOverrides[itemId];
    const recipe = producers.find((r) => r.id === overrideId) || producers[0];
    const building = BUILDINGS[recipe.buildingId];
    if (!building) {
      visiting.delete(itemId);
      return 0;
    }

    let maxInputStage = -1;
    for (const inp of recipe.inputs) {
      const inpStage = visit(inp.itemId);
      if (inpStage > maxInputStage) {
        maxInputStage = inpStage;
      }
    }

    const stage = recipe.inputs.length === 0 ? 0 : maxInputStage + 1;
    const matchedOut = recipe.outputs.find((o) => o.itemId === itemId) || recipe.outputs[0];
    const outputQty = matchedOut ? matchedOut.qty : 1;
    const ratePerMin = Math.round(((outputQty * 60) / Math.max(0.1, recipe.durationSec)) * 10) / 10;
    const techReq = getRecipeRequiredTech(recipe);

    const node: ChainNode = {
      itemId,
      recipe,
      building,
      stage,
      inputs: recipe.inputs,
      outputQty,
      ratePerMin,
      unlocked: isRecipeAvailableFast(unlockAllTech, unlockedTechSet, recipe),
      eraRequired: building.eraRequired,
      techRequired: techReq,
      alternateCount: producers.length,
    };

    nodeMap.set(itemId, node);
    visiting.delete(itemId);
    return stage;
  };

  visit(rootItemId);

  const nodes = Array.from(nodeMap.values()).sort((a, b) => {
    if (a.stage !== b.stage) return a.stage - b.stage;
    if (a.itemId === rootItemId) return 1;
    if (b.itemId === rootItemId) return -1;
    return CATEGORY_ORDER[ITEMS[a.itemId].category] - CATEGORY_ORDER[ITEMS[b.itemId].category];
  });

  const maxStage = nodes.reduce((acc, n) => Math.max(acc, n.stage), 0);
  const stages: ChainNode[][] = Array.from({ length: maxStage + 1 }, () => []);
  for (const node of nodes) {
    stages[node.stage].push(node);
  }

  return { nodes, stages };
}

function buildFormulaForRecipe(
  recipe: RecipeDef,
  lang: 'en' | 'sv',
  recipeOverrides: Partial<Record<ItemId, string>>,
  visited = new Set<ItemId>()
): string {
  const itemId = getRecipePrimaryOutput(recipe);
  const building = BUILDINGS[recipe.buildingId];
  const buildingName = building ? getBuildingName(building.id, lang) : recipe.buildingId;
  const itemName = getItemName(itemId, lang);

  if (recipe.inputs.length === 0) {
    return `${buildingName} → ${itemName}`;
  }

  const nextVisited = new Set(visited);
  nextVisited.add(itemId);

  const inputParts = recipe.inputs.map((inp) => {
    if (nextVisited.has(inp.itemId)) return getItemName(inp.itemId, lang);
    const producers = getProducingRecipes(inp.itemId);
    if (producers.length === 0) return getItemName(inp.itemId, lang);
    const overrideId = recipeOverrides[inp.itemId];
    const subRecipe = producers.find((r) => r.id === overrideId) || producers[0];
    const subExpr = buildFormulaForRecipe(subRecipe, lang, recipeOverrides, nextVisited);
    return `(${subExpr})`;
  });

  const lhs = inputParts.join(' + ');
  if (visited.size === 0) {
    return `${lhs} → ${buildingName} = ${itemName}`;
  }
  return `${lhs} → ${buildingName} → ${itemName}`;
}

interface ExplorerRecipeButtonProps {
  rec: RecipeDef;
  itemId: ItemId;
  lang: AppLanguage;
  buildingName: string;
  recipeName: string;
  era: number;
  active: boolean;
  unlocked: boolean;
  stock: number;
  eraPrefix: string;
  lockedLabel: string;
  onSelect: (rec: RecipeDef) => void;
}

const ExplorerRecipeButton = React.memo<ExplorerRecipeButtonProps>(
  ({
    rec,
    itemId,
    lang,
    buildingName,
    recipeName,
    era,
    active,
    unlocked,
    stock,
    eraPrefix,
    lockedLabel,
    onSelect,
  }) => (
    <button
      type="button"
      onClick={() => onSelect(rec)}
      className={`w-full text-left px-4 py-2.5 transition-colors cursor-pointer ${
        active ? 'bg-[#242E38]' : 'hover:bg-[#242E38]/50'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ItemIcon itemId={itemId} size={16} className="shrink-0" />
          <span
            className={`text-xs font-medium truncate ${
              active ? 'text-[#86B88A]' : 'text-[#E5E9EC]'
            }`}
          >
            {getItemName(itemId, lang)}
          </span>
        </div>
        <span className="font-mono-num text-[11px] text-[#C49A57] shrink-0">
          {eraPrefix} {era}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 mt-1 text-[11px] text-[#687580]">
        <span className="truncate">
          {buildingName} · {recipeName}
        </span>
        <span className="font-mono-num shrink-0">
          {unlocked ? (
            <span className="text-[#9BA6AF]">{stock}</span>
          ) : (
            <span className="text-[#C46F65]">{lockedLabel}</span>
          )}
        </span>
      </div>
    </button>
  )
);

interface PreparedRecipeRow {
  rec: RecipeDef;
  itemId: ItemId;
  outQty: number;
  categoryLabel: string;
  retailText: string;
  buildingName: string;
  recipeName: string;
  era: number;
  fullFormula: string;
  rateMin: number;
  unlocked: boolean;
}

interface RecipeTableRowProps {
  row: PreparedRecipeRow;
  idx: number;
  lang: AppLanguage;
  eraPrefix: string;
  requiresWaterLabel: string;
  unlockedLabel: string;
  lockedLabel: string;
  onInspectRow: (rec: RecipeDef) => void;
}

const RecipeTableRow = React.memo<RecipeTableRowProps>(
  ({
    row,
    idx,
    lang,
    eraPrefix,
    requiresWaterLabel,
    unlockedLabel,
    lockedLabel,
    onInspectRow,
  }) => (
    <tr
      onClick={() => onInspectRow(row.rec)}
      className="hover:bg-[#242E38]/60 cursor-pointer transition-colors"
    >
      <td className="py-2.5 px-3 font-mono-num text-[#687580]">{idx + 1}</td>
      <td className="py-2.5 px-3 whitespace-nowrap">
        <div className="flex items-center gap-2">
          <ItemIcon itemId={row.itemId} size={18} className="shrink-0" />
          <div>
            <div className="font-medium text-[#E5E9EC]">
              {row.outQty}× {getItemName(row.itemId, lang)}
            </div>
            <div className="text-[11px] text-[#687580]">
              {row.categoryLabel}
              {row.retailText ? ` · ${row.retailText}` : ''}
            </div>
          </div>
        </div>
      </td>
      <td className="py-2.5 px-3 whitespace-nowrap">
        <div className="text-[#E5E9EC] font-medium">{row.buildingName}</div>
        <div className="text-[11px] text-[#687580]">
          {row.recipeName} · {eraPrefix} {row.era}
        </div>
      </td>
      <td className="py-2.5 px-3 font-mono-num text-[11px] text-[#9BA6AF] min-w-[260px]">
        {row.fullFormula}
      </td>
      <td className="py-2.5 px-3 text-right font-mono-num text-[#C49A57] whitespace-nowrap">
        <div>
          {row.rec.durationSec}s · {row.rateMin}/m
        </div>
        {row.rec.requiresWater && (
          <div className="text-[10px] text-[#687580]">{requiresWaterLabel}</div>
        )}
      </td>
      <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">
        <span className={row.unlocked ? 'text-[#78A987]' : 'text-[#C46F65]'}>
          {row.unlocked ? unlockedLabel : lockedLabel}
        </span>
      </td>
    </tr>
  )
);

export const LogicCenterView: React.FC<LogicCenterViewProps> = ({ state }) => {
  const { lang, t } = useI18n();
  const [viewMode, setViewMode] = useState<'explorer' | 'tree' | 'table'>('explorer');
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>('furnace_iron');
  const [filterCat, setFilterCat] = useState<'all' | ItemCategory>('all');
  const [onlyUnlocked, setOnlyUnlocked] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [recipeOverrides, setRecipeOverrides] = useState<Partial<Record<ItemId, string>>>({});

  const unlockAllTech = state.sandboxOptions.unlockAllTech;
  const unlockedTechCount = state.unlockedTechs.length;
  const unlockedTechSet = useMemo(
    () => new Set(state.unlockedTechs),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [unlockedTechCount]
  );

  const unlockedRecipeCount = useMemo(
    () => RECIPES.filter((r) => isRecipeAvailableFast(unlockAllTech, unlockedTechSet, r)).length,
    [unlockAllTech, unlockedTechSet]
  );

  const filteredRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return RECIPES.filter((rec) => {
      const outItemId = getRecipePrimaryOutput(rec);
      const outItem = ITEMS[outItemId];
      if (!outItem) return false;
      if (filterCat !== 'all' && outItem.category !== filterCat) return false;
      if (onlyUnlocked && !isRecipeAvailableFast(unlockAllTech, unlockedTechSet, rec)) return false;
      if (!q) return true;

      const bDef = BUILDINGS[rec.buildingId];
      const matchTexts = [
        getItemName(outItemId, lang),
        outItem.name,
        getRecipeName(rec.id, lang),
        rec.name,
        bDef ? getBuildingName(bDef.id, lang) : rec.buildingId,
        bDef?.name || '',
        ...rec.inputs.map((inp) => getItemName(inp.itemId, lang)),
        ...rec.inputs.map((inp) => ITEMS[inp.itemId]?.name || ''),
      ];
      return matchTexts.some((txt) => txt.toLowerCase().includes(q));
    }).sort((a, b) => {
      const itemA = ITEMS[getRecipePrimaryOutput(a)];
      const itemB = ITEMS[getRecipePrimaryOutput(b)];
      const catDiff = CATEGORY_ORDER[itemA.category] - CATEGORY_ORDER[itemB.category];
      if (catDiff !== 0) return catDiff;
      const eraA = BUILDINGS[a.buildingId]?.eraRequired || 1;
      const eraB = BUILDINGS[b.buildingId]?.eraRequired || 1;
      if (eraA !== eraB) return eraA - eraB;
      const nameDiff = getItemName(itemA.id, lang).localeCompare(getItemName(itemB.id, lang));
      if (nameDiff !== 0) return nameDiff;
      return RECIPES.indexOf(a) - RECIPES.indexOf(b);
    });
  }, [filterCat, onlyUnlocked, searchQuery, lang, unlockAllTech, unlockedTechSet]);

  const selectedRecipe = useMemo(
    () => RECIPES.find((r) => r.id === selectedRecipeId) || RECIPES[0],
    [selectedRecipeId]
  );
  const selectedItemId = getRecipePrimaryOutput(selectedRecipe);
  const selectedItem = ITEMS[selectedItemId] || ITEM_LIST[0];

  const producingRecipes = useMemo(
    () => getProducingRecipes(selectedItem.id),
    [selectedItem.id]
  );

  const { nodes: chainNodes, stages: chainStages } = useMemo(
    () => buildChainForRecipe(selectedRecipe, unlockAllTech, unlockedTechSet, recipeOverrides),
    [selectedRecipe, unlockAllTech, unlockedTechSet, recipeOverrides]
  );

  const formulaText = useMemo(
    () => buildFormulaForRecipe(selectedRecipe, lang, recipeOverrides),
    [selectedRecipe, lang, recipeOverrides]
  );

  const retailBuildings = useMemo(
    () => getRetailBuildings(selectedItem.id),
    [selectedItem.id]
  );
  const downstreamRecipes = useMemo(
    () => getConsumingRecipes(selectedItem.id),
    [selectedItem.id]
  );

  const categoryLabels = useMemo<Record<ItemCategory, string>>(
    () => ({
      raw: t('catRaw'),
      agriculture: t('catAgri'),
      processed: t('catProcessed'),
      manufactured: t('catManufactured'),
      consumer: t('catConsumer'),
    }),
    [t]
  );

  const tableRows = useMemo<PreparedRecipeRow[]>(() => {
    if (viewMode !== 'table') return [];
    return filteredRecipes.map((rec) => {
      const outObj = rec.outputs[0];
      const outItem = ITEMS[outObj.itemId];
      const bDef = BUILDINGS[rec.buildingId];
      const retail = getRetailBuildings(outObj.itemId);
      return {
        rec,
        itemId: outObj.itemId,
        outQty: outObj.qty,
        categoryLabel: categoryLabels[outItem.category],
        retailText:
          retail.length > 0 ? retail.map((rb) => getBuildingName(rb.id, lang)).join(', ') : '',
        buildingName: bDef ? getBuildingName(bDef.id, lang) : rec.buildingId,
        recipeName: getRecipeName(rec.id, lang),
        era: bDef?.eraRequired || 1,
        fullFormula: buildFormulaForRecipe(rec, lang, recipeOverrides),
        rateMin: Math.round(((outObj.qty * 60) / Math.max(0.1, rec.durationSec)) * 10) / 10,
        unlocked: isRecipeAvailableFast(unlockAllTech, unlockedTechSet, rec),
      };
    });
  }, [
    viewMode,
    filteredRecipes,
    categoryLabels,
    lang,
    recipeOverrides,
    unlockAllTech,
    unlockedTechSet,
  ]);

  const resetFilters = () => {
    setFilterCat('all');
    setOnlyUnlocked(false);
    setSearchQuery('');
  };

  const selectRecipe = useCallback((rec: RecipeDef) => {
    const outId = getRecipePrimaryOutput(rec);
    setSelectedRecipeId(rec.id);
    setRecipeOverrides((prev) => ({ ...prev, [outId]: rec.id }));
  }, []);

  const handleInspectTableRow = useCallback(
    (rec: RecipeDef) => {
      selectRecipe(rec);
      setViewMode('explorer');
    },
    [selectRecipe]
  );

  const selectItem = (itemId: ItemId) => {
    const producers = getProducingRecipes(itemId);
    if (producers.length === 0) return;
    const overrideId = recipeOverrides[itemId];
    const target = producers.find((r) => r.id === overrideId) || producers[0];
    setSelectedRecipeId(target.id);
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-[#101419] p-5 md:p-6">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#35414B] pb-4">
          <div>
            <div className="font-mono-num text-[11px] uppercase tracking-wider text-[#687580]">
              {t('logicKicker')}
            </div>
            <h1 className="font-tech text-xl font-semibold text-[#E5E9EC] mt-0.5">
              {t('logicTitle')}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs font-mono-num">
            <span className="text-[#9BA6AF]">
              {t('chainRecipesLabel')}: <span className="text-[#E5E9EC]">{RECIPES.length}</span>
            </span>
            <span className="text-[#9BA6AF]">
              {t('chainItemsLabel')}: <span className="text-[#E5E9EC]">{ITEM_LIST.length}</span>
            </span>
            <span className="text-[#9BA6AF]">
              {t('chainUnlockedRecipes')}:{' '}
              <span className="text-[#86B88A]">
                {unlockedRecipeCount}/{RECIPES.length}
              </span>
            </span>
          </div>
        </div>

        {/* Filter, Search & View Mode Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#171D24] border border-[#35414B] rounded-sm px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
            <div className="flex items-center border border-[#35414B] rounded-sm overflow-hidden text-[11px] shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('explorer')}
                className={`px-2.5 py-1.5 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  viewMode === 'explorer'
                    ? 'bg-[#242E38] text-[#86B88A] font-semibold'
                    : 'bg-[#101419] text-[#9BA6AF] hover:text-[#E5E9EC]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                {t('chainModeExplorer')}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('tree')}
                className={`px-2.5 py-1.5 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  viewMode === 'tree'
                    ? 'bg-[#242E38] text-[#86B88A] font-semibold'
                    : 'bg-[#101419] text-[#9BA6AF] hover:text-[#E5E9EC]'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" />
                {t('chainModeTree')}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-2.5 py-1.5 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  viewMode === 'table'
                    ? 'bg-[#242E38] text-[#86B88A] font-semibold'
                    : 'bg-[#101419] text-[#9BA6AF] hover:text-[#E5E9EC]'
                }`}
              >
                <ListFilter className="w-3.5 h-3.5" />
                {t('chainModeTable')}
              </button>
            </div>

            <div className="relative flex-1 min-w-[190px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-[#687580] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('chainSearchPlaceholder')}
                className="w-full bg-[#101419] border border-[#35414B] rounded-sm pl-8 pr-3 py-1.5 text-xs text-[#E5E9EC] placeholder:text-[#687580] focus:outline-none focus:border-[#86B88A]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center border border-[#35414B] rounded-sm overflow-hidden text-[11px]">
              {(
                [
                  { id: 'all', label: t('all') },
                  { id: 'raw', label: t('catRaw') },
                  { id: 'agriculture', label: t('catAgri') },
                  { id: 'processed', label: t('catProcessed') },
                  { id: 'manufactured', label: t('catManufactured') },
                  { id: 'consumer', label: t('catConsumer') },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setFilterCat(cat.id)}
                  className={`px-2.5 py-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    filterCat === cat.id
                      ? 'bg-[#242E38] text-[#86B88A] font-semibold'
                      : 'bg-[#101419] text-[#9BA6AF] hover:text-[#E5E9EC]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setOnlyUnlocked((v) => !v)}
              className={`px-3 py-1.5 rounded-sm border text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                onlyUnlocked
                  ? 'bg-[#242E38] border-[#86B88A] text-[#86B88A]'
                  : 'bg-[#101419] border-[#35414B] text-[#9BA6AF] hover:text-[#E5E9EC]'
              }`}
            >
              {onlyUnlocked ? t('chainUnlockedOnly') : t('chainAllRecipes')}
            </button>
          </div>
        </div>

        {viewMode === 'tree' ? (
          <ProductionTreeView state={state} />
        ) : viewMode === 'table' ? (
          <div className="space-y-5">
            {/* Complete Recipes & Chains Table */}
            <div className="bg-[#1D252D] border border-[#35414B] rounded-sm overflow-hidden">
              <div className="px-4 py-2.5 bg-[#171D24] border-b border-[#35414B] flex items-center justify-between text-xs font-medium text-[#9BA6AF]">
                <span>{t('chainModeTable')}</span>
                <span className="font-mono-num text-[11px] text-[#687580]">
                  {filteredRecipes.length}/{RECIPES.length}
                </span>
              </div>

              {filteredRecipes.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className="text-xs text-[#9BA6AF]">{t('chainNoSearchMatch')}</p>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-3 py-1.5 rounded-sm bg-[#242E38] hover:bg-[#35414B] border border-[#35414B] text-xs text-[#E5E9EC] cursor-pointer"
                  >
                    {t('chainClearFilters')}
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#101419]/60 border-b border-[#35414B] text-[#9BA6AF]">
                      <tr>
                        <th className="py-2.5 px-3 font-medium w-10">#</th>
                        <th className="py-2.5 px-3 font-medium">{t('chainOutputCol')}</th>
                        <th className="py-2.5 px-3 font-medium">{t('chainFacilityCol')}</th>
                        <th className="py-2.5 px-3 font-medium">{t('chainFormulaTitle')}</th>
                        <th className="py-2.5 px-3 font-medium text-right">{t('chainRateCol')}</th>
                        <th className="py-2.5 px-3 font-medium text-right">{t('chainStatusCol')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#35414B]">
                      {tableRows.map((row, idx) => (
                        <RecipeTableRow
                          key={row.rec.id}
                          row={row}
                          idx={idx}
                          lang={lang}
                          eraPrefix={t('eraPrefix')}
                          requiresWaterLabel={t('chainRequiresWater')}
                          unlockedLabel={t('unlocked')}
                          lockedLabel={t('locked')}
                          onInspectRow={handleInspectTableRow}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Power, Water & Research Facilities Reference */}
            <div className="bg-[#1D252D] border border-[#35414B] rounded-sm overflow-hidden">
              <div className="px-4 py-2.5 bg-[#171D24] border-b border-[#35414B] flex items-center justify-between text-xs font-medium text-[#9BA6AF]">
                <span>{t('chainUtilitiesTitle')}</span>
                <span className="font-mono-num text-[11px] text-[#687580]">
                  {UTILITY_FACILITY_IDS.length}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#101419]/60 border-b border-[#35414B] text-[#9BA6AF]">
                    <tr>
                      <th className="py-2 px-3 font-medium">{t('chainFacilityCol')}</th>
                      <th className="py-2 px-3 font-medium">{t('chainUtilityInputs')}</th>
                      <th className="py-2 px-3 font-medium">{t('chainUtilityOutput')}</th>
                      <th className="py-2 px-3 font-medium text-right">{t('eraPrefix')}</th>
                      <th className="py-2 px-3 font-medium text-right">{t('chainStatusCol')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#35414B]">
                    {UTILITY_FACILITY_IDS.map((bId) => {
                      const bDef = BUILDINGS[bId];
                      if (!bDef) return null;
                      const unlocked = isBuildingAvailableFast(unlockAllTech, unlockedTechSet, bDef);

                      let reqText = t('chainOpenTerrainReq');
                      if (bDef.powerFuelItem) {
                        const fuelName = getItemName(bDef.powerFuelItem, lang);
                        reqText = bDef.waterDemandL > 0 ? `${fuelName} + ${t('water')}` : fuelName;
                      } else if (bDef.requiresWaterShore) reqText = t('chainShorelineReq');
                      else if (bDef.waterDemandL > 0) reqText = t('chainWaterReqOnly');
                      else if (bDef.allowsMountain) reqText = t('chainHillBonusReq');

                      const outParts: string[] = [];
                      if (bDef.powerOutputMW) outParts.push(`${bDef.powerOutputMW} MW`);
                      if (bDef.waterOutputL) outParts.push(`${bDef.waterOutputL} L/s`);
                      if (bDef.researchPerMin) outParts.push(`${bDef.researchPerMin} RP/min`);

                      return (
                        <tr key={bId} className="hover:bg-[#242E38]/40">
                          <td className="py-2 px-3 font-medium text-[#E5E9EC]">
                            {getBuildingName(bId, lang)}
                          </td>
                          <td className="py-2 px-3 text-[#9BA6AF]">{reqText}</td>
                          <td className="py-2 px-3 font-mono-num text-[#86B88A]">
                            {outParts.join(' · ')}
                          </td>
                          <td className="py-2 px-3 text-right font-mono-num text-[#C49A57]">
                            {bDef.eraRequired}
                          </td>
                          <td className="py-2 px-3 text-right font-mono-num">
                            <span className={unlocked ? 'text-[#78A987]' : 'text-[#C46F65]'}>
                              {unlocked ? t('unlocked') : t('locked')}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          /* 2-Pane Chain Explorer Workstation (All 51 Recipes) */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Complete Recipe Directory (All 51) */}
            <div className="lg:col-span-4 bg-[#1D252D] border border-[#35414B] rounded-sm overflow-hidden">
              <div className="px-4 py-2.5 bg-[#171D24] border-b border-[#35414B] flex items-center justify-between text-xs font-medium text-[#9BA6AF]">
                <span>{t('chainProducersTitle')}</span>
                <span className="font-mono-num text-[11px] text-[#687580]">
                  {filteredRecipes.length}/{RECIPES.length}
                </span>
              </div>

              {filteredRecipes.length === 0 ? (
                <div className="p-6 text-center space-y-3">
                  <p className="text-xs text-[#9BA6AF]">{t('chainNoSearchMatch')}</p>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-3 py-1.5 rounded-sm bg-[#242E38] hover:bg-[#35414B] border border-[#35414B] text-xs text-[#E5E9EC] cursor-pointer"
                  >
                    {t('chainClearFilters')}
                  </button>
                </div>
              ) : (
                <div className="max-h-[72vh] overflow-y-auto divide-y divide-[#35414B]">
                  {filteredRecipes.map((rec) => {
                    const outObj = rec.outputs[0];
                    const item = ITEMS[outObj.itemId];
                    const bDef = BUILDINGS[rec.buildingId];
                    const active = rec.id === selectedRecipe.id;
                    const unlocked = isRecipeAvailableFast(unlockAllTech, unlockedTechSet, rec);
                    const era = bDef?.eraRequired || 1;

                    return (
                      <ExplorerRecipeButton
                        key={rec.id}
                        rec={rec}
                        itemId={item.id}
                        lang={lang}
                        buildingName={bDef ? getBuildingName(bDef.id, lang) : rec.buildingId}
                        recipeName={getRecipeName(rec.id, lang)}
                        era={era}
                        active={active}
                        unlocked={unlocked}
                        stock={state.globalStock[item.id] || 0}
                        eraPrefix={t('eraPrefix')}
                        lockedLabel={t('locked')}
                        onSelect={selectRecipe}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Production Chain Workstation */}
            <div className="lg:col-span-8 bg-[#1D252D] border border-[#35414B] rounded-sm overflow-hidden">
              {/* Selected Item Header */}
              <div className="px-5 py-4 border-b border-[#35414B] bg-[#171D24] flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-num text-[#9BA6AF]">
                    <ItemIcon itemId={selectedItem.id} size={18} className="shrink-0" />
                    <span className="text-[#C49A57]">{categoryLabels[selectedItem.category]}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {t('unitPrice')} $
                      {(state.market[selectedItem.id]?.currentPrice ?? selectedItem.basePrice).toFixed(1)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {t('inStock')}: {state.globalStock[selectedItem.id] || 0}
                    </span>
                  </div>
                  <h2 className="font-tech text-lg font-semibold text-[#E5E9EC]">
                    {getItemName(selectedItem.id, lang)}
                    <span className="text-sm font-normal text-[#9BA6AF] ml-2">
                      ({BUILDINGS[selectedRecipe.buildingId]
                        ? getBuildingName(selectedRecipe.buildingId, lang)
                        : selectedRecipe.buildingId}
                      )
                    </span>
                  </h2>
                  <p className="text-xs text-[#9BA6AF] leading-relaxed">
                    {getItemDesc(selectedItem.id, lang)}
                  </p>

                  {retailBuildings.length > 0 && (
                    <div className="text-xs text-[#9BA6AF] pt-1">
                      <span className="text-[#C49A57] font-medium">{t('chainSoldInLabel')}: </span>
                      <span className="text-[#E5E9EC]">
                        {retailBuildings.map((rb) => getBuildingName(rb.id, lang)).join(' · ')}
                      </span>
                    </div>
                  )}

                  {(() => {
                    const fueledPlants = FUELED_PLANTS_MAP[selectedItem.id] || EMPTY_BUILDINGS;
                    if (fueledPlants.length === 0) return null;
                    return (
                      <div className="text-xs text-[#9BA6AF] pt-0.5">
                        <span className="text-[#C49A57] font-medium">{t('chainAlsoFuels')}: </span>
                        <span className="text-[#E5E9EC]">
                          {fueledPlants.map((p) => getBuildingName(p.id, lang)).join(' · ')}
                        </span>
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="p-5 space-y-5">
                {/* Full Untruncated Formula Summary */}
                <div className="bg-[#101419] border border-[#35414B] rounded-sm p-3.5 space-y-1.5">
                  <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#687580]">
                    {t('chainFormulaTitle')}
                  </div>
                  <div className="text-xs md:text-sm font-mono-num text-[#E5E9EC] leading-relaxed break-words">
                    {formulaText}
                  </div>
                </div>

                {/* Producing Recipes Selector & Specs */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-[#9BA6AF]">
                    {t('chainProducersTitle')} ({producingRecipes.length})
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {producingRecipes.map((rec) => {
                      const bDef = BUILDINGS[rec.buildingId];
                      const isActive = selectedRecipe.id === rec.id;
                      const unlocked = isRecipeAvailableFast(unlockAllTech, unlockedTechSet, rec);
                      const reqTech = getRecipeRequiredTech(rec);
                      const outObj =
                        rec.outputs.find((o) => o.itemId === selectedItem.id) || rec.outputs[0];
                      const outQty = outObj?.qty || 1;
                      const rateMin =
                        Math.round(((outQty * 60) / Math.max(0.1, rec.durationSec)) * 10) / 10;

                      return (
                        <button
                          key={rec.id}
                          type="button"
                          onClick={() => selectRecipe(rec)}
                          className={`text-left p-3 rounded-sm border transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#242E38] border-[#86B88A]'
                              : 'bg-[#171D24] border-[#35414B] hover:border-[#687580]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#E5E9EC]">
                              {bDef ? getBuildingName(bDef.id, lang) : rec.buildingId}
                            </span>
                            <span
                              className={`flex items-center gap-1 font-mono-num text-[11px] ${
                                unlocked ? 'text-[#78A987]' : 'text-[#C46F65]'
                              }`}
                            >
                              {unlocked ? (
                                <Unlock className="w-3 h-3" />
                              ) : (
                                <Lock className="w-3 h-3" />
                              )}
                              {unlocked ? t('unlocked') : t('locked')}
                            </span>
                          </div>

                          <div className="text-[11px] text-[#9BA6AF] mt-1">
                            {getRecipeName(rec.id, lang)}
                          </div>

                          <div className="mt-2 pt-2 border-t border-[#35414B] text-[11px] font-mono-num space-y-1">
                            <div className="text-[#E5E9EC]">
                              {rec.inputs.length === 0
                                ? t('chainRawDeposit')
                                : rec.inputs
                                    .map((i) => `${i.qty}× ${getItemName(i.itemId, lang)}`)
                                    .join(' + ')}{' '}
                              → {outQty}× {getItemName(selectedItem.id, lang)}
                            </div>
                            <div className="text-[#687580] flex flex-wrap items-center gap-x-2">
                              <span className="text-[#C49A57]">
                                {rec.durationSec}s ({rateMin}/min)
                              </span>
                              {(rec.requiresWater || (bDef?.waterDemandL || 0) > 0) && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{t('chainRequiresWater')}</span>
                                </>
                              )}
                              {bDef && bDef.powerDemandMW > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{bDef.powerDemandMW} MW</span>
                                </>
                              )}
                            </div>
                            {reqTech && TECH_MAP[reqTech] && (
                              <div className="text-[#9BA6AF]">
                                {t('prerequisites')}: {getTechName(reqTech, lang)}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Full Multi-Stage Visual Production Chain */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-[#9BA6AF]">{t('chainFlowTitle')}</div>
                  <div className="bg-[#101419] border border-[#35414B] rounded-sm p-4 overflow-x-auto">
                    <div className="flex items-stretch gap-3 min-w-max">
                      {chainStages.map((stageNodes, stageIdx) => (
                        <React.Fragment key={stageIdx}>
                          <div className="flex flex-col justify-center gap-2.5 w-52 shrink-0">
                            <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#687580] border-b border-[#35414B] pb-1">
                              {t('chainStageCol')} {stageIdx + 1}
                            </div>
                            {stageNodes.map((node) => {
                              const isTarget = node.itemId === selectedItem.id;
                              const targetItem = ITEMS[node.itemId];
                              return (
                                <div
                                  key={`${node.itemId}_${node.recipe.id}`}
                                  className={`p-2.5 rounded-sm border ${
                                    isTarget
                                      ? 'bg-[#242E38] border-[#86B88A]'
                                      : 'bg-[#1D252D] border-[#35414B]'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1.5 text-[11px] font-mono-num text-[#C49A57]">
                                    <span className="truncate">
                                      {getBuildingName(node.building.id, lang)}
                                    </span>
                                    <span>{node.recipe.durationSec}s</span>
                                  </div>

                                  {node.inputs.length > 0 ? (
                                    <div className="mt-1.5 space-y-0.5 text-[11px] text-[#9BA6AF]">
                                      {node.inputs.map((inp) => (
                                        <div key={inp.itemId} className="flex items-center gap-1">
                                          <span className="font-mono-num text-[#687580]">
                                            {inp.qty}×
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => selectItem(inp.itemId)}
                                            className="text-left text-[#9BA6AF] hover:text-[#86B88A] hover:underline cursor-pointer truncate"
                                          >
                                            {getItemName(inp.itemId, lang)}
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <div className="mt-1.5 text-[11px] text-[#687580]">
                                      {t('chainRawDeposit')}
                                    </div>
                                  )}

                                  <div className="mt-2 pt-1.5 border-t border-[#35414B] flex items-center justify-between gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => selectItem(node.itemId)}
                                      className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer group"
                                    >
                                      <span
                                        className="w-2 h-2 shrink-0"
                                        style={{ backgroundColor: targetItem?.color || '#86B88A' }}
                                      />
                                      <span
                                        className={`text-xs font-semibold truncate ${
                                          isTarget
                                            ? 'text-[#86B88A]'
                                            : 'text-[#E5E9EC] group-hover:text-[#86B88A]'
                                        }`}
                                      >
                                        {node.outputQty}× {getItemName(node.itemId, lang)}
                                      </span>
                                    </button>
                                    <span className="font-mono-num text-[10px] text-[#687580] shrink-0">
                                      {node.ratePerMin}/m
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {(stageIdx < chainStages.length - 1 || retailBuildings.length > 0) && (
                            <div className="flex items-center justify-center px-0.5 text-[#687580] shrink-0">
                              <ArrowRight className="w-4 h-4" />
                            </div>
                          )}
                        </React.Fragment>
                      ))}

                      {retailBuildings.length > 0 && (
                        <div className="flex flex-col justify-center gap-2.5 w-48 shrink-0">
                          <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#687580] border-b border-[#35414B] pb-1">
                            {t('chainRetailStage')}
                          </div>
                          <div className="p-2.5 rounded-sm border border-[#C49A57]/60 bg-[#1D252D] space-y-1.5">
                            <div className="text-[11px] text-[#C49A57] font-medium">
                              {t('chainSoldInLabel')}
                            </div>
                            {retailBuildings.map((rb) => (
                              <div
                                key={rb.id}
                                className="text-xs font-medium text-[#E5E9EC] flex items-center justify-between gap-2"
                              >
                                <span className="truncate">{getBuildingName(rb.id, lang)}</span>
                                <span className="font-mono-num text-[10px] text-[#687580] shrink-0">
                                  {t('eraPrefix')} {rb.eraRequired}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Stage-by-Stage Table */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-[#9BA6AF]">
                    {t('chainBreakdownTitle')}
                  </div>
                  <div className="border border-[#35414B] rounded-sm overflow-x-auto bg-[#171D24]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#35414B] text-[#9BA6AF] bg-[#101419]/60">
                        <tr>
                          <th className="py-2 px-3 font-medium">{t('chainStageCol')}</th>
                          <th className="py-2 px-3 font-medium">{t('chainFacilityCol')}</th>
                          <th className="py-2 px-3 font-medium">{t('chainInputsCol')}</th>
                          <th className="py-2 px-3 font-medium">{t('chainOutputCol')}</th>
                          <th className="py-2 px-3 font-medium text-right">{t('chainRateCol')}</th>
                          <th className="py-2 px-3 font-medium text-right">
                            {t('chainStatusCol')}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#35414B]">
                        {chainNodes.map((node) => (
                          <tr
                            key={`row_${node.itemId}_${node.recipe.id}`}
                            className="hover:bg-[#242E38]/50"
                          >
                            <td className="py-2 px-3 font-mono-num text-[#687580]">
                              {node.stage + 1}
                            </td>
                            <td className="py-2 px-3 text-[#E5E9EC] font-medium">
                              {getBuildingName(node.building.id, lang)}
                              {node.alternateCount > 1 && (
                                <span className="block text-[10px] text-[#687580] font-normal">
                                  {t('chainAlternateNote')}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-[#9BA6AF]">
                              {node.inputs.length === 0 ? (
                                <span className="text-[#687580]">{t('chainRawDeposit')}</span>
                              ) : (
                                <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                                  {node.inputs.map((inp, idx) => (
                                    <React.Fragment key={inp.itemId}>
                                      {idx > 0 && <span className="text-[#687580]">+</span>}
                                      <button
                                        type="button"
                                        onClick={() => selectItem(inp.itemId)}
                                        className="font-mono-num text-[#E5E9EC] hover:text-[#86B88A] hover:underline cursor-pointer"
                                      >
                                        {inp.qty}× {getItemName(inp.itemId, lang)}
                                      </button>
                                    </React.Fragment>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-3">
                              <button
                                type="button"
                                onClick={() => selectItem(node.itemId)}
                                className="font-mono-num text-[#86B88A] hover:underline cursor-pointer"
                              >
                                {node.outputQty}× {getItemName(node.itemId, lang)}
                              </button>
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num text-[#C49A57] whitespace-nowrap">
                              {node.recipe.durationSec}s · {node.ratePerMin}/m
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num whitespace-nowrap">
                              <span
                                className={node.unlocked ? 'text-[#78A987]' : 'text-[#C46F65]'}
                              >
                                {node.unlocked ? t('unlocked') : t('locked')}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Downstream Usage */}
                <div className="space-y-2 border-t border-[#35414B] pt-4">
                  <div className="text-xs font-medium text-[#9BA6AF]">{t('chainUsedInTitle')}</div>
                  {downstreamRecipes.length === 0 ? (
                    <p className="text-xs text-[#687580]">{t('chainNotUsedFurther')}</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {downstreamRecipes.map((rec) => {
                        const outItemId = rec.outputs[0]?.itemId;
                        if (!outItemId) return null;
                        const outItem = ITEMS[outItemId];
                        const bDef = BUILDINGS[rec.buildingId];
                        return (
                          <button
                            key={`down_${rec.id}`}
                            type="button"
                            onClick={() => selectRecipe(rec)}
                            className="flex items-center justify-between gap-2 p-2.5 rounded-sm bg-[#171D24] border border-[#35414B] hover:border-[#86B88A] text-left cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2 h-2 shrink-0"
                                style={{ backgroundColor: outItem?.color || '#86B88A' }}
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-[#E5E9EC] truncate">
                                  {getItemName(outItemId, lang)}
                                </div>
                                <div className="text-[11px] text-[#687580] truncate">
                                  {bDef ? getBuildingName(bDef.id, lang) : rec.buildingId}
                                </div>
                              </div>
                            </div>
                            <ArrowRight className="w-3.5 h-3.5 text-[#687580] shrink-0" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
