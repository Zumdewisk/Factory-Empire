import {
  ArrowDownToLine,
  Briefcase,
  CloudFog,
  Coins,
  Droplets,
  FlaskConical,
  Map,
  Maximize2,
  Menu,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Route,
  Users,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { TECH_MAP } from '../data/technologies';
import { TutorialHighlightTarget } from '../engine/tutorial';
import { getEraName } from '../i18n/gameContent';
import { formatKeyCode, TranslationKey, useI18n } from '../i18n/translations';
import { GameSettings, GameState, OverlayMode } from '../types/game';
import { WorkspaceView } from './CommandSidebar';

interface TopBarProps {
  state: GameState;
  settings: GameSettings;
  activeView: WorkspaceView;
  overlayMode: OverlayMode;
  menusCollapsed: boolean;
  tutorialHighlight?: TutorialHighlightTarget | null;
  onSetSpeed: (speed: number) => void;
  onRotateCamera: (delta: 1 | -1) => void;
  onZoomCamera: (factor: number) => void;
  onToggleMenus: () => void;
  onSetOverlay: (mode: OverlayMode) => void;
  onSelectView: (view: WorkspaceView) => void;
  onOpenMobileMenu?: () => void;
}

const VIEW_LABEL_KEYS: Record<WorkspaceView, TranslationKey> = {
  city: 'viewCity',
  dashboard: 'viewDashboard',
  economy: 'viewEconomy',
  research: 'viewResearch',
  logic: 'viewLogic',
  expansion: 'viewExpansion',
  minerals: 'viewMinerals',
  telemetry: 'viewTelemetry',
  missions: 'viewMissions',
  'job-priorities': 'viewJobPriorities',
};

export const TopBar: React.FC<TopBarProps> = ({
  state,
  settings,
  activeView,
  overlayMode,
  menusCollapsed,
  tutorialHighlight,
  onSetSpeed,
  onRotateCamera,
  onZoomCamera,
  onToggleMenus,
  onSetOverlay,
  onSelectView,
  onOpenMobileMenu,
}) => {
  const { lang, t } = useI18n();
  const activeTech = state.activeTechId ? TECH_MAP[state.activeTechId] : null;
  const net = state.economy.netProfitPerMin;
  const kb = settings.keyBindings;
  const residents = Math.floor(state.population.total);
  const housingCap = state.population.housingCapacity;
  const jobsAvailable = state.population.jobsAvailable;
  const filledJobs = Math.max(
    0,
    Math.min(residents, jobsAvailable, Math.floor(state.population.employed))
  );
  const hasJobShortage = jobsAvailable > 0 && filledJobs < jobsAvailable;

  const cycleMobileSpeed = () => {
    const next =
      state.simSpeed === 0 ? 1 : state.simSpeed === 1 ? 2 : state.simSpeed === 2 ? 4 : 0;
    onSetSpeed(next);
  };

  return (
    <header className="h-11 w-full bg-[#251b17] border-b-2 border-[#1b1412] px-2 sm:px-3 flex items-center justify-between gap-2 shrink-0 z-20 overflow-hidden">
      {/* Left: Mobile Drawer Trigger + Workspace Title & Live Telemetry Strip */}
      <div className="flex-1 min-w-0 overflow-hidden flex items-center gap-1 sm:gap-2 text-xs">
        {onOpenMobileMenu && (
          <button
            onClick={onOpenMobileMenu}
            className="md:hidden p-1.5 rounded-sm bg-[#18110e] border border-[#6e574e] text-[#f6e7cb] hover:bg-[#3e2d26] cursor-pointer shrink-0"
            title={t('mobileMenu')}
          >
            <Menu className="w-4 h-4" />
          </button>
        )}

        <span className="font-stencil font-bold text-xs text-[#f2b632] tracking-wider uppercase whitespace-nowrap shrink-0 hidden 2xl:inline">
          {t(VIEW_LABEL_KEYS[activeView])}
        </span>

        <div className="h-4 w-px bg-[#6e574e] shrink-0 hidden 2xl:block" />

        <button
          onClick={() => onSelectView('economy')}
          className="flex items-center gap-1 hover:bg-[#3e2d26] px-1.5 sm:px-2 py-1 rounded-sm transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          title={t('viewEconomy')}
        >
          <Coins className="w-3.5 h-3.5 text-[#f2b632] shrink-0" />
          <span className="font-mono-num font-medium text-[#f6e7cb] text-xs">
            {state.sandboxOptions.unlimitedMoney
              ? t('unlimited')
              : `$${Math.floor(state.economy.money).toLocaleString()}`}
          </span>
          <span
            className={`font-mono-num text-[11px] hidden sm:inline ${
              net >= 0 ? 'text-[#9ac96b]' : 'text-[#d9624d]'
            }`}
          >
            {net >= 0 ? '+' : ''}
            {Math.round(net)}/m
          </span>
        </button>

        <button
          onClick={() => onSelectView('telemetry')}
          className="flex items-center gap-1.5 hover:bg-[#3e2d26] px-1.5 py-1 rounded-sm transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          title={`${t('hudCitizensTooltip')}: ${residents}/${housingCap} (${Math.round(
            state.population.happiness
          )}%)`}
        >
          <Users className="w-3.5 h-3.5 text-[#c6b092] shrink-0" />
          <span className="hidden 2xl:inline text-[11px] text-[#c6b092]">
            {t('hudCitizensShort')}
          </span>
          <span className="font-mono-num font-medium text-[#f6e7cb]">
            {residents}/{housingCap}
          </span>
          <span className="hidden xl:inline text-[#c6b092] font-mono-num text-[11px]">
            {Math.round(state.population.happiness)}%
          </span>
        </button>

        <button
          onClick={() => onSelectView('telemetry')}
          className="hidden sm:flex items-center gap-1.5 hover:bg-[#3e2d26] px-1.5 py-1 rounded-sm transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          title={`${t('hudJobsTooltip')}: ${filledJobs}/${jobsAvailable}`}
        >
          <Briefcase
            className={`w-3.5 h-3.5 shrink-0 ${
              jobsAvailable === 0
                ? 'text-[#937a65]'
                : hasJobShortage
                ? 'text-[#f2b632]'
                : 'text-[#9ac96b]'
            }`}
          />
          <span className="hidden 2xl:inline text-[11px] text-[#c6b092]">
            {t('hudJobsShort')}
          </span>
          <span
            className={`font-mono-num font-medium ${
              hasJobShortage ? 'text-[#f2b632]' : 'text-[#f6e7cb]'
            }`}
          >
            {filledJobs}/{jobsAvailable}
          </span>
        </button>

        <div
          className="hidden xl:flex items-center gap-2 font-mono-num text-[11px] text-[#c6b092] px-1 shrink-0 whitespace-nowrap"
          title={`${t('powerOutput')} & ${t('waterSupply')}`}
        >
          <span className="flex items-center gap-1">
            <Zap
              className={`w-3.5 h-3.5 shrink-0 ${
                state.utilities.powerEfficiency < 0.99 ? 'text-[#f2b632]' : 'text-[#9ac96b]'
              }`}
            />
            {Math.round(state.utilities.powerConsumedMW)}/{Math.round(state.utilities.powerProducedMW)}MW
          </span>
          <span className="flex items-center gap-1">
            <Droplets
              className={`w-3.5 h-3.5 shrink-0 ${
                state.utilities.waterEfficiency < 0.99 ? 'text-[#d9624d]' : 'text-[#c6b092]'
              }`}
            />
            {Math.round(state.utilities.waterConsumedL)}/{Math.round(state.utilities.waterProducedL)}L
          </span>
        </div>

        <button
          onClick={() => onSelectView('research')}
          className="hidden xl:flex items-center gap-1.5 hover:bg-[#3e2d26] px-1.5 py-1 rounded-sm transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          title={`${t('viewResearch')}: ${t('eraPrefix')} ${state.currentEra} · ${getEraName(
            state.currentEra,
            lang
          )}`}
        >
          <FlaskConical className="w-3.5 h-3.5 text-[#f2b632] shrink-0" />
          <span className="text-[#f6e7cb] whitespace-nowrap">
            {t('eraPrefix')} {state.currentEra}
          </span>
          <span className="hidden 2xl:inline text-[#c6b092] whitespace-nowrap">
            · {getEraName(state.currentEra, lang)}
          </span>
          <span className="font-mono-num text-[#f2b632]">
            {activeTech
              ? `${Math.floor(state.researchPoints)}/${activeTech.costRP} RP`
              : `${Math.floor(state.researchPoints)} RP`}
          </span>
        </button>
      </div>

      {/* Right: Map Controls, Fold Menus & Simulation Clock */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 whitespace-nowrap">
        {activeView === 'city' && (
          <>
            <div className="hidden md:flex items-center bg-[#18110e] border border-[#6e574e] rounded-sm overflow-hidden shrink-0">
              {(
                [
                  { id: 'none', labelKey: 'overlayMap', icon: Map, activeColor: 'text-[#f2b632]' },
                  { id: 'power', labelKey: 'overlayPower', icon: Zap, activeColor: 'text-[#F2B84B]' },
                  { id: 'water', labelKey: 'overlayWater', icon: Droplets, activeColor: 'text-[#66B4EB]' },
                  { id: 'logistics', labelKey: 'overlayBelts', icon: Route, activeColor: 'text-[#E59B62]' },
                  { id: 'underground', labelKey: 'overlayUnderground', icon: ArrowDownToLine, activeColor: 'text-[#f2b632]' },
                  { id: 'pollution', labelKey: 'overlayPollution', icon: CloudFog, activeColor: 'text-[#d9624d]' },
                ] as {
                  id: OverlayMode;
                  labelKey: TranslationKey;
                  icon: React.ComponentType<{ className?: string }>;
                  activeColor: string;
                }[]
              ).map((ov) => {
                const isActive = overlayMode === ov.id;
                const tutOvCue =
                  !isActive &&
                  (tutorialHighlight?.overlayMode === ov.id ||
                    (tutorialHighlight?.overlayMode === 'power' && ov.id === 'water'));
                const Icon = ov.icon;
                return (
                  <button
                    key={ov.id}
                    onClick={() => onSetOverlay(ov.id)}
                    className={`p-1.5 transition-colors cursor-pointer border-r border-[#6e574e]/70 last:border-r-0 ${
                      isActive
                        ? `bg-[#3e2d26] ${ov.activeColor}`
                        : tutOvCue
                        ? 'bg-[#3e2d26]/80 text-[#f2b632] ring-1 ring-inset ring-[#f2b632]/80'
                        : 'text-[#c6b092] hover:text-[#f6e7cb] hover:bg-[#2f201a]'
                    }`}
                    title={t(ov.labelKey)}
                    aria-label={t(ov.labelKey)}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                );
              })}
            </div>

            {/* Zoom & Camera Rotation Controls */}
            <div className="hidden sm:flex items-center bg-[#18110e] border border-[#6e574e] rounded-sm overflow-hidden shrink-0">
              <button
                onClick={() => onZoomCamera(0.84)}
                className="p-1.5 text-[#c6b092] hover:text-[#f6e7cb] hover:bg-[#3e2d26] cursor-pointer"
                title={`${t('zoomOutTitle')} (${formatKeyCode(kb.zoomOut, lang)})`}
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => onZoomCamera(1.19)}
                className="p-1.5 text-[#c6b092] hover:text-[#f6e7cb] hover:bg-[#3e2d26] cursor-pointer border-r border-[#6e574e]/70"
                title={`${t('zoomInTitle')} (${formatKeyCode(kb.zoomIn, lang)})`}
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => onRotateCamera(-1)}
                className="p-1.5 text-[#c6b092] hover:text-[#f6e7cb] hover:bg-[#3e2d26] cursor-pointer"
                title={`${t('rotateLeftTitle')} (${formatKeyCode(kb.rotateCameraLeft, lang)})`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => onRotateCamera(1)}
                className="p-1.5 text-[#c6b092] hover:text-[#f6e7cb] hover:bg-[#3e2d26] cursor-pointer"
                title={`${t('rotateRightTitle')} (${formatKeyCode(kb.rotateCameraRight, lang)})`}
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}

        {/* Fold / Show Menus Button */}
        <button
          onClick={onToggleMenus}
          className={`hidden sm:flex items-center gap-1.5 px-2 py-1 rounded-sm border text-[11px] transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
            menusCollapsed
              ? 'bg-[#eaa828] border-[#f6c744] text-[#24160b] font-semibold'
              : 'bg-[#18110e] border-[#6e574e] text-[#c6b092] hover:text-[#f6e7cb] hover:border-[#f2b632]'
          }`}
          title={`${menusCollapsed ? t('expandMenus') : t('collapseMenus')} (${formatKeyCode(
            kb.toggleMenus,
            lang
          )})`}
        >
          {menusCollapsed ? (
            <Maximize2 className="w-3.5 h-3.5" />
          ) : (
            <Minimize2 className="w-3.5 h-3.5" />
          )}
          <span className="hidden 2xl:inline">
            {menusCollapsed ? t('expandMenus') : t('collapseMenus')}
          </span>
        </button>

        {/* Desktop Simulation Clock */}
        <div className="hidden sm:flex items-center bg-[#18110e] border border-[#6e574e] rounded-sm overflow-hidden text-[11px] font-mono-num shrink-0">
          <button
            onClick={() => onSetSpeed(0)}
            className={`px-2 py-1 flex items-center gap-1 cursor-pointer ${
              state.simSpeed === 0
                ? 'bg-[#d9624d] text-[#18110e] font-semibold'
                : 'text-[#c6b092] hover:text-[#f6e7cb]'
            }`}
            title={`${t('pauseTitle')} (${formatKeyCode(kb.togglePause, lang)})`}
          >
            <Pause className="w-3 h-3" />
          </button>
          {[1, 2, 4, 8].map((spd, idx) => (
            <button
              key={spd}
              onClick={() => onSetSpeed(spd)}
              className={`px-2 py-1 flex items-center gap-0.5 cursor-pointer ${
                state.simSpeed === spd
                  ? 'bg-[#f2b632] text-[#24160b] font-bold'
                  : 'text-[#c6b092] hover:text-[#f6e7cb]'
              }`}
              title={`${t('speed')} ${spd}x (${idx + 1})`}
            >
              {spd === 1 && state.simSpeed === 0 ? <Play className="w-3 h-3" /> : null}
              {spd}x
            </button>
          ))}
        </div>

        {/* Mobile Compact Simulation Speed Cycler */}
        <button
          onClick={cycleMobileSpeed}
          className={`sm:hidden px-2.5 py-1 rounded-sm border text-[11px] font-mono-num font-semibold flex items-center gap-1 cursor-pointer ${
            state.simSpeed === 0
              ? 'bg-[#d9624d] border-[#d9624d] text-[#18110e]'
              : 'bg-[#18110e] border-[#6e574e] text-[#f2b632]'
          }`}
          title={`${t('speed')} (${state.simSpeed}x)`}
        >
          {state.simSpeed === 0 ? (
            <>
              <Pause className="w-3 h-3 text-[#18110e]" />
              <span>0x</span>
            </>
          ) : (
            <>
              <Play className="w-3 h-3 text-[#f2b632]" />
              <span>{state.simSpeed}x</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};
