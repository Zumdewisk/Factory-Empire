import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Cloud,
  CloudOff,
  Compass,
  Download,
  FolderOpen,
  HardDrive,
  LogOut,
  Play,
  PlusCircle,
  RotateCcw,
  Settings,
  ShieldAlert,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { useAuth } from '../contexts/AuthContext';
import { CHALLENGES } from '../data/campaigns';
import { CURRENT_GAME_VERSION, LATEST_RELEASE } from '../data/releaseNotes';
import { deleteCloudSaveMeta } from '../firebase';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { getChallengeMeta, getEraName } from '../i18n/gameContent';
import { useI18n } from '../i18n/translations';
import {
  deleteSaveSlot,
  getLastSeenGameVersion,
  listMergedSaveSlots,
  loadMergedSaveSlot,
  parseImportedSaveJson,
  setLastSeenGameVersion,
} from '../storage/saveManager';
import { PWAInstallModal } from './PWAInstallModal';
import { ReleaseNotesModal } from './ReleaseNotesModal';
import {
  DifficultyLevel,
  GameState,
  MapSize,
  NewGameConfig,
  ResourceAbundance,
  SandboxOptions,
  SaveSlotMeta,
} from '../types/game';

interface MainMenuProps {
  onStartNewGame: (config: NewGameConfig) => void;
  onLoadState: (state: GameState) => void;
  onOpenSettings: () => void;
  onLogout: () => Promise<void>;
  hasActiveSession?: boolean;
  onResumeSession?: () => void;
}

type MenuView = 'hub' | 'new' | 'load';
type NewGameModeTab = 'campaign' | 'sandbox' | 'challenges';

const RANDOM_SEEDS = [
  'IRONVALLEY',
  'BRASSWORKS',
  'TIMBERCREEK',
  'COALRIDGE',
  'STEAMFORD',
  'FOUNDRYBAY',
];

const RivetBolt: React.FC = () => (
  <span className="w-3.5 h-3.5 rounded-full bg-[#2b211e] border border-[#68544c] flex items-center justify-center shrink-0">
    <span className="w-2 h-[1.5px] bg-[#140e0c] rotate-45 block" />
  </span>
);

interface BrassPlateButtonProps {
  label: string;
  sublabel?: string;
  chamfer?: 'left' | 'right';
  variant?: 'brass' | 'iron';
  disabled?: boolean;
  onClick: () => void;
  icon?: React.ReactNode;
}

const BrassPlateButton: React.FC<BrassPlateButtonProps> = ({
  label,
  sublabel,
  chamfer = 'left',
  variant = 'brass',
  disabled,
  onClick,
  icon,
}) => {
  const clip = chamfer === 'left' ? 'plate-chamfer-left' : 'plate-chamfer-right';
  const surface = variant === 'brass' ? 'plate-brass-surface' : 'plate-iron-surface';
  const textColor = variant === 'brass' ? 'text-[#472c12]' : 'text-[#e8c67a]';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`group relative w-full p-[4px] bg-[#211815] border-2 border-[#6e574e] ${clip} transition-transform active:translate-y-[1px] disabled:opacity-50 cursor-pointer`}
    >
      <div
        className={`relative w-full py-3.5 px-6 ${clip} ${surface} border-t-2 border-white/35 border-b-2 border-black/35 flex items-center justify-center gap-3`}
      >
        {/* Subtle riveted corner dots */}
        <span className="w-1.5 h-1.5 rounded-full bg-[#5c3a1a]/60 absolute top-2 left-4" />
        <span className="w-1.5 h-1.5 rounded-full bg-[#5c3a1a]/60 absolute bottom-2 right-4" />

        {icon && <span className={`${textColor} shrink-0`}>{icon}</span>}
        <div className="text-center leading-none">
          <div
            className={`font-stencil font-bold text-2xl sm:text-[26px] tracking-wider uppercase ${textColor}`}
          >
            {label}
          </div>
          {sublabel && (
            <div
              className={`font-mono-num text-[10px] uppercase tracking-wider mt-1 ${
                variant === 'brass' ? 'text-[#5b3818]/90' : 'text-[#c6b092]'
              }`}
            >
              {sublabel}
            </div>
          )}
        </div>
      </div>
    </button>
  );
};

