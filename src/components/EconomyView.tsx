import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { ITEM_LIST } from '../data/items';
import { getSellableMarketStock } from '../engine/simulation';
import { getItemName, getStoreRetailerNames } from '../i18n/gameContent';
import { useI18n } from '../i18n/translations';
import { AppLanguage, GameState, ItemDef, ItemId } from '../types/game';
import { ItemIcon } from './ItemIcon';

interface EconomyViewProps {
  state: GameState;
  onSellItem: (itemId: ItemId, qty: number) => void;
  onToggleAutoSell: (itemId: ItemId, autoSell: boolean) => void;
  onSetReserve: (itemId: ItemId, reserve: number) => void;
  onSetTaxRate: (rate: number) => void;
}

interface MarketItemRowProps {
  item: ItemDef;
  lang: AppLanguage;
  currentPrice: number;
  reserveQty: number;
  autoSell: boolean;
  stock: number;
  sellableStock: number;
  onSellItem: (itemId: ItemId, qty: number) => void;
  onToggleAutoSell: (itemId: ItemId, autoSell: boolean) => void;
  onSetReserve: (itemId: ItemId, reserve: number) => void;
}

const MarketItemRow = React.memo<MarketItemRowProps>(
  ({
    item,
    lang,
    currentPrice,
    reserveQty,
    autoSell,
    stock,
    sellableStock,
    onSellItem,
    onToggleAutoSell,
    onSetReserve,
  }) => {
    const { t } = useI18n();
    const deltaPct = Math.round(((currentPrice - item.basePrice) / item.basePrice) * 100);
    const retailerNames = getStoreRetailerNames(item.id, lang);
    return (
      <tr className="hover:bg-[#3e2d26]/50">
        <td className="py-2 px-3">
          <div className="flex items-center gap-2">
            <ItemIcon itemId={item.id} size={18} className="shrink-0" />
            <span className="font-medium text-[#f6e7cb]">
              {getItemName(item.id, lang)}
            </span>
          </div>
        </td>
        <td className="py-2 px-3 font-mono-num">
          <span className="text-[#e4a124]">
            ${currentPrice >= 100 ? Math.round(currentPrice).toLocaleString() : currentPrice.toFixed(1)}
          </span>{' '}
          <span
            className={`text-[10px] ${
              deltaPct >= 0 ? 'text-[#9ac96b]' : 'text-[#d9624d]'
            }`}
          >
            {deltaPct >= 0 ? '+' : ''}
            {deltaPct}%
          </span>
        </td>
        <td className="py-2 px-3 text-right font-mono-num text-[#f6e7cb]">
          <div>{stock}</div>
          {retailerNames && (
            <div
              className={`text-[10px] ${
                sellableStock > 0 ? 'text-[#9ac96b]' : 'text-[#e4a124]'
              }`}
            >
              {t('inStoreStock')
                .replace('{count}', String(sellableStock))
                .replace('{store}', retailerNames)}
            </div>
          )}
        </td>
        <td className="py-2 px-3">
          <input
            type="number"
            min={0}
            max={9999}
            value={reserveQty}
            onChange={(e) => onSetReserve(item.id, Math.max(0, Number(e.target.value)))}
            className="w-20 bg-[#18110e] border border-[#6e574e] rounded-sm px-2 py-1 text-xs font-mono-num text-[#f6e7cb] focus:outline-none focus:border-[#f2b632]"
          />
        </td>
        <td className="py-2 px-3">
          <input
            type="checkbox"
            checked={autoSell}
            onChange={(e) => onToggleAutoSell(item.id, e.target.checked)}
            className="accent-[#f2b632] w-4 h-4 cursor-pointer"
          />
        </td>
        <td className="py-2 px-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => onSellItem(item.id, 10)}
                disabled={sellableStock <= 0}
                className="px-2 py-1 rounded-sm bg-[#3e2d26] hover:bg-[#eaa828] hover:text-[#24160b] border border-[#6e574e] text-[#f6e7cb] disabled:opacity-40 text-[11px] font-medium cursor-pointer"
              >
                {t('sell10')}
              </button>
              <button
                onClick={() => onSellItem(item.id, Math.max(0, sellableStock - reserveQty))}
                disabled={sellableStock <= reserveQty}
                className="px-2 py-1 rounded-sm bg-[#3e2d26] hover:bg-[#eaa828] hover:text-[#24160b] border border-[#6e574e] text-[#f6e7cb] disabled:opacity-40 text-[11px] font-medium cursor-pointer"
              >
                {t('surplus')}
              </button>
            </div>
            {retailerNames && (
              <span
                className={`text-[10px] font-mono-num ${
                  sellableStock > 0 ? 'text-[#c6b092]' : 'text-[#e4a124]'
                }`}
              >
                {t('storeOnlyLabel').replace('{store}', retailerNames)}
              </span>
            )}
          </div>
        </td>
      </tr>
    );
  }
);

