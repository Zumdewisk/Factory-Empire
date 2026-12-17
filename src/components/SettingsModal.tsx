import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Globe,
  Info,
  Keyboard,
  Laptop,
  Monitor,
  RotateCcw,
  Sliders,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { formatKeyCode, TranslationKey, useI18n } from '../i18n/translations';
import { DEFAULT_KEY_BINDINGS } from '../storage/saveManager';
import { PWAInstallModal } from './PWAInstallModal';
import {
  AppLanguage,
  ControlAction,
  GameSettings,
  GraphicsQuality,
  ResolutionScaleOption,
} from '../types/game';

interface SettingsModalProps {
  settings: GameSettings;
  onUpdate: (next: GameSettings) => void;
  onClose: () => void;
}

type SettingsTab = 'general' | 'graphics' | 'controls' | 'audio';

const CONTROL_ITEMS: { action: ControlAction; labelKey: TranslationKey }[] = [
  { action: 'panUp', labelKey: 'actPanUp' },
  { action: 'panDown', labelKey: 'actPanDown' },
  { action: 'panLeft', labelKey: 'actPanLeft' },
  { action: 'panRight', labelKey: 'actPanRight' },
  { action: 'zoomIn', labelKey: 'actZoomIn' },
  { action: 'zoomOut', labelKey: 'actZoomOut' },
  { action: 'rotateCameraLeft', labelKey: 'actRotateCamLeft' },
  { action: 'rotateCameraRight', labelKey: 'actRotateCamRight' },
  { action: 'rotateBuilding', labelKey: 'actRotateBuilding' },
  { action: 'togglePause', labelKey: 'actTogglePause' },
  { action: 'toolDemolish', labelKey: 'actToolDemolish' },
  { action: 'toolRelocate', labelKey: 'actToolRelocate' },
  { action: 'toolEyedropper', labelKey: 'actToolEyedropper' },
  { action: 'toggleMenus', labelKey: 'actToggleMenus' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onUpdate,
  onClose,
}) => {
  const { lang, t } = useI18n();
  const [tab, setTab] = useState<SettingsTab>('general');
  const [listeningAction, setListeningAction] = useState<ControlAction | null>(null);
  const { canPrompt, isInstalled, platform, promptInstall, showInstallGuide, setShowInstallGuide } =
    usePWAInstall();

  const set = <K extends keyof GameSettings>(key: K, val: GameSettings[K]) => {
    onUpdate({ ...settings, [key]: val });
  };

  const applyQualityPreset = (preset: GraphicsQuality) => {
    if (preset === 'ultra_low') {
      onUpdate({
        ...settings,
        graphicsQuality: 'ultra_low',
        resolutionScale: 0.8,
        showShadows: false,
        showBuildingDetails: false,
        showParticlesAndSmoke: false,
        showAmbientAnimations: false,
        showAnimatedMachinery: false,
        showCouriers: false,
        showFloatingTexts: false,
      });
    } else if (preset === 'performance') {
      onUpdate({
        ...settings,
        graphicsQuality: 'performance',
        resolutionScale: 1.0,
        showShadows: true,
        showBuildingDetails: false,
        showParticlesAndSmoke: false,
        showAmbientAnimations: false,
        showAnimatedMachinery: true,
        showCouriers: true,
        showFloatingTexts: true,
      });
    } else if (preset === 'balanced') {
      onUpdate({
        ...settings,
        graphicsQuality: 'balanced',
        resolutionScale: 'auto',
        showShadows: true,
        showBuildingDetails: true,
        showParticlesAndSmoke: true,
        showAmbientAnimations: true,
        showAnimatedMachinery: true,
        showCouriers: true,
        showFloatingTexts: true,
      });
    } else {
      onUpdate({
        ...settings,
        graphicsQuality: preset,
        resolutionScale: 'auto',
        showShadows: true,
        showBuildingDetails: true,
        showParticlesAndSmoke: true,
        showAmbientAnimations: true,
        showAnimatedMachinery: true,
        showCouriers: true,
        showFloatingTexts: true,
      });
    }
  };

  useEffect(() => {
    if (!listeningAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.code === 'Escape') {
        setListeningAction(null);
        return;
      }

      // Ignore pure modifier presses
      if (
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight' ||
        e.code === 'ControlLeft' ||
        e.code === 'ControlRight' ||
        e.code === 'AltLeft' ||
        e.code === 'AltRight' ||
        e.code === 'MetaLeft' ||
        e.code === 'MetaRight'
      ) {
        return;
      }

      const nextCode = e.code;
      const nextBindings = { ...settings.keyBindings };
      const oldCode = nextBindings[listeningAction];

      // Swap if another action already uses this key so there are no dead bindings
      for (const act of Object.keys(nextBindings) as ControlAction[]) {
        if (act !== listeningAction && nextBindings[act] === nextCode) {
          nextBindings[act] = oldCode;
        }
      }
      nextBindings[listeningAction] = nextCode;

      onUpdate({ ...settings, keyBindings: nextBindings });
      setListeningAction(null);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [listeningAction, settings, onUpdate]);

  return (
    <div className="fixed inset-0 z-50 bg-base/85 flex items-center justify-center p-4">
      <div className="bg-panel border-2 border-line rounded-lg w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-line menu-rail-metal flex items-center justify-between shrink-0">
          <h2 className="font-stencil text-sm font-bold uppercase tracking-wider text-signal">
            {t('settingsTitle')}
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-raised text-mist hover:text-ice cursor-pointer"
            title={t('close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-line bg-deck shrink-0">
          {(
            [
              { id: 'general', label: t('tabGeneral'), icon: Globe },
              { id: 'graphics', label: t('tabGraphics'), icon: Monitor },
              { id: 'controls', label: t('tabControls'), icon: Keyboard },
              { id: 'audio', label: t('tabAudio'), icon: Sliders },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setListeningAction(null);
                  setTab(item.id);
                }}
                className={`py-2.5 px-3 text-xs font-medium flex items-center justify-center gap-2 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-raised text-signal border-signal font-semibold'
                    : 'text-mist border-transparent hover:text-ice'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Tab Content */}
        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {tab === 'general' && (
            <>
              {/* Progressive Web App / Desktop Installation */}
              <div className="bg-deck border border-line rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-ice flex items-center gap-2">
                      <Laptop className="w-4 h-4 text-signal" />
                      <span>{t('pwaSection')}</span>
                    </div>
                    <div className="text-[11px] text-mist mt-0.5">{t('pwaDesc')}</div>
                  </div>
                  <span
                    className={`px-2.5 py-1 text-[10px] font-mono-num rounded-md border shrink-0 ${
                      isInstalled
                        ? 'bg-success/10 text-success border-success/50'
                        : 'bg-raised text-mist border-line'
                    }`}
                  >
                    {isInstalled ? t('pwaStandaloneActive') : t('pwaBrowserMode')}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    disabled={isInstalled}
                    onClick={() => {
                      if (canPrompt) {
                        void promptInstall();
                      } else {
                        setShowInstallGuide(true);
                      }
                    }}
                    className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                      isInstalled
                        ? 'opacity-60 cursor-not-allowed bg-panel border-line text-mist'
                        : 'bg-signal border-sun text-ink hover:bg-signal'
                    }`}
                  >
                    {isInstalled ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-success" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>{isInstalled ? t('appInstalled') : t('installButtonLabel')}</span>
                  </button>

                  <button
                    onClick={() => setShowInstallGuide(true)}
                    className="py-2 px-3 rounded-lg border border-line bg-raised hover:border-signal text-xs text-ice font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Info className="w-3.5 h-3.5 text-mist" />
                    <span>{t('installGuideButton')}</span>
                  </button>
                </div>
              </div>

              {/* Language Switcher */}
              <div className="bg-deck border border-line rounded-lg p-4 space-y-3">
                <div>
                  <div className="font-medium text-ice">{t('languageSection')}</div>
                  <div className="text-[11px] text-mist mt-0.5">{t('languageDesc')}</div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'en', label: 'English' },
                      { id: 'sv', label: 'Svenska' },
                    ] as { id: AppLanguage; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => set('language', opt.id)}
                      className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                        settings.language === opt.id
                          ? 'bg-signal border-sun text-ink'
                          : 'bg-base border-line text-ice hover:border-signal'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Display & Accessibility */}
              <div className="space-y-3 pt-1">
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-ice">{t('interfaceScale')}</span>
                    <span className="font-mono-num text-mist">
                      {Math.round(settings.uiScale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.85}
                    max={1.15}
                    step={0.05}
                    value={settings.uiScale}
                    onChange={(e) => set('uiScale', Number(e.target.value))}
                    className="w-full accent-signal"
                  />
                </div>

                <label className="flex items-center justify-between cursor-pointer py-1">
                  <span className="text-ice">{t('showGridLines')}</span>
                  <input
                    type="checkbox"
                    checked={settings.showGridLines}
                    onChange={(e) => set('showGridLines', e.target.checked)}
                    className="accent-signal w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer py-1">
                  <span className="text-ice">{t('highlightBlockedBelts')}</span>
                  <input
                    type="checkbox"
                    checked={settings.showBottlenecks}
                    onChange={(e) => set('showBottlenecks', e.target.checked)}
                    className="accent-signal w-4 h-4"
                  />
                </label>
              </div>
            </>
          )}

          {tab === 'graphics' && (
            <div className="space-y-4">
              {/* Graphics Quality Preset */}
              <div className="bg-deck border border-line rounded-lg p-3.5 space-y-2.5">
                <div>
                  <div className="font-medium text-ice">{t('graphicsQuality')}</div>
                  <div className="text-[11px] text-mist mt-0.5">{t('graphicsQualityDesc')}</div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(
                    [
                      { id: 'ultra_low', label: t('gfxUltraLow') },
                      { id: 'performance', label: lang==='sv'?'Låg':'Low' },
                      { id: 'balanced', label: lang==='sv'?'Medel':'Medium' },
                      { id: 'high', label: t('gfxHigh') },
                      { id: 'ultra', label: 'Ultra' },
                    ] as { id: GraphicsQuality; label: string }[]
                  ).map((opt) => {
                    const active = (settings.graphicsQuality || 'balanced') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        onClick={() => applyQualityPreset(opt.id)}
                        className={`py-1.5 px-2.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-signal border-sun text-ink'
                            : 'bg-base border-line text-ice hover:border-signal'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Render Resolution Scale for Weaker GPUs */}
              <div className="bg-deck border border-line rounded-lg p-3.5 space-y-2.5">
                <div>
                  <div className="font-medium text-ice">{t('resolutionScaleLabel')}</div>
                  <div className="text-[11px] text-mist mt-0.5">{t('resolutionScaleDesc')}</div>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {(
                    [
                      { id: 'auto', label: t('resAuto') },
                      { id: 0.65, label: '65%' },
                      { id: 0.8, label: '80%' },
                      { id: 1.0, label: '100%' },
                      { id: 1.5, label: '150%' },
                    ] as { id: ResolutionScaleOption; label: string }[]
                  ).map((opt) => {
                    const active = (settings.resolutionScale ?? 'auto') === opt.id;
                    return (
                      <button
                        key={String(opt.id)}
                        onClick={() => set('resolutionScale', opt.id)}
                        className={`py-1.5 px-2 rounded-lg border font-mono-num text-[11px] font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-signal border-sun text-ink'
                            : 'bg-base border-line text-ice hover:border-signal'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Visual Details & Hideable Effects */}
              <div className="bg-deck border border-line rounded-lg p-3.5 space-y-2">
                <div className="pb-1 border-b border-line/60">
                  <div className="font-medium text-ice">{t('visualEffectsSection')}</div>
                  <div className="text-[11px] text-mist mt-0.5">{t('visualEffectsDesc')}</div>
                </div>

                {(
                  [
                    { key: 'reducedMotion', label: lang==='sv'?'Minskad rörelse':'Reduce motion', def: false },
                    { key: 'fewerParticles', label: lang==='sv'?'Färre partiklar':'Fewer particles', def: false },
                    { key: 'noFlashes', label: lang==='sv'?'Stäng av blinkningar':'Disable flashing effects', def: false },
                    { key: 'showShadows', label: t('showShadows'), def: true },
                    { key: 'showBuildingDetails', label: t('showBuildingDetails'), def: true },
                    { key: 'showParticlesAndSmoke', label: t('showParticlesAndSmoke'), def: true },
                    { key: 'showAmbientAnimations', label: t('showAmbientAnimations'), def: true },
                    { key: 'showAnimatedMachinery', label: t('showAnimatedMachinery'), def: true },
                    { key: 'showCouriers', label: t('showCouriers'), def: true },
                    { key: 'showFloatingTexts', label: t('showFloatingTexts'), def: true },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-3 cursor-pointer py-1.5 hover:bg-raised/60 px-1.5 rounded-md"
                  >
                    <span className="text-ice">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={settings[item.key] ?? item.def}
                      onChange={(e) => set(item.key, e.target.checked)}
                      className="accent-signal w-4 h-4 shrink-0"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {tab === 'controls' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] text-mist">{t('controlsIntro')}</p>
                <button
                  onClick={() => {
                    setListeningAction(null);
                    onUpdate({ ...settings, keyBindings: { ...DEFAULT_KEY_BINDINGS } });
                  }}
                  className="px-2.5 py-1 rounded-lg bg-raised hover:bg-hovered border border-line text-[11px] text-ice flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3 text-signal" />
                  {t('resetControls')}
                </button>
              </div>

              <div className="bg-deck border border-line rounded-lg divide-y divide-line/60">
                {CONTROL_ITEMS.map(({ action, labelKey }) => {
                  const isListening = listeningAction === action;
                  const code = settings.keyBindings[action];
                  return (
                    <div
                      key={action}
                      className="px-3.5 py-2 flex items-center justify-between gap-3"
                    >
                      <span className="text-ice">{t(labelKey)}</span>
                      <button
                        onClick={() => setListeningAction(isListening ? null : action)}
                        className={`min-w-[96px] px-3 py-1 rounded-lg border font-mono-num text-[11px] font-semibold text-center transition-colors cursor-pointer ${
                          isListening
                            ? 'bg-signal border-sun text-ink'
                            : 'bg-raised border-line text-ice hover:border-signal'
                        }`}
                      >
                        {isListening ? t('pressAnyKey') : formatKeyCode(code, lang)}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'audio' && (
            <div className="space-y-4">
              {/* Audio Mute */}
              <div className="flex items-center justify-between bg-deck border border-line rounded-lg p-3">
                <div className="flex items-center gap-2 font-medium text-ice">
                  {settings.muted ? (
                    <VolumeX className="w-4 h-4 text-failure" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-success" />
                  )}
                  {t('masterAudio')}
                </div>
                <button
                  onClick={() => set('muted', !settings.muted)}
                  className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
                    settings.muted
                      ? 'bg-failure text-base'
                      : 'bg-success text-base'
                  }`}
                >
                  {settings.muted ? t('muted') : t('enabled')}
                </button>
              </div>

              {/* 4 Volume Channels */}
              <div className="space-y-3">
                {(
                  [
                    { key: 'musicVolume', label: t('musicVolume') },
                    { key: 'ambientVolume', label: t('ambientVolume') },
                    { key: 'machineryVolume', label: t('machineryVolume') },
                    { key: 'uiVolume', label: t('uiVolume') },
                  ] as const
                ).map((ch) => (
                  <div key={ch.key} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="text-ice">{ch.label}</span>
                      <span className="font-mono-num text-mist">
                        {Math.round(settings[ch.key] * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={settings[ch.key]}
                      onChange={(e) => set(ch.key, Number(e.target.value))}
                      className="w-full accent-signal"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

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
