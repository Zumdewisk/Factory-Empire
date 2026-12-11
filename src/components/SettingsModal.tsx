import React, { useEffect, useState } from 'react';
import { Globe, Keyboard, RotateCcw, Sliders, Volume2, VolumeX, X } from 'lucide-react';
import { formatKeyCode, TranslationKey, useI18n } from '../i18n/translations';
import { DEFAULT_KEY_BINDINGS } from '../storage/saveManager';
import { AppLanguage, ControlAction, GameSettings } from '../types/game';

interface SettingsModalProps {
  settings: GameSettings;
  onUpdate: (next: GameSettings) => void;
  onClose: () => void;
}

type SettingsTab = 'general' | 'controls' | 'audio';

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

  const set = <K extends keyof GameSettings>(key: K, val: GameSettings[K]) => {
    onUpdate({ ...settings, [key]: val });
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
    <div className="fixed inset-0 z-50 bg-[#101419]/85 flex items-center justify-center p-4">
      <div className="bg-[#1D252D] border border-[#35414B] rounded-sm w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#35414B] bg-[#171D24] flex items-center justify-between shrink-0">
          <h2 className="font-tech text-sm font-semibold text-[#E5E9EC]">
            {t('settingsTitle')}
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded-sm hover:bg-[#242E38] text-[#9BA6AF] cursor-pointer"
            title={t('close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 border-b border-[#35414B] bg-[#171D24] shrink-0">
          {(
            [
              { id: 'general', label: t('tabGeneral'), icon: Globe },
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
                    ? 'bg-[#242E38] text-[#86B88A] border-[#86B88A]'
                    : 'text-[#9BA6AF] border-transparent hover:text-[#E5E9EC]'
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
              {/* Language Switcher */}
              <div className="bg-[#171D24] border border-[#35414B] rounded-sm p-4 space-y-3">
                <div>
                  <div className="font-medium text-[#E5E9EC]">{t('languageSection')}</div>
                  <div className="text-[11px] text-[#9BA6AF] mt-0.5">{t('languageDesc')}</div>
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
                      className={`py-2 px-3 rounded-sm border text-xs font-semibold transition-colors cursor-pointer ${
                        settings.language === opt.id
                          ? 'bg-[#86B88A] border-[#86B88A] text-[#101419]'
                          : 'bg-[#1D252D] border-[#35414B] text-[#E5E9EC] hover:border-[#86B88A]/60'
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
                    <span className="text-[#E5E9EC]">{t('interfaceScale')}</span>
                    <span className="font-mono-num text-[#9BA6AF]">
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
                    className="w-full accent-[#86B88A]"
                  />
                </div>

                <label className="flex items-center justify-between cursor-pointer py-1">
                  <span className="text-[#E5E9EC]">{t('showGridLines')}</span>
                  <input
                    type="checkbox"
                    checked={settings.showGridLines}
                    onChange={(e) => set('showGridLines', e.target.checked)}
                    className="accent-[#86B88A] w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer py-1">
                  <span className="text-[#E5E9EC]">{t('highlightBlockedBelts')}</span>
                  <input
                    type="checkbox"
                    checked={settings.showBottlenecks}
                    onChange={(e) => set('showBottlenecks', e.target.checked)}
                    className="accent-[#86B88A] w-4 h-4"
                  />
                </label>
              </div>
            </>
          )}

          {tab === 'controls' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] text-[#9BA6AF]">{t('controlsIntro')}</p>
                <button
                  onClick={() => {
                    setListeningAction(null);
                    onUpdate({ ...settings, keyBindings: { ...DEFAULT_KEY_BINDINGS } });
                  }}
                  className="px-2.5 py-1 rounded-sm bg-[#242E38] hover:bg-[#35414B] border border-[#35414B] text-[11px] text-[#E5E9EC] flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3 text-[#C49A57]" />
                  {t('resetControls')}
                </button>
              </div>

              <div className="bg-[#171D24] border border-[#35414B] rounded-sm divide-y divide-[#35414B]">
                {CONTROL_ITEMS.map(({ action, labelKey }) => {
                  const isListening = listeningAction === action;
                  const code = settings.keyBindings[action];
                  return (
                    <div
                      key={action}
                      className="px-3.5 py-2 flex items-center justify-between gap-3"
                    >
                      <span className="text-[#E5E9EC]">{t(labelKey)}</span>
                      <button
                        onClick={() => setListeningAction(isListening ? null : action)}
                        className={`min-w-[96px] px-3 py-1 rounded-sm border font-mono-num text-[11px] font-semibold text-center transition-colors cursor-pointer ${
                          isListening
                            ? 'bg-[#C49A57] border-[#C49A57] text-[#101419]'
                            : 'bg-[#242E38] border-[#35414B] text-[#E5E9EC] hover:border-[#86B88A]'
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
              <div className="flex items-center justify-between bg-[#171D24] border border-[#35414B] rounded-sm p-3">
                <div className="flex items-center gap-2 font-medium text-[#E5E9EC]">
                  {settings.muted ? (
                    <VolumeX className="w-4 h-4 text-[#C46F65]" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-[#86B88A]" />
                  )}
                  {t('masterAudio')}
                </div>
                <button
                  onClick={() => set('muted', !settings.muted)}
                  className={`px-3 py-1 rounded-sm font-semibold cursor-pointer ${
                    settings.muted
                      ? 'bg-[#C46F65] text-[#101419]'
                      : 'bg-[#86B88A] text-[#101419]'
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
                      <span className="text-[#E5E9EC]">{ch.label}</span>
                      <span className="font-mono-num text-[#9BA6AF]">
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
                      className="w-full accent-[#86B88A]"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
