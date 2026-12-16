import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Flag,
  Handshake,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  Star,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/context/NotificationContext';
import { useLanguage } from '@/i18n/LanguageContext';
import { openConversation } from '@/services/chatService';
import {
  cancelDeal,
  completeDeal,
  confirmDeal,
  DealRecord,
  fetchMyDeals,
  raiseDealDispute,
  submitDealRating,
  updateDealStatus,
} from '@/services/dealService';

interface DealsWorkspaceProps {
  role: 'farmer' | 'buyer';
}

type DealTab = 'pending' | 'confirmed' | 'fulfillment' | 'completed' | 'cancelled' | 'disputed';

const formatInr = (val: number | null | undefined): string => {
  if (val === null || val === undefined) return 'Unknown';
  return `₹${val.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
};

export const DealsWorkspace: React.FC<DealsWorkspaceProps> = ({ role }) => {
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const { lastEventAt } = useNotifications();
  const myUserId = String(user?.user_id || '');

  const [deals, setDeals] = useState<DealRecord[]>([]);
  const [activeTab, setActiveTab] = useState<DealTab>('pending');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modals
  const [cancelTarget, setCancelTarget] = useState<DealRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [disputeTarget, setDisputeTarget] = useState<DealRecord | null>(null);
  const [disputeCat, setDisputeCat] = useState('incorrect_quantity');
  const [disputeDesc, setDisputeDesc] = useState('');
  const [ratingTarget, setRatingTarget] = useState<DealRecord | null>(null);
  const [ratingScore, setRatingScore] = useState(5);
  const [ratingReview, setRatingReview] = useState('');
  const [scheduleNoteById, setScheduleNoteById] = useState<Record<number, string>>({});
  const [receiptQtyById, setReceiptQtyById] = useState<Record<number, string>>({});

  const loadDeals = useCallback(async () => {
    setLoading(true);
    try {
      const items = await fetchMyDeals(role);
      setDeals(items);
    } catch {
      // keep existing
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    void loadDeals();
  }, [loadDeals, lastEventAt]);

  const bucketOf = (status: string): DealTab => {
    if (status === 'pending_confirmation') return 'pending';
    if (status === 'confirmed') return 'confirmed';
    if (
      [
        'preparing_produce',
        'ready_for_pickup',
        'pickup_scheduled',
        'picked_up',
        'out_for_delivery',
        'delivered',
        'awaiting_completion',
      ].includes(status)
    )
      return 'fulfillment';
    if (status === 'completed') return 'completed';
    if (status === 'disputed') return 'disputed';
    return 'cancelled';
  };

  const counts: Record<DealTab, number> = {
    pending: deals.filter((d) => bucketOf(d.status) === 'pending').length,
    confirmed: deals.filter((d) => bucketOf(d.status) === 'confirmed').length,
    fulfillment: deals.filter((d) => bucketOf(d.status) === 'fulfillment').length,
    completed: deals.filter((d) => bucketOf(d.status) === 'completed').length,
    cancelled: deals.filter((d) => bucketOf(d.status) === 'cancelled').length,
    disputed: deals.filter((d) => bucketOf(d.status) === 'disputed').length,
  };

  const visibleDeals = deals.filter((d) => bucketOf(d.status) === activeTab);

  const tabs: { id: DealTab; label: string; icon: typeof Handshake }[] = [
    { id: 'pending', label: t('deals.pending') || 'Pending Confirmation', icon: Clock },
    { id: 'confirmed', label: t('deals.confirmed') || 'Confirmed', icon: CheckCircle2 },
    { id: 'fulfillment', label: t('deals.fulfillment') || 'Pickup / Delivery', icon: Truck },
    { id: 'completed', label: t('deals.completed') || 'Completed', icon: Handshake },
    { id: 'cancelled', label: t('deals.cancelled') || 'Cancelled', icon: XCircle },
    { id: 'disputed', label: t('deals.disputed') || 'Disputed', icon: ShieldAlert },
  ];

  const handleConfirmDeal = async (d: DealRecord) => {
    setBusyId(d.deal_id);
    setBanner(null);
    try {
      const updated = await confirmDeal(d.deal_id, d.deal_version);
      setBanner({
        type: 'success',
        text:
          updated.status === 'confirmed'
            ? `Deal #${d.deal_id} is now bilaterally confirmed!`
            : `Your confirmation for Deal #${d.deal_id} is recorded. Waiting for partner confirmation.`,
      });
      await loadDeals();
    } catch (err) {
      setBanner({ type: 'error', text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusUpdate = async (d: DealRecord, status: string, note = '') => {
    setBusyId(d.deal_id);
    setBanner(null);
    try {
      await updateDealStatus(d.deal_id, status, note);
      setBanner({ type: 'success', text: `Deal #${d.deal_id} updated to ${status.replace(/_/g, ' ')}.` });
      await loadDeals();
    } catch (err) {
      setBanner({ type: 'error', text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  };

  const handleComplete = async (d: DealRecord) => {
    setBusyId(d.deal_id);
    setBanner(null);
    try {
      const rawQty = receiptQtyById[d.deal_id];
      const qty = rawQty && Number(rawQty) > 0 ? Number(rawQty) : d.agreed_qty_kg;
      const updated = await completeDeal(d.deal_id, qty);
      setBanner({
        type: 'success',
        text:
          updated.status === 'completed'
            ? `Deal #${d.deal_id} completed and inventory reconciled.`
            : `Confirmation recorded on Deal #${d.deal_id}. Waiting for counterparty confirmation.`,
      });
      await loadDeals();
    } catch (err) {
      setBanner({ type: 'error', text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadSummary = (d: DealRecord) => {
    const header =
      language === 'kn'
        ? 'AgriPulse AI — ವಹಿವಾಟು ಸಾರಾಂಶ (ಅಧಿಕೃತ ತೆರಿಗೆ ಇನ್‌ವಾಯ್ಸ್ ಅಥವಾ ಪಾವತಿ ರಸೀದಿ ಅಲ್ಲ)'
        : language === 'hi'
        ? 'AgriPulse AI — लेनदेन सारांश (आधिकारिक कर चालान या सत्यापित भुगतान रसीद नहीं)'
        : 'AgriPulse AI — Transaction Summary (Not an Official Tax Invoice or Verified Payment Receipt)';
    const lines = [
      header,
      '====================================================================',
      `Deal Reference ID: #${d.deal_id}`,
      `Commodity: ${d.commodity}${d.variety ? ` (${d.variety})` : ''} | Grade: ${d.quality_grade || 'Standard'}`,
      `Farmer: ${d.farmer.display_name} (${d.farmer.approx_location || 'Karnataka'})`,
      `Buyer: ${d.buyer.display_name} (${d.buyer.category})`,
      `Agreed Quantity: ${d.agreed_qty_kg} kg | Fulfilled Quantity: ${d.fulfilled_qty_kg ?? d.agreed_qty_kg} kg`,
      `Agreed Price: ₹${d.agreed_price_per_kg_inr}/kg`,
      `Gross Product Value: ${formatInr(d.gross_value_inr)}`,
      `Farmer Transport / Handling: ${formatInr(d.farmer_transport_inr)} / ${formatInr(d.farmer_handling_inr)}`,
      `Buyer Transport / Handling: ${formatInr(d.buyer_transport_inr)} / ${formatInr(d.buyer_handling_inr)}`,
      `Estimated Farmer Net Proceeds: ${formatInr(d.estimated_farmer_net_inr)}`,
      `Estimated Buyer Total Cost: ${formatInr(d.estimated_buyer_total_inr)}`,
      `Status: ${d.status}`,
      `Farmer Confirmed At: ${d.farmer_confirmed_at || 'Pending'}`,
      `Buyer Confirmed At: ${d.buyer_confirmed_at || 'Pending'}`,
      `Completed At: ${d.completed_at || 'Pending'}`,
      `Payment Verification Status: ${d.payment_verification_status} (Off-platform settlement unverified)`,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `AgriPulse-Deal-${d.deal_id}-Summary.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {role === 'farmer' ? 'My Deals' : 'My Purchases'}
          </h1>
          <p className="text-xs text-slate-500">
            Bilateral confirmation, fulfillment coordination, inventory reconciliation, and transaction summaries.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadDeals()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {banner && (
        <div
          data-testid="deal-action-banner"
          className={`rounded-2xl border px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2 ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {tabs.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              data-testid={`deal-tab-${id}`}
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold border cursor-pointer transition-colors ${
                active
                  ? 'bg-[#174D35] text-white border-[#174D35]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                  active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {counts[id]}
              </span>
            </button>
          );
        })}
      </div>

      {visibleDeals.length === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center shadow-sm space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 mx-auto">
            <Handshake className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900">
            0 {tabs.find((x) => x.id === activeTab)?.label}
          </h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Convert a selected offer from Live Offers to create a pending deal for bilateral confirmation.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleDeals.map((d) => {
            const partner = role === 'farmer' ? d.buyer : d.farmer;
            const iConfirmed = role === 'farmer' ? d.farmer_confirmed : d.buyer_confirmed;
            const partnerConfirmed = role === 'farmer' ? d.buyer_confirmed : d.farmer_confirmed;
            const iHandedOverOrReceived =
              role === 'farmer' ? d.farmer_handover_confirmed : d.buyer_receipt_confirmed;
            const canCancel = [
              'pending_confirmation',
              'confirmed',
              'preparing_produce',
              'ready_for_pickup',
              'pickup_scheduled',
            ].includes(d.status);
            const canComplete =
              [
                'ready_for_pickup',
                'pickup_scheduled',
                'picked_up',
                'out_for_delivery',
                'delivered',
                'awaiting_completion',
              ].includes(d.status) && !iHandedOverOrReceived;
            const myRating = d.ratings[myUserId];

            return (
              <div
                key={d.deal_id}
                data-testid={`deal-card-${d.deal_id}`}
                className="rounded-3xl bg-white border border-slate-200 p-5 shadow-sm space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold">
                        Deal #{d.deal_id}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-bold uppercase">
                        {d.status.replace(/_/g, ' ')}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                        Payment: Off-Platform (Unverified)
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900">
                      {d.commodity}
                      {d.variety ? ` (${d.variety})` : ''} · {d.agreed_qty_kg} kg @ ₹{d.agreed_price_per_kg_inr}/kg
                    </h3>
                    <p className="text-xs text-slate-500">
                      {role === 'farmer' ? 'Buyer' : 'Farmer'}: <strong>{partner.display_name}</strong> (
                      {partner.category}) · {partner.approx_location || 'Karnataka'}
                    </p>
                  </div>

                  <div className="text-right">
                    <div className="text-[11px] text-slate-500 font-semibold">
                      {role === 'farmer' ? 'Est. Net Proceeds' : 'Est. Total Purchase Cost'}
                    </div>
                    <div className="text-xl font-extrabold text-emerald-900 tabular-nums">
                      {role === 'farmer'
                        ? formatInr(d.estimated_farmer_net_inr)
                        : formatInr(d.estimated_buyer_total_inr)}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      Gross: {formatInr(d.gross_value_inr)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 rounded-2xl bg-slate-50 p-3 text-xs">
                  <div>
                    <span className="text-[10px] text-slate-500 block">Farmer Confirmed</span>
                    <strong className={d.farmer_confirmed ? 'text-emerald-700' : 'text-amber-700'}>
                      {d.farmer_confirmed ? 'Yes' : 'Pending'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Buyer Confirmed</span>
                    <strong className={d.buyer_confirmed ? 'text-emerald-700' : 'text-amber-700'}>
                      {d.buyer_confirmed ? 'Yes' : 'Pending'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Transport</span>
                    <strong className="capitalize">
                      {d.transport_responsibility} (
                      {role === 'farmer'
                        ? formatInr(d.farmer_transport_inr)
                        : formatInr(d.buyer_transport_inr)}
                      )
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Reserved Stock</span>
                    <strong>{d.reservation_qty_kg} kg</strong>
                  </div>
                </div>

                {d.has_unknown_costs && (
                  <div className="flex items-center gap-1.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Contains unknown expense terms. Review transport/handling in chat before confirming.</span>
                  </div>
                )}

                {d.pickup_schedule_note && (
                  <div className="text-xs text-slate-700 bg-emerald-50/60 border border-emerald-100 rounded-xl px-3 py-2">
                    <strong>Pickup Schedule Note:</strong> {d.pickup_schedule_note}
                  </div>
                )}

                {/* Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void openConversation({ offer_id: d.offer_id }).then((conv) => {
                          sessionStorage.setItem('agripulse_active_conv', String(conv.conversation_id));
                          window.location.hash = 'messages';
                        });
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" /> Chat
                    </button>
                    <button
                      type="button"
                      data-testid={`download-summary-btn-${d.deal_id}`}
                      onClick={() => handleDownloadSummary(d)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> Summary
                    </button>
                    {d.status !== 'disputed' && d.status !== 'cancelled' && (
                      <button
                        type="button"
                        data-testid={`dispute-deal-btn-${d.deal_id}`}
                        onClick={() => setDisputeTarget(d)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-amber-200 text-xs font-semibold text-amber-800 hover:bg-amber-50 cursor-pointer"
                      >
                        <Flag className="w-3.5 h-3.5" /> Dispute
                      </button>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        data-testid={`cancel-deal-btn-${d.deal_id}`}
                        onClick={() => setCancelTarget(d)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Cancel
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {d.status === 'pending_confirmation' && !iConfirmed && (
                      <button
                        type="button"
                        disabled={busyId === d.deal_id}
                        data-testid={`confirm-deal-btn-${d.deal_id}`}
                        onClick={() => void handleConfirmDeal(d)}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Confirm Deal
                      </button>
                    )}

                    {d.status === 'pending_confirmation' && iConfirmed && !partnerConfirmed && (
                      <span className="text-xs font-semibold text-amber-700">
                        Waiting for {role === 'farmer' ? 'Buyer' : 'Farmer'} confirmation
                      </span>
                    )}

                    {role === 'farmer' && d.status === 'confirmed' && (
                      <button
                        type="button"
                        disabled={busyId === d.deal_id}
                        data-testid={`prepare-deal-btn-${d.deal_id}`}
                        onClick={() => void handleStatusUpdate(d, 'preparing_produce')}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                      >
                        Mark Preparing Produce
                      </button>
                    )}

                    {role === 'farmer' && (d.status === 'confirmed' || d.status === 'preparing_produce') && (
                      <button
                        type="button"
                        disabled={busyId === d.deal_id}
                        data-testid={`ready-deal-btn-${d.deal_id}`}
                        onClick={() => void handleStatusUpdate(d, 'ready_for_pickup')}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                      >
                        Mark Ready for Pickup
                      </button>
                    )}

                    {d.status === 'ready_for_pickup' && (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={scheduleNoteById[d.deal_id] || ''}
                          onChange={(e) =>
                            setScheduleNoteById((prev) => ({ ...prev, [d.deal_id]: e.target.value }))
                          }
                          placeholder="Pickup time note..."
                          className="h-8 rounded-xl border border-slate-200 px-2.5 text-xs w-36"
                        />
                        <button
                          type="button"
                          disabled={busyId === d.deal_id}
                          data-testid={`schedule-pickup-btn-${d.deal_id}`}
                          onClick={() =>
                            void handleStatusUpdate(
                              d,
                              'pickup_scheduled',
                              scheduleNoteById[d.deal_id] || 'Scheduled pickup'
                            )
                          }
                          className="px-3 py-1.5 rounded-xl border border-emerald-700 text-emerald-800 text-xs font-bold cursor-pointer"
                        >
                          Schedule Pickup
                        </button>
                      </div>
                    )}

                    {d.status === 'pickup_scheduled' && (
                      <button
                        type="button"
                        disabled={busyId === d.deal_id}
                        data-testid={`picked-up-btn-${d.deal_id}`}
                        onClick={() => void handleStatusUpdate(d, 'picked_up')}
                        className="px-3.5 py-1.5 rounded-xl border border-emerald-700 text-emerald-800 text-xs font-bold cursor-pointer"
                      >
                        Mark Picked Up
                      </button>
                    )}

                    {canComplete && (
                      <div className="flex items-center gap-1.5">
                        {role === 'buyer' && (
                          <input
                            type="number"
                            min={1}
                            step="0.5"
                            value={receiptQtyById[d.deal_id] ?? String(d.agreed_qty_kg)}
                            onChange={(e) =>
                              setReceiptQtyById((prev) => ({ ...prev, [d.deal_id]: e.target.value }))
                            }
                            className="h-8 w-20 rounded-xl border border-slate-200 px-2 text-xs"
                          />
                        )}
                        <button
                          type="button"
                          disabled={busyId === d.deal_id}
                          data-testid={`complete-deal-btn-${d.deal_id}`}
                          onClick={() => void handleComplete(d)}
                          className="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                        >
                          {role === 'farmer' ? 'Confirm Handover' : 'Confirm Receipt'}
                        </button>
                      </div>
                    )}

                    {d.status === 'completed' && !myRating && (
                      <button
                        type="button"
                        data-testid={`rate-deal-btn-${d.deal_id}`}
                        onClick={() => setRatingTarget(d)}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
                      >
                        <Star className="w-3.5 h-3.5" /> Rate Partner
                      </button>
                    )}
                    {myRating && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700">
                        <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" /> Rated {myRating.score}/5
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Cancel Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void cancelDeal(cancelTarget.deal_id, cancelReason).then(() => {
                setCancelTarget(null);
                setCancelReason('');
                void loadDeals();
              });
            }}
            className="w-full max-w-md rounded-3xl bg-white p-5 space-y-3 text-xs shadow-2xl"
          >
            <h3 className="text-sm font-bold text-slate-900">Cancel Deal #{cancelTarget.deal_id}</h3>
            <textarea
              required
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Provide cancellation reason..."
              className="w-full rounded-xl border border-slate-200 p-2.5"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCancelTarget(null)} className="px-3 py-1.5 rounded-xl border border-slate-200 cursor-pointer">
                Close
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-xl bg-red-600 text-white font-bold cursor-pointer">
                Confirm Cancellation
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Dispute Modal */}
      {disputeTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void raiseDealDispute(disputeTarget.deal_id, {
                reason_category: disputeCat,
                description: disputeDesc,
              }).then(() => {
                setDisputeTarget(null);
                setDisputeDesc('');
                void loadDeals();
              });
            }}
            className="w-full max-w-md rounded-3xl bg-white p-5 space-y-3 text-xs shadow-2xl"
          >
            <h3 className="text-sm font-bold text-slate-900">Raise Dispute on Deal #{disputeTarget.deal_id}</h3>
            <select
              value={disputeCat}
              onChange={(e) => setDisputeCat(e.target.value)}
              className="w-full h-9 rounded-xl border border-slate-200 px-3 bg-white"
            >
              <option value="incorrect_quantity">Incorrect Quantity</option>
              <option value="incorrect_quality">Incorrect Quality</option>
              <option value="price_disagreement">Price Disagreement</option>
              <option value="fulfillment_failure">Pickup / Delivery Failure</option>
              <option value="suspicious_activity">Suspicious Activity</option>
              <option value="other">Other</option>
            </select>
            <textarea
              required
              rows={3}
              value={disputeDesc}
              onChange={(e) => setDisputeDesc(e.target.value)}
              placeholder="Describe the issue..."
              className="w-full rounded-xl border border-slate-200 p-2.5"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDisputeTarget(null)} className="px-3 py-1.5 rounded-xl border border-slate-200 cursor-pointer">
                Close
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-xl bg-amber-600 text-white font-bold cursor-pointer">
                Submit Dispute
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rating Modal */}
      {ratingTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitDealRating(ratingTarget.deal_id, {
                score: ratingScore,
                review_text: ratingReview,
              }).then(() => {
                setRatingTarget(null);
                setRatingReview('');
                void loadDeals();
              });
            }}
            className="w-full max-w-md rounded-3xl bg-white p-5 space-y-3 text-xs shadow-2xl"
          >
            <h3 className="text-sm font-bold text-slate-900">Rate Deal #{ratingTarget.deal_id}</h3>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((s) => (
                <button
                  key={s}
                  type="button"
                  data-testid={`star-btn-${s}`}
                  onClick={() => setRatingScore(s)}
                  className="p-1 cursor-pointer"
                >
                  <Star
                    className={`w-6 h-6 ${
                      s <= ratingScore ? 'fill-amber-400 text-amber-500' : 'text-slate-300'
                    }`}
                  />
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              data-testid="rating-review-input"
              value={ratingReview}
              onChange={(e) => setRatingReview(e.target.value)}
              placeholder="Optional feedback on quality, communication, and fulfillment..."
              className="w-full rounded-xl border border-slate-200 p-2.5"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRatingTarget(null)} className="px-3 py-1.5 rounded-xl border border-slate-200 cursor-pointer">
                Close
              </button>
              <button
                type="submit"
                data-testid="submit-rating-btn"
                className="px-4 py-1.5 rounded-xl bg-emerald-700 text-white font-bold cursor-pointer"
              >
                Submit Rating
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
