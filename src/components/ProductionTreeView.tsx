import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Lock,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Unlock,
} from 'lucide-react';
import { BUILDINGS } from '../data/buildings';
import { EXPANSION_REGIONS } from '../data/expansions';
import { ITEMS } from '../data/items';
import { RECIPES, machines, recipeEra, offshoreRecipes } from '../data/productionCatalog';
import { getMachineSpeedMultiplier } from '../engine/placement';
import { getLayoutCache } from '../engine/stateCache';
import { getBuildingName, getItemName, getRecipeName, getTechName } from '../i18n/gameContent';
import { useI18n } from '../i18n/translations';
import { AppLanguage, ExpansionRegionId, GameState, ItemId, RecipeDef } from '../types/game';
import { ItemIcon } from './ItemIcon';

interface ProductionTreeViewProps {
  state: GameState;
}

interface TreeNode {
  key: string;
  itemId: ItemId;
  recipe: RecipeDef | null;
  stage: number;
  columnX: number;
  rowY: number;
  inputs: { itemId: ItemId; qty: number }[];
  outputs: { itemId: ItemId; qty: number }[];
}

interface TreeEdge {
  id: string;
  fromKey: string;
  toKey: string;
  itemId: ItemId;
  qty: number;
}

const FINAL_PRODUCT_ITEMS: ItemId[] = [
  'quantum_core',
  'quantum_processor',
  'fusion_core',
  'industrial_robot',
  'advanced_reactor',
];

const REGION_ROOT_ITEMS: Record<ExpansionRegionId, ItemId> = {
  copper_highlands: 'conductive_solution',
  azure_caverns: 'high_capacity_energy_cell',
  obsidian_basin: 'voltarite_energy_cell',
  nova_frontier: 'advanced_reactor',
};

const NODE_W = 228;
const NODE_H = 104;
const COL_GAP = 86;
const ROW_GAP = 26;

function pickPrimaryRecipe(itemId: ItemId, machine: string): RecipeDef | null {
  const candidates = RECIPES.filter((r) => r.outputs.some((o) => o.itemId === itemId));
  if (candidates.length === 0) return null;
  const preferred = candidates.find(r => r.buildingId === machine);
  if (preferred) return preferred;
  // Prefer recipe where primary output is first output
  return candidates.find((r) => r.outputs[0]?.itemId === itemId) || candidates[0];
}

function buildProductionGraph(rootItemId: ItemId, machine: string): {
  nodes: TreeNode[];
  edges: TreeEdge[];
  width: number;
  height: number;
  maxStage: number;
} {
  const rawNodes = new Map<
    ItemId,
    {
      itemId: ItemId;
      recipe: RecipeDef | null;
      stage: number;
      inputs: { itemId: ItemId; qty: number }[];
      outputs: { itemId: ItemId; qty: number }[];
    }
  >();
  const visiting = new Set<ItemId>();

  const visit = (itemId: ItemId): number => {
    const existing = rawNodes.get(itemId);
    if (existing) return existing.stage;
    if (visiting.has(itemId)) return 0;
    visiting.add(itemId);

    const recipe = pickPrimaryRecipe(itemId, machine);
    if (!recipe || recipe.inputs.length === 0) {
      rawNodes.set(itemId, {
        itemId,
        recipe,
        stage: 0,
        inputs: [],
        outputs: recipe ? recipe.outputs : [{ itemId, qty: 1 }],
      });
      visiting.delete(itemId);
      return 0;
    }

    let maxChildStage = -1;
    for (const inp of recipe.inputs) {
      const st = visit(inp.itemId);
      if (st > maxChildStage) maxChildStage = st;
    }

    const stage = maxChildStage + 1;
    rawNodes.set(itemId, {
      itemId,
      recipe,
      stage,
      inputs: recipe.inputs,
      outputs: recipe.outputs,
    });
    visiting.delete(itemId);
    return stage;
  };

  visit(rootItemId);

  const stageBuckets = new Map<number, typeof rawNodes extends Map<ItemId, infer V> ? V[] : never>();
  let maxStage = 0;
  for (const node of rawNodes.values()) {
    maxStage = Math.max(maxStage, node.stage);
    const arr = stageBuckets.get(node.stage) || [];
    arr.push(node);
    stageBuckets.set(node.stage, arr);
  }

  // Sort nodes inside each column for tidy edge flow
  const maxRows = Math.max(
    1,
    ...Array.from(stageBuckets.values()).map((arr) => arr.length)
  );
  const totalCanvasH = Math.max(380, maxRows * (NODE_H + ROW_GAP) + 80);

  const nodes: TreeNode[] = [];
  const nodeByItem = new Map<ItemId, TreeNode>();

  for (let stage = 0; stage <= maxStage; stage++) {
    const colItems = (stageBuckets.get(stage) || []).sort((a, b) =>
      a.itemId.localeCompare(b.itemId)
    );
    const colH = colItems.length * NODE_H + Math.max(0, colItems.length - 1) * ROW_GAP;
    const startY = Math.max(36, (totalCanvasH - colH) / 2);

    colItems.forEach((n, idx) => {
      const node: TreeNode = {
        key: n.itemId,
        itemId: n.itemId,
        recipe: n.recipe,
        stage,
        columnX: 40 + stage * (NODE_W + COL_GAP),
        rowY: startY + idx * (NODE_H + ROW_GAP),
        inputs: n.inputs,
        outputs: n.outputs,
      };
      nodes.push(node);
      nodeByItem.set(n.itemId, node);
    });
  }

  const edges: TreeEdge[] = [];
  for (const node of nodes) {
    for (const inp of node.inputs) {
      if (nodeByItem.has(inp.itemId)) {
        edges.push({
          id: `${inp.itemId}->${node.itemId}`,
          fromKey: inp.itemId,
          toKey: node.itemId,
          itemId: inp.itemId,
          qty: inp.qty,
        });
      }
    }
  }

  const width = Math.max(760, 80 + (maxStage + 1) * NODE_W + maxStage * COL_GAP);
  return { nodes, edges, width, height: totalCanvasH, maxStage };
}

