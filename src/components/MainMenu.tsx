import { MAX_ERA } from '../data/technologies';
import { Emblem, Wordmark } from './Identity';
import React, { useCallback, useState } from 'react';
import {
  ArrowLeft,
  Cloud,
  CloudOff,
  Download,
  FolderOpen,
  HardDrive,
  LogOut,
  Play,
  PlusCircle,
  Settings,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { useSaveSlots } from '../hooks/useSaveSlots';
import { useAuth } from '../contexts/AuthContext';
import { CURRENT_GAME_VERSION, LATEST_RELEASE } from '../data/releaseNotes';
import { deleteCloudSaveMeta } from '../firebase';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { getEraName } from '../i18n/gameContent';
import { useI18n } from '../i18n/translations';
import {
  deleteSaveSlot,
  getLastSeenGameVersion,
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

const WORLD_SEED = 'IRONVALLEY';

interface MenuActionProps {
  label: string;
  sublabel?: string;
  disabled?: boolean;
  onClick: () => void;
  icon?: React.ReactNode;
}

const MenuAction: React.FC<MenuActionProps> = ({
  label,
  sublabel,
  disabled, onClick, icon,
}) => (
  <button type="button" disabled={disabled} onClick={onClick} className="menu-action">
    {icon}
    <span>{label}{sublabel && <small>{sublabel}</small>}</span>
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" width="18" aria-hidden="true">
      <path d="m7 5 5 5-5 5" strokeWidth="2"/>
    </svg>
  </button>
);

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
  const { slots: saves, refresh: refreshSaves, unavailable } = useSaveSlots(user);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loadingSlotId, setLoadingSlotId] = useState<string | null>(null);
  const [showReleaseNotes, setShowReleaseNotes] = useState<boolean>(
    () => getLastSeenGameVersion() !== CURRENT_GAME_VERSION
  );

  const [mapSize, setMapSize] = useState<MapSize>('medium');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('balanced');
  const startingMoney = 1800;
  const [abundance, setAbundance] = useState<ResourceAbundance>('standard');
  const [initialSpeed, setInitialSpeed] = useState<number>(1);
  const [startingEra, setStartingEra] = useState<number>(1);
  const [enableTutorial, setEnableTutorial] = useState<boolean>(true);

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
      if (user?.emailVerified) {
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

  const latestSave = saves.find((slot) => slot.syncSource !== 'incomplete') || null;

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
      seed: WORLD_SEED,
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

  const displayName =
    user?.displayName || user?.email?.split('@')[0] || (lang === 'sv' ? 'Lokal spelare' : 'Local player');

  return (
    <div className={`valley-screen ${view === 'hub' ? 'hub' : 'setup'}`}>
      <section className="menu-frame">
        <header className="menu-header">
          {view === 'hub' ? <Wordmark/> : <div className="flex items-center gap-2 font-stencil text-signal"><Emblem/> FACTORY EMPIRE</div>}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setShowReleaseNotes(true);
              }}
              title={t('whatsNewVersionTip')}
              aria-label={`${t('whatsNewTitle')} v${CURRENT_GAME_VERSION}`}
              className="px-2 py-0.5 bg-base hover:bg-raised border border-line hover:border-signal font-mono-num text-[11px] text-signal hover:text-signal transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              v{CURRENT_GAME_VERSION}
            </button>
            <span className="font-mono-num text-[11px] text-mist truncate hidden sm:inline">
              {displayName}
            </span>
          </div>
        </header>
        <div className="menu-body">
            {/* Unverified Email / Alerts */}
            {user && !user.emailVerified && (
              <div className="mb-4 p-2.5 bg-base border-2 border-signal text-xs text-ice flex flex-wrap items-center justify-between gap-2">
                <span>{t('verifyEmailBanner')}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={resendVerificationEmail}
                    disabled={isBusy}
                    className="px-2.5 py-1 bg-raised hover:bg-hovered border border-line text-ice text-[11px] cursor-pointer"
                  >
                    {t('resend')}
                  </button>
                  <button
                    onClick={refreshAuthUser}
                    disabled={isBusy}
                    className="px-2.5 py-1 bg-signal text-ink font-bold text-[11px] cursor-pointer"
                  >
                    {t('refresh')}
                  </button>
                </div>
              </div>
            )}

            {(authNotice || authError || loadError || unavailable) && (
              <div
                className={`mb-4 p-2.5 border-2 text-xs flex items-center gap-2 bg-base ${
                  authError || loadError || unavailable
                    ? 'border-failure text-ice'
                    : 'border-success text-ice'
                }`}
              >
                {(authError || loadError) && <ShieldAlert className="w-4 h-4 text-failure" />}
                <span>{authError || loadError || (unavailable ? t('cloudListUnavailable') : authNotice)}</span>
              </div>
            )}


            {view === 'hub' && (
              <div className="menu-actions">
                {hasActiveSession && onResumeSession && (
                  <MenuAction
                    label={t('resumeGame')}
                    sublabel={t('returnActiveSector')}
                    onClick={onResumeSession}
                    icon={<Play className="w-5 h-5" />}
                  />
                )}

                {!hasActiveSession && latestSave && (
                  <MenuAction
                    label={t('continueGame')}
                    sublabel={`${latestSave.name} · ${t('eraPrefix')} ${latestSave.era} · Pop ${latestSave.population}`}
                    onClick={handleContinueLatest}
                    icon={<Play className="w-5 h-5" />}
                  />
                )}

                <MenuAction
                  label={t('newGame')}
                  onClick={() => setView('new')}
                  icon={<PlusCircle className="w-5 h-5" />}
                />

                <MenuAction
                  label={t('loadGame')}
                  sublabel={
                    saves.length > 0
                      ? `${saves.length} ${
                          saves.length === 1 ? t('savedWorldSingle') : t('savedWorldPlural')
                        }`
                      : undefined
                  }
                  onClick={() => {
                    setPendingDeleteId(null);
                    setLoadError(null);
                    void refreshSaves();
                    setView('load');
                  }}
                  icon={<FolderOpen className="w-5 h-5" />}
                />

                <MenuAction
                  label={t('settings')}
                  onClick={onOpenSettings}
                  icon={<Settings className="w-5 h-5" />}
                />

                {!isInstalled && (
                  <MenuAction
                    label={t('installApp')}
                    sublabel={t('installAppDesc')}
                    onClick={() => {
                      if (canPrompt) {
                        void promptInstall();
                      } else {
                        setShowInstallGuide(true);
                      }
                    }}
                    icon={<Download className="w-5 h-5 text-signal" />}
                  />
                )}

                {window.location.protocol !== 'factory-empire:' && <MenuAction
                  label={user ? t('logOut') : (lang === 'sv' ? 'Till inloggning' : 'Back to sign-in')}
                  onClick={onLogout}
                  disabled={isBusy}
                  icon={<LogOut className="w-5 h-5" />}
                />}
              </div>
            )}

            {/* NEW GAME CONFIGURATION */}
            {view === 'new' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-base pb-3">
                  <button
                    onClick={() => setView('hub')}
                    className="flex items-center gap-2 px-3 py-1.5 bg-panel hover:bg-hovered border-2 border-line text-xs font-stencil font-bold uppercase tracking-wider text-signal cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    {t('back')}
                  </button>

                </div>

                  <div className="bg-base/90 border-2 border-raised p-5 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="md:col-span-2">
                          <label className="block text-[11px] font-mono-num uppercase text-mist mb-1">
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
                                    ? 'bg-signal border-sun text-ink font-bold'
                                    : 'bg-base border-line text-mist hover:text-ice'
                                }`}
                              >
                                {s.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-mono-num uppercase text-mist mb-1">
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
                                    ? 'bg-signal border-sun text-ink font-bold'
                                    : 'bg-base border-line text-mist hover:text-ice'
                                }`}
                              >
                                {d.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-mono-num uppercase text-mist mb-1">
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
                                    ? 'bg-signal border-sun text-ink font-bold'
                                    : 'bg-base border-line text-mist hover:text-ice'
                                }`}
                              >
                                {a.label}
                              </button>
                            ))}
                          </div>
                        </div>

                      <div className="grid grid-cols-2 gap-3 md:col-span-2">
                        <div>
                          <label className="block text-[11px] font-mono-num uppercase text-mist mb-1">
                            {t('startingEra')}
                          </label>
                          <select
                            value={startingEra}
                            onChange={(e) => setStartingEra(Number(e.target.value))}
                            className="w-full bg-base border-2 border-line px-2 py-1.5 text-xs text-ice focus:outline-none focus:border-signal"
                          >
                            {Array.from({length:MAX_ERA},(_,i)=>i+1).map((e) => (
                              <option key={e} value={e}>
                                {t('eraPrefix')} {e}: {getEraName(e, lang)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-mono-num uppercase text-mist mb-1">
                            {t('speed')}
                          </label>
                          <select
                            value={initialSpeed}
                            onChange={(e) => setInitialSpeed(Number(e.target.value))}
                            className="w-full bg-base border-2 border-line px-2 py-1.5 text-xs text-ice focus:outline-none focus:border-signal"
                          >
                            <option value={1}>{t('speedNormal')}</option>
                            <option value={2}>{t('speedFast')}</option>
                            <option value={4}>{t('speedRapid')}</option>
                          </select>
                        </div>
                      </div>
                    </div>

                      <label className="flex items-center gap-2 text-xs text-ice cursor-pointer">
                        <input
                          type="checkbox"
                          checked={enableTutorial}
                          onChange={(e) => setEnableTutorial(e.target.checked)}
                          className="accent-signal w-4 h-4"
                        />
                        {t('includeTutorial')}
                      </label>

                    <div className="max-w-xs pt-1">
                      <MenuAction
                        label={t('startCampaign')}
                        onClick={launchCampaign}
                      />
                    </div>
                  </div>
              </div>
            )}

            {/* LOAD GAME VIEW */}
            {view === 'load' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-base pb-3">
                  <button
                    onClick={() => {
                      setPendingDeleteId(null);
                      setLoadError(null);
                      setView('hub');
                    }}
                    className="flex items-center gap-2 px-3 py-1.5 bg-panel hover:bg-hovered border-2 border-line text-xs font-stencil font-bold uppercase tracking-wider text-signal cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    {t('back')}
                  </button>

                  <label className="flex items-center gap-2 px-3 py-1.5 bg-panel hover:bg-hovered border-2 border-line text-xs font-stencil font-bold uppercase tracking-wider text-signal cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {t('importSaveJson')}
                    <input type="file" accept=".json" onChange={handleImportFile} className="hidden" />
                  </label>
                </div>

                <div className="bg-base/90 border-2 border-raised divide-y divide-raised max-h-[360px] overflow-y-auto">
                  {saves.length === 0 ? (
                    <p className="text-xs text-mist p-6 text-center">
                      {t('noSavedWorlds')}
                    </p>
                  ) : (
                    saves.map((s) => (
                      <div
                        key={s.id}
                        className="p-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-raised"
                      >
                        <div>
                          <div className="flex items-center gap-2 font-stencil font-bold text-sm text-ice">
                            <span>
                              {s.name} {s.isAutoSave ? '(AUTO-SAVE)' : ''}
                            </span>
                            {s.hasFullSync && (s.syncSource === 'cloud' || s.syncSource === 'synced') ? (
                              <span className="inline-flex items-center gap-1 font-mono-num text-[10px] font-normal text-success">
                                <Cloud className="w-3 h-3" />
                                {t('cloudSyncBadge')}
                              </span>
                            ) : s.syncSource === 'incomplete' ? (
                              <span className="inline-flex items-center gap-1 font-mono-num text-[10px] font-normal text-signal">
                                <CloudOff className="w-3 h-3" />
                                {t('incompleteCloudBadge')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-mono-num text-[10px] font-normal text-dim">
                                <HardDrive className="w-3 h-3" />
                                {t('localOnlyBadge')}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-mist font-mono-num mt-0.5">
                            {t('eraPrefix')} {s.era} · Pop {s.population}{' '}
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
                                className="px-3 py-1.5 bg-failure hover:bg-[#e5735f] text-base border-2 border-[#f08b78] font-stencil font-bold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-50"
                              >
                                {t('delete')}
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === s.id}
                                onClick={() => setPendingDeleteId(null)}
                                className="px-3 py-1.5 bg-raised hover:bg-hovered border-2 border-line text-ice font-stencil font-bold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-50"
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
                                className="px-4 py-1.5 bg-signal hover:bg-sun text-ink font-stencil font-bold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-50"
                              >
                                {loadingSlotId === s.id ? t('loadingCloud') : t('loadWorld')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDeleteId(s.id)}
                                title={t('delete')}
                                aria-label={t('delete')}
                                className="p-1.5 bg-base hover:bg-failure hover:text-base border-2 border-failure/60 text-failure transition-colors cursor-pointer"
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

      </section>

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
