import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  Maximize2,
  Pause,
  Play,
  RefreshCw,
  Store,
} from 'lucide-react';
import { ScrollSpeed, useAutoScroll } from '@/hooks/useAutoScroll';
import { useLiveMarketPrices } from '@/hooks/useLiveMarketPrices';
import { makeRecordKey, useMarketFilters } from '@/hooks/useMarketFilters';
import { usePriceChange } from '@/hooks/usePriceChange';
import { LiveBoardRecord } from '@/services/marketService';
import { formatISTTimestamp } from '@/utils/formatters';
import { LiveMarketTable } from './LiveMarketTable';
import { MarketDetailPanel } from './MarketDetailPanel';
import { MarketFilters } from './MarketFilters';
import { MarketFullscreenView } from './MarketFullscreenView';
import { MarketPriceCard } from './MarketPriceCard';
import { MarketStatusBadge } from './MarketStatusBadge';

export const LiveMarketBoard: React.FC = () => {
  const {
    records,
    meta,
    status,
    statusMessage,
    isRefreshing,
    refresh,
    loadHistoricalFallback,
    tryLiveFeed,
  } = useLiveMarketPrices();

  const filters = useMarketFilters(records);
  const flashes = usePriceChange(records);
  const autoScroll = useAutoScroll(filters.filtered.length);

  const [selectedRecord, setSelectedRecord] = useState<LiveBoardRecord | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const handleSelectRow = (rec: LiveBoardRecord) => {
    autoScroll.setPausedReason('selected', true);
    setSelectedRecord(rec);
  };

  const handleCloseDetail = () => {
    setSelectedRecord(null);
    autoScroll.setPausedReason('selected', false);
  };

  return (
    <motion.section
      aria-label="Live Mandi Prices"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="glass-warm rounded-[26px] border border-white/75 bg-gradient-to-br from-[#FFF8ED]/95 via-white/90 to-[#EEF7F1]/75 p-4 shadow-[0_8px_32px_rgba(23,77,53,0.06)] sm:p-5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#192C22]/8 pb-3.5">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#174D35] text-[#FFE2AD] shadow-xs">
            <Store className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[#192C22] sm:text-lg">
                Live Mandi Prices
              </h2>
              <MarketStatusBadge status={status} message={statusMessage} />
              <span className="rounded-full border border-[#192C22]/10 bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold text-[#65756B]">
                {meta?.source ?? 'AGMARKNET · data.gov.in'}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#65756B]">
              Latest reported agricultural commodity prices across Karnataka markets.
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-[#65756B]">
              <span>
                Latest Report: <strong className="text-[#192C22]">{meta?.latest_report_date ?? '—'}</strong>
              </span>
              <span>·</span>
              <span>
                Last Refreshed: <strong className="text-[#192C22]">{formatISTTimestamp(meta?.fetched_at)}</strong>
              </span>
              <span>·</span>
              <span>
                Records: <strong className="text-[#192C22]">{filters.filtered.length}</strong> / {records.length}
              </span>
            </div>
          </div>
        </div>

        {/* Terminal Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={autoScroll.togglePlay}
            disabled={!autoScroll.canScroll}
            className="inline-flex items-center gap-1 rounded-full border border-[#192C22]/12 bg-white px-3 py-1.5 text-xs font-semibold text-[#174D35] hover:bg-[#EEF7F1] disabled:opacity-45"
          >
            {autoScroll.isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" /> Pause
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" /> Play
              </>
            )}
          </button>

          <div
            role="group"
            aria-label="Scroll speed"
            className="hidden items-center rounded-full border border-[#192C22]/12 bg-white p-0.5 sm:inline-flex"
          >
            {(['slow', 'normal', 'fast'] as ScrollSpeed[]).map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => autoScroll.setSpeed(sp)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ${
                  autoScroll.speed === sp
                    ? 'bg-[#174D35] text-[#FFE2AD]'
                    : 'text-[#65756B] hover:text-[#192C22]'
                }`}
              >
                {sp}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={refresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#174D35] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#103D29] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {status === 'historical' && (
            <button
              type="button"
              onClick={tryLiveFeed}
              className="inline-flex items-center gap-1 rounded-full border border-[#174D35]/25 bg-[#EEF7F1] px-3 py-1.5 text-xs font-semibold text-[#174D35] hover:bg-[#C6E6D0]/50"
            >
              Try Live Feed
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              autoScroll.setPausedReason('fullscreen', true);
              setIsFullscreen(true);
            }}
            className="inline-flex items-center gap-1 rounded-full border border-[#192C22]/12 bg-white px-3 py-1.5 text-xs font-semibold text-[#192C22] hover:bg-[#FFF8ED]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Expand
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="mt-3.5">
        <MarketFilters
          searchCommodity={filters.searchCommodity}
          onSearchCommodity={filters.setSearchCommodity}
          searchMarket={filters.searchMarket}
          onSearchMarket={filters.setSearchMarket}
          selectedDistrict={filters.selectedDistrict}
          onSelectDistrict={filters.setSelectedDistrict}
          selectedCommodity={filters.selectedCommodity}
          onSelectCommodity={filters.setSelectedCommodity}
          selectedMarket={filters.selectedMarket}
          onSelectMarket={filters.setSelectedMarket}
          category={filters.category}
          onSelectCategory={filters.setCategory}
          sortBy={filters.sortBy}
          onSortBy={filters.setSortBy}
          favoritesOnly={filters.favoritesOnly}
          onToggleFavoritesOnly={() => filters.setFavoritesOnly((f) => !f)}
          favoritesCount={filters.favorites.length}
          districts={filters.districts}
          commodities={filters.commodities}
          markets={filters.markets}
          onClearFilters={filters.clearFilters}
          onDropdownActiveChange={(open) => autoScroll.setPausedReason('dropdown', open)}
        />
      </div>

      {/* Content / Loading / Empty / Unconfigured States */}
      <div className="mt-3.5">
        {status === 'loading' && records.length === 0 ? (
          <div className="space-y-2 rounded-2xl border border-[#192C22]/8 bg-white/80 p-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-10 animate-pulse rounded-xl bg-[#F5F8F5]" />
            ))}
          </div>
        ) : records.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FFE2AD] bg-[#FFF8ED] p-4 text-xs">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#B87520]" />
              <div>
                <p className="font-bold text-[#192C22]">{statusMessage}</p>
                <p className="mt-0.5 text-[#65756B]">
                  {status === 'unconfigured'
                    ? 'Add DATA_GOV_API_KEY in backend/.env and click Refresh to stream Karnataka AGMARKNET prices. Historical forecasting below remains fully operational.'
                    : 'No government mandi records matched or upstream feed is temporarily unavailable.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={loadHistoricalFallback}
                className="rounded-full bg-[#174D35] px-4 py-1.5 font-semibold text-white shadow-xs hover:bg-[#103D29]"
              >
                View Historical Market Prices (2023–2024)
              </button>
              <button
                type="button"
                onClick={refresh}
                className="rounded-full bg-white px-3.5 py-1.5 font-semibold text-[#174D35] shadow-xs hover:bg-[#EEF7F1]"
              >
                Retry Live Feed
              </button>
            </div>
          </div>
        ) : filters.filtered.length === 0 ? (
          <div className="rounded-2xl border border-[#192C22]/8 bg-white/80 p-6 text-center text-xs text-[#65756B]">
            No Karnataka market records match your active filters.{' '}
            <button
              type="button"
              onClick={filters.clearFilters}
              className="font-semibold text-[#174D35] underline"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <>
            {/* Desktop / Tablet Auto-Scrolling Table */}
            <div className="hidden md:block">
              <LiveMarketTable
                records={filters.filtered}
                favorites={filters.favorites}
                flashes={flashes}
                containerRef={autoScroll.containerRef}
                canScroll={autoScroll.canScroll}
                onToggleFavorite={filters.toggleFavorite}
                onSelectRow={handleSelectRow}
                onPausedReason={autoScroll.setPausedReason}
                onManualScroll={autoScroll.notifyManualScroll}
              />
            </div>

            {/* Mobile Vertically Scrolling Commodity Cards */}
            <div className="max-h-[380px] space-y-2.5 overflow-y-auto pr-1 md:hidden">
              {filters.filtered.map((rec, idx) => {
                const k = makeRecordKey(rec);
                return (
                  <MarketPriceCard
                    key={`${k}-${idx}`}
                    record={rec}
                    isFavorite={filters.favorites.includes(k)}
                    onToggleFavorite={(e) => {
                      e.stopPropagation();
                      filters.toggleFavorite(k);
                    }}
                    onSelect={() => handleSelectRow(rec)}
                  />
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Row Detail Panel */}
      <MarketDetailPanel record={selectedRecord} onClose={handleCloseDetail} />

      {/* Fullscreen Terminal */}
      <MarketFullscreenView
        open={isFullscreen}
        onClose={() => {
          setIsFullscreen(false);
          autoScroll.setPausedReason('fullscreen', false);
        }}
        records={filters.filtered}
        allRecords={records}
        meta={meta}
        status={status}
        statusMessage={statusMessage}
        isRefreshing={isRefreshing}
        onRefresh={refresh}
        favorites={filters.favorites}
        onToggleFavorite={filters.toggleFavorite}
        onSelectRow={handleSelectRow}
        filterProps={{
          searchCommodity: filters.searchCommodity,
          onSearchCommodity: filters.setSearchCommodity,
          searchMarket: filters.searchMarket,
          onSearchMarket: filters.setSearchMarket,
          selectedDistrict: filters.selectedDistrict,
          onSelectDistrict: filters.setSelectedDistrict,
          selectedCommodity: filters.selectedCommodity,
          onSelectCommodity: filters.setSelectedCommodity,
          selectedMarket: filters.selectedMarket,
          onSelectMarket: filters.setSelectedMarket,
          category: filters.category,
          onSelectCategory: filters.setCategory,
          sortBy: filters.sortBy,
          onSortBy: filters.setSortBy,
          favoritesOnly: filters.favoritesOnly,
          onToggleFavoritesOnly: () => filters.setFavoritesOnly((f) => !f),
          districts: filters.districts,
          commodities: filters.commodities,
          markets: filters.markets,
          onClearFilters: filters.clearFilters,
        }}
      />
    </motion.section>
  );
};