export const MainMenu: React.FC<MainMenuProps> = ({
  onStartNewGame,
  onLoadState,
  onOpenSettings,
  onLogout,
  hasActiveSession,
  onResumeSession,
}) => {
  const { lang, t } = useI18n();
  const { user, isBusy, authNotice, authError, resendVerificationEmail, refreshAuthUser } =
    useAuth();
  const { canPrompt, isInstalled, platform, promptInstall, showInstallGuide, setShowInstallGuide } =
    usePWAInstall();

  const [view, setView] = useState<MenuView>('hub');
  const [newTab, setNewTab] = useState<NewGameModeTab>('campaign');
  const [saves, setSaves] = useState<SaveSlotMeta[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loadingSlotId, setLoadingSlotId] = useState<string | null>(null);
  const [showReleaseNotes, setShowReleaseNotes] = useState<boolean>(
    () => getLastSeenGameVersion() !== CURRENT_GAME_VERSION
  );

  const [mapSize, setMapSize] = useState<MapSize>('medium');
  const [seed, setSeed] = useState<string>(RANDOM_SEEDS[0]);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('balanced');
  const [startingMoney, setStartingMoney] = useState<number>(1800);
  const [abundance, setAbundance] = useState<ResourceAbundance>('standard');
  const [initialSpeed, setInitialSpeed] = useState<number>(1);
  const [startingEra, setStartingEra] = useState<number>(1);
  const [enableTutorial, setEnableTutorial] = useState<boolean>(true);
  const [sandboxOptions, setSandboxOptions] = useState<SandboxOptions>({
    unlimitedMoney: false,
    instantBuild: false,
    unlockAllTech: true,
    unlimitedStorage: false,
  });

  const refreshSaves = useCallback(() => {
    return listMergedSaveSlots(user)
      .then(setSaves)
      .catch(() => setSaves([]));
  }, [user]);

  useEffect(() => {
    void refreshSaves();
  }, [refreshSaves]);

  const handleCloseReleaseNotes = useCallback(() => {
    setLastSeenGameVersion(CURRENT_GAME_VERSION);
    setShowReleaseNotes(false);
    soundEngine.playClick();
  }, []);

  const handleDeleteSave = async (slotId: string) => {
    setLoadError(null);
    setDeletingId(slotId);
    try {
      await deleteSaveSlot(slotId);
      if (user) {
        await deleteCloudSaveMeta(user, slotId).catch(() => {});
      }
      setPendingDeleteId(null);
      await refreshSaves();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to delete save');
    } finally {
      setDeletingId(null);
    }
  };

  const latestSave = saves[0] || null;

  const handleContinueLatest = async () => {
    if (!latestSave) return;
    setLoadingSlotId(latestSave.id);
    setLoadError(null);
    try {
      const loaded = await loadMergedSaveSlot(user, latestSave);
      onLoadState(loaded);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load save');
    } finally {
      setLoadingSlotId(null);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const loaded = parseImportedSaveJson(text);
      onLoadState(loaded);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Invalid save file');
    }
  };

  const launchCampaign = () => {
    onStartNewGame({
      mode: 'campaign',
      mapSize,
      seed: seed.trim() || 'EMPIRE-1',
      difficulty,
      startingMoney,
      abundance,
      initialSpeed,
      startingEra,
      sandboxOptions: {
        unlimitedMoney: false,
        instantBuild: false,
        unlockAllTech: false,
        unlimitedStorage: false,
      },
      enableTutorial,
    });
  };

  const launchSandbox = () => {
    onStartNewGame({
      mode: 'sandbox',
      mapSize,
      seed: seed.trim() || 'SANDBOX-1',
      difficulty,
      startingMoney: sandboxOptions.unlimitedMoney ? 999999 : startingMoney,
      abundance,
      initialSpeed,
      startingEra: sandboxOptions.unlockAllTech ? 7 : startingEra,
      sandboxOptions,
      enableTutorial: false,
    });
  };

  const launchChallenge = (challengeId: string, chMapSize: MapSize, chMoney: number) => {
    onStartNewGame({
      mode: 'challenge',
      challengeId,
      mapSize: chMapSize,
      seed: `${challengeId.toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`,
      difficulty: 'balanced',
      startingMoney: chMoney,
      abundance: 'standard',
      initialSpeed: 1,
      startingEra: 1,
      sandboxOptions: {
        unlimitedMoney: false,
        instantBuild: false,
        unlockAllTech: false,
        unlimitedStorage: false,
      },
      enableTutorial: false,
    });
  };

  const displayName =
    user?.displayName || user?.email?.split('@')[0] || 'Industrialist';

  return (
    <div className="h-screen w-screen bg-[#18110e] text-[#f6e7cb] flex items-center justify-center p-2 sm:p-5 overflow-y-auto">
      {/* Heavy Industrial Cabinet Container */}
      <div
        className={`relative w-full ${
          view === 'hub' ? 'max-w-2xl' : 'max-w-5xl'
        } border-4 border-[#1b1412] bg-[#2f201a] flex flex-col overflow-hidden`}
      >
        {/* Top Heavy Iron Crossbar */}
        <div className="h-11 menu-rail-metal border-b-4 border-[#1b1412] px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <RivetBolt />
            <span className="font-stencil font-bold tracking-widest text-sm sm:text-base text-[#f2b632] uppercase truncate">
              FACTORY EMPIRE
            </span>
          </div>
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setShowReleaseNotes(true);
              }}
              title={t('whatsNewVersionTip')}
              aria-label={`${t('whatsNewTitle')} v${CURRENT_GAME_VERSION}`}
              className="px-2 py-0.5 bg-[#1b1412] hover:bg-[#3e2d26] border border-[#6e574e] hover:border-[#f2b632] font-mono-num text-[11px] text-[#e4a124] hover:text-[#f2b632] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              v{CURRENT_GAME_VERSION}
            </button>
            <span className="font-mono-num text-[11px] text-[#c6b092] truncate hidden sm:inline">
              {displayName}
            </span>
            <RivetBolt />
          </div>
        </div>

        {/* Middle Frame: Left Chain Rail + Center Steel Slatted Wall + Right Chain Rail */}
        <div className="flex flex-1 min-h-[460px]">
          {/* Left Riveted Iron Rail with Chain Shaft */}
          <div className="hidden sm:flex w-10 menu-rail-metal border-r-4 border-[#1a1311] flex-col items-center justify-between py-3 shrink-0">
            <RivetBolt />
            <div className="w-5 flex-1 my-3 border-2 border-[#1a1311] menu-chain-shaft" />
            <RivetBolt />
          </div>

          {/* Center Horizontal Slatted Steel / Rust Panel */}
          <div className="flex-1 menu-steel-wall p-5 sm:p-8 flex flex-col justify-center">
            {/* Unverified Email / Alerts */}
            {user && !user.emailVerified && (
              <div className="mb-4 p-2.5 bg-[#1b1412] border-2 border-[#e4a124] text-xs text-[#f6e7cb] flex flex-wrap items-center justify-between gap-2">
                <span>{t('verifyEmailBanner')}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={resendVerificationEmail}
                    disabled={isBusy}
                    className="px-2.5 py-1 bg-[#3e2d26] hover:bg-[#4e3d36] border border-[#6e574e] text-[#f6e7cb] text-[11px] cursor-pointer"
                  >
                    {t('resend')}
                  </button>
                  <button
                    onClick={refreshAuthUser}
                    disabled={isBusy}
                    className="px-2.5 py-1 bg-[#eaa828] text-[#24160b] font-bold text-[11px] cursor-pointer"
                  >
                    {t('refresh')}
                  </button>
                </div>
              </div>
            )}

            {(authNotice || authError || loadError) && (
              <div
                className={`mb-4 p-2.5 border-2 text-xs flex items-center gap-2 bg-[#1b1412] ${
                  authError || loadError
                    ? 'border-[#d9624d] text-[#f6e7cb]'
                    : 'border-[#9ac96b] text-[#f6e7cb]'
                }`}
              >
                {(authError || loadError) && <ShieldAlert className="w-4 h-4 text-[#d9624d]" />}
                <span>{authError || loadError || authNotice}</span>
              </div>
            )}

            {/* HUB MENU: Exact user choices in chunky chamfered brass metal plates */}
            {view === 'hub' && (
              <div className="max-w-md w-full mx-auto space-y-3.5">
                {hasActiveSession && onResumeSession && (
                  <BrassPlateButton
                    label={t('resumeGame')}
                    sublabel={t('returnActiveSector')}
                    chamfer="right"
                    onClick={onResumeSession}
                    icon={<Play className="w-5 h-5" />}
                  />
                )}

                {!hasActiveSession && latestSave && (
                  <BrassPlateButton
                    label={t('continueGame')}
                    sublabel={`${latestSave.name} · ${t('eraPrefix')} ${latestSave.era} · Pop ${latestSave.population}`}
                    chamfer="right"
                    variant="iron"
                    onClick={handleContinueLatest}
                    icon={<Play className="w-5 h-5" />}
                  />
                )}

                <BrassPlateButton
                  label={t('newGame')}
                  chamfer="left"
                  onClick={() => setView('new')}
                  icon={<PlusCircle className="w-5 h-5" />}
                />

                <BrassPlateButton
                  label={t('loadGame')}
                  sublabel={
                    saves.length > 0
                      ? `${saves.length} ${
                          saves.length === 1 ? t('savedWorldSingle') : t('savedWorldPlural')
                        }`
                      : undefined
                  }
                  chamfer="right"
                  onClick={() => {
                    setPendingDeleteId(null);
                    setLoadError(null);
                    void refreshSaves();
                    setView('load');
                  }}
                  icon={<FolderOpen className="w-5 h-5" />}
                />

                <BrassPlateButton
                  label={t('settings')}
                  chamfer="left"
                  onClick={onOpenSettings}
                  icon={<Settings className="w-5 h-5" />}
                />

                {!isInstalled && (
                  <BrassPlateButton
                    label={t('installApp')}
                    sublabel={t('installAppDesc')}
                    chamfer="right"
                    variant="iron"
                    onClick={() => {
                      if (canPrompt) {
                        void promptInstall();
                      } else {
                        setShowInstallGuide(true);
                      }
                    }}
                    icon={<Download className="w-5 h-5 text-[#eaa828]" />}
                  />
                )}

                <BrassPlateButton
                  label={t('logOut')}
                  chamfer={isInstalled ? 'right' : 'left'}
                  onClick={onLogout}
                  disabled={isBusy}
                  icon={<LogOut className="w-5 h-5" />}
                />
              </div>
            )}

            {/* NEW GAME CONFIGURATION */}
            {view === 'new' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#1b1412] pb-3">
                  <button
                    onClick={() => setView('hub')}
                    className="flex items-center gap-2 px-3 py-1.5 bg-[#3a2d28] hover:bg-[#4e3d36] border-2 border-[#6e574e] text-xs font-stencil font-bold uppercase tracking-wider text-[#f0ba3e] cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    {t('back')}
                  </button>

                  <div className="flex flex-wrap items-center border-2 border-[#1b1412] bg-[#1e1614]">
                    {(
                      [
                        { id: 'campaign', label: t('campaign'), icon: Compass },
                        { id: 'sandbox', label: t('sandbox'), icon: Sparkles },
                        { id: 'challenges', label: t('challenges'), icon: Trophy },
                      ] as const
                    ).map((item) => {
                      const Icon = item.icon;
                      const active = newTab === item.id;
                      return (
                        <button
                          key={item.id}
                          onClick={() => setNewTab(item.id)}
                          className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-stencil font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#eaa828] text-[#3a210c]'
                              : 'text-[#c7b8ae] hover:text-[#f0ba3e]'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {(newTab === 'campaign' || newTab === 'sandbox') && (
                  <div className="bg-[#1f1715]/90 border-2 border-[#4d3b34] p-5 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[11px] font-mono-num uppercase text-[#c7b8ae] mb-1">
                          {t('worldSeed')}
                        </label>
                        <div className="flex gap-2">
                            <input
                              type="text"
                              value={seed}
                              onChange={(e) => setSeed(e.target.value)}
                              className="flex-1 bg-[#18110e] border-2 border-[#6e574e] px-3 py-1.5 text-xs font-mono-num text-[#f6e7cb] focus:outline-none focus:border-[#f2b632]"
                              placeholder="Seed..."
                            />
                            <button
                              onClick={() =>
                                setSeed(
                                  `${RANDOM_SEEDS[Math.floor(Math.random() * RANDOM_SEEDS.length)]}-${Math.floor(
                                    Math.random() * 900 + 100
                                  )}`
                                )
                              }
                              className="px-3 py-1.5 bg-[#3e2d26] hover:bg-[#4e3d36] border-2 border-[#6e574e] text-xs text-[#f2b632] cursor-pointer"
                              title="Random seed"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-mono-num uppercase text-[#c6b092] mb-1">
                            {t('mapSize')}
                          </label>
                          <div className="grid grid-cols-3 gap-2">
                            {(
                              [
                                { id: 'small', label: '48×48' },
                                { id: 'medium', label: '72×72' },
                                { id: 'large', label: '104×104' },
                              ] as const
                            ).map((s) => (
                              <button
                                key={s.id}
                                onClick={() => setMapSize(s.id)}
                                className={`py-1.5 px-2 text-xs font-mono-num border-2 cursor-pointer ${
                                  mapSize === s.id
                                    ? 'bg-[#eaa828] border-[#f6c744] text-[#24160b] font-bold'
                                    : 'bg-[#18110e] border-[#6e574e] text-[#c6b092] hover:text-[#f6e7cb]'
                                }`}
                              >
                                {s.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-mono-num uppercase text-[#c6b092] mb-1">
                            {t('difficulty')}
                          </label>
                          <div className="grid grid-cols-3 gap-2">
                            {(
                              [
                                { id: 'casual', label: t('difficultyCasual') },
                                { id: 'balanced', label: t('difficultyBalanced') },
                                { id: 'hardcore', label: t('difficultyHardcore') },
                              ] as { id: DifficultyLevel; label: string }[]
                            ).map((d) => (
                              <button
                                key={d.id}
                                onClick={() => setDifficulty(d.id)}
                                className={`py-1.5 px-2 text-xs border-2 cursor-pointer ${
                                  difficulty === d.id
                                    ? 'bg-[#eaa828] border-[#f6c744] text-[#24160b] font-bold'
                                    : 'bg-[#18110e] border-[#6e574e] text-[#c6b092] hover:text-[#f6e7cb]'
                                }`}
                              >
                                {d.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-mono-num uppercase text-[#c6b092] mb-1">
                            {t('resourceDeposits')}
                          </label>
                          <div className="grid grid-cols-3 gap-2">
                            {(
                              [
                                { id: 'scarce', label: t('abundanceScarce') },
                                { id: 'standard', label: t('abundanceStandard') },
                                { id: 'rich', label: t('abundanceRich') },
                              ] as { id: ResourceAbundance; label: string }[]
                            ).map((a) => (
                              <button
                                key={a.id}
                                onClick={() => setAbundance(a.id)}
                                className={`py-1.5 px-2 text-xs border-2 cursor-pointer ${
                                  abundance === a.id
                                    ? 'bg-[#eaa828] border-[#f6c744] text-[#24160b] font-bold'
                                    : 'bg-[#18110e] border-[#6e574e] text-[#c6b092] hover:text-[#f6e7cb]'
                                }`}
                              >
                                {a.label}
                              </button>
                            ))}
                          </div>
                        </div>

                      <div>
                        <label className="block text-[11px] font-mono-num uppercase text-[#c7b8ae] mb-1">
                          {t('startingFunds')}:{' '}
                          <span className="text-[#f0ba3e]">${startingMoney}</span>
                        </label>
                        <input
                          type="range"
                          min={800}
                          max={10000}
                          step={200}
                          value={startingMoney}
                          onChange={(e) => setStartingMoney(Number(e.target.value))}
                          className="w-full accent-[#eaa828]"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-mono-num uppercase text-[#c6b092] mb-1">
                            {t('startingEra')}
                          </label>
                          <select
                            value={startingEra}
                            onChange={(e) => setStartingEra(Number(e.target.value))}
                            className="w-full bg-[#18110e] border-2 border-[#6e574e] px-2 py-1.5 text-xs text-[#f6e7cb] focus:outline-none focus:border-[#f2b632]"
                          >
                            {[1, 2, 3, 4, 5, 6, 7, 8].map((e) => (
                              <option key={e} value={e}>
                                {t('eraPrefix')} {e}: {getEraName(e, lang)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-mono-num uppercase text-[#c6b092] mb-1">
                            {t('speed')}
                          </label>
                          <select
                            value={initialSpeed}
                            onChange={(e) => setInitialSpeed(Number(e.target.value))}
                            className="w-full bg-[#18110e] border-2 border-[#6e574e] px-2 py-1.5 text-xs text-[#f6e7cb] focus:outline-none focus:border-[#f2b632]"
                          >
                            <option value={1}>{t('speedNormal')}</option>
                            <option value={2}>{t('speedFast')}</option>
                            <option value={4}>{t('speedRapid')}</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {newTab === 'campaign' ? (
                      <label className="flex items-center gap-2 text-xs text-[#e8d9bd] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={enableTutorial}
                          onChange={(e) => setEnableTutorial(e.target.checked)}
                          className="accent-[#eaa828] w-4 h-4"
                        />
                        {t('includeTutorial')}
                      </label>
                    ) : (
                      <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#4d3b34]">
                        {(
                          [
                            { key: 'unlimitedMoney', label: t('unlimitedMoney') },
                            { key: 'instantBuild', label: t('instantBuild') },
                            { key: 'unlockAllTech', label: t('unlockAllTech') },
                            { key: 'unlimitedStorage', label: t('unlimitedStorage') },
                          ] as const
                        ).map((opt) => (
                          <label
                            key={opt.key}
                            className="flex items-center gap-2 text-xs text-[#e8d9bd] cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={sandboxOptions[opt.key]}
                              onChange={(e) =>
                                setSandboxOptions((prev) => ({
                                  ...prev,
                                  [opt.key]: e.target.checked,
                                }))
                              }
                              className="accent-[#eaa828] w-4 h-4"
                            />
                            {opt.label}
                          </label>
                        ))}
                      </div>
                    )}

                    <div className="max-w-xs pt-1">
                      <BrassPlateButton
                        label={newTab === 'campaign' ? t('startCampaign') : t('launchSandbox')}
                        chamfer="left"
                        onClick={newTab === 'campaign' ? launchCampaign : launchSandbox}
                      />
                    </div>
                  </div>
                )}

                {newTab === 'challenges' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 max-h-[380px] overflow-y-auto pr-1">
                    {CHALLENGES.map((ch) => {
                      const chMeta = getChallengeMeta(ch, lang);
                      return (
                      <div
                        key={ch.id}
                        className="bg-[#1f1715]/90 border-2 border-[#4d3b34] p-4 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center justify-between text-[11px] font-mono-num text-[#f0ba3e] mb-1">
                            <span>{chMeta.difficulty}</span>
                            <span>
                              {ch.mapSize.toUpperCase()} ·{' '}
                              {ch.timeLimitSec > 0
                                ? `${Math.round(ch.timeLimitSec / 60)}m`
                                : t('untimed')}
                            </span>
                          </div>
                          <h3 className="font-stencil font-bold text-base text-[#f6e7cb]">
                            {chMeta.title}
                          </h3>
                          <p className="text-xs text-[#c6b092] mt-1">{chMeta.description}</p>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-[#6e574e]/60">
                          <span className="text-xs font-mono-num text-[#c6b092]">
                            ${ch.startingMoney.toLocaleString()}
                          </span>
                          <button
                            onClick={() =>
                              launchChallenge(ch.id, ch.mapSize, ch.startingMoney)
                            }
                            className="px-3.5 py-1.5 bg-[#eaa828] hover:bg-[#f6c744] text-[#3a210c] font-stencil font-bold text-xs uppercase cursor-pointer"
                          >
                            {t('start')}
                          </button>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* LOAD GAME VIEW */}
            {view === 'load' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#1b1412] pb-3">
                  <button
                    onClick={() => {
                      setPendingDeleteId(null);
                      setLoadError(null);
                      setView('hub');
                    }}
                    className="flex items-center gap-2 px-3 py-1.5 bg-[#3a2d28] hover:bg-[#4e3d36] border-2 border-[#6e574e] text-xs font-stencil font-bold uppercase tracking-wider text-[#f0ba3e] cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    {t('back')}
                  </button>

                  <label className="flex items-center gap-2 px-3 py-1.5 bg-[#3a2d28] hover:bg-[#4e3d36] border-2 border-[#6e574e] text-xs font-stencil font-bold uppercase tracking-wider text-[#f0ba3e] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {t('importSaveJson')}
                    <input type="file" accept=".json" onChange={handleImportFile} className="hidden" />
                  </label>
                </div>

                <div className="bg-[#1f1715]/90 border-2 border-[#4d3b34] divide-y divide-[#4d3b34] max-h-[360px] overflow-y-auto">
                  {saves.length === 0 ? (
                    <p className="text-xs text-[#c7b8ae] p-6 text-center">
                      {t('noSavedWorlds')}
                    </p>
                  ) : (
                    saves.map((s) => (
                      <div
                        key={s.id}
                        className="p-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#2b201d]"
                      >
                        <div>
                          <div className="flex items-center gap-2 font-stencil font-bold text-sm text-[#f6e7cb]">
                            <span>
                              {s.name} {s.isAutoSave ? '(AUTO-SAVE)' : ''}
                            </span>
                            {s.hasFullSync && (s.syncSource === 'cloud' || s.syncSource === 'synced') ? (
                              <span className="inline-flex items-center gap-1 font-mono-num text-[10px] font-normal text-[#9ac96b]">
                                <Cloud className="w-3 h-3" />
                                {t('cloudSyncBadge')}
                              </span>
                            ) : s.syncSource === 'incomplete' ? (
                              <span className="inline-flex items-center gap-1 font-mono-num text-[10px] font-normal text-[#e4a124]">
                                <CloudOff className="w-3 h-3" />
                                {t('incompleteCloudBadge')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-mono-num text-[10px] font-normal text-[#937a65]">
                                <HardDrive className="w-3 h-3" />
                                {t('localOnlyBadge')}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#c6b092] font-mono-num mt-0.5">
                            {s.mode} · Seed {s.seed} · {t('eraPrefix')} {s.era} · Pop {s.population}{' '}
                            · ${s.money.toLocaleString()}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {pendingDeleteId === s.id ? (
                            <>
                              <button
                                type="button"
                                disabled={deletingId === s.id}
                                onClick={() => void handleDeleteSave(s.id)}
                                className="px-3 py-1.5 bg-[#d9624d] hover:bg-[#e5735f] text-[#18110e] border-2 border-[#f08b78] font-stencil font-bold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-50"
                              >
                                {t('delete')}
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === s.id}
                                onClick={() => setPendingDeleteId(null)}
                                className="px-3 py-1.5 bg-[#3e2d26] hover:bg-[#4e3d36] border-2 border-[#6e574e] text-[#f6e7cb] font-stencil font-bold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-50"
                              >
                                {t('cancel')}
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={loadingSlotId === s.id || s.syncSource === 'incomplete'}
                                onClick={async () => {
                                  setLoadingSlotId(s.id);
                                  setLoadError(null);
                                  try {
                                    const loaded = await loadMergedSaveSlot(user, s);
                                    onLoadState(loaded);
                                  } catch (err) {
                                    setLoadError(
                                      err instanceof Error ? err.message : 'Failed to load'
                                    );
                                  } finally {
                                    setLoadingSlotId(null);
                                  }
                                }}
                                className="px-4 py-1.5 bg-[#eaa828] hover:bg-[#f6c744] text-[#24160b] font-stencil font-bold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-50"
                              >
                                {loadingSlotId === s.id ? t('loadingCloud') : t('loadWorld')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDeleteId(s.id)}
                                title={t('delete')}
                                aria-label={t('delete')}
                                className="p-1.5 bg-[#18110e] hover:bg-[#d9624d] hover:text-[#18110e] border-2 border-[#d9624d]/60 text-[#d9624d] transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right Riveted Iron Rail with Chain Shaft */}
          <div className="hidden sm:flex w-10 menu-rail-metal border-l-4 border-[#1a1311] flex-col items-center justify-between py-3 shrink-0">
            <RivetBolt />
            <div className="w-5 flex-1 my-3 border-2 border-[#1a1311] menu-chain-shaft" />
            <RivetBolt />
          </div>
        </div>

        {/* Bottom Industrial Hazard Caution Strip */}
        <div className="h-5 menu-hazard-strip border-t-4 border-[#1a1311]" />
      </div>

      {showReleaseNotes && (
        <ReleaseNotesModal release={LATEST_RELEASE} onClose={handleCloseReleaseNotes} />
      )}

      {showInstallGuide && (
        <PWAInstallModal
          platform={platform}
          canPrompt={canPrompt}
          onPromptInstall={() => void promptInstall()}
          onClose={() => setShowInstallGuide(false)}
        />
      )}
    </div>
  );
};