const PRODUCTION_MACHINES = [...new Set(RECIPES.map(recipe => recipe.buildingId))].map(id => machines[id]);
const seaProducts = new Set(offshoreRecipes.map(r => r.outputs[0].itemId));

interface ProductionTreeEdgesSvgProps {
  edges: TreeEdge[];
  nodeMap: Map<string, TreeNode>;
  width: number;
  height: number;
  selectedItemId: ItemId;
}

const ProductionTreeEdgesSvg = React.memo<ProductionTreeEdgesSvgProps>(
  ({ edges, nodeMap, width, height, selectedItemId }) => (
    <svg width={width} height={height} className="absolute inset-0 pointer-events-none">
      {edges.map((edge) => {
        const fromNode = nodeMap.get(edge.fromKey);
        const toNode = nodeMap.get(edge.toKey);
        if (!fromNode || !toNode) return null;

        const x1 = fromNode.columnX + NODE_W;
        const y1 = fromNode.rowY + NODE_H / 2;
        const x2 = toNode.columnX;
        const y2 = toNode.rowY + NODE_H / 2;
        const cx1 = x1 + COL_GAP * 0.45;
        const cx2 = x2 - COL_GAP * 0.45;

        const isHighlighted = selectedItemId === edge.toKey || selectedItemId === edge.fromKey;
        const strokeCol = isHighlighted ? 'var(--color-signal)' : 'var(--color-line)';
        const midX = (x1 + x2) / 2;
        const midY = (y1 + y2) / 2;

        return (
          <g key={edge.id}>
            <path
              d={`M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`}
              fill="none"
              stroke={strokeCol}
              strokeWidth={isHighlighted ? 2.2 : 1.4}
            />
            <circle cx={x2} cy={y2} r="3" fill={strokeCol} />
            <rect
              x={midX - 14}
              y={midY - 9}
              width="28"
              height="18"
              rx="2"
              fill="#18110e"
              stroke={strokeCol}
              strokeWidth="1"
            />
            <text
              x={midX}
              y={midY + 3.5}
              textAnchor="middle"
              fontSize="10"
              fontFamily="IBM Plex Mono, monospace"
              fill={isHighlighted ? 'var(--color-signal)' : 'var(--color-signal)'}
            >
              {edge.qty}×
            </text>
          </g>
        );
      })}
    </svg>
  )
);

interface TreeNodeCardProps {
  node: TreeNode;
  isSelected: boolean;
  isRoot: boolean;
  stock: number;
  lang: AppLanguage;
  rawDepositLabel: string;
  inStockLabel: string;
  onSelectNode: (itemId: ItemId) => void;
}

