import React, { useMemo, useState } from 'react';
import { AlertTriangle, Loader2, Repeat2, X } from 'lucide-react';
import { CostState, TransportPayer } from '@/services/marketplaceService';
import { ConversationSummary, createCounteroffer } from '@/services/chatService';

interface CounterofferModalProps {
  conversation: ConversationSummary;
  initialPriceInr?: number;
  initialQtyKg?: number;
  onClose: () => void;
  onSubmitted: () => void;
}

export const CounterofferModal: React.FC<CounterofferModalProps> = ({
  conversation,
  initialPriceInr,
  initialQtyKg,
  onClose,
  onSubmitted,
}) => {
  const ctx = conversation.context;
  const [quantity, setQuantity] = useState<number>(
    initialQtyKg ?? (ctx.current_offer?.offered_qty_kg || ctx.requested_qty_kg || 500)
  );
  const [unit, setUnit] = useState<'kg' | 'quintal' | 'tonne'>('kg');
  const [pricePerKg, setPricePerKg] = useState<number>(
    initialPriceInr ?? (ctx.current_offer?.price_per_kg_inr || ctx.expected_price_per_kg_inr || 25)
  );
  const [transportPayer, setTransportPayer] = useState<TransportPayer>('buyer');
  const [transportState, setTransportState] = useState<CostState>('known');
  const [transportCost, setTransportCost] = useState<string>('500');
  const [handlingState, setHandlingState] = useState<CostState>('none');
  const [handlingCost, setHandlingCost] = useState<string>('0');
  const [otherState, setOtherState] = useState<CostState>('none');
  const [otherCost, setOtherCost] = useState<string>('0');
  const [deliveryPref, setDeliveryPref] = useState<string>('either');
  const [proposedDate, setProposedDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [expiresHours, setExpiresHours] = useState<number>(48);
  const [explanation, setExplanation] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const preview = useMemo(() => {
    const kg = unit === 'quintal' ? quantity * 100 : unit === 'tonne' ? quantity * 1000 : quantity;
    const pricePaise = Math.round((Number(pricePerKg) || 0) * 100);
    const grossPaise = Math.round(pricePaise * kg);

    const parseCost = (st: CostState, val: string): number | null => {
      if (st === 'unknown') return null;
      if (st === 'none') return 0;
      const n = Number(val);
      return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
    };

    const tP = parseCost(transportState, transportCost);
    const hP = parseCost(handlingState, handlingCost);
    const oP = parseCost(otherState, otherCost);

    const fTrans =
      transportPayer === 'farmer'
        ? tP
        : transportPayer === 'buyer'
        ? 0
        : tP !== null
        ? Math.floor(tP / 2)
        : null;
    const bTrans =
      transportPayer === 'buyer'
        ? tP
        : transportPayer === 'farmer'
        ? 0
        : tP !== null && fTrans !== null
        ? tP - fTrans
        : null;

    const farmerNet =
      fTrans === null || (transportPayer === 'farmer' && (hP === null || oP === null))
        ? null
        : grossPaise -
          fTrans -
          (transportPayer === 'farmer' && hP !== null ? hP : 0) -
          (transportPayer === 'farmer' && oP !== null ? oP : 0);

    const buyerTotal =
      bTrans === null || (transportPayer !== 'farmer' && (hP === null || oP === null))
        ? null
        : grossPaise +
          bTrans +
          (transportPayer !== 'farmer' && hP !== null ? hP : 0) +
          (transportPayer !== 'farmer' && oP !== null ? oP : 0);

    return {
      kg,
      grossInr: grossPaise / 100,
      farmerNetInr: farmerNet !== null ? farmerNet / 100 : null,
      buyerTotalInr: buyerTotal !== null ? buyerTotal / 100 : null,
      effectiveBuyerKg: buyerTotal !== null && kg > 0 ? buyerTotal / 100 / kg : null,
      hasUnknown: tP === null || hP === null || oP === null,
    };
  }, [
    quantity,
    unit,
    pricePerKg,
    transportPayer,
    transportState,
    transportCost,
    handlingState,
    handlingCost,
    otherState,
    otherCost,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (quantity <= 0 || pricePerKg <= 0) {
      setErrorMsg('Quantity and proposed price must be greater than 0.');
      return;
    }
    setSubmitting(true);
    try {
      await createCounteroffer(conversation.conversation_id, {
        offer_id: conversation.offer_id ?? ctx.current_offer?.offer_id ?? null,
        quantity,
        unit,
        price_per_kg_inr: pricePerKg,
        transport_payer: transportPayer,
        transport_cost_state: transportState,
        transport_cost_inr:
          transportState === 'known' || transportState === 'estimated' ? Number(transportCost) || 0 : null,
        handling_cost_state: handlingState,
        handling_cost_inr:
          handlingState === 'known' || handlingState === 'estimated' ? Number(handlingCost) || 0 : null,
        other_charges_state: otherState,
        other_charges_inr:
          otherState === 'known' || otherState === 'estimated' ? Number(otherCost) || 0 : null,
        delivery_preference: deliveryPref,
        proposed_date: proposedDate,
        explanation: explanation.trim(),
        expires_in_hours: expiresHours,
      });
      onSubmitted();
      onClose();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="counteroffer-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-3xl bg-white p-5 sm:p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-800 uppercase">
              Structured Counteroffer · {conversation.commodity}
            </span>
            <h2 className="text-lg font-bold text-slate-900 mt-1">
              Propose Revised Terms to {conversation.partner.display_name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close counteroffer modal"
            className="p-1.5 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {errorMsg && (
          <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Quantity *</label>
              <input
                type="number"
                min={0.5}
                step="0.5"
                data-testid="counter-qty-input"
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 text-sm"
                required
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Unit</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as 'kg' | 'quintal' | 'tonne')}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 bg-white text-sm"
              >
                <option value="kg">kg</option>
                <option value="quintal">quintal</option>
                <option value="tonne">tonne</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Proposed Price (₹/kg) *</label>
              <input
                type="number"
                min={0.5}
                step="0.5"
                data-testid="counter-price-input"
                value={pricePerKg}
                onChange={(e) => setPricePerKg(Number(e.target.value))}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 text-sm"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Transport Payer</label>
              <select
                data-testid="counter-transport-payer"
                value={transportPayer}
                onChange={(e) => setTransportPayer(e.target.value as TransportPayer)}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 bg-white"
              >
                <option value="buyer">Buyer Pays Transport</option>
                <option value="farmer">Farmer Pays Transport</option>
                <option value="split">Split 50/50</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Transport Cost State</label>
              <select
                data-testid="counter-transport-state"
                value={transportState}
                onChange={(e) => setTransportState(e.target.value as CostState)}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 bg-white"
              >
                <option value="known">Known Amount</option>
                <option value="estimated">Estimated</option>
                <option value="none">No Expense (₹0)</option>
                <option value="unknown">Unknown</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Transport ₹</label>
              <input
                type="number"
                min={0}
                data-testid="counter-transport-input"
                disabled={transportState === 'none' || transportState === 'unknown'}
                value={transportState === 'none' ? '0' : transportState === 'unknown' ? '' : transportCost}
                onChange={(e) => setTransportCost(e.target.value)}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 disabled:bg-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Handling</label>
              <select
                value={handlingState}
                onChange={(e) => setHandlingState(e.target.value as CostState)}
                className="w-full h-9 rounded-xl border border-slate-200 px-2 bg-white"
              >
                <option value="none">None (₹0)</option>
                <option value="known">Known</option>
                <option value="unknown">Unknown</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Handling ₹</label>
              <input
                type="number"
                min={0}
                disabled={handlingState === 'none' || handlingState === 'unknown'}
                value={handlingState === 'none' ? '0' : handlingState === 'unknown' ? '' : handlingCost}
                onChange={(e) => setHandlingCost(e.target.value)}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Other Charges</label>
              <select
                value={otherState}
                onChange={(e) => setOtherState(e.target.value as CostState)}
                className="w-full h-9 rounded-xl border border-slate-200 px-2 bg-white"
              >
                <option value="none">None (₹0)</option>
                <option value="known">Known</option>
                <option value="unknown">Unknown</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Other ₹</label>
              <input
                type="number"
                min={0}
                disabled={otherState === 'none' || otherState === 'unknown'}
                value={otherState === 'none' ? '0' : otherState === 'unknown' ? '' : otherCost}
                onChange={(e) => setOtherCost(e.target.value)}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 disabled:bg-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Delivery</label>
              <select
                value={deliveryPref}
                onChange={(e) => setDeliveryPref(e.target.value)}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 bg-white"
              >
                <option value="pickup">Buyer Pickup</option>
                <option value="delivery">Farmer Delivery</option>
                <option value="either">Flexible</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Fulfillment Date</label>
              <input
                type="date"
                value={proposedDate}
                onChange={(e) => setProposedDate(e.target.value)}
                className="w-full h-9 rounded-xl border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Expires In</label>
              <select
                value={expiresHours}
                onChange={(e) => setExpiresHours(Number(e.target.value))}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 bg-white"
              >
                <option value={12}>12 hours</option>
                <option value={24}>24 hours</option>
                <option value={48}>48 hours</option>
                <option value={72}>72 hours</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Explanation / Note</label>
            <input
              type="text"
              data-testid="counter-explanation-input"
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="e.g., Grade A crates ready for morning pickup..."
              className="w-full h-9 rounded-xl border border-slate-200 px-3"
            />
          </div>

          <div className="rounded-2xl bg-[#143325] text-white p-4 space-y-1.5">
            <div className="flex justify-between">
              <span>Gross Value ({preview.kg} kg × ₹{pricePerKg}/kg):</span>
              <span className="font-bold">₹{preview.grossInr.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between">
              <span>Est. Farmer Net Proceeds:</span>
              <span className="font-bold text-emerald-300">
                {preview.farmerNetInr !== null
                  ? `₹${preview.farmerNetInr.toLocaleString('en-IN')}`
                  : 'Incomplete (Unknown Cost)'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Est. Buyer Total Cost:</span>
              <span className="font-bold text-[#FFE2AD]">
                {preview.buyerTotalInr !== null
                  ? `₹${preview.buyerTotalInr.toLocaleString('en-IN')} (${preview.effectiveBuyerKg?.toFixed(2)}/kg)`
                  : 'Incomplete (Unknown Cost)'}
              </span>
            </div>
            {preview.hasUnknown && (
              <div className="flex items-center gap-1.5 text-[11px] text-amber-300 pt-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Unknown expenses are explicitly flagged and never treated as ₹0.</span>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-testid="counter-submit-btn"
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#174D35] hover:bg-[#103D29] text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Repeat2 className="w-3.5 h-3.5" />}
              Send Counteroffer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
