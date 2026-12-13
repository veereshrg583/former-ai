import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  Bell,
  Info,
  PanelLeft,
  Search,
  TrendingUp,
  X,
} from 'lucide-react';
import { AgriPulseLogo } from '@/components/common/BrandAssets';
import { DemoBadge } from '@/components/common/DemoBadge';
import { COMMODITIES, MARKETS, NAV_ITEMS } from '@/data/demoData';
import { AlertItem, Commodity, Market, NavPageId } from '@/types/market';
import { formatINR } from '@/utils/formatters';
import { getModalPrice } from '@/utils/marketCalculations';

interface HeaderProps {
  activePage: NavPageId;
  commodity: Commodity;
  market: Market;
  datasetId: string;
  importedDatasetLabel?: string | null;
  alerts: AlertItem[];
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onChangeCommodity: (c: Commodity) => void;
  onChangeMarket: (m: Market) => void;
  onChangeDataset: (id: string, label: string) => void;
  onSelectSearchMatch: (c: Commodity, m: Market) => void;
}

interface SearchEntry {
  commodity: Commodity;
  market: Market;
  price: number;
  searchBlob: string;
}

export const Header: React.FC<HeaderProps> = ({
  activePage,
  commodity,
  market,
  datasetId,
  importedDatasetLabel,
  alerts,
  sidebarOpen,
  onToggleSidebar,
  onChangeCommodity,
  onChangeMarket,
  onChangeDataset,
  onSelectSearchMatch,
}) => {
  const prefersReduced = useReducedMotion();
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const alertsContainerRef = useRef<HTMLDivElement>(null);

  const pageTitle =
    NAV_ITEMS.find((item) => item.id === activePage)?.label ?? 'Overview';

  const allEntries: SearchEntry[] = useMemo(() => {
    const entries: SearchEntry[] = [];
    for (const c of COMMODITIES) {
      for (const m of MARKETS) {
        const price = getModalPrice(c, m);
        entries.push({
          commodity: c,
          market: m,
          price,
          searchBlob: `${c} ${m} ${price} ₹${price} ${price.toLocaleString('en-IN')}`.toLowerCase(),
        });
      }
    }
    return entries;
  }, []);

  const filteredEntries = useMemo(() => {
    const tokens = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.length === 0) return allEntries;
    return allEntries.filter((entry) =>
      tokens.every((token) => entry.searchBlob.includes(token))
    );
  }, [allEntries, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    setDismissedIds([]);
  }, [commodity, market]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setSearchOpen(false);
      }
      if (
        alertsContainerRef.current &&
        !alertsContainerRef.current.contains(e.target as Node)
      ) {
        setAlertsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const visibleAlerts = alerts.filter((a) => !dismissedIds.includes(a.id));

  const handleSelectEntry = (entry: SearchEntry) => {
    onSelectSearchMatch(entry.commodity, entry.market);
    setQuery('');
    setSearchOpen(false);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setSearchOpen(false);
      return;
    }
    if (!searchOpen && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setSearchOpen(true);
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) =>
        filteredEntries.length === 0 ? 0 : (prev + 1) % filteredEntries.length
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        filteredEntries.length === 0
          ? 0
          : (prev - 1 + filteredEntries.length) % filteredEntries.length
      );
    } else if (e.key === 'Enter') {
      if (filteredEntries.length > 0) {
        e.preventDefault();
        const chosen = filteredEntries[activeIndex] ?? filteredEntries[0];
        handleSelectEntry(chosen);
      }
    }
  };

  return (
    <header className="glass-light sticky top-0 z-20 border-b border-[#192C22]/8">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={sidebarOpen ? 'Hide sidebar navigation' : 'Show sidebar navigation'}
            aria-expanded={sidebarOpen}
            title={sidebarOpen ? 'Switch to floating dock' : 'Open full sidebar'}
            className="glass-warm flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#174D35] hover:bg-white focus-visible:outline-2 focus-visible:outline-[#174D35]"
          >
            <PanelLeft className="h-4.5 w-4.5" />
          </button>

          {!sidebarOpen && (
            <div className="hidden sm:block">
              <a href="#home" aria-label="Back to AgriPulse home"><AgriPulseLogo /></a>
            </div>
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-base font-bold text-[#192C22] sm:text-lg">
                {pageTitle}
              </h1>
              <DemoBadge
                datasetId={datasetId}
                importedDatasetLabel={importedDatasetLabel}
                className="hidden md:inline-flex"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:gap-2.5">
          {/* Global Search */}
          <div
            ref={searchContainerRef}
            className="relative w-full min-w-[180px] sm:w-56 md:w-64"
          >
            <label htmlFor="global-market-search" className="sr-only">
              Search crop, market or modal price
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-[#65756B]"
              aria-hidden="true"
            />
            <input
              id="global-market-search"
              type="search"
              value={query}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setSearchOpen(true);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search crop, market, ₹..."
              aria-expanded={searchOpen}
              aria-autocomplete="list"
              aria-controls="global-search-results"
              className="glass-light h-10 w-full rounded-full pl-9 pr-3 text-xs text-[#192C22] placeholder:text-[#65756B] focus:border-[#174D35] focus:bg-white focus:outline-none"
            />

            <AnimatePresence>
              {searchOpen && (
                <motion.div
                  id="global-search-results"
                  role="listbox"
                  initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? undefined : { opacity: 0, y: 4 }}
                  transition={{ duration: 0.16 }}
                  className="glass-light absolute right-0 left-0 top-full z-40 mt-1.5 overflow-hidden rounded-2xl bg-white/95 shadow-xl"
                >
                  {filteredEntries.length === 0 ? (
                    <div className="px-4 py-3 text-xs text-[#65756B]">
                      No crop-market match for &ldquo;{query}&rdquo;. Try
                      Tomato, Onion, Davangere, Chikkamagalore, Mysore, or Bengaluru.
                    </div>
                  ) : (
                    <ul className="divide-y divide-[#192C22]/6 py-1">
                      {filteredEntries.map((entry, idx) => {
                        const isHighlighted = idx === activeIndex;
                        return (
                          <li key={`${entry.commodity}-${entry.market}`}>
                            <button
                              type="button"
                              role="option"
                              aria-selected={isHighlighted}
                              onClick={() => handleSelectEntry(entry)}
                              className={`flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs ${
                                isHighlighted
                                  ? 'bg-[#FFF8ED] text-[#192C22]'
                                  : 'hover:bg-[#F5F8F5]'
                              }`}
                            >
                              <span className="font-medium text-[#192C22]">
                                {entry.commodity}{' '}
                                <span className="text-[#65756B]">in</span>{' '}
                                {entry.market}
                              </span>
                              <span className="font-semibold text-[#174D35] tabular-nums">
                                {formatINR(entry.price)}/q
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Dataset, Commodity & Market Selectors */}
          <div className="flex items-center gap-1.5">
            <label htmlFor="header-dataset" className="sr-only">
              Select dataset
            </label>
            <select
              id="header-dataset"
              value={datasetId}
              onChange={(e) => {
                const v = e.target.value;
                if (v === 'bundled') {
                  onChangeDataset('bundled', 'Karnataka 2023–2024 Historical Dataset');
                } else if (v === 'synthetic') {
                  onChangeDataset('synthetic', 'Reproducible Synthetic Dataset (Seed 42)');
                } else {
                  onChangeDataset(v, importedDatasetLabel ?? `Imported Dataset (${v})`);
                }
              }}
              className="glass-light h-10 cursor-pointer rounded-full px-3 text-xs font-semibold text-[#174D35] focus:border-[#174D35] focus:outline-none"
            >
              <option value="bundled">Historical (2023–2024)</option>
              <option value="synthetic">Synthetic (Seed 42)</option>
              {datasetId !== 'bundled' && datasetId !== 'synthetic' && (
                <option value={datasetId}>{importedDatasetLabel ?? datasetId}</option>
              )}
            </select>

            <label htmlFor="header-commodity" className="sr-only">
              Select commodity
            </label>
            <select
              id="header-commodity"
              value={commodity}
              onChange={(e) => onChangeCommodity(e.target.value as Commodity)}
              className="glass-warm h-10 cursor-pointer rounded-full px-3.5 text-xs font-semibold text-[#192C22] focus:border-[#174D35] focus:outline-none"
            >
              {COMMODITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <label htmlFor="header-market" className="sr-only">
              Select market
            </label>
            <select
              id="header-market"
              value={market}
              onChange={(e) => onChangeMarket(e.target.value as Market)}
              className="glass-light h-10 cursor-pointer rounded-full px-3.5 text-xs font-semibold text-[#192C22] focus:border-[#174D35] focus:outline-none"
            >
              {MARKETS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {/* Notifications */}
          <div ref={alertsContainerRef} className="relative">
            <button
              type="button"
              onClick={() => setAlertsOpen((o) => !o)}
              aria-label={`Notifications (${visibleAlerts.length} active)`}
              aria-expanded={alertsOpen}
              className="glass-warm relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-[#192C22] hover:bg-white focus-visible:outline-2 focus-visible:outline-[#174D35]"
            >
              <Bell className="h-4.5 w-4.5" strokeWidth={1.85} />
              {visibleAlerts.length > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[#DC5B52] px-1 text-[10px] font-bold text-white tabular-nums">
                  {visibleAlerts.length}
                </span>
              )}
            </button>

            <AnimatePresence>
              {alertsOpen && (
                <motion.div
                  role="region"
                  aria-label="Market notifications"
                  initial={prefersReduced ? false : { opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={prefersReduced ? undefined : { opacity: 0, y: 6, scale: 0.98 }}
                  transition={{ duration: 0.18 }}
                  className="glass-light absolute right-0 top-full z-40 mt-2 w-80 max-w-[90vw] rounded-2xl bg-white/95 p-3 shadow-xl"
                >
                  <div className="mb-2 flex items-center justify-between px-1">
                    <span className="text-xs font-bold text-[#192C22]">
                      Contextual Market Alerts
                    </span>
                    <button
                      type="button"
                      onClick={() => setAlertsOpen(false)}
                      aria-label="Close notifications"
                      className="rounded-full p-1 text-[#65756B] hover:bg-[#F5F8F5] hover:text-[#192C22]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {visibleAlerts.length === 0 ? (
                    <p className="rounded-xl bg-[#F5F8F5] p-3 text-xs text-[#65756B]">
                      All alerts dismissed for {commodity} in {market}.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {visibleAlerts.map((alert) => (
                        <li
                          key={alert.id}
                          className="flex items-start justify-between gap-2 rounded-xl border border-[#192C22]/8 bg-[#F5F8F5]/80 p-2.5"
                        >
                          <div className="flex items-start gap-2">
                            {alert.severity === 'danger' ? (
                              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC5B52]" />
                            ) : alert.severity === 'warning' ? (
                              <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-[#B87520]" />
                            ) : (
                              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#174D35]" />
                            )}
                            <div>
                              <p className="text-xs font-semibold text-[#192C22]">
                                {alert.title}
                              </p>
                              <p className="mt-0.5 text-[11px] leading-relaxed text-[#65756B]">
                                {alert.detail}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setDismissedIds((prev) => [...prev, alert.id])
                            }
                            aria-label={`Dismiss ${alert.title}`}
                            className="rounded-full p-1 text-[#65756B] hover:bg-white hover:text-[#192C22]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Initials Avatar */}
          <div
            className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#174D35] to-[#103D29] text-xs font-bold text-[#FFE2AD] shadow-xs sm:flex"
            title="AgriPulse AI Workspace"
            aria-label="User profile initials AP"
          >
            AP
          </div>
        </div>
      </div>

      {/* Mobile Data Source Banner */}
      <div className="flex justify-center border-t border-[#192C22]/6 bg-[#FFF8ED]/75 px-3 py-1 md:hidden">
        <DemoBadge
          compact
          datasetId={datasetId}
          importedDatasetLabel={importedDatasetLabel}
        />
      </div>
    </header>
  );
};
