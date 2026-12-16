import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BadgeIndianRupee,
  Bell,
  Briefcase,
  ClipboardList,
  Handshake,
  MapPin,
  MessageSquare,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useAssistantContext } from '@/context/AssistantContext';
import { useNotifications } from '@/context/NotificationContext';
import { useLanguage } from '@/i18n/LanguageContext';
import { apiClient } from '@/services/apiClient';
import { fetchLiveMarketBoard, LiveBoardRecord } from '@/services/marketService';
import { NavPageId } from '@/types/market';
import { COMMODITY_CATEGORIES, CommodityCategory } from '@/utils/buyerMarketplace';

interface BuyerSummaryCounts {
  active_purchase_requests: number;
  received_offers: number;
  sent_offers?: number;
  selected_offers?: number;
  active_purchases: number;
  completed_deals: number;
  unread_notifications: number;
  incoming_sell_requests: number;
  unread_messages?: number;
  active_conversations?: number;
  pending_counteroffers?: number;
}

const EMPTY_COUNTS: BuyerSummaryCounts = {
  active_purchase_requests: 0,
  received_offers: 0,
  active_purchases: 0,
  completed_deals: 0,
  unread_notifications: 0,
  incoming_sell_requests: 0,
};

interface BuyerHomePageProps {
  onNavigate: (page: NavPageId) => void;
  onQuickSearch?: (query: string, category?: CommodityCategory | 'All') => void;
}

