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
  PackageCheck,
  Search,
  Sparkles,
  Sprout,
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

interface FarmerSummaryCounts {
  active_sell_requests: number;
  received_offers: number;
  sent_offers?: number;
  selected_offers?: number;
  available_products: number;
  completed_deals: number;
  unread_notifications: number;
  incoming_buy_requests: number;
  unread_messages?: number;
  active_conversations?: number;
  pending_counteroffers?: number;
}

interface FarmerHomePageProps {
  onNavigate: (page: NavPageId) => void;
}

const EMPTY_COUNTS: FarmerSummaryCounts = {
  active_sell_requests: 0,
  received_offers: 0,
  available_products: 0,
  completed_deals: 0,
  unread_notifications: 0,
  incoming_buy_requests: 0,
};

export const FarmerHomePage: React.FC<FarmerHomePageProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { setIsOpen, setIsMinimized } = useAssistantContext();
  const { unreadCount, lastEventAt } = useNotifications();

  const [counts, setCounts] = useState<FarmerSummaryCounts>(EMPTY_COUNTS);
  const [countsError, setCountsError] = useState(false);
  const [mandiRows, setMandiRows] = useState<LiveBoardRecord[]>([]);
  const [mandiLoading, setMandiLoading] = useState(true);
  const [mandiDate, setMandiDate] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiClient
      .get<{ counts: FarmerSummaryCounts }>('/api/marketplace/farmer/summary')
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

  const locationLabel =
    [user?.farmer_profile?.taluk_or_village, user?.farmer_profile?.district]
      .filter(Boolean)
      .join(', ') || 'Location not set';

  const profileIncomplete =
    !user?.farmer_profile?.district ||
    !user?.farmer_profile?.primary_crops?.length;

  const openAiAssistant = () => {
    setIsMinimized(false);
    setIsOpen(true);
  };

  return (
    <div className="space-y-5">
      {/* Top Hero Action Card (Rapido-inspired service-request clarity) */}
      <section className="rounded-3xl bg-gradient-to-br from-[#143325] via-[#174D35] to-[#1F6346] p-5 sm:p-7 text-white shadow-lg">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 border border-emerald-300/30 px-3 py-1 text-[11px] font-semibold">
                <Sprout className="h-3.5 w-3.5 text-emerald-200" />
                {t('farmer.workspaceBadge')}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-3 py-1 text-[11px] font-medium text-emerald-50 transition-colors cursor-pointer"
              >
                <MapPin className="h-3.5 w-3.5 text-[#FFE2AD]" />
                <span>{locationLabel}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                aria-label={`Notifications (${unreadCount} unread)`}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-3 py-1 text-[11px] font-medium text-emerald-50 transition-colors cursor-pointer"
              >
                <Bell className="h-3.5 w-3.5 text-[#FFE2AD]" />
                <span>{unreadCount} {t('farmer.unread')}</span>
              </button>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              {t('farmer.welcome')}, {user?.full_name || 'Farmer'}
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/90 max-w-xl leading-relaxed">
              {t('farmer.heroSub')}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 shrink-0">
            <button
              type="button"
              data-testid="farmer-find-buyers-cta"
              onClick={() => onNavigate('sell-produce')}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#FFE2AD] px-6 py-3.5 text-sm font-extrabold text-[#103D29] shadow-md hover:bg-[#ffd58a] transition-colors cursor-pointer"
            >
              <Search className="h-4 w-4" />
              {t('farmer.findBuyers')}
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={openAiAssistant}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/25 bg-white/10 px-5 py-3.5 text-sm font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer"
            >
              <MessageSquare className="h-4 w-4" />
              {t('farmer.askAssistant')}
            </button>
          </div>
        </div>
      </section>

      {/* Profile Completion Reminder (only shown if farmer_profile is incomplete) */}
      {profileIncomplete && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
            <span>
              <strong>Complete your farmer profile:</strong> Add your village/district and primary crops so nearby buyers can match accurately in Phase 3.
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
          Could not refresh live summary counters from backend; displaying 0 until reconnected.
        </div>
      )}

      {/* 4 Core Farmer Marketplace Counters */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('sell-produce')}
          className="rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-emerald-600 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t('farmer.kpi.activeSellRequests')}</span>
            <ClipboardList className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums" data-testid="kpi-active-sell">
            {counts.active_sell_requests}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">No active sell requests yet</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('offers')}
          className="rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-emerald-600 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t('farmer.kpi.receivedOffers')}</span>
            <BadgeIndianRupee className="h-4 w-4 text-amber-700" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums" data-testid="kpi-received-offers">
            {counts.received_offers}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Offers appear in Phase 4</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('my-listings')}
          className="rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-emerald-600 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t('farmer.kpi.availableProduce')}</span>
            <PackageCheck className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums" data-testid="kpi-available-products">
            {counts.available_products}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Manage local product drafts</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('deals')}
          className="rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-emerald-600 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t('farmer.kpi.completedDeals')}</span>
            <Handshake className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums" data-testid="kpi-completed-deals">
            {counts.completed_deals}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Confirmed history in Phase 6</p>
        </button>
      </section>

      {/* Incoming Purchase Requests & Recent Activity (Honest Empty States) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-emerald-700" />
              {t('farmer.incomingRequestsTitle')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('buy-requests')}
              className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-5 text-center">
            <p className="text-xs font-semibold text-slate-700">
              0 incoming buyer requests
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Real-time nearby buyer matching launches in Phase 3. No fictional buyers are shown.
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
            <p className="text-xs font-semibold text-slate-700">
              No marketplace activity yet
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Your selling requests, buyer offers, and deal confirmations will appear here once live trading starts.
            </p>
          </div>
        </div>
      </section>

      {/* Quick Access to Market Prices & Compact Official Mandi Trends */}
      <section className="rounded-2xl bg-white border border-slate-200 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Store className="h-4 w-4 text-emerald-700" />
              {t('farmer.mandiSnapshotTitle')}
            </h2>
            <p className="text-[11px] text-slate-500">
              Official AGMARKNET Karnataka rates{mandiDate ? ` · Latest report: ${mandiDate}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('overview')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
            >
              <TrendingUp className="h-3.5 w-3.5" /> Market Intelligence
            </button>
            <button
              type="button"
              onClick={() => onNavigate('market-recommendation')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Best Mandi Calculator
            </button>
          </div>
        </div>

        {mandiLoading ? (
          <div className="py-4 text-center text-xs text-slate-500">Loading AGMARKNET mandi rates...</div>
        ) : mandiRows.length === 0 ? (
          <div className="rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
            Live mandi records are currently unavailable. Open Market Intelligence to inspect cached or historical trends.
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
