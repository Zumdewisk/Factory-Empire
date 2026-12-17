import { BuildingModel } from './BuildingModel';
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
      className="hidden sm:flex items-center bg-deck/95 border-2 border-line rounded-lg p-1 gap-1 shadow-xl z-20 select-none backdrop-blur-xs"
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
              className={`w-12 h-10 rounded-lg border flex flex-col items-center justify-center px-1 transition-colors ${
                !def
                  ? 'bg-base/60 border-line/40 text-dim/50 cursor-default'
                  : !unlocked
                  ? 'bg-base/80 border-line/50 text-dim opacity-55 cursor-not-allowed'
                  : active
                  ? 'bg-raised border-signal text-ice cursor-pointer'
                  : 'bg-panel border-line text-ice hover:border-signal/70 hover:bg-raised cursor-pointer'
              }`}
            >
              <span className="absolute top-0.5 left-1 font-mono-num text-[9px] text-dim leading-none">
                {idx + 1}
              </span>
              {def ? (
                <>
                  <BuildingModel def={def} size={28}/>
                  <span className="text-[9px] leading-tight text-mist truncate w-full text-center mt-0.5">
                    {label}
                  </span>
                </>
              ) : (
                <span className="text-[9px] font-mono-num text-dim/40">—</span>
              )}
            </button>
            {def && onClearSlot && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onClearSlot(idx);
                }}
                title={t('unpinHotbar')}
                className="hidden group-hover:flex absolute -top-1 -right-1 w-3.5 h-3.5 rounded-lg bg-deck border border-line text-mist hover:text-failure items-center justify-center cursor-pointer"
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
