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
            ? 'bg-[#171D24] border-[#35414B]/50 opacity-50 cursor-not-allowed'
            : selected
            ? 'bg-[#242E38] border-[#86B88A] cursor-pointer'
            : tutCardCue
            ? 'bg-[#242E38]/90 border-[#C49A57] ring-1 ring-[#C49A57]/60 cursor-pointer'
            : 'bg-[#1D252D] border-[#35414B] hover:border-[#86B88A]/60 hover:bg-[#242E38] cursor-pointer'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {def.id === 'conveyor_belt_ltr' ? (
              <svg
                viewBox="0 0 14 14"
                className="w-3.5 h-3.5 shrink-0 text-[#D49B38]"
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
                className="w-3.5 h-3.5 shrink-0 text-[#D49B38]"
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
                className="w-2.5 h-2.5 shrink-0 border border-[#101419]"
                style={{ backgroundColor: def.roofColor }}
              />
            )}
            <span className="font-medium text-xs text-[#E5E9EC] truncate">{bName}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {unlocked ? (
              <span
                className={`font-mono-num text-xs shrink-0 ${
                  canAfford ? 'text-[#C49A57]' : 'text-[#C46F65]'
                }`}
              >
                ${def.cost.toLocaleString()}
              </span>
            ) : (
              <span className="flex items-center gap-1 text-[10px] font-mono-num text-[#687580] shrink-0">
                <Lock className="w-3 h-3" />
                {t('eraPrefix')} {def.eraRequired}
              </span>
            )}
          </div>
        </div>
        <div className="text-[11px] text-[#9BA6AF] leading-snug line-clamp-2">{bDesc}</div>
        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono-num text-[#687580]">
          <span>
            {def.width}×{def.height}
          </span>
          {def.workersRequired > 0 && <span>· {def.workersRequired}w</span>}
          {def.powerDemandMW > 0 && <span>· {def.powerDemandMW}MW</span>}
          {def.powerOutputMW ? (
            <span className="text-[#86B88A]">· +{def.powerOutputMW}MW</span>
          ) : null}
          {def.housingCapacity ? <span>· +{def.housingCapacity} pop</span> : null}
          {def.pollutionOutput ? (
            <span className="text-[#C49A57]">
              · +{def.pollutionOutput} {t('overlayPollution')}
            </span>
          ) : null}
        </div>
        {def.powerFuelItem && (
          <div className="flex items-center gap-1.5 text-[10px] text-[#C49A57] bg-[#101419]/70 border border-[#35414B] rounded-xs px-1.5 py-1">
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
      <div className="absolute left-2 bottom-2 sm:bottom-auto sm:left-3 sm:top-3 z-10">
        <button
          onClick={toggleCollapsed}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-sm bg-[#1D252D] text-xs font-medium text-[#E5E9EC] hover:border-[#86B88A] cursor-pointer shadow-lg border ${
            hasDockTutorialCue
              ? 'border-[#C49A57] ring-1 ring-[#C49A57]/60'
              : 'border-[#35414B]'
          }`}
        >
          <Hammer className="w-3.5 h-3.5 text-[#86B88A]" />
          {t('construction')}
          <ChevronRight className="w-3.5 h-3.5 text-[#9BA6AF]" />
        </button>
      </div>
    );
  }

  return (
    <aside className="absolute inset-x-2 bottom-2 max-h-[50vh] sm:inset-x-auto sm:left-3 sm:top-3 sm:bottom-3 sm:w-80 sm:max-h-none bg-[#1D252D] border border-[#35414B] rounded-sm flex flex-col overflow-hidden z-20 shadow-2xl">
      {/* Header & Utility Tools */}
      <div className="px-3 py-2 border-b border-[#35414B] bg-[#171D24] flex items-center justify-between gap-2">
        <span className="font-tech font-semibold text-xs uppercase tracking-wider text-[#E5E9EC]">
          {t('construction')}
        </span>
        <div className="flex items-center gap-1">
          <button
            onClick={onRotateBuilding}
            className="px-2 py-1 rounded-sm bg-[#242E38] hover:bg-[#35414B] border border-[#35414B] text-[11px] font-mono-num text-[#E5E9EC] flex items-center gap-1 cursor-pointer"
            title={t('actRotateBuilding')}
          >
            <RotateCw className="w-3 h-3 text-[#C49A57]" />
            {dirNames[buildRotation]}
          </button>
          <button
            onClick={() => onSetToolMode(toolMode === 'eyedropper' ? 'build' : 'eyedropper')}
            className={`p-1.5 rounded-sm border text-xs cursor-pointer ${
              toolMode === 'eyedropper'
                ? 'bg-[#86B88A] border-[#86B88A] text-[#101419]'
                : 'bg-[#242E38] border-[#35414B] text-[#9BA6AF] hover:text-[#E5E9EC]'
            }`}
            title={t('eyedropperBtn')}
          >
            <Pipette className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onSetToolMode(toolMode === 'relocate' ? 'build' : 'relocate')}
            className={`p-1.5 rounded-sm border text-xs cursor-pointer ${
              toolMode === 'relocate'
                ? 'bg-[#C49A57] border-[#C49A57] text-[#101419]'
                : 'bg-[#242E38] border-[#35414B] text-[#9BA6AF] hover:text-[#E5E9EC]'
            }`}
            title={t('relocateTitle')}
          >
            <Move className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onSetToolMode(toolMode === 'demolish' ? 'build' : 'demolish')}
            className={`p-1.5 rounded-sm border text-xs cursor-pointer ${
              toolMode === 'demolish'
                ? 'bg-[#C46F65] border-[#C46F65] text-[#101419]'
                : tutorialHighlight?.toolMode === 'demolish'
                ? 'bg-[#242E38] border-[#C49A57] ring-1 ring-[#C49A57]/60 text-[#C49A57]'
                : 'bg-[#242E38] border-[#35414B] text-[#9BA6AF] hover:text-[#E5E9EC]'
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
                  ? 'bg-[#242E38] border-[#35414B] text-[#E5E9EC] hover:bg-[#35414B] cursor-pointer'
                  : 'bg-[#171D24] border-[#35414B]/50 text-[#687580] opacity-50 cursor-not-allowed'
              }`}
              title={t('undoTitle')}
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            onClick={toggleCollapsed}
            className="p-1 text-[#9BA6AF] hover:text-[#E5E9EC] cursor-pointer"
            title={t('collapseDock')}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Category Grid */}
      <div className="grid grid-cols-3 gap-1 p-2 border-b border-[#35414B] bg-[#171D24]">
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
                  ? 'bg-[#242E38] text-[#86B88A] border border-[#86B88A]/60'
                  : tutCatCue
                  ? 'bg-[#242E38]/80 text-[#E5E9EC] border border-[#C49A57] ring-1 ring-[#C49A57]/50'
                  : 'text-[#9BA6AF] border border-transparent hover:text-[#E5E9EC] hover:bg-[#242E38]/60'
              }`}
            >
              <Icon className="w-3 h-3 shrink-0" />
              {t(cat.labelKey)}
            </button>
          );
        })}
      </div>

      {/* Quick Filter */}
      <div className="px-2 py-1.5 border-b border-[#35414B] bg-[#14191F]">
        <div className="relative">
          <Search className="w-3 h-3 text-[#687580] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('dockSearchPlaceholder')}
            className="w-full bg-[#101419] border border-[#35414B] rounded-sm pl-6 pr-2 py-1 text-[11px] text-[#E5E9EC] placeholder:text-[#687580] focus:outline-none focus:border-[#86B88A]"
          />
        </div>
      </div>

      {/* Building Rows */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5 bg-[#101419]/40">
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
