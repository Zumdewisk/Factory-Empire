import React, { useEffect } from 'react';
import { FileText, X } from 'lucide-react';
import { getLocalizedRelease, ReleaseNoteEntry } from '../data/releaseNotes';
import { useI18n } from '../i18n/translations';

interface ReleaseNotesModalProps {
  release: ReleaseNoteEntry;
  onClose: () => void;
}

export const ReleaseNotesModal: React.FC<ReleaseNotesModalProps> = ({
  release,
  onClose,
}) => {
  const { lang, t } = useI18n();
  const localized = getLocalizedRelease(release, lang);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#18110e]/85 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="release-notes-heading"
      onClick={onClose}
    >
      <div
        className="bg-[#2f201a] border-2 border-[#6e574e] rounded-sm w-full max-w-xl max-h-[86vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#6e574e] menu-rail-metal flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-4 h-4 text-[#f2b632] shrink-0" />
            <div className="min-w-0">
              <h2
                id="release-notes-heading"
                className="font-stencil text-sm font-bold uppercase tracking-wider text-[#f2b632] truncate"
              >
                {t('whatsNewTitle')}
              </h2>
              <div className="font-mono-num text-[11px] text-[#c6b092] flex items-center gap-2">
                <span className="text-[#e4a124]">v{release.version}</span>
                <span aria-hidden="true">·</span>
                <span>{release.date}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-sm hover:bg-[#3e2d26] text-[#c6b092] hover:text-[#f6e7cb] transition-colors cursor-pointer shrink-0"
            title={t('close')}
            aria-label={t('close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
          <div>
            <h3 className="font-stencil text-base font-bold uppercase tracking-wide text-[#f6e7cb]">
              {localized.title}
            </h3>
            <p className="text-xs text-[#c6b092] mt-1">{localized.summary}</p>
          </div>

          <ul className="border-t border-[#6e574e] divide-y divide-[#6e574e]/60">
            {localized.highlights.map((item, idx) => (
              <li key={idx} className="py-2.5 flex items-start gap-3">
                <span className="font-mono-num text-[11px] text-[#f2b632] pt-0.5 shrink-0 select-none">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <span className="text-[13px] leading-relaxed text-[#f6e7cb]">{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#6e574e] bg-[#251b17] flex items-center justify-between gap-3 shrink-0">
          <span className="font-mono-num text-[11px] text-[#937a65]">
            FACTORY EMPIRE · v{release.version}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-sm bg-[#eaa828] hover:bg-[#f2b632] text-[#24160b] font-stencil text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t('whatsNewAck')}
          </button>
        </div>
      </div>
    </div>
  );
};
