import { useEffect, useMemo, useState } from 'react';
import { LiveBoardRecord } from '@/services/marketService';

export type MarketSortBy =
  | 'default'
  | 'highest_price'
  | 'lowest_price'
  | 'latest_report'
  | 'largest_increase'
  | 'largest_decrease';

export type CommodityCategoryFilter =
  | 'All Commodities'
  | 'Vegetables'
  | 'Fruits'
  | 'Grains'
  | 'Pulses'
  | 'Spices';

export const CATEGORY_CHIPS: readonly CommodityCategoryFilter[] = [
  'All Commodities',
  'Vegetables',
  'Fruits',
  'Grains',
  'Pulses',
  'Spices',
];

const FAVORITES_KEY = 'agripulse_live_mandi_favorites_v1';

export function makeRecordKey(r: LiveBoardRecord): string {
  return `${r.commodity}|${r.market}|${r.variety}|${r.grade}`;
}

export function useMarketFilters(records: LiveBoardRecord[]) {
  const [searchCommodity, setSearchCommodity] = useState('');
  const [searchMarket, setSearchMarket] = useState('');
  const [selectedDistrict, setSelectedDistrict] = useState('');
  const [selectedCommodity, setSelectedCommodity] = useState('');
  const [selectedMarket, setSelectedMarket] = useState('');
  const [category, setCategory] = useState<CommodityCategoryFilter>('All Commodities');
  const [sortBy, setSortBy] = useState<MarketSortBy>('default');
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FAVORITES_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
    } catch {
      // Ignore storage errors
    }
  }, [favorites]);

  const toggleFavorite = (key: string) => {
    setFavorites((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const districts = useMemo(
    () => Array.from(new Set(records.map((r) => r.district).filter(Boolean))).sort(),
    [records]
  );
  const commodities = useMemo(
    () => Array.from(new Set(records.map((r) => r.commodity))).sort(),
    [records]
  );
  const markets = useMemo(
    () => Array.from(new Set(records.map((r) => r.market))).sort(),
    [records]
  );

  const filtered = useMemo(() => {
    const cQuery = searchCommodity.trim().toLowerCase();
    const mQuery = searchMarket.trim().toLowerCase();

    const list = records.filter((r) => {
      if (cQuery && !r.commodity.toLowerCase().includes(cQuery)) return false;
      if (mQuery && !r.market.toLowerCase().includes(mQuery)) return false;
      if (selectedDistrict && r.district !== selectedDistrict) return false;
      if (selectedCommodity && r.commodity !== selectedCommodity) return false;
      if (selectedMarket && r.market !== selectedMarket) return false;
      if (category !== 'All Commodities' && r.category !== category) return false;
      if (favoritesOnly && !favorites.includes(makeRecordKey(r))) return false;
      return true;
    });

    if (sortBy === 'highest_price') {
      return [...list].sort((a, b) => b.modal_price - a.modal_price);
    }
    if (sortBy === 'lowest_price') {
      return [...list].sort((a, b) => a.modal_price - b.modal_price);
    }
    if (sortBy === 'latest_report') {
      return [...list].sort((a, b) => b.report_date.localeCompare(a.report_date));
    }
    if (sortBy === 'largest_increase') {
      return [...list].sort(
        (a, b) => (b.price_change ?? -Infinity) - (a.price_change ?? -Infinity)
      );
    }
    if (sortBy === 'largest_decrease') {
      return [...list].sort(
        (a, b) => (a.price_change ?? Infinity) - (b.price_change ?? Infinity)
      );
    }
    return list;
  }, [
    records,
    searchCommodity,
    searchMarket,
    selectedDistrict,
    selectedCommodity,
    selectedMarket,
    category,
    favoritesOnly,
    favorites,
    sortBy,
  ]);

  const clearFilters = () => {
    setSearchCommodity('');
    setSearchMarket('');
    setSelectedDistrict('');
    setSelectedCommodity('');
    setSelectedMarket('');
    setCategory('All Commodities');
    setSortBy('default');
    setFavoritesOnly(false);
  };

  return {
    searchCommodity,
    setSearchCommodity,
    searchMarket,
    setSearchMarket,
    selectedDistrict,
    setSelectedDistrict,
    selectedCommodity,
    setSelectedCommodity,
    selectedMarket,
    setSelectedMarket,
    category,
    setCategory,
    sortBy,
    setSortBy,
    favoritesOnly,
    setFavoritesOnly,
    favorites,
    toggleFavorite,
    districts,
    commodities,
    markets,
    filtered,
    clearFilters,
  };
}
