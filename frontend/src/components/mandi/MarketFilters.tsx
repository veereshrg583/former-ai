import React from 'react';
import { Search, Star, X } from 'lucide-react';
import {
  CATEGORY_CHIPS,
  CommodityCategoryFilter,
  MarketSortBy,
} from '@/hooks/useMarketFilters';

interface MarketFiltersProps {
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
  favoritesCount: number;
  districts: string[];
  commodities: string[];
  markets: string[];
  onClearFilters: () => void;
  onDropdownActiveChange?: (open: boolean) => void;
}

export const MarketFilters: React.FC<MarketFiltersProps> = ({
  searchCommodity,
  onSearchCommodity,
  searchMarket,
  onSearchMarket,
  selectedDistrict,
  onSelectDistrict,
  selectedCommodity,
  onSelectCommodity,
  selectedMarket,
  onSelectMarket,
  category,
  onSelectCategory,
  sortBy,
  onSortBy,
  favoritesOnly,
  onToggleFavoritesOnly,
  favoritesCount,
  districts,
  commodities,
  markets,
  onClearFilters,
  onDropdownActiveChange,
}) => {
  const hasFilters =
    Boolean(searchCommodity) ||
    Boolean(searchMarket) ||
    Boolean(selectedDistrict) ||
    Boolean(selectedCommodity) ||
    Boolean(selectedMarket) ||
    category !== 'All Commodities' ||
    sortBy !== 'default' ||
    favoritesOnly;

  return (
    <div className="space-y-2.5">
      {/* Quick Category Chips + Favorites */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORY_CHIPS.map((chip) => {
            const active = category === chip;
            return (
              <button
                key={chip}
                type="button"
                onClick={() => onSelectCategory(chip)}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'bg-[#174D35] text-[#FFE2AD]'
                    : 'border border-[#192C22]/10 bg-white/80 text-[#192C22]/80 hover:bg-[#FFF8ED]'
                }`}
              >
                {chip}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onToggleFavoritesOnly}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
              favoritesOnly
                ? 'bg-[#F4A340] text-[#192C22]'
                : 'border border-[#192C22]/10 bg-white/80 text-[#192C22]/80 hover:bg-[#FFF8ED]'
            }`}
          >
            <Star className={`h-3 w-3 ${favoritesOnly ? 'fill-current' : ''}`} />
            Favorites ({favoritesCount})
          </button>
        </div>

        {hasFilters && (
          <button
            type="button"
            onClick={onClearFilters}
            className="inline-flex items-center gap-1 rounded-full border border-[#DC5B52]/25 bg-[#FEF1F0] px-3 py-1 text-[11px] font-semibold text-[#DC5B52] hover:bg-[#F7C6C2]/30"
          >
            <X className="h-3 w-3" />
            Clear filters
          </button>
        )}
      </div>

      {/* Search & Dropdown Controls */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#65756B]" />
          <input
            type="search"
            value={searchCommodity}
            onChange={(e) => onSearchCommodity(e.target.value)}
            placeholder="Search commodity..."
            aria-label="Search commodity"
            className="h-9 w-full rounded-full border border-[#192C22]/12 bg-white/90 pl-8 pr-3 text-xs text-[#192C22] placeholder:text-[#65756B] focus:border-[#174D35] focus:outline-none"
          />
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#65756B]" />
          <input
            type="search"
            value={searchMarket}
            onChange={(e) => onSearchMarket(e.target.value)}
            placeholder="Search market..."
            aria-label="Search market"
            className="h-9 w-full rounded-full border border-[#192C22]/12 bg-white/90 pl-8 pr-3 text-xs text-[#192C22] placeholder:text-[#65756B] focus:border-[#174D35] focus:outline-none"
          />
        </div>

        <select
          value={selectedDistrict}
          onChange={(e) => onSelectDistrict(e.target.value)}
          onFocus={() => onDropdownActiveChange?.(true)}
          onBlur={() => onDropdownActiveChange?.(false)}
          aria-label="Select district"
          className="h-9 rounded-full border border-[#192C22]/12 bg-white/90 px-3 text-xs font-medium text-[#192C22] focus:border-[#174D35] focus:outline-none"
        >
          <option value="">All Districts</option>
          {districts.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>

        <select
          value={selectedCommodity}
          onChange={(e) => onSelectCommodity(e.target.value)}
          onFocus={() => onDropdownActiveChange?.(true)}
          onBlur={() => onDropdownActiveChange?.(false)}
          aria-label="Select commodity filter"
          className="h-9 rounded-full border border-[#192C22]/12 bg-white/90 px-3 text-xs font-medium text-[#192C22] focus:border-[#174D35] focus:outline-none"
        >
          <option value="">All Commodities</option>
          {commodities.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={selectedMarket}
          onChange={(e) => onSelectMarket(e.target.value)}
          onFocus={() => onDropdownActiveChange?.(true)}
          onBlur={() => onDropdownActiveChange?.(false)}
          aria-label="Select market filter"
          className="h-9 rounded-full border border-[#192C22]/12 bg-white/90 px-3 text-xs font-medium text-[#192C22] focus:border-[#174D35] focus:outline-none"
        >
          <option value="">All Markets</option>
          {markets.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => onSortBy(e.target.value as MarketSortBy)}
          onFocus={() => onDropdownActiveChange?.(true)}
          onBlur={() => onDropdownActiveChange?.(false)}
          aria-label="Sort market prices"
          className="h-9 rounded-full border border-[#192C22]/12 bg-white/90 px-3 text-xs font-semibold text-[#174D35] focus:border-[#174D35] focus:outline-none"
        >
          <option value="default">Sort: Priority Markets</option>
          <option value="highest_price">Sort: Highest Modal Price</option>
          <option value="lowest_price">Sort: Lowest Modal Price</option>
          <option value="latest_report">Sort: Latest Report Date</option>
          <option value="largest_increase">Sort: Largest Price Increase</option>
          <option value="largest_decrease">Sort: Largest Price Decrease</option>
        </select>
      </div>
    </div>
  );
};
