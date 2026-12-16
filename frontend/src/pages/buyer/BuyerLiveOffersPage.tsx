import React, { useMemo, useState } from 'react';
import { AlertTriangle, Calculator, CheckCircle2, ChevronDown } from 'lucide-react';
import { LiveOffersBoard } from '@/components/marketplace/LiveOffersBoard';
import {
  evaluateAndRankFarmerOffers,
  FarmerOfferInput,
  formatPaiseToInr,
} from '@/utils/buyerMarketplace';

export const BuyerLiveOffersPage: React.FC = () => {
  const [offers, setOffers] = useState<FarmerOfferInput[]>([]);
  const [farmerLabel, setFarmerLabel] = useState('Farmer Offer A');
  const [pricePerKg, setPricePerKg] = useState<number>(25);
  const [availableQtyKg, setAvailableQtyKg] = useState<number>(500);
  const [requestedQtyKg, setRequestedQtyKg] = useState<number>(500);
  const [transportInr, setTransportInr] = useState<string>('800');
  const [handlingInr, setHandlingInr] = useState<string>('200');

  const ranked = useMemo(() => evaluateAndRankFarmerOffers(offers), [offers]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (pricePerKg <= 0 || availableQtyKg <= 0 || requestedQtyKg <= 0) return;
    const parsedTransport = transportInr.trim() === '' ? null : Number(transportInr);
    const parsedHandling = handlingInr.trim() === '' ? null : Number(handlingInr);

    setOffers((prev) => [
      ...prev,
      {
        offerId: `boff_${Date.now()}_${prev.length}`,
        farmerLabel: farmerLabel.trim() || `Farmer Offer ${prev.length + 1}`,
        offeredProduct: 'Tomato',
        offeredPricePerKgInr: pricePerKg,
        availableQuantityKg: availableQtyKg,
        requestedQuantityKg: requestedQtyKg,
        buyerPaidTransportInr: parsedTransport,
        handlingChargesInr: parsedHandling,
        distanceKm: null,
        expiresAt: 'Local comparison only',
        status: 'pending',
      },
    ]);
    setFarmerLabel(`Farmer Offer ${String.fromCharCode(65 + offers.length + 1)}`);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <LiveOffersBoard role="buyer" />

      {/* Collapsible Standalone Smart Total-Purchase-Cost Comparison Calculator */}
      <details className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm group">
        <summary className="flex items-center justify-between cursor-pointer list-none">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-emerald-700" />
            <h2 className="text-sm font-bold text-slate-900">
              Offline Farmer Offer Comparison Calculator (Sandbox)
            </h2>
          </div>
          <ChevronDown className="w-4 h-4 text-slate-500 group-open:rotate-180 transition-transform" />
        </summary>
        <div className="pt-4 space-y-4">
          {offers.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setOffers([])}
                className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
              >
                Clear Comparison
              </button>
            </div>
          )}

        <form onSubmit={handleAdd} className="grid grid-cols-2 sm:grid-cols-7 gap-2.5 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Offer Label</label>
            <input
              type="text"
              value={farmerLabel}
              onChange={(e) => setFarmerLabel(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Price (₹/kg)</label>
            <input
              type="number"
              min={0.5}
              step="0.5"
              value={pricePerKg}
              onChange={(e) => setPricePerKg(Math.max(0.5, Number(e.target.value) || 0))}
              className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Avail (kg)</label>
            <input
              type="number"
              min={1}
              value={availableQtyKg}
              onChange={(e) => setAvailableQtyKg(Math.max(1, Number(e.target.value) || 1))}
              className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Req (kg)</label>
            <input
              type="number"
              min={1}
              value={requestedQtyKg}
              onChange={(e) => setRequestedQtyKg(Math.max(1, Number(e.target.value) || 1))}
              className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Transport ₹</label>
            <input
              type="number"
              min={0}
              value={transportInr}
              onChange={(e) => setTransportInr(e.target.value)}
              placeholder="Unknown"
              className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Handling ₹</label>
            <input
              type="number"
              min={0}
              value={handlingInr}
              onChange={(e) => setHandlingInr(e.target.value)}
              placeholder="Unknown"
              className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
          </div>
          <button
            type="submit"
            className="h-9 rounded-lg bg-[#174D35] hover:bg-[#103D29] text-white text-xs font-bold px-3 cursor-pointer"
          >
            Add & Rank
          </button>
        </form>

        {ranked.length > 0 && (
          <div className="overflow-x-auto pt-2">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <th className="py-2 pr-3">Rank</th>
                  <th className="py-2 pr-3">Farmer Offer</th>
                  <th className="py-2 pr-3 text-right">Fulfillment</th>
                  <th className="py-2 pr-3 text-right">Price/kg</th>
                  <th className="py-2 pr-3 text-right">Product Cost</th>
                  <th className="py-2 pr-3 text-right">Transport</th>
                  <th className="py-2 pr-3 text-right">Handling</th>
                  <th className="py-2 text-right">Total Purchase Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ranked.map((o) => (
                  <tr key={o.offerId} className={o.isLowestTotalCost ? 'bg-emerald-50/70' : ''}>
                    <td className="py-2.5 pr-3 font-bold">#{o.rank}</td>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{o.farmerLabel}</span>
                        {o.isLowestTotalCost && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-700 text-white text-[10px]">
                            <CheckCircle2 className="w-3 h-3" /> Lowest Total Cost
                          </span>
                        )}
                        {o.fulfillmentStatus === 'partial' && (
                          <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-semibold">
                            Partial ({o.purchasedQuantityKg}/{o.requestedQuantityKg} kg)
                          </span>
                        )}
                        {o.hasUnknownCosts && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px]">
                            <AlertTriangle className="w-3 h-3" /> Unknown Cost
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-right capitalize">{o.fulfillmentStatus}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">₹{o.offeredPricePerKgInr}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{formatPaiseToInr(o.productCostPaise)}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">
                      {o.transportCostPaise !== null ? formatPaiseToInr(o.transportCostPaise) : 'Unknown'}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">
                      {o.handlingCostPaise !== null ? formatPaiseToInr(o.handlingCostPaise) : 'Unknown'}
                    </td>
                    <td className="py-2.5 text-right font-extrabold tabular-nums text-emerald-900">
                      {o.totalPurchaseCostPaise !== null
                        ? formatPaiseToInr(o.totalPurchaseCostPaise)
                        : 'Incomplete (Unknown Cost)'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </div>
      </details>
    </div>
  );
};
