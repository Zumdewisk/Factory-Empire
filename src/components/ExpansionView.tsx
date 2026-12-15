import React, { useMemo } from 'react';
import { Check, Compass, Lock, MapPin } from 'lucide-react';
import {
  EXPANSION_MINERALS,
  EXPANSION_REGION_MAP,
  EXPANSION_REGIONS,
} from '../data/expansions';
import {
  canPurchasePlot,
  getRegionOwnedPlotCount,
  isExpansionTechUnlocked,
  isRegionUnlocked,
} from '../engine/landExpansion';
import { useI18n } from '../i18n/translations';
import { GameState, LandPlotState } from '../types/game';
import { ItemIcon } from './ItemIcon';

interface ExpansionViewProps {
  state: GameState;
  onInspectPlot: (plotId: string) => void;
  onFocusPlot: (x: number, y: number) => void;
  onOpenResearch?: () => void;
}

interface PlotCardProps {
  plot: LandPlotState;
  purchased: boolean;
  regionLocked: boolean;
  techUnlocked: boolean;
  canAfford: boolean;
  purchaseReason?: string;
  sv: boolean;
  onFocusPlot: (x: number, y: number) => void;
  onInspectPlot: (plotId: string) => void;
}

const PlotCard = React.memo<PlotCardProps>(
  ({
    plot,
    purchased,
    regionLocked,
    techUnlocked,
    canAfford,
    purchaseReason,
    sv,
    onFocusPlot,
    onInspectPlot,
  }) => {
    const { t } = useI18n();
    const cx = Math.floor(plot.x + plot.w / 2);
    const cy = Math.floor(plot.y + plot.h / 2);

    return (
      <div
        className={`border rounded-sm p-3.5 flex flex-col justify-between gap-3 transition-colors ${
          purchased
            ? 'bg-[#251b17] border-[#9ac96b]/60'
            : regionLocked
            ? 'bg-[#18110e] border-[#6e574e]/50 opacity-75'
            : 'bg-[#2f201a] border-[#6e574e] hover:border-[#f2b632]'
        }`}
      >
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-tech text-xs font-semibold text-[#f6e7cb]">
                {sv ? plot.nameSv : plot.name}
              </div>
              <div className="font-mono-num text-[10px] text-[#937a65] mt-0.5">
                ({plot.x},{plot.y}) · {plot.w}×{plot.h} {t('tilesCount')}
              </div>
            </div>
            {purchased ? (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-[#3e2d26] border border-[#9ac96b]/50 font-mono-num text-[10px] text-[#9ac96b] shrink-0">
                <Check className="w-3 h-3" />
                {t('expansionOwnedBadge')}
              </span>
            ) : regionLocked ? (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-[#18110e] border border-[#6e574e] font-mono-num text-[10px] text-[#937a65] shrink-0">
                <Lock className="w-3 h-3" />
                {t('locked')}
              </span>
            ) : (
              <span
                className={`font-mono-num text-xs font-semibold shrink-0 ${
                  canAfford ? 'text-[#f2b632]' : 'text-[#d9624d]'
                }`}
              >
                ${plot.price.toLocaleString()}
              </span>
            )}
          </div>

          <p className="text-[11px] text-[#c6b092] leading-relaxed">
            {sv ? plot.descriptionSv : plot.description}
          </p>

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {plot.minerals.map((mId) => {
              const meta = EXPANSION_MINERALS[mId];
              if (!meta) return null;
              return (
                <div
                  key={mId}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-[#18110e] border border-[#6e574e] text-[10px] text-[#f6e7cb]"
                >
                  <ItemIcon itemId={meta.oreItemId} size={13} />
                  <span>{sv ? meta.nameSv : meta.name}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 pt-2 border-t border-[#6e574e]/60">
          <button
            type="button"
            onClick={() => onFocusPlot(cx, cy)}
            className="px-2.5 py-1.5 rounded-sm bg-[#18110e] hover:bg-[#3e2d26] border border-[#6e574e] text-[11px] text-[#c6b092] hover:text-[#f6e7cb] flex items-center gap-1 cursor-pointer"
          >
            <MapPin className="w-3 h-3 text-[#f2b632]" />
            {t('expansionLocatePlot')}
          </button>

          {!purchased && (
            <button
              type="button"
              disabled={regionLocked || !techUnlocked}
              onClick={() => onInspectPlot(plot.id)}
              title={purchaseReason}
              className={`flex-1 py-1.5 px-2.5 rounded-sm border text-[11px] font-bold transition-colors ${
                regionLocked || !techUnlocked
                  ? 'bg-[#251b17] border-[#6e574e] text-[#937a65] cursor-not-allowed'
                  : canAfford
                  ? 'bg-[#eaa828] hover:bg-[#f2b632] border-[#f6c744] text-[#24160b] cursor-pointer'
                  : 'bg-[#3e2d26] hover:bg-[#4e3d36] border-[#d9624d]/60 text-[#f6e7cb] cursor-pointer'
              }`}
            >
              {regionLocked || !techUnlocked ? t('locked') : t('expansionAcquirePlot')}
            </button>
          )}
        </div>
      </div>
    );
  }
);

export const ExpansionView: React.FC<ExpansionViewProps> = ({
  state,
  onInspectPlot,
  onFocusPlot,
  onOpenResearch,
}) => {
  const { lang, t } = useI18n();
  const sv = lang === 'sv';
  const expansion = state.expansion;
  const techUnlocked = isExpansionTechUnlocked(state);
  const purchasedMask = expansion
    ? Object.values(expansion.plots)
        .map((p) => (p.purchased ? '1' : '0'))
        .join('')
    : '';

  const {
    totalPlots,
    ownedPlots,
    unlockedRegionsCount,
    progressPct,
    regionEntries,
  } = useMemo(() => {
    const plots = expansion ? Object.values(expansion.plots) : [];
    const total = plots.length || 16;
    const owned = plots.filter((p) => p.purchased).length;
    const unlockedRegions = EXPANSION_REGIONS.filter((r) => isRegionUnlocked(state, r.id)).length;
    const entries = EXPANSION_REGIONS.map((region) => ({
      region,
      regionUnlocked: isRegionUnlocked(state, region.id),
      regionOwned: getRegionOwnedPlotCount(state, region.id),
      prereq: region.prerequisiteRegion ? EXPANSION_REGION_MAP[region.prerequisiteRegion] : null,
      regionPlots: plots
        .filter((p) => p.regionId === region.id)
        .sort((a, b) => a.indexInRegion - b.indexInRegion),
    }));
    return {
      totalPlots: total,
      ownedPlots: owned,
      unlockedRegionsCount: unlockedRegions,
      progressPct: Math.round((owned / Math.max(1, total)) * 100),
      regionEntries: entries,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [purchasedMask, techUnlocked]);

  const unlimitedMoney = state.sandboxOptions.unlimitedMoney;
  const currentMoney = state.economy.money;

  return (
    <div className="h-full w-full overflow-y-auto bg-[#18110e] p-5 md:p-6">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#6e574e] pb-4">
          <div>
            <div className="font-mono-num text-[11px] uppercase tracking-wider text-[#937a65]">
              {t('expansionKicker')}
            </div>
            <h1 className="font-stencil text-xl font-bold tracking-wider uppercase text-[#f2b632] mt-0.5 flex items-center gap-2">
              <Compass className="w-5 h-5 text-[#f2b632]" />
              {t('expansionTitle')}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-mono-num">
            <span className="text-[#c6b092]">
              {t('expansionPlotsOwned')}:{' '}
              <span className="text-[#9ac96b] font-semibold">
                {ownedPlots}/{totalPlots}
              </span>
            </span>
            <span className="text-[#c6b092]">
              {t('expansionRegionsUnlocked')}:{' '}
              <span className="text-[#f6e7cb] font-semibold">
                {unlockedRegionsCount}/{EXPANSION_REGIONS.length}
              </span>
            </span>
            <span className="text-[#c6b092]">
              {t('treasury')}:{' '}
              <span className="text-[#e4a124] font-semibold">
                {unlimitedMoney
                  ? t('unlimited')
                  : `$${Math.floor(currentMoney).toLocaleString()}`}
              </span>
            </span>
          </div>
        </div>

        {!techUnlocked && (
          <div className="bg-[#251b17] border border-[#e4a124] rounded-sm p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-[#f2b632] shrink-0 mt-0.5" />
              <div>
                <div className="font-tech text-sm font-semibold text-[#f6e7cb]">
                  {t('expansionLockedTitle')}
                </div>
                <p className="text-xs text-[#c6b092] mt-1">{t('expansionLockedBody')}</p>
              </div>
            </div>
            {onOpenResearch && (
              <button
                type="button"
                onClick={onOpenResearch}
                className="px-3.5 py-2 rounded-sm bg-[#eaa828] hover:bg-[#f2b632] text-[#24160b] font-bold text-xs cursor-pointer shrink-0"
              >
                {t('openResearchBtn')}
              </button>
            )}
          </div>
        )}

        {/* Sector Survey Progress Bar */}
        <div className="bg-[#251b17] border border-[#6e574e] rounded-sm p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#c6b092]">{t('expansionSurveyDesc')}</span>
            <span className="font-mono-num text-[#f6e7cb]">{progressPct}%</span>
          </div>
          <div className="w-full h-1.5 bg-[#18110e] overflow-hidden">
            <div
              className="h-full bg-[#f2b632] transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* 4 Expansion Regions */}
        <div className="space-y-5">
          {regionEntries.map(({ region, regionUnlocked, regionOwned, prereq, regionPlots }) => (
            <section
              key={region.id}
              className="bg-[#251b17] border border-[#6e574e] rounded-sm overflow-hidden"
            >
              <div className="px-4 py-3.5 bg-[#2f201a] border-b border-[#6e574e] flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className="w-2.5 h-2.5 shrink-0 border border-[#18110e]"
                      style={{ backgroundColor: region.borderHex }}
                    />
                    <h2 className="font-tech text-base font-semibold text-[#f6e7cb]">
                      {sv ? region.nameSv : region.name}
                    </h2>
                    <span className="font-mono-num text-[11px] text-[#e4a124]">
                      {sv ? region.subtitleSv : region.subtitle}
                    </span>
                  </div>
                  <p className="text-xs text-[#c6b092] leading-relaxed">
                    {sv ? region.descriptionSv : region.description}
                  </p>
                </div>

                <div className="flex flex-col items-end gap-1.5 shrink-0 text-xs font-mono-num">
                  <div className="flex items-center gap-2">
                    {regionUnlocked ? (
                      <span className="px-2 py-0.5 rounded-sm bg-[#3e2d26] border border-[#9ac96b]/60 text-[#9ac96b] text-[11px]">
                        {t('unlocked')}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-sm bg-[#18110e] border border-[#d9624d]/60 text-[#d9624d] text-[11px] flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        {prereq
                          ? `${t('expansionRequiresPrereq')}: ${sv ? prereq.nameSv : prereq.name}`
                          : t('locked')}
                      </span>
                    )}
                    <span className="text-[#f6e7cb]">
                      {regionOwned}/{regionPlots.length || 4}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#937a65]">
                    {t('expansionEntryPrice')}: ${region.entryPrice.toLocaleString()}
                  </div>
                </div>
              </div>

              {/* Regional Minerals Strip */}
              <div className="px-4 py-2 bg-[#18110e]/60 border-b border-[#6e574e] flex flex-wrap items-center gap-3 text-[11px]">
                <span className="font-mono-num uppercase tracking-wider text-[#937a65] text-[10px]">
                  {t('expansionDepositsLabel')}:
                </span>
                {region.minerals.map((mId) => {
                  const meta = EXPANSION_MINERALS[mId];
                  return (
                    <div key={mId} className="flex items-center gap-1.5 text-[#f6e7cb]">
                      <ItemIcon itemId={meta.oreItemId} size={15} />
                      <span className="font-medium">{sv ? meta.nameSv : meta.name}</span>
                    </div>
                  );
                })}
              </div>

              {/* 4 Plot Cards */}
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {regionPlots.map((plot) => {
                  const check = canPurchasePlot(state, plot.id);
                  const canAfford = unlimitedMoney || currentMoney >= plot.price;
                  return (
                    <PlotCard
                      key={plot.id}
                      plot={plot}
                      purchased={plot.purchased}
                      regionLocked={!regionUnlocked}
                      techUnlocked={techUnlocked}
                      canAfford={canAfford}
                      purchaseReason={check.reason}
                      sv={sv}
                      onFocusPlot={onFocusPlot}
                      onInspectPlot={onInspectPlot}
                    />
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
};