const TreeNodeCard = React.memo<TreeNodeCardProps>(
  ({ node, isSelected, isRoot, stock, lang, rawDepositLabel, inStockLabel, onSelectNode }) => {
    const bDef = node.recipe ? machines[node.recipe.buildingId] : null;
    const outObj = node.outputs.find((o) => o.itemId === node.itemId) || node.outputs[0];
    const outQty = outObj?.qty || 1;
    const rateMin = node.recipe
      ? Math.round(((outQty * 60) / Math.max(0.1, node.recipe.durationSec)) * 10) / 10
      : 0;

    return (
      <button
        type="button"
        onClick={() => onSelectNode(node.itemId)}
        style={{
          left: `${node.columnX}px`,
          top: `${node.rowY}px`,
          width: `${NODE_W}px`,
          height: `${NODE_H}px`,
        }}
        className={`absolute text-left p-2.5 rounded-lg border transition-colors flex flex-col justify-between cursor-pointer ${
          isSelected
            ? 'bg-raised border-signal'
            : isRoot
            ? 'bg-panel border-signal'
            : 'bg-deck border-line hover:border-dim'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ItemIcon itemId={node.itemId} size={22} className="shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-ice truncate">
                {getItemName(node.itemId, lang)}
              </div>
              <div className="text-[10px] text-signal truncate">
                {bDef ? getBuildingName(bDef.id, lang) : rawDepositLabel}
              </div>
            </div>
          </div>
          <span className="font-mono-num text-[10px] text-dim shrink-0">
            S{node.stage + 1}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-line/60 font-mono-num text-[10px]">
          <span className="text-success">
            {outQty}× / {node.recipe ? `${node.recipe.durationSec}s` : '—'}
          </span>
          <span className="text-mist">{rateMin > 0 ? `${rateMin}/m` : ''}</span>
          <span className="text-ice">
            {inStockLabel}: {stock}
          </span>
        </div>
      </button>
    );
  }
);

export const ProductionTreeView: React.FC<ProductionTreeViewProps> = ({ state }) => {
  const { lang, t } = useI18n();
  const sv = lang === 'sv';

  const [rootItemId, setRootItemId] = useState<ItemId>('quantum_processor');
  const [selectedItemId, setSelectedItemId] = useState<ItemId>('quantum_processor');
  const [regionFilter, setRegionFilter] = useState<'all' | 'sea' | ExpansionRegionId>('all');
  const [machineFilter, setMachineFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Pan & Zoom state
  const [zoom, setZoom] = useState(0.86);
  const [pan, setPan] = useState({ x: 16, y: 12 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  const selectableItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return Object.values(ITEMS).filter((it) => {
      const hasProducer = RECIPES.some((r) => r.outputs.some((o) => o.itemId === it.id));
      if (!hasProducer) return false;
      if (regionFilter === 'sea' ? !seaProducts.has(it.id) : regionFilter !== 'all' && it.regionId !== regionFilter) return false;
      if (machineFilter !== 'all') {
        const usedByMachine = RECIPES.some(
          (r) =>
            r.buildingId === machineFilter &&
            (r.outputs.some((o) => o.itemId === it.id) ||
              r.inputs.some((i) => i.itemId === it.id))
        );
        if (!usedByMachine) return false;
      }
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        getItemName(it.id, lang).toLowerCase().includes(q) ||
        it.id.toLowerCase().includes(q)
      );
    });
  }, [lang, machineFilter, regionFilter, searchQuery]);

  const graph = useMemo(() => buildProductionGraph(rootItemId, machineFilter), [rootItemId, machineFilter]);

  const nodeMap = useMemo(() => {
    const m = new Map<string, TreeNode>();
    for (const n of graph.nodes) m.set(n.key, n);
    return m;
  }, [graph.nodes]);

  const activeNode = nodeMap.get(selectedItemId) || nodeMap.get(rootItemId) || graph.nodes[0];
  const activeRecipe = activeNode?.recipe || null;
  const activeBuilding = activeRecipe ? machines[activeRecipe.buildingId] : null;

  const downstreamUsage = useMemo(() => {
    if (!activeNode) return [];
    return RECIPES.filter((r) => r.inputs.some((i) => i.itemId === activeNode.itemId));
  }, [activeNode]);

  const selectRoot = (itemId: ItemId) => {
    setRootItemId(itemId);
    setSelectedItemId(itemId);
    setPan({ x: 16, y: 12 });
  };

  const resetView = () => {
    setZoom(0.86);
    setPan({ x: 16, y: 12 });
  };

  const activeBuiltCount = (() => {
    if (!activeRecipe) return 0;
    if (activeRecipe.id.startsWith('sea/')) {
      return state.maritime?.buildings.filter(b => b.kind === activeRecipe.buildingId &&
        b.output === activeRecipe.outputs[0].itemId).length ?? 0;
    }
    const completed = getLayoutCache(state).completedNonInfra;
    let count = 0;
    for (const b of completed) {
      if (b.defId === activeRecipe.buildingId && (!b.recipeId || b.recipeId === activeRecipe.id)) {
        count++;
      }
    }
    return count;
  })();

  const prodRate = state.itemProdRates?.[activeNode?.itemId || rootItemId] || 0;
  const consRate = state.itemConsRates?.[activeNode?.itemId || rootItemId] || 0;

  return (
    <div className="space-y-4">
      {/* Final Product Quick Selectors + Filters */}
      <div className="bg-deck border border-line rounded-lg p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono-num text-[10px] uppercase tracking-wider text-dim mr-1">
              {t('treeFinalProducts')}:
            </span>
            {FINAL_PRODUCT_ITEMS.map((itemId) => {
              const active = rootItemId === itemId;
              return (
                <button
                  key={itemId}
                  type="button"
                  onClick={() => selectRoot(itemId)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? 'bg-raised border-signal text-signal font-semibold'
                      : 'bg-base border-line text-ice hover:border-signal'
                  }`}
                >
                  <ItemIcon itemId={itemId} size={15} />
                  <span>{getItemName(itemId, lang)}</span>
                </button>
              );
            })}
          </div>

          {/* Search & Dropdown filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-44">
              <Search className="w-3.5 h-3.5 text-dim absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('treeSearchPlaceholder')}
                className="w-full bg-base border border-line rounded-lg pl-7 pr-2 py-1 text-xs text-ice placeholder:text-dim focus:outline-none focus:border-signal"
              />
            </div>

            <select
              value={regionFilter}
              onChange={(e) => {
                const val = e.target.value as 'all' | 'sea' | ExpansionRegionId;
                setRegionFilter(val);
                if (val !== 'all') {
                  setMachineFilter('all');
                  setSearchQuery('');
                  selectRoot(val === 'sea' ? 'quantum_core' : REGION_ROOT_ITEMS[val]);
                }
              }}
              className="bg-base border border-line rounded-lg px-2 py-1 text-xs text-ice focus:outline-none focus:border-signal"
            >
              <option value="all">{t('treeAllRegions')}</option>
              <option value="sea">{sv ? 'Sjöfart och Tropica' : 'Maritime industry and Tropica'}</option>
              {EXPANSION_REGIONS.map((reg) => (
                <option key={reg.id} value={reg.id}>
                  {sv ? reg.nameSv : reg.name}
                </option>
              ))}
            </select>

            <select
              value={machineFilter}
              onChange={(e) => {
                const id = e.target.value;
                setMachineFilter(id);
                const recipe = RECIPES.find(r => r.buildingId === id);
                if (recipe) {
                  setRegionFilter('all');
                  setSearchQuery('');
                  selectRoot(recipe.outputs[0].itemId);
                }
              }}
              className="bg-base border border-line rounded-lg px-2 py-1 text-xs text-ice focus:outline-none focus:border-signal"
            >
              <option value="all">{t('treeAllMachines')}</option>
              {PRODUCTION_MACHINES.map((m) => (
                <option key={m.id} value={m.id}>
                  {getBuildingName(m.id, lang)}
                </option>
              ))}
            </select>

            <select
              value={rootItemId}
              onChange={(e) => selectRoot(e.target.value as ItemId)}
              className="bg-base border border-line rounded-lg px-2 py-1 text-xs text-signal max-w-[200px] focus:outline-none focus:border-signal"
            >
              {!selectableItems.some(item => item.id === rootItemId) &&
                <option hidden value={rootItemId}>{sv ? 'Välj produkt' : 'Select product'}</option>}
              {selectableItems.map((it) => (
                <option key={it.id} value={it.id}>
                  {getItemName(it.id, lang)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main Split: Graph Canvas + Node Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Interactive Node Graph Canvas */}
        <div className="xl:col-span-8 bg-base border border-line rounded-lg overflow-hidden flex flex-col min-h-[540px]">
          <div className="px-3.5 py-2 bg-deck border-b border-line flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <ItemIcon itemId={rootItemId} size={16} />
              <span className="font-tech font-semibold text-ice">
                {getItemName(rootItemId, lang)}
              </span>
              <span className="font-mono-num text-[11px] text-dim">
                · {graph.nodes.length} {t('treeNodesLabel')} · {graph.maxStage + 1} {t('treeStagesLabel')}
              </span>
            </div>

            <div className="flex items-center gap-1 font-mono-num text-[11px]">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.45, +(z - 0.12).toFixed(2)))}
                className="p-1 rounded-lg bg-base hover:bg-raised border border-line text-mist hover:text-ice cursor-pointer"
                title={t('zoomOutTitle')}
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 text-ice">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.12).toFixed(2)))}
                className="p-1 rounded-lg bg-base hover:bg-raised border border-line text-mist hover:text-ice cursor-pointer"
                title={t('zoomInTitle')}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={resetView}
                className="p-1 rounded-lg bg-base hover:bg-raised border border-line text-mist hover:text-ice cursor-pointer ml-1"
                title={t('treeResetView')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(0.62);
                  setPan({ x: 10, y: 10 });
                }}
                className="p-1 rounded-lg bg-base hover:bg-raised border border-line text-mist hover:text-ice cursor-pointer"
                title={t('treeFitView')}
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div
            className="relative flex-1 overflow-hidden cursor-grab active:cursor-grabbing select-none"
            style={{
              backgroundImage:
                'radial-gradient(#4a372f 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest('button')) return;
              dragRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: pan.x,
                origY: pan.y,
              };
            }}
            onPointerMove={(e) => {
              if (!dragRef.current) return;
              const dx = e.clientX - dragRef.current.startX;
              const dy = e.clientY - dragRef.current.startY;
              setPan({ x: dragRef.current.origX + dx, y: dragRef.current.origY + dy });
            }}
            onPointerUp={() => {
              dragRef.current = null;
            }}
            onPointerLeave={() => {
              dragRef.current = null;
            }}
            onWheel={(e) => {
              e.preventDefault();
              const delta = e.deltaY < 0 ? 0.08 : -0.08;
              setZoom((z) => Math.max(0.45, Math.min(1.6, +(z + delta).toFixed(2))));
            }}
          >
            <div
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: '0 0',
                width: `${graph.width}px`,
                height: `${graph.height}px`,
              }}
              className="relative"
            >
              {/* SVG Connector Edges */}
              <ProductionTreeEdgesSvg
                edges={graph.edges}
                nodeMap={nodeMap}
                width={graph.width}
                height={graph.height}
                selectedItemId={selectedItemId}
              />

              {/* Node Cards */}
              {graph.nodes.map((node) => (
                <TreeNodeCard
                  key={node.key}
                  node={node}
                  isSelected={selectedItemId === node.itemId}
                  isRoot={rootItemId === node.itemId}
                  stock={state.globalStock[node.itemId] || 0}
                  lang={lang}
                  rawDepositLabel={t('chainRawDeposit')}
                  inStockLabel={t('inStock')}
                  onSelectNode={setSelectedItemId}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Right Node Details & Live Balance Panel */}
        <div className="xl:col-span-4 bg-panel border border-line rounded-lg p-4 space-y-4">
          {activeNode && (
            <>
              <div className="flex items-start gap-3 border-b border-line pb-3">
                <div className="w-10 h-10 rounded-lg bg-base border border-line flex items-center justify-center shrink-0">
                  <ItemIcon itemId={activeNode.itemId} size={26} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-mono-num text-[10px] uppercase tracking-wider text-dim">
                    {t('chainStageCol')} {activeNode.stage + 1}
                  </div>
                  <h3 className="font-tech text-base font-semibold text-ice truncate">
                    {getItemName(activeNode.itemId, lang)}
                  </h3>
                  <div className="text-xs text-signal">
                    {activeBuilding
                      ? getBuildingName(activeBuilding.id, lang)
                      : t('chainRawDeposit')}
                    {activeRecipe ? ` · ${getRecipeName(activeRecipe.id, lang)}` : ''}
                  </div>
                </div>
              </div>

              {/* Live Production & Stock Metrics */}
              <div className="grid grid-cols-2 gap-2 bg-deck border border-line rounded-lg p-2.5 text-xs font-mono-num">
                <div>
                  <div className="text-[10px] text-dim">{t('inStock')}</div>
                  <div className="text-ice font-semibold">
                    {state.globalStock[activeNode.itemId] || 0}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-dim">{t('treeActiveMachines')}</div>
                  <div className="text-ice font-semibold">{activeBuiltCount}</div>
                </div>
                <div>
                  <div className="text-[10px] text-dim">{t('treeGlobalProd')}</div>
                  <div className="text-success">{prodRate.toFixed(1)}/m</div>
                </div>
                <div>
                  <div className="text-[10px] text-dim">{t('treeGlobalCons')}</div>
                  <div className="text-signal">{consRate.toFixed(1)}/m</div>
                </div>
              </div>

              {/* Machine Power & Cycle Details + Era 08 Research Requirement */}
              {activeRecipe && activeBuilding && (() => {
                const reqTech = activeRecipe.techRequired || activeBuilding.techRequired;
                const techUnlocked =
                  state.sandboxOptions.unlockAllTech ||
                  !reqTech ||
                  state.unlockedTechs.includes(reqTech);
                return (
                  <div className="space-y-2">
                    <div className="bg-base border border-line rounded-lg p-2.5 text-[11px] font-mono-num flex flex-wrap items-center justify-between gap-2 text-mist">
                      <span>
                        {t('treeCycleTime')}:{' '}
                        <span className="text-ice">{activeRecipe.durationSec}s</span>
                      </span>
                      <span>
                        {t('power')}:{' '}
                        <span className="text-signal">{activeBuilding.powerDemandMW} MW</span>
                      </span>
                      {BUILDINGS[activeBuilding.id] && <span>
                        Lv5:{' '}
                        <span className="text-success">
                          {getMachineSpeedMultiplier(BUILDINGS[activeBuilding.id], 5)}×
                        </span>
                      </span>}
                    </div>
                    {reqTech && (
                      <div
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                          techUnlocked
                            ? 'bg-deck border-success/60 text-success'
                            : 'bg-deck border-signal/60 text-signal'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          {techUnlocked ? (
                            <Unlock className="w-3 h-3 shrink-0" />
                          ) : (
                            <Lock className="w-3 h-3 shrink-0" />
                          )}
                          <span className="truncate">
                            {t('eraPrefix')} {String(recipeEra(activeRecipe)).padStart(2, '0')} · {getTechName(reqTech, lang)}
                          </span>
                        </span>
                        <span className="font-mono-num text-[10px] shrink-0">
                          {techUnlocked ? t('unlocked') : t('locked')}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Required Inputs with live stock deficit indicators */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-mist">{t('inputsLabel')}</div>
                {activeNode.inputs.length === 0 ? (
                  <div className="text-xs text-dim bg-deck border border-line rounded-lg p-2.5">
                    {t('chainRawDeposit')}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {activeNode.inputs.map((inp) => {
                      const have = state.globalStock[inp.itemId] || 0;
                      const missing = have < inp.qty;
                      return (
                        <button
                          key={inp.itemId}
                          type="button"
                          onClick={() => setSelectedItemId(inp.itemId)}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                            missing
                              ? 'bg-deck border-signal/60 hover:border-signal'
                              : 'bg-deck border-line hover:border-signal'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <ItemIcon itemId={inp.itemId} size={18} />
                            <span className="text-ice truncate">
                              {inp.qty}× {getItemName(inp.itemId, lang)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 font-mono-num text-[11px] shrink-0">
                            {missing && <AlertTriangle className="w-3 h-3 text-signal" />}
                            <span className={missing ? 'text-signal' : 'text-success'}>
                              {have}/{inp.qty}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Outputs (including byproducts) */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-mist">{t('outputsLabel')}</div>
                <div className="space-y-1.5">
                  {activeNode.outputs.map((out) => (
                    <div
                      key={out.itemId}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-deck border border-line text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <ItemIcon itemId={out.itemId} size={18} />
                        <span className="text-ice truncate">
                          {out.qty}× {getItemName(out.itemId, lang)}
                        </span>
                      </div>
                      <span className="font-mono-num text-[11px] text-signal">
                        ${(state.market[out.itemId]?.currentPrice || ITEMS[out.itemId]?.basePrice || 0).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Downstream Recipes */}
              <div className="space-y-2 border-t border-line pt-3">
                <div className="text-xs font-medium text-mist">{t('chainUsedInTitle')}</div>
                {downstreamUsage.length === 0 ? (
                  <p className="text-xs text-dim">{t('chainNotUsedFurther')}</p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {downstreamUsage.map((rec) => {
                      const outId = rec.outputs[0]?.itemId;
                      if (!outId) return null;
                      return (
                        <button
                          key={rec.id}
                          type="button"
                          onClick={() => selectRoot(outId)}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-deck border border-line hover:border-signal text-xs cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <ItemIcon itemId={outId} size={16} />
                            <span className="text-ice truncate">
                              {getItemName(outId, lang)}
                            </span>
                          </div>
                          <ArrowRight className="w-3.5 h-3.5 text-dim shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
