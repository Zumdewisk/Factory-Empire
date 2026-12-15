import React from 'react';
import { Download, Monitor, Laptop, Smartphone, X, CheckCircle, ExternalLink } from 'lucide-react';
import { OSPlatform } from '../hooks/usePWAInstall';
import { useI18n } from '../i18n/translations';

interface PWAInstallModalProps {
  platform: OSPlatform;
  canPrompt: boolean;
  onPromptInstall: () => void;
  onClose: () => void;
}

export const PWAInstallModal: React.FC<PWAInstallModalProps> = ({
  platform,
  canPrompt,
  onPromptInstall,
  onClose,
}) => {
  const { lang, t } = useI18n();

  return (
    <div className="fixed inset-0 z-50 bg-[#18110e]/85 backdrop-blur-[2px] flex items-center justify-center p-4 select-none">
      <div className="relative w-full max-w-lg border-4 border-[#1b1412] bg-[#2f201a] text-[#f6e7cb] shadow-2xl flex flex-col overflow-hidden">
        {/* Metal crossbar header */}
        <div className="h-11 menu-rail-metal border-b-4 border-[#1a1311] px-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-[#3a2c26] border border-[#68544c] flex items-center justify-center">
              <span className="w-1.5 h-[1.5px] bg-[#140e0c] rotate-45 block" />
            </span>
            <span className="font-stencil font-bold tracking-widest text-sm text-[#f0ba3e] uppercase">
              {lang === 'sv' ? 'INSTALLERA FACTORY EMPIRE' : 'INSTALL FACTORY EMPIRE'}
            </span>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center bg-[#34241e] hover:bg-[#4a342c] border border-[#68544c] text-[#f0ba3e] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-4">
          <div className="flex items-center gap-4 bg-[#18110f] border border-[#3c2a23] p-3.5">
            <img
              src="/pwa-192x192.png"
              alt="Factory Empire"
              className="w-14 h-14 rounded-md border border-[#eaa828]/50 shadow-md shrink-0"
            />
            <div className="min-w-0">
              <h3 className="font-stencil font-bold text-base text-[#f0ba3e] uppercase tracking-wide">
                Factory Empire PWA
              </h3>
              <p className="text-xs text-[#c6b092] mt-0.5 leading-relaxed">
                {lang === 'sv'
                  ? 'Fristående skrivbordsapp för Windows, ChromeOS & webbläsare med offline-cache och blixtsnabb uppstart.'
                  : 'Standalone desktop application for Windows, ChromeOS & modern browsers with offline caching and instant launch.'}
              </p>
            </div>
          </div>

          {/* Quick Action Button if prompt is ready */}
          {canPrompt && (
            <button
              onClick={() => {
                onPromptInstall();
                onClose();
              }}
              className="w-full py-3 px-4 bg-[#eaa828] hover:bg-[#f0ba3e] text-[#1a120c] font-stencil font-bold tracking-wider uppercase border-2 border-[#b57a14] flex items-center justify-center gap-2.5 transition-transform active:translate-y-[1px] cursor-pointer"
            >
              <Download className="w-5 h-5 text-[#1a120c]" />
              <span>{lang === 'sv' ? 'Installera Nu (Ett Klick)' : 'Install Now (One Click)'}</span>
            </button>
          )}

          {/* Platform specific instructions */}
          <div className="bg-[#18110f] border border-[#3c2a23] p-4 space-y-3 text-xs">
            <div className="font-mono-num uppercase tracking-wider text-[11px] text-[#e8c67a] flex items-center gap-2">
              {platform === 'chromeos' ? (
                <>
                  <Laptop className="w-4 h-4 text-[#eaa828]" />
                  <span>Chromebook / ChromeOS</span>
                </>
              ) : platform === 'windows' ? (
                <>
                  <Monitor className="w-4 h-4 text-[#eaa828]" />
                  <span>Windows 10 / Windows 11</span>
                </>
              ) : platform === 'ios' ? (
                <>
                  <Smartphone className="w-4 h-4 text-[#eaa828]" />
                  <span>Apple iOS (Safari)</span>
                </>
              ) : (
                <>
                  <Monitor className="w-4 h-4 text-[#eaa828]" />
                  <span>Google Chrome / Microsoft Edge</span>
                </>
              )}
            </div>

            <ol className="list-decimal list-inside space-y-2 text-[#c6b6ad] leading-relaxed">
              {platform === 'windows' && (
                <>
                  <li>
                    {lang === 'sv'
                      ? 'I Google Chrome eller Microsoft Edge, titta i adressfältets högra hörn.'
                      : 'In Google Chrome or Microsoft Edge, look at the right end of the address bar.'}
                  </li>
                  <li>
                    {lang === 'sv'
                      ? 'Klicka på ikonen "Installera app" (eller klicka på webbläsarens meny ⋯ / ⋮ och välj "Installera Factory Empire").'
                      : 'Click the "Install app" icon (or open browser menu ⋯ / ⋮ and select "Install Factory Empire").'}
                  </li>
                  <li>
                    {lang === 'sv'
                      ? 'Klicka "Installera" för att fästa spelet på skrivbordet eller Aktivitetsfältet.'
                      : 'Click "Install" to create a desktop shortcut and standalone window.'}
                  </li>
                </>
              )}

              {platform === 'chromeos' && (
                <>
                  <li>
                    {lang === 'sv'
                      ? 'Klicka på installationsikonen till höger i adressfältet (Omnibox).'
                      : 'Click the install icon on the right side of the Chrome address bar (Omnibox).'}
                  </li>
                  <li>
                    {lang === 'sv'
                      ? 'Välj "Installera Factory Empire" för att lägga till spelet i din ChromeOS Launcher.'
                      : 'Select "Install Factory Empire" to pin the application to your ChromeOS Shelf & Launcher.'}
                  </li>
                  <li>
                    {lang === 'sv'
                      ? 'Spelet startar nu i ett eget fönster utan webbläsarkontroller.'
                      : 'The game now opens in an optimized standalone window.'}
                  </li>
                </>
              )}

              {platform === 'ios' && (
                <>
                  <li>
                    {lang === 'sv'
                      ? 'Tryck på Dela-knappen (fyrkant med pil uppåt) längst ner i Safari.'
                      : 'Tap the Share button (square with arrow pointing up) at the bottom of Safari.'}
                  </li>
                  <li>
                    {lang === 'sv'
                      ? 'Rulla ner och tryck på "Lägg till på hemskärmen".'
                      : 'Scroll down and tap "Add to Home Screen".'}
                  </li>
                  <li>
                    {lang === 'sv'
                      ? 'Bekräfta "Lägg till". Spelet kan nu startas som en helskärmsapp!'
                      : 'Tap "Add" in the top right. Factory Empire is now installed on your device.'}
                  </li>
                </>
              )}

              {platform !== 'windows' && platform !== 'chromeos' && platform !== 'ios' && (
                <>
                  <li>
                    {lang === 'sv'
                      ? 'Öppna webbläsarens inställningsmeny (tre punkter ⋮ eller ⋯).'
                      : 'Open the browser settings menu (three dots ⋮ or ⋯).'}
                  </li>
                  <li>
                    {lang === 'sv'
                      ? 'Välj "Installera Factory Empire" eller "Skapa genväg".'
                      : 'Select "Install Factory Empire" or "Save and Share" -> "Install as app".'}
                  </li>
                  <li>
                    {lang === 'sv'
                      ? 'Bekräfta för att öppna spelet som ett dedikerat program.'
                      : 'Confirm to launch Factory Empire in its own dedicated window.'}
                  </li>
                </>
              )}
            </ol>
          </div>

          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-2 text-[11px] text-[#9ac96b]">
              <CheckCircle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {lang === 'sv'
                  ? 'Sparfiler och molnsynkning bevaras fullt ut.'
                  : 'All save files, IndexedDB progress, and cloud sync are fully preserved.'}
              </span>
            </div>
            <button
              onClick={onClose}
              className="px-4 py-1.5 bg-[#3a2d28] hover:bg-[#4e3d36] border border-[#6e574e] text-xs font-mono-num uppercase tracking-wider text-[#f0ba3e] cursor-pointer"
            >
              {lang === 'sv' ? 'Stäng' : 'Close'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
