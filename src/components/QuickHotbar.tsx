import React from 'react';
import { X } from 'lucide-react';
import { BUILDINGS } from '../data/buildings';
import { getBuildingName } from '../i18n/gameContent';
import { useI18n } from '../i18n/translations';
import { GameState } from '../types/game';

interface QuickHotbarProps {
  state: GameState;
  slots: (string | null)[];
  activeBuildDefId: string | null;
  toolMode: 'build' | 'demolish' | 'relocate' | 'eyedropper';
  onSelectSlot: (slotIndex: number, defId: string) => void;
  onClearSlot?: (slotIndex: number) => void;
}

export const QuickHotbar: React.FC<QuickHotbarProps> = ({
  state,
  slots,
  activeBuildDefId,
  toolMode,
  onSelectSlot,
  onClearSlot,
}) => {
  const { lang, t } = useI18n();
  const normalized = Array.from({ length: 9 }, (_, i) => slots[i] || null);

  return (
    <div
      className="hidden sm:flex items-center bg-[#171D24]/95 border border-[#35414B] rounded-sm p-1 gap-1 shadow-xl z-20 select-none backdrop-blur-xs"
      title={t('hotbarLabel')}
    >
      {normalized.map((defId, idx) => {
        const def = defId ? BUILDINGS[defId] : null;
        const unlocked =
          !def ||
          state.sandboxOptions.unlockAllTech ||
          !def.techRequired ||
          state.unlockedTechs.includes(def.techRequired);
        const active = Boolean(def && activeBuildDefId === def.id && toolMode === 'build');
        const label = def ? getBuildingName(def.id, lang) : '';

        return (
          <div key={idx} className="relative group">
            <button
              onClick={() => {
                if (def && unlocked) onSelectSlot(idx, def.id);
              }}
              disabled={!def || !unlocked}
              title={
                def
                  ? `${idx + 1}: ${label} ($${def.cost})${unlocked ? '' : ` — ${t('locked')}`}`
                  : `${t('hotbarLabel')} #${idx + 1}`
              }
              className={`w-12 h-10 rounded-sm border flex flex-col items-center justify-center px-1 transition-colors ${
                !def
                  ? 'bg-[#101419]/60 border-[#35414B]/40 text-[#687580]/50 cursor-default'
                  : !unlocked
                  ? 'bg-[#101419]/80 border-[#35414B]/50 text-[#687580] opacity-55 cursor-not-allowed'
                  : active
                  ? 'bg-[#242E38] border-[#86B88A] text-[#E5E9EC] cursor-pointer'
                  : 'bg-[#1D252D] border-[#35414B] text-[#E5E9EC] hover:border-[#86B88A]/60 hover:bg-[#242E38] cursor-pointer'
              }`}
            >
              <span className="absolute top-0.5 left-1 font-mono-num text-[9px] text-[#687580] leading-none">
                {idx + 1}
              </span>
              {def ? (
                <>
                  <span
                    className="w-2.5 h-2.5 border border-[#101419] mt-1 shrink-0"
                    style={{ backgroundColor: def.roofColor }}
                  />
                  <span className="text-[9px] leading-tight text-[#9BA6AF] truncate w-full text-center mt-0.5">
                    {label}
                  </span>
                </>
              ) : (
                <span className="text-[9px] font-mono-num text-[#687580]/40">—</span>
              )}
            </button>
            {def && onClearSlot && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onClearSlot(idx);
                }}
                title={t('unpinHotbar')}
                className="hidden group-hover:flex absolute -top-1 -right-1 w-3.5 h-3.5 rounded-sm bg-[#171D24] border border-[#35414B] text-[#9BA6AF] hover:text-[#C46F65] items-center justify-center cursor-pointer"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};
