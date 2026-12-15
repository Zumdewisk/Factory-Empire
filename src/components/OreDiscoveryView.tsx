import React, { useMemo, useState } from 'react';
import { Gem, Lock, Search } from 'lucide-react';
import {
  EXPANSION_MINERAL_LIST,
  EXPANSION_REGION_MAP,
  EXPANSION_REGIONS,
} from '../data/expansions';
import { BUILDINGS } from '../data/buildings';
import { RECIPES } from '../data/recipes';
import { isExpansionTechUnlocked } from '../engine/landExpansion';
import { getBuildingName, getItemName } from '../i18n/gameContent';
import { useI18n } from '../i18n/translations';
import {
  AppLanguage,
  ExpansionRegionId,
  GameState,
  MineralRarity,
} from '../types/game';
import { ItemIcon } from './ItemIcon';

type ExpansionMineralDef = (typeof EXPANSION_MINERAL_LIST)[number];

interface OreDiscoveryViewProps {
  state: GameState;
  onOpenExpansion?: () => void;
  onOpenResearch?: () => void;
}

const RARITY_COLOR: Record<MineralRarity, string> = {
  common: 'text-[#c6b092]',
  uncommon: 'text-[#9ac96b]',
  rare: 'text-[#69b3d6]',
  very_rare: 'text-[#f2b632]',
  ultra_rare: 'text-[#d69be8]',
};

const MINERAL_MACHINES_MAP: Record<string, string[]> = {};
for (const mineral of EXPANSION_MINERAL_LIST) {
  const chainItemIds = new Set([
    mineral.oreItemId,
    mineral.fragmentsItemId,
    mineral.concentrateItemId,
    mineral.refinedItemId,
  ]);
  MINERAL_MACHINES_MAP[mineral.id] = Array.from(
    new Set(
      RECIPES.filter(
        (r) =>
          r.outputs.some((o) => chainItemIds.has(o.itemId)) ||
          r.inputs.some((i) => chainItemIds.has(i.itemId))
      )
        .map((r) => r.buildingId)
        .filter((bid) => BUILDINGS[bid]?.isExpansionMachine)
    )
  ).slice(0, 5);
}

interface MineralCardProps {
  mineral: ExpansionMineralDef;
  discovered: boolean;
  sv: boolean;
  lang: AppLanguage;
  currentPrice: number;
  oreStock: number;
  refinedStock: number;
  oreRate: number;
  rarityText: string;
}

