import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import { Download, Minimize2, RefreshCw } from 'lucide-react';
import { LiveBoardRecord, LiveBoardResponse } from '@/services/marketService';
import { BoardConnectionStatus } from '@/hooks/useLiveMarketPrices';
import { formatINR, formatISTTimestamp } from '@/utils/formatters';
import { MarketFilters } from './MarketFilters';
import { MarketStatusBadge } from './MarketStatusBadge';
import { LiveMarketRow } from './LiveMarketRow';
import { makeRecordKey, CommodityCategoryFilter, MarketSortBy } from '@/hooks/useMarketFilters';

interface MarketFullscreenViewProps {
  open: boolean;
  onClose: () => void;
  records: LiveBoardRecord[];
  allRecords: LiveBoardRecord[];
  meta: Omit<LiveBoardResponse, 'records'> | null;
  status: BoardConnectionStatus;
  statusMessage: string;
  isRefreshing: boolean;
  onRefresh: () => void;
  favorites: string[];
  onToggleFavorite: (k: string) => void;
  onSelectRow: (r: LiveBoardRecord) => void;
  filterProps: {
    searchCommodity: string;
    onSearchCommodity: (v: string) => void;
    searchMarket: string;
    onSearchMarket: (v: string) => void;
    selectedDistrict: string;
    onSelectDistrict: (v: string) => void;
    selectedCommodity: string;
    onSelectCommodity: (v: string) => void;
    selectedMarket: string;
    onSelectMarket: (v: string) => void;
    category: CommodityCategoryFilter;
    onSelectCategory: (c: CommodityCategoryFilter) => void;
    sortBy: MarketSortBy;
    onSortBy: (s: MarketSortBy) => void;
    favoritesOnly: boolean;
    onToggleFavoritesOnly: () => void;
    districts: string[];
    commodities: string[];
    markets: string[];
    onClearFilters: () => void;
  };
}

export const MarketFullscreenView: React.FC<MarketFullscreenViewProps> = ({
  open,
  onClose,
  records,
  allRecords,
  meta,
  status,
  statusMessage,
  isRefreshing,
  onRefresh,
  favorites,
  onToggleFavorite,
  onSelectRow,
  filterProps,
}) => {
  const stats = useMemo(() => {
    if (allRecords.length === 0) return null;
    const byHigh = [...allRecords].sort((a, b) => b.modal_price - a.modal_price)[0];
    const byLow = [...allRecords].sort((a, b) => a.modal_price - b.modal_price)[0];
    const withChange = allRecords.filter((r) => r.price_change !== null);
    const topGainer = [...withChange].sort((a, b) => (b.price_change ?? 0) - (a.price_change ?? 0))[0];
    return { byHigh, byLow, topGainer };
  }, [allRecords]);

  if (!open) return null;

  const exportCsv = () => {
    const headers = ['commodity', 'market', 'district', 'variety', 'min_price', 'max_price', 'modal_price', 'price_change', 'report_date', 'source'];
    const lines = [
      headers.join(','),
      ...records.map((r) =>
        [
          `"${r.commodity}"`,
          `"${r.market}"`,
          `"${r.district}"`,
          `"${r.variety}"`,
          r.min_price ?? '',
          r.max_price ?? '',
          r.modal_price,
          r.price_change ?? '',
          r.report_date,
          `"${r.source}"`,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `karnataka_live_mandi_prices_${meta?.latest_report_date ?? 'export'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Expanded Live Mandi Market Terminal"
      className="fixed inset-0 z-50 flex flex-col bg-[#F5F8F5] p-4 sm:p-6"
    >
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mx-auto flex h-full w-full max-w-[1440px] flex-col gap-4 rounded-[26px] border border-white/70 bg-white/95 p-5 shadow-2xl"
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#192C22]/8 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-bold text-[#192C22]">
                Live Mandi Prices — Expanded Karnataka Terminal
              </h2>
              <MarketStatusBadge status={status} message={statusMessage} />
            </div>
            <p className="mt-0.5 text-xs text-[#65756B]">
              Source: {meta?.source ?? 'AGMARKNET via data.gov.in'} · Latest Report:{' '}
              {meta?.latest_report_date ?? '—'} · Last Refreshed: {formatISTTimestamp(meta?.fetched_at)} · Showing{' '}
              {records.length} of {allRecords.length} records
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={exportCsv}
              disabled={records.length === 0}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#192C22]/15 bg-[#F5F8F5] px-3.5 py-1.5 text-xs font-semibold text-[#192C22] hover:bg-[#FFF8ED] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#174D35] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#103D29]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#192C22]/15 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#192C22] hover:bg-[#FEF1F0]"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              Exit Fullscreen
            </button>
          </div>
        </div>

        {/* Summary Stats */}
        {stats && (
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
            <div className="rounded-2xl bg-[#EEF7F1] px-4 py-2.5">
              <p className="text-[#65756B]">Highest Reported Modal Price</p>
              <p className="mt-0.5 font-bold text-[#174D35]">
                {stats.byHigh.commodity} ({stats.byHigh.market}) — {formatINR(stats.byHigh.modal_price)} / q
              </p>
            </div>
            <div className="rounded-2xl bg-[#FFF8ED] px-4 py-2.5">
              <p className="text-[#65756B]">Lowest Reported Modal Price</p>
              <p className="mt-0.5 font-bold text-[#B87520]">
                {stats.byLow.commodity} ({stats.byLow.market}) — {formatINR(stats.byLow.modal_price)} / q
              </p>
            </div>
            <div className="rounded-2xl bg-[#F5F8F5] px-4 py-2.5">
              <p className="text-[#65756B]">Top Observed Price Increase</p>
              <p className="mt-0.5 font-bold text-[#192C22]">
                {stats.topGainer && stats.topGainer.price_change !== null
                  ? `${stats.topGainer.commodity} (${stats.topGainer.market}): +${formatINR(stats.topGainer.price_change)}`
                  : 'No multi-day price change recorded yet'}
              </p>
            </div>
          </div>
        )}

        <MarketFilters {...filterProps} favoritesCount={favorites.length} />

        {/* Complete Table */}
        <div className="flex-1 overflow-auto rounded-2xl border border-[#192C22]/10 bg-white">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#174D35] text-[#FFF8ED]">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Crop</th>
                <th className="px-3 py-2.5 font-semibold">Commodity</th>
                <th className="px-3 py-2.5 font-semibold">Market</th>
                <th className="px-3 py-2.5 font-semibold">District</th>
                <th className="px-3 py-2.5 font-semibold">Variety</th>
                <th className="px-3 py-2.5 font-semibold">Min Price</th>
                <th className="px-3 py-2.5 font-semibold">Max Price</th>
                <th className="px-3 py-2.5 font-semibold">Modal Price</th>
                <th className="px-3 py-2.5 font-semibold">Price Change</th>
                <th className="px-3 py-2.5 font-semibold">Report Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#192C22]/6">
              {records.map((rec, idx) => {
                const k = makeRecordKey(rec);
                return (
                  <LiveMarketRow
                    key={`${k}-${idx}`}
                    record={rec}
                    isFavorite={favorites.includes(k)}
                    onToggleFavorite={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(k);
                    }}
                    onSelect={() => onSelectRow(rec)}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      </motion.div>
    </div>
  );
};
