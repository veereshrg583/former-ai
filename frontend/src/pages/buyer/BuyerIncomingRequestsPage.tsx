import React, { useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  EyeOff,
  MapPin,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Truck,
} from 'lucide-react';
import { useNotifications } from '@/context/NotificationContext';
import {
  fetchIncomingMatches,
  ignoreMatchRecord,
  IncomingMatchItem,
} from '@/services/marketplaceService';
import { SendOfferModal } from '@/components/marketplace/SendOfferModal';
import { openConversation } from '@/services/chatService';

export const BuyerIncomingRequestsPage: React.FC = () => {
  const { lastEventAt } = useNotifications();
  const [matches, setMatches] = useState<IncomingMatchItem[]>([]);
  const [includeIgnored, setIncludeIgnored] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'active' | 'all'>('active');
  const [loading, setLoading] = useState(true);
  const [selectedMatch, setSelectedMatch] = useState<IncomingMatchItem | null>(null);
  const [offerBanner, setOfferBanner] = useState<string | null>(null);

  const loadMatches = async () => {
    setLoading(true);
    try {
      const items = await fetchIncomingMatches('buyer', includeIgnored, statusFilter);
      setMatches(items);
    } catch {
      setMatches([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMatches();
  }, [includeIgnored, statusFilter, lastEventAt]);

  const handleIgnore = async (matchId: number) => {
    try {
      await ignoreMatchRecord(matchId);
      await loadMatches();
    } catch {
      // ignore
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Incoming Farmer Selling Requests ({matches.length})
          </h1>
          <p className="text-xs text-slate-500">
            Automatically matched harvest broadcasts from nearby farmers (no private addresses or phone numbers exposed)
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
            onClick={() => void loadMatches()}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-8 text-center text-xs text-slate-500">
          Loading incoming farmer selling requests...
        </div>
      ) : matches.length === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-8 text-center shadow-sm space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 mx-auto">
            <BellRing className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">0 Incoming Farmer Selling Requests</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            No farmer selling requests match your buyer preferences and radius right now. No fictional farmers are displayed.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {matches.map((m) => (
            <div
              key={m.match_id}
              data-testid={`buyer-matched-request-${m.match_id}`}
              className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-bold uppercase">
                      <Sparkles className="w-3 h-3" /> Auto-Matched · {m.match_tier.replace('_', ' ')}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                      Score {m.match_score}
                    </span>
                  </div>
                  <h2 className="text-base font-bold text-slate-900 mt-1">
                    {m.commodity}{m.variety ? ` (${m.variety})` : ''} · {m.requested_qty_kg} kg
                  </h2>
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
                    <div className="text-xs text-slate-500">Price open</div>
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
                    data-testid={`ignore-match-btn-${m.match_id}`}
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
          role="buyer"
          match={selectedMatch}
          onClose={() => setSelectedMatch(null)}
          onSubmitted={() => {
            setSelectedMatch(null);
            setOfferBanner('Offer submitted! Track status and responses in Live Offers.');
            void loadMatches();
          }}
        />
      )}
    </div>
  );
};
