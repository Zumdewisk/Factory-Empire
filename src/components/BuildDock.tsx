import React, { useCallback, useMemo, useState } from 'react';
import {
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
import { BUILDING_LIST } from '../data/buildings';
import { TutorialHighlightTarget } from '../engine/tutorial';
import { getBuildingDesc, getBuildingName, getItemName, getTechName } from '../i18n/gameContent';
import { TranslationKey, useI18n } from '../i18n/translations';
import { AppLanguage, BuildingCategory, BuildingDef, Direction, GameState } from '../types/game';
import { ItemIcon } from './ItemIcon';

interface BuildDockProps {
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

    return (
      <div
        role="button"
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
        className={`w-full text-left p-2.5 rounded-sm border transition-colors flex flex-col gap-1 ${
          !unlocked
            ? 'bg-[#251b17] border-[#6e574e]/40 opacity-55 cursor-not-allowed'
            : selected
            ? 'bg-[#3e2d26] border-[#f2b632] ring-1 ring-[#f2b632]/40 cursor-pointer'
            : tutCardCue
            ? 'bg-[#3e2d26]/90 border-[#f2b632] ring-1 ring-[#f2b632]/60 cursor-pointer'
            : 'bg-[#2f201a] border-[#6e574e]/80 hover:border-[#f2b632]/70 hover:bg-[#3e2d26] cursor-pointer'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {def.id === 'conveyor_belt_ltr' ? (
              <svg
                viewBox="0 0 14 14"
                className="w-3.5 h-3.5 shrink-0 text-[#f2b632]"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M2.5 11.5V6.5C2.5 4.84 3.84 3.5 5.5 3.5H11"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
                <path
                  d="M8.8 1.5L11.3 3.5L8.8 5.5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : def.id === 'conveyor_belt_rtl' ? (
              <svg
                viewBox="0 0 14 14"
                className="w-3.5 h-3.5 shrink-0 text-[#f2b632]"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M11.5 11.5V6.5C11.5 4.84 10.16 3.5 8.5 3.5H3"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
                <path
                  d="M5.2 1.5L2.7 3.5L5.2 5.5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              <span
                className="w-2.5 h-2.5 shrink-0 border border-[#18110e]"
                style={{ backgroundColor: def.roofColor }}
              />
            )}
            <span className="font-medium text-xs text-[#f6e7cb] truncate">{bName}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {unlocked ? (
              <span
                className={`font-mono-num text-xs shrink-0 ${
                  canAfford ? 'text-[#f2b632]' : 'text-[#d9624d]'
                }`}
              >
                ${def.cost.toLocaleString()}
              </span>
            ) : (
              <span className="flex items-center gap-1 text-[10px] font-mono-num text-[#937a65] shrink-0">
                <Lock className="w-3 h-3" />
                {t('eraPrefix')} {def.eraRequired}
              </span>
            )}
          </div>
        </div>
        <div className="text-[11px] text-[#c6b092] leading-snug line-clamp-2">{bDesc}</div>
        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono-num text-[#937a65]">
          <span>
            {def.width}×{def.height}
          </span>
          {def.workersRequired > 0 && <span>· {def.workersRequired}w</span>}
          {def.powerDemandMW > 0 && <span>· {def.powerDemandMW}MW</span>}
          {def.powerOutputMW ? (
            <span className="text-[#9ac96b]">· +{def.powerOutputMW}MW</span>
          ) : null}
          {def.housingCapacity ? <span>· +{def.housingCapacity} pop</span> : null}
          {def.pollutionOutput ? (
            <span className="text-[#f2b632]">
              · +{def.pollutionOutput} {t('overlayPollution')}
            </span>
          ) : null}
        </div>
        {def.powerFuelItem && (
          <div className="flex items-center gap-1.5 text-[10px] text-[#f2b632] bg-[#18110e]/80 border border-[#6e574e]/70 rounded-xs px-1.5 py-1">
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
  onToggleCollapse,
  onSelectBuilding,
  onRotateBuilding,
  onSetToolMode,
  canUndo = false,
  onUndo,
}) => {
  const { lang, t } = useI18n();
  const [activeCat, setActiveCat] = useState<BuildingCategory>('extraction');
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
    return BUILDING_LIST.filter((b) => {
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
          className={`flex items-center gap-1.5 px-3 py-2 rounded-sm bg-[#2f201a] text-xs font-stencil font-bold uppercase tracking-wider text-[#f6e7cb] hover:border-[#f2b632] hover:bg-[#3e2d26] cursor-pointer shadow-lg border-2 ${
            hasDockTutorialCue
              ? 'border-[#f2b632] ring-1 ring-[#f2b632]/60'
              : 'border-[#6e574e]'
          }`}
        >
          <Hammer className="w-3.5 h-3.5 text-[#f2b632]" />
          <span>{t('construction')}</span>
          <ChevronRight className="w-3.5 h-3.5 text-[#f2b632]" />
        </button>
      </div>
    );
  }

  return (
    <aside className="absolute inset-x-2 bottom-2 max-h-[50vh] sm:inset-x-auto sm:left-3 sm:top-3 sm:bottom-3 sm:w-80 sm:max-h-none bg-[#2f201a] border-2 border-[#6e574e] rounded-sm flex flex-col overflow-hidden z-20 shadow-2xl">
      {/* Header Row with Always-Visible Collapse Button */}
      <div className="px-3 py-2 border-b border-[#1b1412] bg-[#251b17] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Hammer className="w-3.5 h-3.5 text-[#f2b632] shrink-0" />
          <span className="font-stencil font-bold text-xs uppercase tracking-wider text-[#f2b632] truncate">
            {t('construction')}
          </span>
        </div>
        <button
          onClick={toggleCollapsed}
          className="shrink-0 px-1.5 py-1 rounded-sm bg-[#3e2d26] hover:bg-[#4e3b33] border border-[#6e574e] hover:border-[#f2b632] text-[#f6e7cb] hover:text-[#f2b632] flex items-center gap-1 text-[11px] cursor-pointer"
          title={t('collapseDock')}
          aria-label={t('collapseDock')}
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Utility Toolbar Row */}
      <div className="px-2.5 py-1.5 border-b border-[#6e574e]/60 bg-[#201713] flex items-center justify-between gap-1.5 shrink-0">
        <button
          onClick={onRotateBuilding}
          className="px-2 py-1 rounded-sm bg-[#3e2d26] hover:bg-[#4e3b33] border border-[#6e574e] text-[11px] font-mono-num text-[#f6e7cb] flex items-center gap-1 cursor-pointer"
          title={t('actRotateBuilding')}
        >
          <RotateCw className="w-3 h-3 text-[#f2b632]" />
          {dirNames[buildRotation]}
        </button>

        <div className="flex items-center gap-1">
          <button
            onClick={() => onSetToolMode(toolMode === 'eyedropper' ? 'build' : 'eyedropper')}
            className={`p-1.5 rounded-sm border text-xs cursor-pointer ${
              toolMode === 'eyedropper'
                ? 'bg-[#f2b632] border-[#f2b632] text-[#24160b]'
                : 'bg-[#3e2d26] border-[#6e574e] text-[#c6b092] hover:text-[#f6e7cb]'
            }`}
            title={t('eyedropperBtn')}
          >
            <Pipette className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onSetToolMode(toolMode === 'relocate' ? 'build' : 'relocate')}
            className={`p-1.5 rounded-sm border text-xs cursor-pointer ${
              toolMode === 'relocate'
                ? 'bg-[#f2b632] border-[#f2b632] text-[#24160b]'
                : 'bg-[#3e2d26] border-[#6e574e] text-[#c6b092] hover:text-[#f6e7cb]'
            }`}
            title={t('relocateTitle')}
          >
            <Move className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onSetToolMode(toolMode === 'demolish' ? 'build' : 'demolish')}
            className={`p-1.5 rounded-sm border text-xs cursor-pointer ${
              toolMode === 'demolish'
                ? 'bg-[#d9624d] border-[#d9624d] text-[#18110e]'
                : tutorialHighlight?.toolMode === 'demolish'
                ? 'bg-[#3e2d26] border-[#f2b632] ring-1 ring-[#f2b632]/60 text-[#f2b632]'
                : 'bg-[#3e2d26] border-[#6e574e] text-[#c6b092] hover:text-[#f6e7cb]'
            }`}
            title={t('demolishTitle')}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          {onUndo && (
            <button
              onClick={onUndo}
              disabled={!canUndo}
              className={`p-1.5 rounded-sm border text-xs ${
                canUndo
                  ? 'bg-[#3e2d26] border-[#6e574e] text-[#f6e7cb] hover:bg-[#4e3b33] cursor-pointer'
                  : 'bg-[#251b17] border-[#6e574e]/40 text-[#937a65] opacity-50 cursor-not-allowed'
              }`}
              title={t('undoTitle')}
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Category Grid */}
      <div className="grid grid-cols-3 gap-1 p-2 border-b border-[#6e574e]/70 bg-[#251b17]">
        {CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const active = activeCat === cat.id;
          const tutCatCue = tutorialHighlight?.dockCategory === cat.id && !active;
          return (
            <button
              key={cat.id}
              onClick={() => setActiveCat(cat.id)}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-sm text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#eaa828] text-[#24160b] font-bold border border-[#f6c744]'
                  : tutCatCue
                  ? 'bg-[#3e2d26] text-[#f6e7cb] border border-[#f2b632] ring-1 ring-[#f2b632]/50'
                  : 'text-[#c6b092] border border-transparent hover:text-[#f6e7cb] hover:bg-[#3e2d26]/70'
              }`}
            >
              <Icon className="w-3 h-3 shrink-0" />
              {t(cat.labelKey)}
            </button>
          );
        })}
      </div>

      {/* Quick Filter */}
      <div className="px-2 py-1.5 border-b border-[#6e574e]/70 bg-[#201713]">
        <div className="relative">
          <Search className="w-3 h-3 text-[#937a65] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('dockSearchPlaceholder')}
            className="w-full bg-[#18110e] border border-[#6e574e] rounded-sm pl-6 pr-2 py-1 text-[11px] text-[#f6e7cb] placeholder:text-[#937a65] focus:outline-none focus:border-[#f2b632]"
          />
        </div>
      </div>

      {/* Building Rows */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5 bg-[#18110e]/45">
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
