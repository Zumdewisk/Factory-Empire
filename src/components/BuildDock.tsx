import { getRecipesForBuilding } from '../data/recipes';
import { BuildingModel } from './BuildingModel';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Anchor,
  Building2,
  ChevronLeft,
  ChevronRight,
  Factory,
  Hammer,
  Home,
  Lock,
  Move,
  Package,
  Pickaxe,
  Pipette,
  RotateCw,
  Search,
  ShoppingBag,
  Sprout,
  Trash2,
  Truck,
  Undo2,
  Wrench,
} from 'lucide-react';
import { maritimeModelUrl } from '../engine/maritimeModels';
import { menuBuildings, menuSites, unlockEra } from '../data/buildMenu';
import { TECH_MAP } from '../data/technologies';
import { seaText } from '../i18n/seaText';
import { TutorialHighlightTarget } from '../engine/tutorial';
import { getBuildingDesc, getBuildingName, getItemName, getTechName } from '../i18n/gameContent';
import { TranslationKey, useI18n } from '../i18n/translations';
import { AppLanguage, BuildingCategory, BuildingDef, Direction, GameState } from '../types/game';
import { ItemIcon } from './ItemIcon';

interface BuildDockProps {
  openSea: (kind: string) => void;
  state: GameState;
  activeBuildDefId: string | null;
  buildRotation: Direction;
  toolMode: 'build' | 'demolish' | 'relocate' | 'eyedropper';
  collapsed?: boolean;
  tutorialHighlight?: TutorialHighlightTarget | null;
  onToggleCollapse?: () => void;
  onSelectBuilding: (defId: string | null) => void;
  onRotateBuilding: () => void;
  onSetToolMode: (mode: 'build' | 'demolish' | 'relocate' | 'eyedropper') => void;
  canUndo?: boolean;
  onUndo?: () => void;
}

const CATEGORIES: {
  id: BuildingCategory;
  labelKey: TranslationKey;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'extraction', labelKey: 'catExtract', icon: Pickaxe },
  { id: 'processing', labelKey: 'catProcess', icon: Factory },
  { id: 'manufacturing', labelKey: 'catCraft', icon: Wrench },
  { id: 'agriculture', labelKey: 'catFarm', icon: Sprout },
  { id: 'storage', labelKey: 'catStorage', icon: Package },
  { id: 'transportation', labelKey: 'catLogistics', icon: Truck },
  { id: 'residential', labelKey: 'catHousing', icon: Home },
  { id: 'commercial', labelKey: 'catCommerce', icon: ShoppingBag },
  { id: 'infrastructure', labelKey: 'catUtility', icon: Building2 },
];

interface BuildDockCardProps {
  def: BuildingDef;
  lang: AppLanguage;
  unlocked: boolean;
  selected: boolean;
  tutCardCue: boolean;
  canAfford: boolean;
  onActivateCard: (defId: string, selected: boolean) => void;
}