export const EconomyView: React.FC<EconomyViewProps> = ({
  state,
  onSellItem,
  onToggleAutoSell,
  onSetReserve,
  onSetTaxRate,
}) => {
  const { lang, t } = useI18n();
  const [rangeSec, setRangeSec] = useState<number>(300);
  const [filterCat, setFilterCat] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const histLen = state.history.length;
  const lastHistTime = histLen > 0 ? state.history[histLen - 1].simTimeSec : -1;

  const chartLines = useMemo(() => {
    const filteredHistory =
      rangeSec === 0
        ? state.history
        : state.history.filter((pt) => pt.simTimeSec >= lastHistTime - rangeSec);
    const pts = filteredHistory.length > 1 ? filteredHistory : state.history;
    if (pts.length < 2) {
      return { hasData: false, income: '', expenses: '', net: '' };
    }
    const minVal = Math.min(0, ...pts.map((p) => p.netProfitPerMin));
    const maxVal = Math.max(
      50,
      ...pts.map((p) => p.incomePerMin),
      ...pts.map((p) => p.expensesPerMin)
    );
    const span = Math.max(1, maxVal - minVal);
    const buildPolyline = (getter: (p: (typeof pts)[number]) => number) =>
      pts
        .map((p, idx) => {
          const x = (idx / (pts.length - 1)) * 560;
          const y = 130 - ((getter(p) - minVal) / span) * 120;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
    return {
      hasData: true,
      income: buildPolyline((p) => p.incomePerMin),
      expenses: buildPolyline((p) => p.expensesPerMin),
      net: buildPolyline((p) => p.netProfitPerMin),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [histLen, lastHistTime, rangeSec]);

  const displayedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ITEM_LIST.filter((i) => {
      if (filterCat !== 'all' && i.category !== filterCat) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        getItemName(i.id, lang).toLowerCase().includes(q)
      );
    });
  }, [filterCat, searchQuery, lang]);

  return (
    <div className="h-full w-full overflow-y-auto bg-[#18110e] p-5 md:p-6">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#6e574e] pb-4">
          <div>
            <div className="font-mono-num text-[11px] uppercase tracking-wider text-[#937a65]">
              {t('econKicker')}
            </div>
            <h1 className="font-stencil text-xl font-bold tracking-wider uppercase text-[#f2b632] mt-0.5">
              {t('econTitle')}
            </h1>
          </div>
          <div className="font-mono-num text-xs text-[#c6b092]">
            {t('lifetimeEarned')}:{' '}
            <span className="text-[#f6e7cb]">
              ${Math.floor(state.economy.totalEarned).toLocaleString()}
            </span>
          </div>
        </div>

        {/* Financial Summary & Cashflow Chart */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 bg-[#2f201a] border border-[#6e574e] rounded-sm p-4 space-y-3 text-xs">
            <div className="font-tech text-sm font-semibold text-[#f6e7cb] border-b border-[#6e574e] pb-2">
              {t('treasuryFiscal')}
            </div>
            <div className="flex justify-between">
              <span className="text-[#c6b092]">{t('treasuryBalance')}</span>
              <span className="font-mono-num font-semibold text-[#f6e7cb]">
                {state.sandboxOptions.unlimitedMoney
                  ? t('unlimited')
                  : `$${Math.floor(state.economy.money).toLocaleString()}`}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#c6b092]">{t('marketSalesRev')}</span>
              <span className="font-mono-num text-[#9ac96b]">
                +${Math.round(state.economy.salesRevenuePerMin)}/m
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#c6b092]">{t('municipalTaxRev')}</span>
              <span className="font-mono-num text-[#9ac96b]">
                +${Math.round(state.economy.taxIncomePerMin)}/m
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#c6b092]">{t('upkeepPayroll')}</span>
              <span className="font-mono-num text-[#d9624d]">
                -${Math.round(state.economy.expensesPerMin)}/m
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-[#6e574e] font-semibold">
              <span className="text-[#f6e7cb]">{t('netOpCashflow')}</span>
              <span
                className={`font-mono-num ${
                  state.economy.netProfitPerMin >= 0 ? 'text-[#9ac96b]' : 'text-[#d9624d]'
                }`}
              >
                {state.economy.netProfitPerMin >= 0 ? '+' : ''}$
                {Math.round(state.economy.netProfitPerMin)}/m
              </span>
            </div>
            <div className="pt-2 border-t border-[#6e574e] space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#c6b092]">{t('municipalTaxRate')}</span>
                <span className="font-mono-num text-[#f6e7cb]">
                  {Math.round(state.population.taxRate * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.25}
                step={0.02}
                value={state.population.taxRate}
                onChange={(e) => onSetTaxRate(Number(e.target.value))}
                className="w-full accent-[#f2b632]"
              />
            </div>
          </div>

          <div className="lg:col-span-8 bg-[#2f201a] border border-[#6e574e] rounded-sm p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <span className="font-tech text-sm font-semibold text-[#f6e7cb]">
                {t('cashflowTelemetry')}
              </span>
              <div className="flex items-center border border-[#6e574e] rounded-sm overflow-hidden text-[11px] font-mono-num">
                {[
                  { sec: 300, label: '5m' },
                  { sec: 1800, label: '30m' },
                  { sec: 3600, label: '1h' },
                  { sec: 0, label: t('all') },
                ].map((r) => (
                  <button
                    key={r.label}
                    onClick={() => setRangeSec(r.sec)}
                    className={`px-2.5 py-1 cursor-pointer ${
                      rangeSec === r.sec
                        ? 'bg-[#3e2d26] text-[#f2b632] font-semibold'
                        : 'bg-[#251b17] text-[#c6b092] hover:text-[#f6e7cb]'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
            <svg viewBox="0 0 560 140" className="w-full h-36 overflow-visible">
              <line x1="0" y1="130" x2="560" y2="130" stroke="#6e574e" strokeWidth="1" />
              <line x1="0" y1="70" x2="560" y2="70" stroke="#6e574e" strokeWidth="0.5" strokeDasharray="3 3" />
              {chartLines.hasData && (
                <>
                  <polyline
                    fill="none"
                    stroke="#9ac96b"
                    strokeWidth="1.75"
                    points={chartLines.income}
                  />
                  <polyline
                    fill="none"
                    stroke="#d9624d"
                    strokeWidth="1.75"
                    points={chartLines.expenses}
                  />
                  <polyline
                    fill="none"
                    stroke="#f2b632"
                    strokeWidth="1.75"
                    points={chartLines.net}
                  />
                </>
              )}
            </svg>
            <div className="flex items-center gap-5 text-[11px] font-mono-num text-[#c6b092] mt-1">
              <span className="text-[#9ac96b]">{t('incomeLegend')}</span>
              <span className="text-[#d9624d]">{t('expensesLegend')}</span>
              <span className="text-[#f2b632]">{t('netLegend')}</span>
            </div>
          </div>
        </div>

        {/* Commodity Market Table */}
        <div className="bg-[#2f201a] border border-[#6e574e] rounded-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-[#6e574e] bg-[#251b17] flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-tech text-sm font-semibold text-[#f6e7cb]">
              {t('commodityExchange')}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-44">
                <Search className="w-3.5 h-3.5 text-[#937a65] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('treeSearchPlaceholder')}
                  className="w-full bg-[#18110e] border border-[#6e574e] rounded-sm pl-7 pr-2 py-1 text-xs text-[#f6e7cb] placeholder:text-[#937a65] focus:outline-none focus:border-[#f2b632]"
                />
              </div>
              <div className="flex flex-wrap items-center border border-[#6e574e] rounded-sm overflow-hidden text-[11px]">
                {[
                  { id: 'all', label: t('all') },
                  { id: 'raw', label: t('catRaw') },
                  { id: 'agriculture', label: t('catAgri') },
                  { id: 'processed', label: t('catProcessed') },
                  { id: 'manufactured', label: t('catManufactured') },
                  { id: 'consumer', label: t('catConsumer') },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setFilterCat(cat.id)}
                    className={`px-2.5 py-1 cursor-pointer ${
                      filterCat === cat.id
                        ? 'bg-[#3e2d26] text-[#f2b632] font-semibold'
                        : 'bg-[#18110e] text-[#c6b092] hover:text-[#f6e7cb]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#251b17] border-b border-[#6e574e] text-[#c6b092]">
                <tr>
                  <th className="py-2.5 px-3 font-medium">{t('commodity')}</th>
                  <th className="py-2.5 px-3 font-medium">{t('unitPrice')}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t('inStock')}</th>
                  <th className="py-2.5 px-3 font-medium">{t('reserveFloor')}</th>
                  <th className="py-2.5 px-3 font-medium">{t('autoSell')}</th>
                  <th className="py-2.5 px-3 font-medium">{t('liquidate')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#6e574e]/60">
                {displayedItems.map((item) => {
                  const m = state.market[item.id];
                  const stock = state.globalStock[item.id] || 0;
                  const sellableStock = getSellableMarketStock(state, item.id);
                  return (
                    <MarketItemRow
                      key={item.id}
                      item={item}
                      lang={lang}
                      currentPrice={m.currentPrice}
                      reserveQty={m.reserveQty}
                      autoSell={m.autoSell}
                      stock={stock}
                      sellableStock={sellableStock}
                      onSellItem={onSellItem}
                      onToggleAutoSell={onToggleAutoSell}
                      onSetReserve={onSetReserve}
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
