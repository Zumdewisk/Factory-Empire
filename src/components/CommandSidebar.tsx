import React, { useMemo } from 'react';
import {
  BarChart3,
  BriefcaseBusiness,
  Coins,
  Compass,
  Cpu,
  FlaskConical,
  Gem,
  Home,
  LayoutDashboard,
  Lock,
  LogOut,
  Map,
  PanelLeftClose,
  PanelLeftOpen,
  Save,
  Settings,
  Target,
} from 'lucide-react';
import { isExpansionTechUnlocked } from '../engine/landExpansion';
import { getLayoutCache, getLayoutRevision } from '../engine/stateCache';
import { TutorialHighlightTarget } from '../engine/tutorial';
import { getEraName } from '../i18n/gameContent';
import { TranslationKey, useI18n } from '../i18n/translations';
import { GameState } from '../types/game';

export type WorkspaceView =
  | 'city'
  | 'dashboard'
  | 'economy'
  | 'research'
  | 'logic'
  | 'expansion'
  | 'minerals'
  | 'telemetry'
  | 'missions'
  | 'job-priorities';

interface CommandSidebarProps {
  state: GameState;
  activeView: WorkspaceView;
  userLabel: string;
  collapsed: boolean;
  mobileOpen?: boolean;
  tutorialHighlight?: TutorialHighlightTarget | null;
  onCloseMobile?: () => void;
  onToggleCollapse: () => void;
  onSelectView: (view: WorkspaceView) => void;
  onOpenSaveLoad: () => void;
  onOpenSettings: () => void;
  onOpenMenu: () => void;
  onLogout: () => void;
}

const NAV_ITEMS: {
  id: WorkspaceView;
  labelKey: TranslationKey;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', labelKey: 'navDashboard', icon: LayoutDashboard },
  { id: 'city', labelKey: 'navCity', icon: Map },
  { id: 'expansion', labelKey: 'navExpansion', icon: Compass },
  { id: 'minerals', labelKey: 'navMinerals', icon: Gem },
  { id: 'economy', labelKey: 'navEconomy', icon: Coins },
  { id: 'research', labelKey: 'navResearch', icon: FlaskConical },
  { id: 'logic', labelKey: 'navLogic', icon: Cpu },
  { id: 'telemetry', labelKey: 'navTelemetry', icon: BarChart3 },
  { id: 'missions', labelKey: 'navMissions', icon: Target },
  { id: 'job-priorities', labelKey: 'navJobPriorities', icon: BriefcaseBusiness },
];

