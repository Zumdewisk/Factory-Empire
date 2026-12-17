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
    <div className="fixed inset-0 z-50 bg-base/85 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-panel border-2 border-line rounded-lg shadow-2xl overflow-hidden">
        <div className="px-4 py-3 menu-rail-metal border-b border-line flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <MapPin className="w-4 h-4 text-signal shrink-0" />
            <h2 className="font-stencil font-bold tracking-wider uppercase text-sm text-signal truncate">
              {sv ? plot.nameSv : plot.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-mist hover:text-ice cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-xs">
          <div className="space-y-1">
            <div className="font-mono-num text-[11px] text-signal">
              {sv ? region.nameSv : region.name} · ({plot.x},{plot.y}) · {plot.w}×{plot.h}{' '}
              {t('tilesCount')}
            </div>
            <p className="text-mist leading-relaxed">
              {sv ? plot.descriptionSv : plot.description}
            </p>
          </div>

          <div className="bg-deck border border-line rounded-lg p-3 space-y-2">
            <div className="font-mono-num text-[10px] uppercase tracking-wider text-dim">
              {t('expansionDepositsLabel')}
            </div>
            <div className="flex flex-wrap gap-2">
              {plot.minerals.map((mId) => {
                const meta = EXPANSION_MINERALS[mId];
                if (!meta) return null;
                return (
                  <div
                    key={mId}
                    className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-base border border-line text-ice"
                  >
                    <ItemIcon itemId={meta.oreItemId} size={15} />
                    <span>{sv ? meta.nameSv : meta.name}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-base border border-line rounded-lg p-3 space-y-1.5 font-mono-num">
            <div className="flex justify-between">
              <span className="text-mist">{t('expansionPlotPrice')}</span>
              <span className="text-signal font-semibold">
                {state.sandboxOptions.unlimitedMoney
                  ? t('unlimited')
                  : `$${plot.price.toLocaleString()}`}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-mist">{t('treasuryBalance')}</span>
              <span className="text-ice">
                {state.sandboxOptions.unlimitedMoney
                  ? t('unlimited')
                  : `$${Math.floor(state.economy.money).toLocaleString()}`}
              </span>
            </div>
            {!state.sandboxOptions.unlimitedMoney && (
              <div className="flex justify-between pt-1.5 border-t border-line/60">
                <span className="text-mist">{t('expansionBalanceAfter')}</span>
                <span className={remainingBalance >= 0 ? 'text-success' : 'text-failure'}>
                  ${Math.floor(remainingBalance).toLocaleString()}
                </span>
              </div>
            )}
          </div>

          {!check.ok && (
            <div className="bg-deck border border-failure/70 rounded-lg p-2.5 text-failure flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>{!techUnlocked ? t('expansionLockedBody') : check.reason}</span>
              </div>
              {!techUnlocked && onOpenResearch && (
                <button
                  type="button"
                  onClick={onOpenResearch}
                  className="px-2.5 py-1 rounded-lg bg-signal hover:bg-signal text-ink font-bold text-[11px] shrink-0 cursor-pointer"
                >
                  {t('openResearchBtn')}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="px-4 py-3 bg-deck border-t border-line flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-raised hover:bg-hovered border border-line text-xs text-ice cursor-pointer"
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            disabled={!check.ok}
            onClick={() => onConfirmPurchase(plot.id)}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              check.ok
                ? 'bg-signal hover:bg-signal text-ink cursor-pointer'
                : 'bg-raised text-dim cursor-not-allowed'
            }`}
          >
            {t('expansionConfirmPurchase')}
          </button>
        </div>
      </div>
    </div>
  );
};
