import React from 'react';
import { Lock, MapPin, X } from 'lucide-react';
import { EXPANSION_MINERALS, EXPANSION_REGION_MAP } from '../data/expansions';
import { canPurchasePlot, isExpansionTechUnlocked } from '../engine/landExpansion';
import { useI18n } from '../i18n/translations';
import { GameState } from '../types/game';
import { ItemIcon } from './ItemIcon';

interface PlotPurchaseModalProps {
  state: GameState;
  plotId: string;
  onConfirmPurchase: (plotId: string) => void;
  onOpenResearch?: () => void;
  onClose: () => void;
}

export const PlotPurchaseModal: React.FC<PlotPurchaseModalProps> = ({
  state,
  plotId,
  onConfirmPurchase,
  onOpenResearch,
  onClose,
}) => {
  const { lang, t } = useI18n();
  const sv = lang === 'sv';
  const plot = state.expansion?.plots[plotId];
  if (!plot) return null;

  const region = EXPANSION_REGION_MAP[plot.regionId];
  const techUnlocked = isExpansionTechUnlocked(state);
  const check = canPurchasePlot(state, plotId);
  const effectiveCost = state.sandboxOptions.unlimitedMoney ? 0 : plot.price;
  const remainingBalance = state.economy.money - effectiveCost;

  return (
    <div className="fixed inset-0 z-50 bg-[#18110e]/85 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#2f201a] border-2 border-[#6e574e] rounded-sm shadow-2xl overflow-hidden">
        <div className="px-4 py-3 menu-rail-metal border-b border-[#6e574e] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <MapPin className="w-4 h-4 text-[#f2b632] shrink-0" />
            <h2 className="font-stencil font-bold tracking-wider uppercase text-sm text-[#f2b632] truncate">
              {sv ? plot.nameSv : plot.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#c6b092] hover:text-[#f6e7cb] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-xs">
          <div className="space-y-1">
            <div className="font-mono-num text-[11px] text-[#e4a124]">
              {sv ? region.nameSv : region.name} · ({plot.x},{plot.y}) · {plot.w}×{plot.h}{' '}
              {t('tilesCount')}
            </div>
            <p className="text-[#c6b092] leading-relaxed">
              {sv ? plot.descriptionSv : plot.description}
            </p>
          </div>

          <div className="bg-[#251b17] border border-[#6e574e] rounded-sm p-3 space-y-2">
            <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#937a65]">
              {t('expansionDepositsLabel')}
            </div>
            <div className="flex flex-wrap gap-2">
              {plot.minerals.map((mId) => {
                const meta = EXPANSION_MINERALS[mId];
                if (!meta) return null;
                return (
                  <div
                    key={mId}
                    className="flex items-center gap-1.5 px-2 py-1 rounded-sm bg-[#18110e] border border-[#6e574e] text-[#f6e7cb]"
                  >
                    <ItemIcon itemId={meta.oreItemId} size={15} />
                    <span>{sv ? meta.nameSv : meta.name}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-[#18110e] border border-[#6e574e] rounded-sm p-3 space-y-1.5 font-mono-num">
            <div className="flex justify-between">
              <span className="text-[#c6b092]">{t('expansionPlotPrice')}</span>
              <span className="text-[#f2b632] font-semibold">
                {state.sandboxOptions.unlimitedMoney
                  ? t('unlimited')
                  : `$${plot.price.toLocaleString()}`}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#c6b092]">{t('treasuryBalance')}</span>
              <span className="text-[#f6e7cb]">
                {state.sandboxOptions.unlimitedMoney
                  ? t('unlimited')
                  : `$${Math.floor(state.economy.money).toLocaleString()}`}
              </span>
            </div>
            {!state.sandboxOptions.unlimitedMoney && (
              <div className="flex justify-between pt-1.5 border-t border-[#6e574e]/60">
                <span className="text-[#c6b092]">{t('expansionBalanceAfter')}</span>
                <span className={remainingBalance >= 0 ? 'text-[#9ac96b]' : 'text-[#d9624d]'}>
                  ${Math.floor(remainingBalance).toLocaleString()}
                </span>
              </div>
            )}
          </div>

          {!check.ok && (
            <div className="bg-[#251b17] border border-[#d9624d]/70 rounded-sm p-2.5 text-[#d9624d] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>{!techUnlocked ? t('expansionLockedBody') : check.reason}</span>
              </div>
              {!techUnlocked && onOpenResearch && (
                <button
                  type="button"
                  onClick={onOpenResearch}
                  className="px-2.5 py-1 rounded-sm bg-[#eaa828] hover:bg-[#f2b632] text-[#24160b] font-bold text-[11px] shrink-0 cursor-pointer"
                >
                  {t('openResearchBtn')}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="px-4 py-3 bg-[#251b17] border-t border-[#6e574e] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-sm bg-[#3e2d26] hover:bg-[#4e3d36] border border-[#6e574e] text-xs text-[#f6e7cb] cursor-pointer"
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            disabled={!check.ok}
            onClick={() => onConfirmPurchase(plot.id)}
            className={`px-4 py-1.5 rounded-sm text-xs font-bold transition-colors ${
              check.ok
                ? 'bg-[#eaa828] hover:bg-[#f2b632] text-[#24160b] cursor-pointer'
                : 'bg-[#3e2d26] text-[#937a65] cursor-not-allowed'
            }`}
          >
            {t('expansionConfirmPurchase')}
          </button>
        </div>
      </div>
    </div>
  );
};
