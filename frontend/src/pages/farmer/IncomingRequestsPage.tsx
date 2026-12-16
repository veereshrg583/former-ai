import React, { useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  EyeOff,
  MapPin,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Truck,
} from 'lucide-react';
import { useNotifications } from '@/context/NotificationContext';
import {
  fetchFarmerInquiries,
  fetchIncomingMatches,
  ignoreMatchRecord,
  IncomingMatchItem,
  TradeRequestRecord,
} from '@/services/marketplaceService';
import { SendOfferModal } from '@/components/marketplace/SendOfferModal';
import { openConversation } from '@/services/chatService';

export const IncomingRequestsPage: React.FC = () => {
  const { lastEventAt } = useNotifications();
  const [matchedRequests, setMatchedRequests] = useState<IncomingMatchItem[]>([]);
  const [directInquiries, setDirectInquiries] = useState<TradeRequestRecord[]>([]);
  const [includeIgnored, setIncludeIgnored] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'active' | 'all'>('active');
  const [loading, setLoading] = useState(true);
  const [selectedMatch, setSelectedMatch] = useState<IncomingMatchItem | null>(null);
  const [offerBanner, setOfferBanner] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [matches, inqs] = await Promise.all([
        fetchIncomingMatches('farmer', includeIgnored, statusFilter),
        fetchFarmerInquiries(),
      ]);
      setMatchedRequests(matches);
      setDirectInquiries(inqs);
    } catch {
      setMatchedRequests([]);
      setDirectInquiries([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [includeIgnored, statusFilter, lastEventAt]);

  const handleIgnore = async (matchId: number) => {
    try {
      await ignoreMatchRecord(matchId);
      await loadAll();
    } catch {
      // ignore
    }
  };

  const totalCount = matchedRequests.length + directInquiries.length;

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Incoming Purchase Requests ({totalCount})
          </h1>
          <p className="text-xs text-slate-500">
            Automatically matched buyer requests and direct listing inquiries (no personal contact details exposed)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'active' | 'all')}
            className="h-9 rounded-xl border border-slate-200 px-3 text-xs font-semibold bg-white"
          >
            <option value="active">Active Only</option>
            <option value="all">Include Expired / Cancelled</option>
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 px-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeIgnored}
              onChange={(e) => setIncludeIgnored(e.target.checked)}
              className="rounded border-slate-300 text-emerald-700"
            />
            Show Ignored
          </label>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-8 text-center text-xs text-slate-500">
          Loading incoming buyer requests...
        </div>
      ) : totalCount === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-8 text-center shadow-sm space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 mx-auto">
            <Search className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">0 Incoming Purchase Requests</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            No nearby buyer requests or direct inquiries match your active crops right now. No fictional buyers are displayed.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {matchedRequests.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-700" />
                Matched Buyer Purchase Requests ({matchedRequests.length})
              </h2>
              {matchedRequests.map((m) => (
                <div
                  key={m.match_id}
                  data-testid={`farmer-matched-request-${m.match_id}`}
                  className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-bold uppercase">
                          Auto-Matched · {m.match_tier.replace('_', ' ')}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                          Score {m.match_score}
                        </span>
                        {m.match_status === 'ignored' && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                            Ignored
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-bold text-slate-900 mt-1">
                        {m.commodity}{m.variety ? ` (${m.variety})` : ''} · {m.requested_qty_kg} kg
                      </h3>
                      <p className="text-xs text-slate-500">
                        From: <strong>{m.sender_display_name}</strong> · Request #{m.request_id}
                      </p>
                    </div>
                    <div className="text-right">
                      {m.expected_price_per_kg_inr ? (
                        <div className="text-base font-extrabold text-emerald-800">
                          ₹{m.expected_price_per_kg_inr}/kg
                        </div>
                      ) : (
                        <div className="text-xs text-slate-500">Budget flexible</div>
                      )}
                      {m.distance_km !== null && (
                        <div className="text-[11px] font-semibold text-slate-600">
                          ~{m.distance_km} km away
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-emerald-700" /> {m.location_label}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Truck className="w-3.5 h-3.5 text-emerald-700" /> {m.delivery_preference}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-slate-400" /> {m.sender_verification_status}
                    </span>
                  </div>

                  <ul className="space-y-1 text-[11px] text-slate-600">
                    {m.reasons.map((r) => (
                      <li key={r} className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      data-testid={`message-match-btn-${m.match_id}`}
                      onClick={() => {
                        void openConversation({ match_id: m.match_id }).then((conv) => {
                          sessionStorage.setItem('agripulse_active_conv', String(conv.conversation_id));
                          window.location.hash = 'messages';
                        });
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" /> Message
                    </button>
                    {m.match_status !== 'ignored' && (
                      <button
                        type="button"
                        onClick={() => void handleIgnore(m.match_id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        <EyeOff className="w-3.5 h-3.5" /> Ignore
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid={`send-offer-btn-${m.request_id}`}
                      onClick={() => setSelectedMatch(m)}
                      className="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-xs font-bold text-white shadow-sm cursor-pointer transition-colors"
                    >
                      Send Offer
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}

          {directInquiries.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-bold text-slate-800">
                Direct Listing Inquiries ({directInquiries.length})
              </h2>
              {directInquiries.map((inq) => (
                <div
                  key={inq.request_id}
                  data-testid={`farmer-inquiry-card-${inq.request_id}`}
                  className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800 uppercase">
                        Direct Listing Inquiry #{inq.request_id}
                      </span>
                      <h3 className="text-base font-bold text-slate-900 mt-1">
                        {inq.listing_product_name || inq.commodity} · {inq.requested_qty_kg} kg
                      </h3>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-slate-500">Buyer Preferred Rate</div>
                      <div className="text-base font-extrabold text-emerald-800">
                        ₹{inq.expected_price_per_kg_inr}/kg
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-4 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-emerald-700" /> {inq.location_label}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Truck className="w-3.5 h-3.5 text-emerald-700" /> {inq.delivery_preference}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-emerald-700" /> Needed: {inq.required_date || 'Flexible'}
                    </span>
                  </div>
                </div>
              ))}
            </section>
          )}
        </div>
      )}

      {offerBanner && (
        <div
          data-testid="offer-submitted-banner"
          className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-3"
        >
          <span>{offerBanner}</span>
          <a href="#offers" className="underline font-bold text-emerald-700">
            View My Offers →
          </a>
        </div>
      )}

      {selectedMatch && (
        <SendOfferModal
          role="farmer"
          match={selectedMatch}
          onClose={() => setSelectedMatch(null)}
          onSubmitted={() => {
            setSelectedMatch(null);
            setOfferBanner('Offer submitted! Track status and responses in Live Offers.');
            void loadAll();
          }}
        />
      )}
    </div>
  );
};