const BuildDockCard = React.memo<BuildDockCardProps>(
  ({ def, lang, unlocked, selected, tutCardCue, canAfford, onActivateCard }) => {
    const { t } = useI18n();
    const bName = getBuildingName(def.id, lang);
    const bDesc = getBuildingDesc(def.id, lang);
    const recipe = React.useMemo(()=>getRecipesForBuilding(def.id)[0],[def.id]);
    const wasUnlocked=React.useRef(unlocked);
    const reveal=unlocked && !wasUnlocked.current;
    React.useEffect(()=>{wasUnlocked.current=unlocked},[unlocked]);

    return (
      <div
        role="button"
        aria-disabled={!unlocked}
        aria-pressed={selected}
        tabIndex={unlocked ? 0 : -1}
        onClick={() => {
          if (!unlocked) return;
          onActivateCard(def.id, selected);
        }}
        onKeyDown={(e) => {
          if (!unlocked) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onActivateCard(def.id, selected);
          }
        }}
        title={
          unlocked
            ? bDesc
            : `${t('lockedResearch')} ${
                def.techRequired ? getTechName(def.techRequired, lang) : ''
              }`
        }
        className={`build-card ${reveal?"unlocked":""} w-full text-left p-2.5 rounded-lg border transition-colors gap-1 ${
          !unlocked
            ? 'bg-deck border-line/40 opacity-55 cursor-not-allowed'
            : selected
            ? 'bg-raised border-signal ring-1 ring-signal/40 cursor-pointer'
            : tutCardCue
            ? 'bg-raised/90 border-signal ring-1 ring-signal/60 cursor-pointer'
            : 'bg-panel border-line/80 hover:border-signal/70 hover:bg-raised cursor-pointer'
        }`}
      >
        <BuildingModel def={def}/>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span data-name className="text-xs text-ice">{bName}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {unlocked ? (
              <span
                className={`font-mono-num text-xs shrink-0 ${
                  canAfford ? 'text-signal' : 'text-failure'
                }`}
              >
                ${def.cost.toLocaleString()}
              </span>
            ) : (
              <span className="flex items-center gap-1 text-[10px] font-mono-num text-dim shrink-0">
                <Lock className="w-3 h-3" />
                {t('eraPrefix')} {unlockEra(def)}
              </span>
            )}
          </div>
        </div>
        <div className="text-[11px] text-mist leading-snug line-clamp-2">{bDesc}</div>
        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono-num text-dim">
          <span>
            {def.width}×{def.height}
          </span>
          {def.workersRequired > 0 && <span>· {def.workersRequired} {lang==='sv'?'arb.':'staff'}</span>}
          {def.powerDemandMW > 0 && <span>· {def.powerDemandMW}MW</span>}
          {def.powerOutputMW ? (
            <span className="text-success">· +{def.powerOutputMW}MW</span>
          ) : null}
          {def.housingCapacity ? <span>· +{def.housingCapacity} pop</span> : null}
          {def.pollutionOutput ? (
            <span className="text-signal">
              · +{def.pollutionOutput} {t('overlayPollution')}
            </span>
          ) : null}
        </div>
        {recipe && <div className="flex items-center flex-wrap gap-1 text-[10px] text-mist">
          {recipe.inputs.map(i=><span key={i.itemId} title={getItemName(i.itemId,lang)} className="flex gap-0.5">{i.qty}<ItemIcon itemId={i.itemId} size={13}/></span>)}
          {!!recipe.inputs.length && <span>→</span>}
          {recipe.outputs.map(i=><span key={i.itemId} title={getItemName(i.itemId,lang)} className="flex gap-0.5 text-success">{i.qty}<ItemIcon itemId={i.itemId} size={13}/></span>)}
          <span>/ {recipe.durationSec} s</span>
        </div>}
        {def.powerFuelItem && (
          <div className="flex items-center gap-1.5 text-[10px] text-signal bg-base/80 border border-line/70 rounded-md px-1.5 py-1">
            <ItemIcon itemId={def.powerFuelItem} size={12} className="shrink-0" />
            <span className="truncate">
              {t('needsFuelPrefix')}: {getItemName(def.powerFuelItem, lang)}
              {def.waterDemandL > 0 ? ` + ${def.waterDemandL}L/s ${t('water')}` : ''}
            </span>
          </div>
        )}
      </div>
    );
  }
);