export const CommandSidebar: React.FC<CommandSidebarProps> = ({
  state,
  activeView,
  userLabel,
  collapsed,
  mobileOpen = false,
  tutorialHighlight,
  onCloseMobile,
  onToggleCollapse,
  onSelectView,
  onOpenSaveLoad,
  onOpenSettings,
  onOpenMenu,
  onLogout,
}) => {
  const { lang, t } = useI18n();

  const layoutRev = getLayoutRevision(state);
  const simHalfSec = Math.floor(state.simTimeSec * 2);
  const haltedCount = useMemo(() => {
    const completed = getLayoutCache(state).completedNonInfra;
    let count = 0;
    for (let i = 0; i < completed.length; i++) {
      const s = completed[i].status;
      if (
        s === 'no_power' ||
        s === 'no_water' ||
        s === 'no_workers' ||
        s === 'no_deposit' ||
        s === 'missing_input' ||
        s === 'output_full' ||
        s === 'blocked'
      ) {
        count++;
      }
    }
    return count;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutRev, simHalfSec]);

  const unlockedCount = state.unlockedTechs.length;
  const unlockAllTech = state.sandboxOptions.unlockAllTech;
  const expansionUnlocked = useMemo(
    () => isExpansionTechUnlocked(state),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [unlockedCount, unlockAllTech]
  );

  return (
    <aside
      className={`${
        mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full md:translate-x-0'
      } ${
        collapsed ? 'md:w-12' : 'md:w-52'
      } fixed md:relative inset-y-0 left-0 w-64 bg-[#251b17] border-r-2 border-[#1b1412] flex flex-col justify-between shrink-0 z-40 select-none overflow-hidden transition-transform duration-200 md:transition-[width] md:duration-150`}
    >
      <div>
        {/* Brand Identity Header + Collapse Toggle */}
        <div
          className={`h-11 border-b-2 border-[#1b1412] menu-rail-metal flex items-center gap-1 ${
            collapsed ? 'px-3 md:px-0 md:justify-center' : 'px-3 md:px-2.5 justify-between'
          }`}
        >
          <div className={`flex items-center gap-2 min-w-0 ${collapsed ? 'md:hidden' : ''}`}>
            <div className="w-2 h-2 bg-[#f2b632] shrink-0" />
            <span className="font-stencil font-bold text-sm tracking-wider text-[#f2b632] uppercase truncate">
              Factory Empire
            </span>
          </div>

          <div
            className={`flex items-center gap-1.5 ${
              collapsed ? 'ml-auto md:ml-0' : 'ml-auto'
            }`}
          >
            {!collapsed && (
              <span className="font-mono-num text-[10px] text-[#c6b092] hidden md:inline whitespace-nowrap">
                {t('eraPrefix')} {state.currentEra}
              </span>
            )}

            {/* Close button for mobile drawer */}
            {onCloseMobile && (
              <button
                onClick={onCloseMobile}
                className="md:hidden p-1 text-[#c6b092] hover:text-[#f6e7cb] hover:bg-[#3e2d26] rounded-sm cursor-pointer"
                title={t('close')}
              >
                <LogOut className="w-4 h-4 rotate-180" />
              </button>
            )}

            {/* Desktop collapse toggle */}
            <button
              onClick={onToggleCollapse}
              title={collapsed ? t('expandSidebar') : t('collapseSidebar')}
              className="hidden md:flex items-center justify-center p-1.5 text-[#c6b092] hover:text-[#f2b632] hover:bg-[#3e2d26] rounded-sm cursor-pointer"
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Active Sector Summary */}
        {!collapsed && (
          <div className="hidden md:block px-3.5 py-2.5 border-b border-[#6e574e]/60 bg-[#18110e]/55">
            <div className="text-[11px] font-medium text-[#f6e7cb] truncate">
              {state.saveName || t('sectorAlpha')}
            </div>
            <div className="text-[10px] text-[#937a65] truncate mt-0.5">
              {getEraName(state.currentEra, lang)}
            </div>
          </div>
        )}

        {/* Primary Navigation */}
        <nav className="py-2 flex flex-col">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            const tutNavCue = !active && tutorialHighlight?.sidebarView === item.id;
            const label = t(item.labelKey);
            const expansionLocked =
              (item.id === 'expansion' || item.id === 'minerals') && !expansionUnlocked;
            return (
              <button
                key={item.id}
                onClick={() => onSelectView(item.id)}
                title={label}
                className={`relative w-full flex items-center ${
                  collapsed ? 'justify-center md:justify-center px-2' : 'justify-between px-3.5'
                } py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#3e2d26] text-[#f6e7cb]'
                    : tutNavCue
                    ? 'bg-[#3e2d26]/70 text-[#f6e7cb] ring-1 ring-inset ring-[#f2b632]/80'
                    : 'text-[#c6b092] hover:text-[#f6e7cb] hover:bg-[#2f201a]'
                }`}
              >
                {active && (
                  <span className="absolute left-0 top-0 bottom-0 w-0.5 bg-[#f2b632]" />
                )}
                {!active && tutNavCue && (
                  <span className="absolute left-0 top-0 bottom-0 w-0.5 bg-[#f2b632]" />
                )}
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#f2b632]' : tutNavCue ? 'text-[#f2b632]' : 'text-[#937a65]'
                    }`}
                  />
                  <span className={`${collapsed ? 'hidden' : 'inline'} truncate`}>{label}</span>
                </span>
                {!collapsed && item.id === 'dashboard' && haltedCount > 0 && (
                  <span className="font-mono-num text-[10px] text-[#f2b632]">
                    {haltedCount}
                  </span>
                )}
                {!collapsed && expansionLocked && (
                  <Lock className="w-3 h-3 text-[#937a65] shrink-0" />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* System Controls & Account */}
      <div className="border-t border-[#6e574e]/60 py-1.5 flex flex-col">
        <button
          onClick={onOpenSaveLoad}
          title={t('saveWorldsTip')}
          className={`w-full flex items-center ${
            collapsed ? 'justify-center px-2' : 'justify-start px-3.5'
          } gap-2.5 py-2 text-xs text-[#c6b092] hover:text-[#f6e7cb] hover:bg-[#2f201a] transition-colors cursor-pointer`}
        >
          <Save className="w-4 h-4 text-[#937a65] shrink-0" />
          <span className={`${collapsed ? 'hidden' : 'inline'} truncate`}>{t('saves')}</span>
        </button>

        <button
          onClick={onOpenSettings}
          title={t('settingsTip')}
          className={`w-full flex items-center ${
            collapsed ? 'justify-center px-2' : 'justify-start px-3.5'
          } gap-2.5 py-2 text-xs text-[#c6b092] hover:text-[#f6e7cb] hover:bg-[#2f201a] transition-colors cursor-pointer`}
        >
          <Settings className="w-4 h-4 text-[#937a65] shrink-0" />
          <span className={`${collapsed ? 'hidden' : 'inline'} truncate`}>{t('settings')}</span>
        </button>

        <button
          onClick={onOpenMenu}
          title={t('mainMenu')}
          className={`w-full flex items-center ${
            collapsed ? 'justify-center px-2' : 'justify-start px-3.5'
          } gap-2.5 py-2 text-xs text-[#c6b092] hover:text-[#f6e7cb] hover:bg-[#2f201a] transition-colors cursor-pointer`}
        >
          <Home className="w-4 h-4 text-[#937a65] shrink-0" />
          <span className={`${collapsed ? 'hidden' : 'inline'} truncate`}>{t('mainMenu')}</span>
        </button>

        <div
          className={`flex items-center gap-2 py-2 mt-1 border-t border-[#6e574e]/60 text-[11px] ${
            collapsed ? 'px-3.5 md:px-2 md:justify-center' : 'px-3.5 justify-between'
          }`}
        >
          <span className={`${collapsed ? 'md:hidden' : 'inline'} text-[#937a65] truncate`}>
            {userLabel}
          </span>
          <button
            onClick={onLogout}
            title={t('logOut')}
            className={`text-[#c6b092] hover:text-[#d9624d] transition-colors shrink-0 cursor-pointer ${
              collapsed ? 'ml-auto md:ml-0' : 'ml-auto'
            }`}
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
};
