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
      className="hidden sm:flex items-center bg-[#251b17]/95 border-2 border-[#6e574e] rounded-sm p-1 gap-1 shadow-xl z-20 select-none backdrop-blur-xs"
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
                  ? 'bg-[#18110e]/60 border-[#6e574e]/40 text-[#937a65]/50 cursor-default'
                  : !unlocked
                  ? 'bg-[#18110e]/80 border-[#6e574e]/50 text-[#937a65] opacity-55 cursor-not-allowed'
                  : active
                  ? 'bg-[#3e2d26] border-[#f2b632] text-[#f6e7cb] cursor-pointer'
                  : 'bg-[#2f201a] border-[#6e574e] text-[#f6e7cb] hover:border-[#f2b632]/70 hover:bg-[#3e2d26] cursor-pointer'
              }`}
            >
              <span className="absolute top-0.5 left-1 font-mono-num text-[9px] text-[#937a65] leading-none">
                {idx + 1}
              </span>
              {def ? (
                <>
                  <span
                    className="w-2.5 h-2.5 border border-[#18110e] mt-1 shrink-0"
                    style={{ backgroundColor: def.roofColor }}
                  />
                  <span className="text-[9px] leading-tight text-[#c6b092] truncate w-full text-center mt-0.5">
                    {label}
                  </span>
                </>
              ) : (
                <span className="text-[9px] font-mono-num text-[#937a65]/40">—</span>
              )}
            </button>
            {def && onClearSlot && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onClearSlot(idx);
                }}
                title={t('unpinHotbar')}
                className="hidden group-hover:flex absolute -top-1 -right-1 w-3.5 h-3.5 rounded-sm bg-[#251b17] border border-[#6e574e] text-[#c6b092] hover:text-[#d9624d] items-center justify-center cursor-pointer"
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
