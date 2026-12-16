import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BadgeIndianRupee,
  CheckCircle2,
  Edit3,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Truck,
  XCircle,
} from 'lucide-react';
import { openConversation } from '@/services/chatService';
import { createDealFromOffer } from '@/services/dealService';
import { useNotifications } from '@/context/NotificationContext';
import {
  cancelOfferSelection,
  fetchMyOffers,
  fetchMyRequests,
  fetchOffersForRequest,
  OfferRecord,
  rejectMarketplaceOffer,
  RequestOffersResponse,
  reviseMarketplaceOffer,
  selectOfferProvisionally,
  TradeRequestRecord,
  withdrawMarketplaceOffer,
} from '@/services/marketplaceService';

interface LiveOffersBoardProps {
  role: 'farmer' | 'buyer';
}

const formatPaise = (paise: number | null | undefined): string => {
  if (paise === null || paise === undefined) return 'Unknown';
  const rupees = paise / 100;
  return `₹${rupees.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
};

const statusBadge = (status: string) => {
  switch (status) {
    case 'provisionally_selected':
    case 'selected_provisionally':
      return 'bg-emerald-700 text-white';
    case 'active':
    case 'revised':
    case 'pending':
      return 'bg-amber-100 text-amber-800';
    case 'rejected':
      return 'bg-red-100 text-red-700';
    case 'withdrawn':
      return 'bg-slate-200 text-slate-600';
    case 'expired':
    case 'invalidated':
      return 'bg-slate-100 text-slate-500';
    default:
      return 'bg-slate-100 text-slate-700';
  }
};

export const LiveOffersBoard: React.FC<LiveOffersBoardProps> = ({ role }) => {
  const { lastEventAt } = useNotifications();
  const [tab, setTab] = useState<'received' | 'sent'>('received');
  const [receivedOffers, setReceivedOffers] = useState<OfferRecord[]>([]);
  const [sentOffers, setSentOffers] = useState<OfferRecord[]>([]);
  const [myRequests, setMyRequests] = useState<TradeRequestRecord[]>([]);
  const [selectedRequestId, setSelectedRequestId] = useState<number | null>(null);
  const [rankedForRequest, setRankedForRequest] = useState<RequestOffersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyOfferId, setBusyOfferId] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Revise modal state
  const [revisingOffer, setRevisingOffer] = useState<OfferRecord | null>(null);
  const [revPrice, setRevPrice] = useState<number>(0);
  const [revQty, setRevQty] = useState<number>(0);
  const [revTransport, setRevTransport] = useState<string>('');
  const [revNotes, setRevNotes] = useState<string>('');
  const [revBusy, setRevBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const reqType = role === 'farmer' ? 'sell' : 'buy';
      const [mine, reqs] = await Promise.all([fetchMyOffers(role), fetchMyRequests(reqType)]);

      const activeReqId =
        selectedRequestId && reqs.some((r) => r.request_id === selectedRequestId)
          ? selectedRequestId
          : reqs.find((r) => mine.received.some((o) => o.request_id === r.request_id))?.request_id ??
            reqs[0]?.request_id ??
            null;

      const ranked = activeReqId ? await fetchOffersForRequest(activeReqId) : null;
      setReceivedOffers(mine.received);
      setSentOffers(mine.sent);
      setMyRequests(reqs);
      setSelectedRequestId(activeReqId);
      setRankedForRequest(ranked);
    } catch {
      // keep existing state on transient error
    } finally {
      setLoading(false);
    }
  }, [role, selectedRequestId]);

  useEffect(() => {
    void loadData();
  }, [loadData, lastEventAt]);

  const handleSelectRequest = async (reqId: number) => {
    setSelectedRequestId(reqId);
    try {
      const ranked = await fetchOffersForRequest(reqId);
      setRankedForRequest(ranked);
    } catch {
      setRankedForRequest(null);
    }
  };

  const handleSelectOffer = async (offer: OfferRecord) => {
    setBusyOfferId(offer.offer_id);
    setBanner(null);
    try {
      const res = await selectOfferProvisionally(offer.offer_id, offer.version);
      setBanner({ type: 'success', text: res.message });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to select offer.',
      });
    } finally {
      setBusyOfferId(null);
    }
  };

  const handleCancelSelection = async (offer: OfferRecord) => {
    setBusyOfferId(offer.offer_id);
    setBanner(null);
    try {
      await cancelOfferSelection(offer.offer_id);
      setBanner({ type: 'success', text: 'Provisional selection cancelled and reserved quantity released.' });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to cancel selection.',
      });
    } finally {
      setBusyOfferId(null);
    }
  };

  const handleRejectOffer = async (offer: OfferRecord) => {
    setBusyOfferId(offer.offer_id);
    setBanner(null);
    try {
      await rejectMarketplaceOffer(offer.offer_id);
      setBanner({ type: 'success', text: `Offer #${offer.offer_id} rejected.` });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to reject offer.',
      });
    } finally {
      setBusyOfferId(null);
    }
  };

  const handleWithdrawOffer = async (offer: OfferRecord) => {
    setBusyOfferId(offer.offer_id);
    setBanner(null);
    try {
      await withdrawMarketplaceOffer(offer.offer_id);
      setBanner({ type: 'success', text: `Offer #${offer.offer_id} withdrawn.` });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to withdraw offer.',
      });
    } finally {
      setBusyOfferId(null);
    }
  };

  const openRevise = (offer: OfferRecord) => {
    setRevisingOffer(offer);
    setRevPrice(offer.price_per_kg_inr);
    setRevQty(offer.offered_qty_kg);
    setRevTransport(offer.transport_cost_inr !== null ? String(offer.transport_cost_inr) : '');
    setRevNotes(offer.message || '');
  };

  const submitRevise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revisingOffer) return;
    setRevBusy(true);
    setBanner(null);
    try {
      await reviseMarketplaceOffer(revisingOffer.offer_id, {
        expected_version: revisingOffer.version,
        price_per_kg_inr: revPrice,
        quantity: revQty,
        unit: 'kg',
        transport_cost_inr: revTransport.trim() === '' ? null : Number(revTransport),
        transport_cost_state: revTransport.trim() === '' ? 'unknown' : 'known',
        message: revNotes.trim() || undefined,
      });
      setRevisingOffer(null);
      setBanner({ type: 'success', text: `Offer #${revisingOffer.offer_id} revised (v${revisingOffer.version + 1}).` });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to revise offer.',
      });
    } finally {
      setRevBusy(false);
    }
  };

  const displayedReceived = rankedForRequest?.offers ?? receivedOffers;
  const activeOfferCount = receivedOffers.filter((o) =>
    ['active', 'revised', 'provisionally_selected'].includes(o.status)
  ).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {role === 'farmer' ? 'Live Buyer Offers' : 'Live Farmer Offers'}
          </h1>
          <p className="text-xs text-slate-500">
            {role === 'farmer'
              ? 'Ranked automatically by Farmer Net Proceeds (Gross Value − Farmer Transport − Handling).'
              : 'Ranked automatically by Lowest Total Purchase Cost (Product Cost + Buyer Transport + Handling).'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              data-testid="offers-tab-received"
              onClick={() => setTab('received')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
                tab === 'received' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Received ({activeOfferCount})
            </button>
            <button
              type="button"
              data-testid="offers-tab-sent"
              onClick={() => setTab('sent')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
                tab === 'sent' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Sent ({sentOffers.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {banner && (
        <div
          data-testid="offer-action-banner"
          className={`rounded-2xl border px-4 py-3 text-xs font-semibold flex items-center gap-2 ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
          ) : (
            <ShieldAlert className="w-4 h-4 shrink-0 text-red-600" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {tab === 'received' && (
        <div className="space-y-4">
          {myRequests.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">Filter by Request:</span>
              {myRequests.map((r) => (
                <button
                  key={r.request_id}
                  type="button"
                  onClick={() => void handleSelectRequest(r.request_id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                    selectedRequestId === r.request_id
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  #{r.request_id} {r.commodity} ({r.requested_qty_kg} kg)
                </button>
              ))}
            </div>
          )}

          {displayedReceived.length === 0 ? (
            <div className="rounded-3xl bg-white border border-slate-200 p-8 text-center shadow-sm space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 mx-auto">
                <BadgeIndianRupee className="w-5 h-5" />
              </div>
              <h2 className="text-base font-bold text-slate-900">0 Offers Received Yet</h2>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {role === 'farmer'
                  ? 'Publish a selling request from Sell Products. Nearby buyers will be notified and can submit competing bids here.'
                  : 'Publish a purchase request from Buy Products. Nearby farmers will be notified and can submit quotes here.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {displayedReceived.map((offer) => {
                const isBest = offer.is_best_recommended;
                const isSelected = offer.status === 'provisionally_selected';
                const canAct = offer.status === 'active' || offer.status === 'revised';

                return (
                  <div
                    key={offer.offer_id}
                    data-testid={`received-offer-card-${offer.offer_id}`}
                    className={`rounded-3xl bg-white border p-4 sm:p-5 shadow-sm space-y-3 transition-all ${
                      isSelected
                        ? 'border-emerald-600 ring-2 ring-emerald-200'
                        : isBest
                        ? 'border-emerald-300 bg-emerald-50/20'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold">
                            Rank #{offer.rank ?? '-'}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusBadge(offer.status)}`}>
                            {offer.status.replace('_', ' ')}
                          </span>
                          {isBest && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-700 text-white text-[10px] font-bold">
                              <Sparkles className="w-3 h-3" />
                              {role === 'farmer' ? 'Best Net Income' : 'Lowest Total Cost'}
                            </span>
                          )}
                          {offer.fulfillment_type === 'partial' && (
                            <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-bold">
                              Partial ({offer.offered_qty_kg} kg)
                            </span>
                          )}
                          {offer.has_unknown_costs && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                              <AlertTriangle className="w-3 h-3" /> Unknown Cost
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-bold text-slate-900">
                          {offer.bidder_display_name} · {offer.commodity} ({offer.offered_qty_kg} kg @ ₹{offer.price_per_kg_inr}/kg)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Request #{offer.request_id} · v{offer.version} · {offer.delivery_preference} · Transport paid by{' '}
                          <strong className="capitalize">{offer.transport_payer}</strong>
                        </p>
                      </div>

                      <div className="text-right">
                        <div className="text-[11px] font-semibold text-slate-500">
                          {role === 'farmer' ? 'Est. Farmer Net Proceeds' : 'Est. Total Purchase Cost'}
                        </div>
                        <div className="text-xl font-extrabold text-emerald-900 tabular-nums">
                          {role === 'farmer'
                            ? formatPaise(offer.estimated_farmer_net_paise)
                            : formatPaise(offer.estimated_buyer_total_paise)}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          Gross: {formatPaise(offer.gross_value_paise)}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-2xl bg-slate-50 p-3 text-xs">
                      <div>
                        <span className="text-slate-500 block text-[10px]">Unit Price</span>
                        <strong className="text-slate-900">₹{offer.price_per_kg_inr}/kg</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">Transport ({offer.transport_cost_state})</span>
                        <strong className="text-slate-900">
                          {offer.transport_cost_paise !== null ? formatPaise(offer.transport_cost_paise) : 'Unknown'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">Handling ({offer.handling_cost_state})</span>
                        <strong className="text-slate-900">
                          {offer.handling_cost_paise !== null ? formatPaise(offer.handling_cost_paise) : 'Unknown'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">Fulfillment Date</span>
                        <strong className="text-slate-900">{offer.proposed_date || 'Flexible'}</strong>
                      </div>
                    </div>

                    {offer.message && (
                      <p className="text-xs text-slate-600 italic bg-slate-50/70 rounded-xl px-3 py-2">
                        "{offer.message}"
                      </p>
                    )}

                    <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        data-testid={`negotiate-offer-btn-${offer.offer_id}`}
                        onClick={() => {
                          void openConversation({ offer_id: offer.offer_id }).then((conv) => {
                            sessionStorage.setItem('agripulse_active_conv', String(conv.conversation_id));
                            window.location.hash = 'messages';
                          }).catch((err) => {
                            setBanner({ type: 'error', text: (err as Error).message });
                          });
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" /> Message / Negotiate
                      </button>
                      {canAct && (
                        <>
                          <button
                            type="button"
                            disabled={busyOfferId === offer.offer_id}
                            data-testid={`reject-offer-btn-${offer.offer_id}`}
                            onClick={() => void handleRejectOffer(offer)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                          <button
                            type="button"
                            disabled={busyOfferId === offer.offer_id}
                            data-testid={`select-offer-btn-${offer.offer_id}`}
                            onClick={() => void handleSelectOffer(offer)}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-xs font-bold text-white shadow-sm cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Select Offer
                          </button>
                        </>
                      )}
                      {isSelected && (
                        <>
                          <button
                            type="button"
                            disabled={busyOfferId === offer.offer_id}
                            data-testid={`create-deal-btn-${offer.offer_id}`}
                            onClick={() => {
                              setBusyOfferId(offer.offer_id);
                              void createDealFromOffer(offer.offer_id, offer.version)
                                .then(() => {
                                  window.location.hash = 'deals';
                                })
                                .catch((err) => {
                                  setBanner({ type: 'error', text: (err as Error).message });
                                })
                                .finally(() => setBusyOfferId(null));
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-xs font-bold text-white shadow-sm cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Create Deal for Confirmation
                          </button>
                          <button
                            type="button"
                            disabled={busyOfferId === offer.offer_id}
                            data-testid={`cancel-selection-btn-${offer.offer_id}`}
                            onClick={() => void handleCancelSelection(offer)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer disabled:opacity-50"
                          >
                            Cancel Selection
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'sent' && (
        <div className="space-y-3">
          {sentOffers.length === 0 ? (
            <div className="rounded-3xl bg-white border border-slate-200 p-8 text-center shadow-sm space-y-2">
              <Truck className="w-8 h-8 text-slate-300 mx-auto" />
              <h2 className="text-base font-bold text-slate-900">0 Offers Sent Yet</h2>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Open Incoming Requests to respond to matched {role === 'farmer' ? 'buyer' : 'farmer'} requests with a competitive offer.
              </p>
            </div>
          ) : (
            sentOffers.map((offer) => (
              <div
                key={offer.offer_id}
                data-testid={`sent-offer-card-${offer.offer_id}`}
                className="rounded-3xl bg-white border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusBadge(offer.status)}`}>
                      {offer.status.replace('_', ' ')}
                    </span>
                    <span className="text-xs text-slate-500">v{offer.version} · Request #{offer.request_id}</span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {offer.commodity} ({offer.offered_qty_kg} kg @ ₹{offer.price_per_kg_inr}/kg)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Gross {formatPaise(offer.gross_value_paise)} · Transport:{' '}
                    {offer.transport_cost_paise !== null ? formatPaise(offer.transport_cost_paise) : 'Unknown'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid={`message-sent-offer-btn-${offer.offer_id}`}
                    onClick={() => {
                      void openConversation({ offer_id: offer.offer_id }).then((conv) => {
                        sessionStorage.setItem('agripulse_active_conv', String(conv.conversation_id));
                        window.location.hash = 'messages';
                      }).catch((err) => {
                        setBanner({ type: 'error', text: (err as Error).message });
                      });
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Message
                  </button>
                {(offer.status === 'active' || offer.status === 'revised') && (
                  <>
                    <button
                      type="button"
                      data-testid={`revise-offer-btn-${offer.offer_id}`}
                      onClick={() => openRevise(offer)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Revise
                    </button>
                    <button
                      type="button"
                      disabled={busyOfferId === offer.offer_id}
                      data-testid={`withdraw-offer-btn-${offer.offer_id}`}
                      onClick={() => void handleWithdrawOffer(offer)}
                      className="px-3 py-1.5 rounded-xl border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                    >
                      Withdraw
                    </button>
                  </>
                )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {revisingOffer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Revise Offer #{revisingOffer.offer_id} (v{revisingOffer.version})
              </h3>
              <button
                type="button"
                onClick={() => setRevisingOffer(null)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Close
              </button>
            </div>
            <form onSubmit={submitRevise} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Price (₹/kg)</label>
                  <input
                    type="number"
                    min={0.5}
                    step="0.5"
                    value={revPrice}
                    onChange={(e) => setRevPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Quantity (kg)</label>
                  <input
                    type="number"
                    min={1}
                    step="1"
                    value={revQty}
                    onChange={(e) => setRevQty(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Transport Cost (₹, blank = Unknown)</label>
                <input
                  type="number"
                  min={0}
                  value={revTransport}
                  onChange={(e) => setRevTransport(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Revision Note</label>
                <input
                  type="text"
                  value={revNotes}
                  onChange={(e) => setRevNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRevisingOffer(null)}
                  className="px-3 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={revBusy}
                  className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {revBusy ? 'Saving...' : 'Save Revision'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