export const BuildDock: React.FC<BuildDockProps> = ({
  state,
  activeBuildDefId,
  buildRotation,
  toolMode,
  collapsed: controlledCollapsed,
  tutorialHighlight,
  openSea,onToggleCollapse,
  onSelectBuilding,
  onRotateBuilding,
  onSetToolMode,
  canUndo = false,
  onUndo,
}) => {
  const { lang, t } = useI18n();
  const [activeCat, setActiveCat] = useState<BuildingCategory | 'maritime'>('extraction');
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const collapsed = controlledCollapsed ?? localCollapsed;
  const toggleCollapsed = useCallback(
    () => (onToggleCollapse ? onToggleCollapse() : setLocalCollapsed((c) => !c)),
    [onToggleCollapse]
  );

  const unlockAllTech = state.sandboxOptions.unlockAllTech;
  const unlockedTechCount = state.unlockedTechs.length;
  const unlockedTechSet = useMemo(
    () => (unlockAllTech ? null : new Set(state.unlockedTechs)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [unlockAllTech, unlockedTechCount]
  );

  const items = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuBuildings.filter((b) => {
      if (b.id === 'conveyor_belt_ltr' || b.id === 'conveyor_belt_rtl') return false;
      if (b.category !== activeCat) return false;
      if (!q) return true;
      const bName = getBuildingName(b.id, lang).toLowerCase();
      const bDesc = getBuildingDesc(b.id, lang).toLowerCase();
      return bName.includes(q) || bDesc.includes(q) || b.id.includes(q);
    });
  }, [activeCat, searchQuery, lang]);

  const handleActivateCard = useCallback(
    (defId: string, selected: boolean) => {
      onSetToolMode('build');
      const nextId = selected ? null : defId;
      onSelectBuilding(nextId);
      if (nextId && typeof window !== 'undefined' && window.innerWidth < 640) {
        toggleCollapsed();
      }
    },
    [onSelectBuilding, onSetToolMode, toggleCollapsed]
  );

  const dirNames = [t('dirNorth'), t('dirEast'), t('dirSouth'), t('dirWest')];
  const hasDockTutorialCue = Boolean(
    tutorialHighlight?.dockCategory || tutorialHighlight?.buildingId || tutorialHighlight?.toolMode
  );
  const unlimitedMoney = state.sandboxOptions.unlimitedMoney;
  const currentMoney = state.economy.money;

  if (collapsed) {
    return (
      <div className="absolute left-2 bottom-2 sm:bottom-auto sm:left-3 sm:top-3 z-20">
        <button
          onClick={toggleCollapsed}
          title={t('construction')}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-lg bg-panel text-xs font-stencil font-bold uppercase tracking-wider text-ice hover:border-signal hover:bg-raised cursor-pointer shadow-lg border-2 ${
            hasDockTutorialCue
              ? 'border-signal ring-1 ring-signal/60'
              : 'border-line'
          }`}
        >
          <Hammer className="w-3.5 h-3.5 text-signal" />
          <span>{t('construction')}</span>
          <ChevronRight className="w-3.5 h-3.5 text-signal" />
        </button>
      </div>
    );
  }

  return (
    <aside className="absolute inset-x-2 bottom-2 max-h-[50vh] sm:inset-x-auto sm:left-3 sm:top-3 sm:bottom-3 sm:w-80 sm:max-h-none bg-panel border-2 border-line rounded-lg flex flex-col overflow-hidden z-20 shadow-2xl">
      {/* Header Row with Always-Visible Collapse Button */}
      <div className="px-3 py-2 border-b border-base bg-deck flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Hammer className="w-3.5 h-3.5 text-signal shrink-0" />
          <span className="font-stencil font-bold text-xs uppercase tracking-wider text-signal truncate">
            {t('construction')}
          </span>
        </div>
        <button
          onClick={toggleCollapsed}
          className="shrink-0 px-1.5 py-1 rounded-lg bg-raised hover:bg-hovered border border-line hover:border-signal text-ice hover:text-signal flex items-center gap-1 text-[11px] cursor-pointer"
          title={t('collapseDock')}
          aria-label={t('collapseDock')}
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Utility Toolbar Row */}
      <div className="px-2.5 py-1.5 border-b border-line/60 bg-base flex items-center justify-between gap-1.5 shrink-0">
        <button
          onClick={onRotateBuilding}
          className="px-2 py-1 rounded-lg bg-raised hover:bg-hovered border border-line text-[11px] font-mono-num text-ice flex items-center gap-1 cursor-pointer"
          title={t('actRotateBuilding')}
        >
          <RotateCw className="w-3 h-3 text-signal" />
          {dirNames[buildRotation]}
        </button>

        <div className="flex items-center gap-1">
          <button
            onClick={() => onSetToolMode(toolMode === 'eyedropper' ? 'build' : 'eyedropper')}
            className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
              toolMode === 'eyedropper'
                ? 'bg-signal border-signal text-ink'
                : 'bg-raised border-line text-mist hover:text-ice'
            }`}
            title={t('eyedropperBtn')}
          >
            <Pipette className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onSetToolMode(toolMode === 'relocate' ? 'build' : 'relocate')}
            className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
              toolMode === 'relocate'
                ? 'bg-signal border-signal text-ink'
                : 'bg-raised border-line text-mist hover:text-ice'
            }`}
            title={t('relocateTitle')}
          >
            <Move className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onSetToolMode(toolMode === 'demolish' ? 'build' : 'demolish')}
            className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
              toolMode === 'demolish'
                ? 'bg-failure border-failure text-base'
                : tutorialHighlight?.toolMode === 'demolish'
                ? 'bg-raised border-signal ring-1 ring-signal/60 text-signal'
                : 'bg-raised border-line text-mist hover:text-ice'
            }`}
            title={t('demolishTitle')}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          {onUndo && (
            <button
              onClick={onUndo}
              disabled={!canUndo}
              className={`p-1.5 rounded-lg border text-xs ${
                canUndo
                  ? 'bg-raised border-line text-ice hover:bg-hovered cursor-pointer'
                  : 'bg-deck border-line/40 text-dim opacity-50 cursor-not-allowed'
              }`}
              title={t('undoTitle')}
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Category Grid */}
      <div className="grid grid-cols-3 gap-1 p-2 border-b border-line/70 bg-deck">
        {CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const active = activeCat === cat.id;
          const tutCatCue = tutorialHighlight?.dockCategory === cat.id && !active;
          return (
            <button
              key={cat.id}
              onClick={() => setActiveCat(cat.id)}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-signal text-ink font-bold border border-sun'
                  : tutCatCue
                  ? 'bg-raised text-ice border border-signal ring-1 ring-signal/50'
                  : 'text-mist border border-transparent hover:text-ice hover:bg-raised/70'
              }`}
            >
              <Icon className="w-3 h-3 shrink-0" />
              {t(cat.labelKey)}
            </button>
          );
        })}
        <div className="col-span-3 flex gap-1">
          <button
            aria-pressed={activeCat === 'maritime'}
            onClick={() => setActiveCat('maritime')}
            className="flex-1 flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-medium text-mist hover:bg-raised cursor-pointer aria-pressed:bg-signal aria-pressed:text-ink"
          >
            <Anchor className="w-3 h-3" />
            {lang === 'sv' ? 'Sjöfart och Tropica' : 'Maritime industry & Tropica'}
          </button>
          {state.unlockedTechs.includes('maritime') && (
            <button
              onClick={() => openSea('Harbor')}
              className="rounded-lg px-2 bg-signal text-ink text-[11px] font-bold cursor-pointer"
            >
              {lang === 'sv' ? 'Öppna' : 'Open'} ↗
            </button>
          )}
        </div>
      </div>

      {/* Quick Filter */}
      <div className="px-2 py-1.5 border-b border-line/70 bg-base">
        <div className="relative">
          <Search className="w-3 h-3 text-dim absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('dockSearchPlaceholder')}
            className="w-full bg-base border border-line rounded-lg pl-6 pr-2 py-1 text-[11px] text-ice placeholder:text-dim focus:outline-none focus:border-signal"
          />
        </div>
      </div>

      {/* Building Rows */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5 bg-base/45">
        {activeCat === 'maritime' && (
          <MaritimeCards query={searchQuery} unlockedTechs={state.unlockedTechs} openSea={openSea} />
        )}
        {items.map((def) => {
          const unlocked =
            unlockAllTech ||
            !def.techRequired ||
            Boolean(unlockedTechSet?.has(def.techRequired));
          const selected = activeBuildDefId === def.id && toolMode === 'build';
          const tutCardCue =
            unlocked && !selected && tutorialHighlight?.buildingId === def.id;
          const canAfford = unlimitedMoney || currentMoney >= def.cost;

          return (
            <BuildDockCard
              key={def.id}
              def={def}
              lang={lang}
              unlocked={unlocked}
              selected={selected}
              tutCardCue={tutCardCue}
              canAfford={canAfford}
              onActivateCard={handleActivateCard}
            />
          );
        })}
      </div>
    </aside>
  );
};

export function MaritimeCards({ query, unlockedTechs, openSea }: {
  query: string;
  unlockedTechs: string[];
  openSea: BuildDockProps['openSea'];
}) {
  const { lang, t } = useI18n();
  const filter = query.trim().toLowerCase();
  const maritime = unlockedTechs.includes('maritime');
  return menuSites.map(([kind, site]) => {
    const name = seaText(kind, lang);
    const tech = getTechName(site.tech, lang);
    if (![name, kind, tech].some(text => text.toLowerCase().includes(filter))) return null;
    const locked = !maritime || !unlockedTechs.includes(site.tech);
    const location = site.where === 'tropic' ? 'Tropica'
      : seaText(site.where === 'home' ? 'Mainland' : 'Either island', lang);
    return (
      <button
        key={kind}
        disabled={locked}
        onClick={() => openSea(kind)}
        className="build-card w-full text-left p-2.5 rounded-lg border border-line bg-panel text-xs text-ice cursor-pointer enabled:hover:border-signal disabled:opacity-55 disabled:cursor-not-allowed"
      >
        <img className="build-model" src={maritimeModelUrl(kind)} alt="" width={66} height={66} />
        <span>
          <span className="flex items-center justify-between gap-2">
            <span data-name>{name}</span>
            <span className="flex items-center gap-1 shrink-0 text-[10px] text-mist">
              {locked && <Lock className="w-3 h-3" />}
              {t('eraPrefix')} {TECH_MAP[site.tech].era}
            </span>
          </span>
          <span className="block mt-1 text-[11px] text-mist">
            {site.width}×{site.height} · {location} · ${site.price.toLocaleString()}
          </span>
          {locked && <span className="block text-[11px] text-mist">{t('lockedResearch')} {tech}</span>}
        </span>
      </button>
    );
  });
}
