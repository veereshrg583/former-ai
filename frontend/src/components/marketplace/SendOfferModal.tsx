import React, { useMemo, useState } from 'react';
import { Loader2, Send, X } from 'lucide-react';
import {
  CostState,
  IncomingMatchItem,
  submitMarketplaceOffer,
  TransportPayer,
} from '@/services/marketplaceService';
import { toKilograms, WeightUnit } from '@/utils/farmerMarketplace';

interface SendOfferModalProps {
  role: 'farmer' | 'buyer';
  match: IncomingMatchItem;
  onClose: () => void;
  onSubmitted: () => void;
}

export const SendOfferModal: React.FC<SendOfferModalProps> = ({
  role,
  match,
  onClose,
  onSubmitted,
}) => {
  const [quantity, setQuantity] = useState<number>(match.requested_qty_kg || 50);
  const [unit, setUnit] = useState<WeightUnit>('kg');
  const [pricePerKg, setPricePerKg] = useState<number>(
    match.expected_price_per_kg_inr ?? 25
  );
  const [transportPayer, setTransportPayer] = useState<TransportPayer>(
    role === 'buyer' ? 'buyer' : 'farmer'
  );
  const [transportState, setTransportState] = useState<CostState>('known');
  const [transportCost, setTransportCost] = useState<string>('200');
  const [handlingState, setHandlingState] = useState<CostState>('none');
  const [handlingCost, setHandlingCost] = useState<string>('0');
  const [deliveryPref, setDeliveryPref] = useState(match.delivery_preference || 'either');
  const [proposedDate, setProposedDate] = useState(new Date().toISOString().slice(0, 10));
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const preview = useMemo(() => {
    const kg = toKilograms(quantity, unit);
    const gross = Math.round(pricePerKg * kg * 100) / 100;
    const tKnown = transportState === 'known' || transportState === 'estimated';
    const hKnown = handlingState === 'known' || handlingState === 'estimated';
    const tVal = transportState === 'none' ? 0 : tKnown ? Number(transportCost) || 0 : null;
    const hVal = handlingState === 'none' ? 0 : hKnown ? Number(handlingCost) || 0 : null;

    let farmerNet: number | null = null;
    let buyerTotal: number | null = null;
    if (transportPayer === 'farmer') {
      buyerTotal = gross;
      farmerNet = tVal !== null && hVal !== null ? gross - tVal - hVal : null;
    } else if (transportPayer === 'buyer') {
      farmerNet = gross;
      buyerTotal = tVal !== null && hVal !== null ? gross + tVal + hVal : null;
    } else {
      const halfT = tVal !== null ? tVal / 2 : null;
      farmerNet = halfT !== null ? gross - halfT : null;
      buyerTotal = halfT !== null && hVal !== null ? gross + halfT + hVal : null;
    }
    return { kg, gross, farmerNet, buyerTotal };
  }, [quantity, unit, pricePerKg, transportPayer, transportState, transportCost, handlingState, handlingCost]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (quantity <= 0 || pricePerKg <= 0) {
      setErrorMsg('Quantity and price must be positive.');
      return;
    }
    setSubmitting(true);
    try {
      await submitMarketplaceOffer({
        request_id: match.request_id,
        variety: match.variety,
        quality_grade: match.quality_grade,
        quantity,
        unit,
        price_per_kg_inr: pricePerKg,
        transport_payer: transportPayer,
        transport_cost_state: transportState,
        transport_cost_inr:
          transportState === 'known' || transportState === 'estimated'
            ? Number(transportCost) || 0
            : null,
        handling_cost_state: handlingState,
        handling_cost_inr:
          handlingState === 'known' || handlingState === 'estimated'
            ? Number(handlingCost) || 0
            : null,
        delivery_preference: deliveryPref,
        proposed_date: proposedDate,
        message: message.trim(),
        idempotency_key: `off_${match.request_id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-800 uppercase">
              Request #{match.request_id} · {match.commodity}
            </span>
            <h2 className="text-lg font-bold text-slate-900 mt-1">
              Send Competitive Offer to {match.sender_display_name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close offer modal"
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

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity *</label>
              <input
                type="number"
                min={0.5}
                step="0.5"
                data-testid="offer-qty-input"
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as WeightUnit)}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 text-sm bg-white"
              >
                <option value="kg">kg</option>
                <option value="quintal">quintal</option>
                <option value="tonne">tonne</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Price (₹ / kg) *</label>
              <input
                type="number"
                min={0.5}
                step="0.5"
                data-testid="offer-price-input"
                value={pricePerKg}
                onChange={(e) => setPricePerKg(Number(e.target.value))}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Transport Payer</label>
              <select
                value={transportPayer}
                onChange={(e) => setTransportPayer(e.target.value as TransportPayer)}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 text-xs bg-white"
              >
                <option value="buyer">Buyer Pays Transport</option>
                <option value="farmer">Farmer Pays Transport</option>
                <option value="split">Split 50/50</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Transport Cost State</label>
              <select
                value={transportState}
                onChange={(e) => setTransportState(e.target.value as CostState)}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 text-xs bg-white"
              >
                <option value="known">Known Amount</option>
                <option value="estimated">Estimated Amount</option>
                <option value="none">No Transport Expense (₹0)</option>
                <option value="unknown">Unknown Expense</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Transport ₹</label>
              <input
                type="number"
                min={0}
                disabled={transportState === 'none' || transportState === 'unknown'}
                data-testid="offer-transport-input"
                value={transportState === 'none' ? '0' : transportState === 'unknown' ? '' : transportCost}
                onChange={(e) => setTransportCost(e.target.value)}
                placeholder={transportState === 'unknown' ? 'Unknown' : '0'}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 text-sm disabled:bg-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Handling Cost</label>
              <select
                value={handlingState}
                onChange={(e) => setHandlingState(e.target.value as CostState)}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 text-xs bg-white"
              >
                <option value="none">No Handling Cost (₹0)</option>
                <option value="known">Known Amount</option>
                <option value="unknown">Unknown</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Handling ₹</label>
              <input
                type="number"
                min={0}
                disabled={handlingState === 'none' || handlingState === 'unknown'}
                value={handlingState === 'none' ? '0' : handlingState === 'unknown' ? '' : handlingCost}
                onChange={(e) => setHandlingCost(e.target.value)}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 text-sm disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Fulfillment Date</label>
              <input
                type="date"
                value={proposedDate}
                onChange={(e) => setProposedDate(e.target.value)}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Delivery Preference</label>
            <select
              value={deliveryPref}
              onChange={(e) => setDeliveryPref(e.target.value)}
              className="w-full h-9 rounded-xl border border-slate-200 px-3 text-xs bg-white"
            >
              <option value="pickup">Buyer Pickup at Farm</option>
              <option value="delivery">Farmer Delivery</option>
              <option value="either">Flexible</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Optional Message</label>
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Morning pickup preferred, crates ready..."
              className="w-full h-9 rounded-xl border border-slate-200 px-3 text-sm"
            />
          </div>

          {/* Real-Time Financial Preview */}
          <div className="rounded-2xl bg-[#143325] text-white p-4 text-xs space-y-1.5">
            <div className="flex justify-between">
              <span>Gross Value ({preview.kg} kg × ₹{pricePerKg}/kg):</span>
              <span className="font-bold">₹{preview.gross.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between">
              <span>Est. Farmer Net Proceeds:</span>
              <span className="font-bold text-emerald-300">
                {preview.farmerNet !== null ? `₹${preview.farmerNet.toLocaleString('en-IN')}` : 'Incomplete (Unknown Cost)'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Est. Buyer Total Cost:</span>
              <span className="font-bold text-[#FFE2AD]">
                {preview.buyerTotal !== null ? `₹${preview.buyerTotal.toLocaleString('en-IN')}` : 'Incomplete (Unknown Cost)'}
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-testid="offer-submit-btn"
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#174D35] hover:bg-[#103D29] text-white text-xs font-bold cursor-pointer"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Submit Offer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
