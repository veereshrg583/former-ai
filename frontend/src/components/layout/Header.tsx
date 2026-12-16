import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Bell,
  LogOut,
  PanelLeft,
  Search,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/context/NotificationContext';
import { AgriPulseLogo } from '@/components/common/BrandAssets';
import { DemoBadge } from '@/components/common/DemoBadge';
import { LanguageSelector } from '@/components/common/LanguageSelector';
import { useLanguage } from '@/i18n/LanguageContext';
import { COMMODITIES, MARKETS } from '@/data/demoData';
import { AlertItem, Commodity, Market, NavPageId } from '@/types/market';

interface HeaderProps {
  activePage: NavPageId;
  commodity: Commodity;
  market: Market;
  datasetId: string;
  importedDatasetLabel?: string | null;
  alerts: AlertItem[];
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onNavigate?: (page: NavPageId) => void;
  onChangeCommodity: (c: Commodity) => void;
  onChangeMarket: (m: Market) => void;
  onChangeDataset: (id: string, label: string) => void;
  onSelectSearchMatch: (c: Commodity, m: Market) => void;
}

interface SearchEntry {
  commodity: Commodity;
  market: Market;

  searchBlob: string;
}

export const Header: React.FC<HeaderProps> = ({
  activePage,
  commodity,
  market,
  datasetId,
  importedDatasetLabel,
  alerts: _alerts,
  sidebarOpen,
  onToggleSidebar,
  onNavigate,
  onChangeCommodity,
  onChangeMarket,
  onChangeDataset,
  onSelectSearchMatch,
}) => {
  const prefersReduced = useReducedMotion();
  const { t } = useLanguage();
  const { user, logout, switchRole } = useAuth();
  const { unreadCount, notifications, connectionStatus, markRead, markAllRead } = useNotifications();
  const [profileOpen, setProfileOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [alertsOpen, setAlertsOpen] = useState(false);

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const alertsContainerRef = useRef<HTMLDivElement>(null);

  const navKeyMap: Partial<Record<NavPageId, string>> = {
    'farmer-home': 'farmer.workspaceBadge',
    'buyer-home': 'buyer.workspaceBadge',
    overview: 'nav.overview',
    'data-management': 'nav.dataManagement',
    'price-forecasting': 'nav.priceForecasting',
    'supply-demand': 'nav.supplyDemand',
    'market-recommendation': 'nav.marketRecommendation',
    'what-if': 'nav.whatIf',
  };
  const customTitles: Partial<Record<NavPageId, string>> = {
    'price-intelligence': 'Price Intelligence',
    'sell-produce': 'Sell Products',
    'my-listings': 'My Listings',
    'buy-requests': 'Nearby Buy Requests',
    'browse-produce': 'Browse Produce',
    'my-requests': 'My Purchase Requests',
    'sell-requests': 'Nearby Sell Requests',
    offers: 'Offers & Bids',
    deals: 'Deals',
    messages: 'Messages',
    notifications: 'Notifications',
    profile: 'Profile & Settings',
  };
  const pageTitle = navKeyMap[activePage]
    ? t(navKeyMap[activePage]!)
    : (customTitles[activePage] ?? t('nav.overview'));

  const allEntries: SearchEntry[] = useMemo(() => {
    const entries: SearchEntry[] = [];
    for (const c of COMMODITIES) {
      for (const m of MARKETS) {

        entries.push({
          commodity: c,
          market: m,

          searchBlob: `${c} ${m}`.toLowerCase(),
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
    <header className="ap-toolbar">
      <div className="ap-tools">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={sidebarOpen ? 'Hide sidebar navigation' : 'Show sidebar navigation'}
            aria-expanded={sidebarOpen}
            title={sidebarOpen ? 'Close sidebar' : 'Open full sidebar'}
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

            </div>
          </div>
        </div>

        <div className="ap-controls">
          {/* Global Search */}
          <div
            ref={searchContainerRef}
            className="ap-search relative"
          >
            <label htmlFor="global-market-search" className="sr-only">
              Search crops and markets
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
              placeholder={t('header.searchPlaceholder')}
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
          <div className="ap-filters">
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
              <option value="bundled">History · 2023–24</option>
              <option value="synthetic">Synthetic data</option>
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

          {/* Language Selector & Status Badges */}
          <DemoBadge
            compact
            datasetId={datasetId}
            importedDatasetLabel={importedDatasetLabel}
            className="hidden xl:inline-flex"
          />
          <LanguageSelector compact />

          {/* Real-Time Notifications */}
          <div ref={alertsContainerRef} className="relative">
            <button
              type="button"
              data-testid="header-notif-bell"
              onClick={() => setAlertsOpen((o) => !o)}
              aria-label={`Notifications (${unreadCount} unread)`}
              aria-expanded={alertsOpen}
              className="glass-warm relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-[#192C22] hover:bg-white focus-visible:outline-2 focus-visible:outline-[#174D35]"
            >
              <Bell className="h-4.5 w-4.5" strokeWidth={1.85} />
              {unreadCount > 0 && (
                <span
                  data-testid="header-notif-badge"
                  className="absolute -right-0.5 -top-0.5 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[#DC5B52] px-1 text-[10px] font-bold text-white tabular-nums"
                >
                  {unreadCount}
                </span>
              )}
            </button>

            <AnimatePresence>
              {alertsOpen && (
                <motion.div
                  role="region"
                  aria-label="Marketplace notifications"
                  initial={prefersReduced ? false : { opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={prefersReduced ? undefined : { opacity: 0, y: 6, scale: 0.98 }}
                  transition={{ duration: 0.18 }}
                  className="glass-light absolute right-0 top-full z-40 mt-2 w-80 max-w-[90vw] rounded-2xl bg-white/95 p-3 shadow-xl"
                >
                  <div className="mb-2 flex items-center justify-between px-1">
                    <span className="text-xs font-bold text-[#192C22]">
                      Notifications ({connectionStatus === 'connected' ? 'Live' : 'Offline'})
                    </span>
                    <div className="flex items-center gap-2">
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void markAllRead()}
                          className="text-[10px] font-bold text-[#174D35] hover:underline cursor-pointer"
                        >
                          Mark all read
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setAlertsOpen(false)}
                        aria-label="Close notifications"
                        className="rounded-full p-1 text-[#65756B] hover:bg-[#F5F8F5] hover:text-[#192C22]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="rounded-xl bg-[#F5F8F5] p-3 text-xs text-[#65756B]">
                      No notifications yet. Live matching alerts will appear here.
                    </p>
                  ) : (
                    <ul className="space-y-1.5 max-h-64 overflow-y-auto">
                      {notifications.slice(0, 6).map((n) => (
                        <li
                          key={n.notification_id}
                          className={`rounded-xl border p-2.5 cursor-pointer transition-colors ${
                            n.status === 'unread'
                              ? 'border-emerald-200 bg-emerald-50/70'
                              : 'border-[#192C22]/8 bg-[#F5F8F5]/70'
                          }`}
                          onClick={() => {
                            if (!n.is_read) void markRead(n.notification_id);
                            setAlertsOpen(false);
                            const dest = (n.action_url.replace(/^#/, '') || 'notifications') as NavPageId;
                            onNavigate?.(dest);
                          }}
                        >
                          <p className="text-xs font-semibold text-[#192C22]">{n.title}</p>
                          <p className="mt-0.5 text-[11px] leading-snug text-[#65756B]">{n.body}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setAlertsOpen(false);
                      onNavigate?.('notifications');
                    }}
                    className="mt-2.5 w-full rounded-xl bg-[#174D35] py-1.5 text-center text-xs font-bold text-white hover:bg-[#103D29] cursor-pointer"
                  >
                    Open Notification Center
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* User Profile & Logout */}
          {user && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((o) => !o)}
                aria-expanded={profileOpen}
                aria-label="User profile menu"
                className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-[#192C22]/12 bg-white px-3 text-xs font-semibold text-[#174D35] shadow-2xs hover:bg-[#FFF8ED]"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#174D35] text-[10px] font-bold text-[#FFE2AD]">
                  {user.full_name
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </span>
                <span className="hidden max-w-[120px] truncate sm:inline">
                  {user.full_name}
                </span>
              </button>

              {profileOpen && (
                <div
                  role="region"
                  aria-label="User profile details"
                  className="absolute right-0 top-11 z-40 w-64 rounded-2xl border border-[#192C22]/12 bg-white p-3.5 shadow-xl"
                >
                  <div className="flex items-center gap-2.5 border-b border-[#192C22]/8 pb-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#174D35] text-xs font-bold text-[#FFE2AD]">
                      <User className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-[#192C22]">
                        {user.full_name}
                      </div>
                      <div className="truncate text-[11px] font-semibold text-[#247A4B]">
                        @{user.username} · <span className="capitalize">{user.active_role}</span>
                      </div>
                    </div>
                  </div>
                  {user.roles.length > 1 && (
                    <div className="mt-2.5 flex items-center gap-1.5">
                      {user.roles.map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => {
                            void switchRole(r).then((updated) => {
                              setProfileOpen(false);
                              onNavigate?.(updated.active_role === 'buyer' ? 'buyer-home' : 'farmer-home');
                            });
                          }}
                          className={`flex-1 rounded-lg py-1 text-[11px] font-semibold capitalize border cursor-pointer ${
                            user.active_role === r
                              ? 'bg-[#174D35] text-white border-[#174D35]'
                              : 'bg-[#F5F8F5] text-[#192C22] border-[#192C22]/10'
                          }`}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onNavigate?.('profile');
                    }}
                    className="mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#192C22]/15 bg-[#F5F8F5] px-3 py-1.5 text-xs font-semibold text-[#192C22] hover:bg-[#EEF7F1]"
                  >
                    <User className="h-3.5 w-3.5" />
                    Profile & Role Settings
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      void logout().then(() => {
                        window.location.hash = 'login';
                      });
                    }}
                    className="mt-2 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#F7C6C2] bg-[#FEF1F0] px-3 py-1.5 text-xs font-semibold text-[#DC5B52] hover:bg-[#F7C6C2]/40"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Logout
                  </button>
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </header>
  );
};