export const BuyerHomePage: React.FC<BuyerHomePageProps> = ({
  onNavigate,
  onQuickSearch,
}) => {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { setIsOpen, setIsMinimized } = useAssistantContext();
  const { unreadCount, lastEventAt } = useNotifications();

  const [counts, setCounts] = useState<BuyerSummaryCounts>(EMPTY_COUNTS);
  const [countsError, setCountsError] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [mandiRows, setMandiRows] = useState<LiveBoardRecord[]>([]);
  const [mandiLoading, setMandiLoading] = useState(true);
  const [mandiDate, setMandiDate] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiClient
      .get<{ counts: BuyerSummaryCounts }>('/api/marketplace/buyer/summary')
      .then((res) => {
        if (!active) return;
        setCounts(res.data.counts ?? EMPTY_COUNTS);
        setCountsError(false);
      })
      .catch(() => {
        if (!active) return;
        setCounts(EMPTY_COUNTS);
        setCountsError(true);
      });

    const controller = new AbortController();
    fetchLiveMarketBoard({ state: 'Karnataka', limit: 8 }, controller.signal).then((res) => {
      if (!active || controller.signal.aborted) return;
      if (res.ok && res.data.records.length > 0) {
        setMandiRows(res.data.records.slice(0, 4));
        setMandiDate(res.data.latest_report_date);
      } else {
        setMandiRows([]);
        setMandiDate(null);
      }
      setMandiLoading(false);
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [lastEventAt]);

  const locationLabel = user?.buyer_profile?.district || 'Location not set';
  const profileIncomplete =
    !user?.buyer_profile?.district ||
    !user?.buyer_profile?.preferred_commodities?.length;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onQuickSearch?.(searchText, 'All');
    onNavigate('browse-produce');
  };

  const openAiAssistant = () => {
    setIsMinimized(false);
    setIsOpen(true);
  };

  return (
    <div className="space-y-5">
      {/* Top Hero Action Card */}
      <section className="rounded-3xl bg-gradient-to-br from-[#143325] via-[#1B4D38] to-[#24664A] p-5 sm:p-7 text-white shadow-lg">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2.5 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 border border-amber-300/35 px-3 py-1 text-[11px] font-semibold text-amber-100">
                <ShoppingBag className="h-3.5 w-3.5" />
                {t('buyer.workspaceBadge')}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-3 py-1 text-[11px] font-medium text-emerald-50 cursor-pointer"
              >
                <MapPin className="h-3.5 w-3.5 text-[#FFE2AD]" />
                <span>{locationLabel}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                aria-label={`Notifications (${unreadCount} unread)`}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-3 py-1 text-[11px] font-medium text-emerald-50 cursor-pointer"
              >
                <Bell className="h-3.5 w-3.5 text-[#FFE2AD]" />
                <span>{unreadCount} {t('farmer.unread')}</span>
              </button>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              {t('buyer.welcome')}, {user?.full_name || 'Buyer'}
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/90 max-w-xl leading-relaxed">
              {t('buyer.heroSub')}
            </p>

            {/* Prominent Product Search Bar */}
            <form onSubmit={handleSearchSubmit} className="pt-1 flex flex-col sm:flex-row gap-2 max-w-xl">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-500 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search Tomato, Onion, Mango, Byadgi Chilli..."
                  className="w-full h-11 rounded-2xl bg-white pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="h-11 px-5 rounded-2xl bg-emerald-950/60 hover:bg-emerald-950 border border-white/20 text-xs font-bold text-white cursor-pointer"
              >
                Search Catalog
              </button>
            </form>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col gap-3 shrink-0">
            <button
              type="button"
              data-testid="buyer-find-farmers-cta"
              onClick={() => onNavigate('my-requests')}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#FFE2AD] px-6 py-3.5 text-sm font-extrabold text-[#103D29] shadow-md hover:bg-[#ffd58a] transition-colors cursor-pointer"
            >
              <Search className="h-4 w-4" />
              {t('buyer.findFarmers')}
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={openAiAssistant}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/25 bg-white/10 px-5 py-3 text-sm font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer"
            >
              <MessageSquare className="h-4 w-4" />
              {t('buyer.askAssistant')}
            </button>
          </div>
        </div>
      </section>

      {profileIncomplete && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
            <span>
              <strong>Complete your buyer profile:</strong> Add your purchasing district and preferred commodities for accurate farmer matching in Phase 4+.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="self-start sm:self-auto rounded-xl bg-amber-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-900 cursor-pointer"
          >
            Update Profile
          </button>
        </div>
      )}

      {countsError && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
          Could not refresh live buyer summary counters from backend; displaying 0 until reconnected.
        </div>
      )}

      {/* 4 Core Buyer Counters */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('my-requests')}
          className="rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-emerald-600 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t('buyer.kpi.activeRequests')}</span>
            <ClipboardList className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums" data-testid="buyer-kpi-requests">
            {counts.active_purchase_requests}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Create a purchase request</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('offers')}
          className="rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-emerald-600 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t('buyer.kpi.receivedOffers')}</span>
            <BadgeIndianRupee className="h-4 w-4 text-amber-700" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums" data-testid="buyer-kpi-offers">
            {counts.received_offers}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Compare total purchase cost</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('deals')}
          className="rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-emerald-600 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t('buyer.kpi.activePurchases')}</span>
            <ShoppingBag className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums" data-testid="buyer-kpi-active">
            {counts.active_purchases}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">In-progress deliveries</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('deals')}
          className="rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-emerald-600 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t('buyer.kpi.completedDeals')}</span>
            <Handshake className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums" data-testid="buyer-kpi-completed">
            {counts.completed_deals}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Confirmed history in Phase 9</p>
        </button>
      </section>

      {/* Browse by Product Category */}
      <section className="rounded-2xl bg-white border border-slate-200 p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-slate-900">{t('buyer.browseCategories')}</h2>
          <button
            type="button"
            onClick={() => onNavigate('browse-produce')}
            className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
          >
            Browse All
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {COMMODITY_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                onQuickSearch?.('', cat);
                onNavigate('browse-produce');
              }}
              className="rounded-xl border border-slate-200 bg-[#FAFDFB] hover:border-emerald-600 hover:bg-emerald-50/50 p-3 text-center text-xs font-bold text-slate-800 transition-colors cursor-pointer"
            >
              {cat}
            </button>
          ))}
        </div>
      </section>

      {/* Incoming Farmer Selling Requests & Recent Activity (Honest Empty States) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-emerald-700" />
              {t('buyer.incomingSellingTitle')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('sell-requests')}
              className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-5 text-center">
            <p className="text-xs font-semibold text-slate-700">
              0 incoming farmer selling requests
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Nearby farmer harvest broadcasts will appear here once Phase 4–5 matching launches. No fictional farmers are shown.
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-600" />
              {t('farmer.recentActivityTitle')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
            >
              Notifications
            </button>
          </div>
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-5 text-center">
            <p className="text-xs font-semibold text-slate-700">No purchase activity yet</p>
            <p className="text-[11px] text-slate-500 mt-1">
              Your purchase requests, farmer quotes, and confirmed deliveries will appear here.
            </p>
          </div>
        </div>
      </section>

      {/* Compact Official Mandi Price Preview & Quick Access to Price Intelligence */}
      <section className="rounded-2xl bg-white border border-slate-200 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Store className="h-4 w-4 text-emerald-700" />
              {t('buyer.mandiPreviewTitle')}
            </h2>
            <p className="text-[11px] text-slate-500">
              Official wholesale AGMARKNET rates (not retail consumer prices){mandiDate ? ` · Report: ${mandiDate}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('price-intelligence')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer self-start sm:self-auto"
          >
            <TrendingUp className="h-3.5 w-3.5" /> Buyer Price Intelligence & Budget Calculator
          </button>
        </div>

        {mandiLoading ? (
          <div className="py-4 text-center text-xs text-slate-500">Loading AGMARKNET mandi rates...</div>
        ) : mandiRows.length === 0 ? (
          <div className="rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
            Live mandi records are currently unavailable. Open Price Intelligence for historical wholesale benchmarks and the Budget Calculator.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {mandiRows.map((row, idx) => (
              <div
                key={`${row.commodity}-${row.market}-${idx}`}
                className="rounded-xl border border-slate-200 bg-[#FAFDFB] p-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">{row.commodity}</span>
                  <span className="text-[10px] font-medium text-slate-500">{row.report_date}</span>
                </div>
                <div className="text-[11px] text-slate-600 truncate mt-0.5">{row.market}</div>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-base font-extrabold text-emerald-800">
                    ₹{Number(row.modal_price).toLocaleString('en-IN')}/q
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500">
                    ₹{(Number(row.modal_price) / 100).toFixed(2)}/kg
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
