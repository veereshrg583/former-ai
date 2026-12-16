import React from 'react';
import {
  ArrowRight,
  BadgeIndianRupee,
  Bell,
  Briefcase,
  ChartNoAxesCombined,
  ClipboardList,
  Handshake,
  MessageSquare,
  PackageCheck,
  Search,
  ShoppingBag,
  Sprout,
  Store,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

export type MarketplacePlaceholderSection =
  | 'farmer-home'
  | 'buyer-home'
  | 'sell-produce'
  | 'my-listings'
  | 'buy-requests'
  | 'browse-produce'
  | 'my-requests'
  | 'sell-requests'
  | 'offers'
  | 'deals'
  | 'messages'
  | 'notifications';

interface MarketplaceHomePageProps {
  section: MarketplacePlaceholderSection;
  onNavigate: (hash: string) => void;
}

export const MarketplaceHomePage: React.FC<MarketplaceHomePageProps> = ({
  section,
  onNavigate,
}) => {
  const { user } = useAuth();
  const isBuyer = user?.active_role === 'buyer';

  if (section === 'farmer-home' || section === 'buyer-home') {
    const activeRole = section === 'buyer-home' ? 'buyer' : 'farmer';
    return (
      <div className="space-y-6">
        {/* Role Welcome Banner */}
        <div className="rounded-2xl bg-gradient-to-r from-[#143325] to-[#1E4D38] text-white p-6 shadow-md">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-400/20 border border-emerald-300/30 text-[11px] font-semibold uppercase tracking-wider">
                {activeRole === 'farmer' ? (
                  <>
                    <Sprout className="w-3.5 h-3.5 text-emerald-200" /> Farmer Workspace
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-3.5 h-3.5 text-amber-200" /> Buyer Workspace
                  </>
                )}
              </div>
              <h1 className="text-2xl font-bold">
                Welcome, {user?.full_name || 'Partner'}
              </h1>
              <p className="text-xs text-emerald-100/85 max-w-2xl">
                {activeRole === 'farmer'
                  ? 'Phase 1 foundation is active. Use Live Mandi Prices and Market Intelligence today while direct selling requests and buyer offer matching roll out in Phase 2+.'
                  : 'Phase 1 foundation is active. Track live AGMARKNET mandi rates and regional supply intelligence today while direct purchase requests and farmer offer matching roll out in Phase 2+.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('overview')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-[#143325] text-xs font-bold hover:bg-emerald-50 transition-colors"
              >
                <Store className="w-4 h-4" /> Live Mandi Prices
              </button>
              <button
                type="button"
                onClick={() => onNavigate(activeRole === 'farmer' ? 'sell-produce' : 'my-requests')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 text-[#0D2419] text-xs font-bold hover:bg-emerald-400 transition-colors"
              >
                {activeRole === 'farmer' ? 'Sell Produce (Phase 2)' : 'Create Purchase Request (Phase 2)'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Honest Empty-State Cards (No Fabricated Marketplace Data) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-white border border-slate-200 p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>{activeRole === 'farmer' ? 'Active Sell Listings' : 'Open Purchase Requests'}</span>
              <ClipboardList className="w-4 h-4 text-emerald-700" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-2">0</div>
            <p className="text-xs text-slate-500 mt-1">
              Real listings & requests database schema initialized. Creation UI launches in Phase 2.
            </p>
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>{activeRole === 'farmer' ? 'Incoming Buyer Offers' : 'Competing Farmer Offers'}</span>
              <BadgeIndianRupee className="w-4 h-4 text-amber-700" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-2">0</div>
            <p className="text-xs text-slate-500 mt-1">
              No synthetic or placeholder offers shown. Competing offer workflows launch in Phase 4.
            </p>
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Confirmed Deals</span>
              <Handshake className="w-4 h-4 text-emerald-700" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-2">0</div>
            <p className="text-xs text-slate-500 mt-1">
              Deal confirmation & tracking launches in Phase 6.
            </p>
          </div>
        </div>

        {/* Live Intelligence Shortcuts */}
        <div className="rounded-2xl bg-white border border-slate-200 p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
            <ChartNoAxesCombined className="w-4 h-4 text-emerald-700" />
            Available Live Tools & Market Intelligence
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => onNavigate('overview')}
              className="p-3.5 rounded-xl border border-slate-200 hover:border-emerald-600 text-left transition-colors"
            >
              <div className="text-xs font-bold text-slate-900">Live Mandi Prices</div>
              <div className="text-[11px] text-slate-500 mt-1">
                Official AGMARKNET Karnataka market rates
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('price-forecasting')}
              className="p-3.5 rounded-xl border border-slate-200 hover:border-emerald-600 text-left transition-colors"
            >
              <div className="text-xs font-bold text-slate-900">Price Forecasting</div>
              <div className="text-[11px] text-slate-500 mt-1">
                Multi-day crop price trends & holdout metrics
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('market-recommendation')}
              className="p-3.5 rounded-xl border border-slate-200 hover:border-emerald-600 text-left transition-colors"
            >
              <div className="text-xs font-bold text-slate-900">Market Recommendation</div>
              <div className="text-[11px] text-slate-500 mt-1">
                Net revenue comparison after transport cost
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="p-3.5 rounded-xl border border-slate-200 hover:border-emerald-600 text-left transition-colors"
            >
              <div className="text-xs font-bold text-slate-900">Profile & Role Settings</div>
              <div className="text-[11px] text-slate-500 mt-1">
                Manage {isBuyer ? 'Buyer' : 'Farmer'} details & dual-role access
              </div>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const metaMap: Record<
    Exclude<MarketplacePlaceholderSection, 'farmer-home' | 'buyer-home'>,
    { title: string; phase: string; desc: string; icon: React.ComponentType<{ className?: string }> }
  > = {
    'sell-produce': {
      title: 'Sell Produce',
      phase: 'Phase 2',
      desc: 'Create a selling request with crop, quantity, harvest date, and asking price to notify nearby buyers.',
      icon: Sprout,
    },
    'my-listings': {
      title: 'My Listings',
      phase: 'Phase 2',
      desc: 'Manage your active produce listings, quantities, and status.',
      icon: PackageCheck,
    },
    'buy-requests': {
      title: 'Nearby Buy Requests',
      phase: 'Phase 3',
      desc: 'View real purchase requests from nearby buyers matching your crops and district.',
      icon: Search,
    },
    'browse-produce': {
      title: 'Browse Produce',
      phase: 'Phase 2',
      desc: 'Explore verified farmer produce listings filtered by crop, district, and price.',
      icon: Store,
    },
    'my-requests': {
      title: 'My Purchase Requests',
      phase: 'Phase 2',
      desc: 'Broadcast a purchase request to nearby eligible farmers and collect competing offers.',
      icon: ClipboardList,
    },
    'sell-requests': {
      title: 'Nearby Sell Requests',
      phase: 'Phase 3',
      desc: 'Receive real-time alerts when nearby farmers list crops you want to purchase.',
      icon: Briefcase,
    },
    offers: {
      title: 'Offers & Bids',
      phase: 'Phase 4',
      desc: 'Submit, compare, and accept competing Farmer-Buyer offers.',
      icon: BadgeIndianRupee,
    },
    deals: {
      title: 'Deals & Confirmations',
      phase: 'Phase 6',
      desc: 'Track confirmed agreements, transport plans, and completed deliveries.',
      icon: Handshake,
    },
    messages: {
      title: 'Marketplace Messages',
      phase: 'Phase 5',
      desc: 'Direct Farmer-Buyer chat linked to active requests and confirmed deals.',
      icon: MessageSquare,
    },
    notifications: {
      title: 'Marketplace Notifications',
      phase: 'Phase 3',
      desc: 'Real-time alerts for nearby matches, incoming offers, and deal updates.',
      icon: Bell,
    },
  };

  const info = metaMap[section];
  const Icon = info.icon;

  return (
    <div className="max-w-3xl mx-auto">
      <div className="rounded-3xl bg-white border border-slate-200 p-8 text-center shadow-sm space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 mx-auto">
          <Icon className="w-7 h-7" />
        </div>
        <span className="inline-block px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
          Coming in {info.phase} · Database Schema Ready
        </span>
        <h1 className="text-2xl font-bold text-slate-900">{info.title}</h1>
        <p className="text-sm text-slate-600 max-w-lg mx-auto">{info.desc}</p>
        <p className="text-xs text-slate-500">
          No fake listings, offers, or notifications are displayed. Meanwhile, you can use Live Mandi Prices and Market Intelligence.
        </p>
        <div className="pt-2 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate(isBuyer ? 'buyer-home' : 'farmer-home')}
            className="px-4 py-2 rounded-xl bg-[#174D35] text-white text-xs font-semibold hover:bg-[#103D29]"
          >
            Back to {isBuyer ? 'Buyer' : 'Farmer'} Home
          </button>
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
          >
            View Live Mandi Prices
          </button>
        </div>
      </div>
    </div>
  );
};