const MineralCard = React.memo<MineralCardProps>(
  ({
    mineral,
    discovered,
    sv,
    lang,
    currentPrice,
    oreStock,
    refinedStock,
    oreRate,
    rarityText,
  }) => {
    const { t } = useI18n();
    const region = EXPANSION_REGION_MAP[mineral.regionId];

    if (!discovered) {
      return (
        <div className="bg-[#251b17] border border-[#6e574e] rounded-sm p-4 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-sm bg-[#18110e] border border-[#6e574e] flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 text-[#937a65]" />
            </div>
            <div className="min-w-0">
              <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#d9624d]">
                {t('oreUndiscoveredBadge')}
              </div>
              <div className="font-tech text-sm font-semibold text-[#c6b092] mt-0.5">
                {t('oreClassifiedDeposit')}
              </div>
              <div className="text-[11px] text-[#937a65] mt-1">
                {t('oreRegionHint')}: {sv ? region.nameSv : region.name}
              </div>
            </div>
          </div>
          <div className="pt-2.5 border-t border-[#6e574e]/60 text-[11px] text-[#937a65] leading-relaxed">
            {t('oreDiscoveryHint')}
          </div>
        </div>
      );
    }

    const machineIds = MINERAL_MACHINES_MAP[mineral.id] || [];

    return (
      <div className="bg-[#2f201a] border border-[#6e574e] rounded-sm p-4 flex flex-col justify-between gap-3.5">
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-sm bg-[#18110e] border border-[#6e574e] flex items-center justify-center shrink-0">
              <ItemIcon itemId={mineral.oreItemId} size={28} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-tech text-sm font-semibold text-[#f6e7cb] truncate">
                  {sv ? mineral.nameSv : mineral.name}
                </h2>
                <span
                  className={`font-mono-num text-[10px] uppercase shrink-0 ${
                    RARITY_COLOR[mineral.rarity]
                  }`}
                >
                  {rarityText}
                </span>
              </div>
              <div className="text-[11px] text-[#e4a124] mt-0.5">
                {sv ? region.nameSv : region.name}
              </div>
            </div>
          </div>

          <p className="text-xs text-[#c6b092] leading-relaxed">
            {sv ? mineral.descriptionSv : mineral.description}
          </p>

          {/* Chain Stage Strip */}
          <div className="bg-[#18110e] border border-[#6e574e] rounded-sm p-2.5 flex items-center justify-between gap-1 text-[10px] text-[#c6b092]">
            {[
              mineral.oreItemId,
              mineral.fragmentsItemId,
              mineral.concentrateItemId,
              mineral.refinedItemId,
            ].map((itId, idx) => (
              <div
                key={itId}
                className="flex flex-col items-center gap-1 min-w-0 flex-1 text-center"
                title={getItemName(itId, lang)}
              >
                <ItemIcon itemId={itId} size={18} />
                <span className="truncate w-full text-[9px] text-[#c6b092]">
                  {idx === 0
                    ? t('oreStageRaw')
                    : idx === 1
                    ? t('oreStageCrushed')
                    : idx === 2
                    ? t('oreStageConc')
                    : t('oreStageRefined')}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-2.5 pt-2.5 border-t border-[#6e574e]">
          <div className="grid grid-cols-3 gap-2 text-[11px] font-mono-num">
            <div>
              <div className="text-[10px] text-[#937a65]">{t('unitPrice')}</div>
              <div className="text-[#e4a124]">${currentPrice.toFixed(0)}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#937a65]">{t('oreStockRawRefined')}</div>
              <div className="text-[#f6e7cb]">
                {oreStock} / {refinedStock}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#937a65]">{t('oreOutputRate')}</div>
              <div className="text-[#9ac96b]">{oreRate.toFixed(1)}/m</div>
            </div>
          </div>

          <div className="text-[10px] text-[#c6b092]">
            <span className="text-[#937a65]">{t('oreProcessingChain')}: </span>
            {machineIds.map((bid) => getBuildingName(bid, lang)).join(' · ')}
          </div>
        </div>
      </div>
    );
  }
);

export const OreDiscoveryView: React.FC<OreDiscoveryViewProps> = ({
  state,
  onOpenExpansion,
  onOpenResearch,
}) => {
  const { lang, t } = useI18n();
  const sv = lang === 'sv';
  const techUnlocked = isExpansionTechUnlocked(state);
  const [regionFilter, setRegionFilter] = useState<'all' | ExpansionRegionId>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'discovered' | 'undiscovered'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const discoveredCount = state.discoveredMinerals?.length ?? 0;
  const discoveredSet = useMemo(
    () => new Set(state.discoveredMinerals || []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [discoveredCount]
  );

  const rarityLabel = (r: MineralRarity): string => {
    switch (r) {
      case 'common':
        return t('rarityCommon');
      case 'uncommon':
        return t('rarityUncommon');
      case 'rare':
        return t('rarityRare');
      case 'very_rare':
        return t('rarityVeryRare');
      case 'ultra_rare':
        return t('rarityUltraRare');
    }
  };

  const filteredMinerals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return EXPANSION_MINERAL_LIST.filter((m) => {
      const isDisc = discoveredSet.has(m.id);
      if (regionFilter !== 'all' && m.regionId !== regionFilter) return false;
      if (statusFilter === 'discovered' && !isDisc) return false;
      if (statusFilter === 'undiscovered' && isDisc) return false;
      if (!q) return true;
      const reg = EXPANSION_REGION_MAP[m.regionId];
      const regName = sv ? reg.nameSv : reg.name;
      if (!isDisc) {
        return regName.toLowerCase().includes(q) || 'undiscovered'.includes(q);
      }
      return (
        m.name.toLowerCase().includes(q) ||
        m.nameSv.toLowerCase().includes(q) ||
        regName.toLowerCase().includes(q)
      );
    });
  }, [discoveredSet, regionFilter, searchQuery, statusFilter, sv]);

  return (
    <div className="h-full w-full overflow-y-auto bg-[#18110e] p-5 md:p-6">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#6e574e] pb-4">
          <div>
            <div className="font-mono-num text-[11px] uppercase tracking-wider text-[#937a65]">
              {t('oreDiscoveryKicker')}
            </div>
            <h1 className="font-stencil text-xl font-bold tracking-wider uppercase text-[#f2b632] mt-0.5 flex items-center gap-2">
              <Gem className="w-5 h-5 text-[#f2b632]" />
              {t('oreDiscoveryTitle')}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-mono-num">
            <span className="text-[#c6b092]">
              {t('oreDiscoveredCount')}:{' '}
              <span className="text-[#9ac96b] font-semibold">
                {discoveredSet.size}/{EXPANSION_MINERAL_LIST.length}
              </span>
            </span>
            {onOpenExpansion && (
              <button
                type="button"
                onClick={onOpenExpansion}
                className="px-3 py-1.5 rounded-sm bg-[#3e2d26] hover:bg-[#4a372f] border border-[#6e574e] text-[#f6e7cb] text-xs font-sans font-medium cursor-pointer"
              >
                {t('navExpansion')}
              </button>
            )}
          </div>
        </div>

        {/* Era 08 Lock Gate */}
        {!techUnlocked ? (
          <div className="bg-[#251b17] border border-[#e4a124] rounded-sm p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 max-w-2xl">
              <div className="w-10 h-10 rounded-sm bg-[#18110e] border border-[#6e574e] flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-[#f2b632]" />
              </div>
              <div>
                <div className="font-tech text-sm font-semibold text-[#f6e7cb]">
                  {t('oreLockedTitle')}
                </div>
                <p className="text-xs text-[#c6b092] mt-1 leading-relaxed">
                  {t('oreLockedBody')}
                </p>
              </div>
            </div>
            {onOpenResearch && (
              <button
                type="button"
                onClick={onOpenResearch}
                className="px-4 py-2 rounded-sm bg-[#eaa828] hover:bg-[#f2b632] border border-[#f6c744] text-[#24160b] font-semibold text-xs cursor-pointer shrink-0 transition-colors"
              >
                {t('openResearchBtn')}
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Filter Bar */}
            <div className="bg-[#251b17] border border-[#6e574e] rounded-sm px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
                <div className="relative flex-1 min-w-[180px] max-w-xs">
                  <Search className="w-3.5 h-3.5 text-[#937a65] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('oreSearchPlaceholder')}
                    className="w-full bg-[#18110e] border border-[#6e574e] rounded-sm pl-8 pr-3 py-1.5 text-xs text-[#f6e7cb] placeholder:text-[#937a65] focus:outline-none focus:border-[#f2b632]"
                  />
                </div>

                <div className="flex items-center border border-[#6e574e] rounded-sm overflow-hidden text-[11px]">
                  {(
                    [
                      { id: 'all', label: t('all') },
                      { id: 'discovered', label: t('oreStatusDiscovered') },
                      { id: 'undiscovered', label: t('oreStatusUndiscovered') },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStatusFilter(tab.id)}
                      className={`px-2.5 py-1.5 cursor-pointer ${
                        statusFilter === tab.id
                          ? 'bg-[#3e2d26] text-[#f2b632] font-semibold'
                          : 'bg-[#18110e] text-[#c6b092] hover:text-[#f6e7cb]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center border border-[#6e574e] rounded-sm overflow-hidden text-[11px]">
                <button
                  type="button"
                  onClick={() => setRegionFilter('all')}
                  className={`px-2.5 py-1.5 cursor-pointer ${
                    regionFilter === 'all'
                      ? 'bg-[#3e2d26] text-[#f2b632] font-semibold'
                      : 'bg-[#18110e] text-[#c6b092] hover:text-[#f6e7cb]'
                  }`}
                >
                  {t('all')}
                </button>
                {EXPANSION_REGIONS.map((reg) => (
                  <button
                    key={reg.id}
                    type="button"
                    onClick={() => setRegionFilter(reg.id)}
                    className={`px-2.5 py-1.5 cursor-pointer whitespace-nowrap ${
                      regionFilter === reg.id
                        ? 'bg-[#3e2d26] text-[#f2b632] font-semibold'
                        : 'bg-[#18110e] text-[#c6b092] hover:text-[#f6e7cb]'
                    }`}
                  >
                    {sv ? reg.nameSv : reg.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Minerals Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredMinerals.map((mineral) => (
                <MineralCard
                  key={mineral.id}
                  mineral={mineral}
                  discovered={discoveredSet.has(mineral.id)}
                  sv={sv}
                  lang={lang}
                  currentPrice={state.market[mineral.oreItemId]?.currentPrice || 0}
                  oreStock={state.globalStock[mineral.oreItemId] || 0}
                  refinedStock={state.globalStock[mineral.refinedItemId] || 0}
                  oreRate={state.itemProdRates?.[mineral.oreItemId] || 0}
                  rarityText={rarityLabel(mineral.rarity)}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
