import React, { useMemo, useState } from 'react';
import { AlertTriangle, Calculator, CheckCircle2, ChevronDown } from 'lucide-react';
import { LiveOffersBoard } from '@/components/marketplace/LiveOffersBoard';
import {
  BuyerOfferInput,
  evaluateAndRankOffers,
  formatPaiseToInr,
} from '@/utils/farmerMarketplace';

export const LiveOffersPage: React.FC = () => {
  // Interactive Net-Proceeds Comparison Sandbox (empty by default; user can add test rows)
  const [offers, setOffers] = useState<BuyerOfferInput[]>([]);
  const [buyerLabel, setBuyerLabel] = useState('Offer A');
  const [pricePerKg, setPricePerKg] = useState<number>(25);
  const [quantityKg, setQuantityKg] = useState<number>(1000);
  const [transportInr, setTransportInr] = useState<string>('1200');
  const [handlingInr, setHandlingInr] = useState<string>('300');

  const ranked = useMemo(() => evaluateAndRankOffers(offers), [offers]);

  const handleAddSimulationOffer = (e: React.FormEvent) => {
    e.preventDefault();
    if (pricePerKg <= 0 || quantityKg <= 0) return;
    const parsedTransport = transportInr.trim() === '' ? null : Number(transportInr);
    const parsedHandling = handlingInr.trim() === '' ? null : Number(handlingInr);

    setOffers((prev) => [
      ...prev,
      {
        offerId: `sim_${Date.now()}_${prev.length}`,
        buyerLabel: buyerLabel.trim() || `Offer ${prev.length + 1}`,
        buyerCategory: 'Comparison Scenario',
        offeredPricePerKgInr: pricePerKg,
        quantityKg,
        farmerPaidTransportInr: parsedTransport,
        applicableHandlingInr: parsedHandling,
        distanceKm: null,
        expiresAt: 'Local comparison only',
        status: 'pending',
      },
    ]);
    setBuyerLabel(`Offer ${String.fromCharCode(65 + offers.length + 1)}`);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <LiveOffersBoard role="farmer" />

      {/* Collapsible Standalone Net Proceeds Comparison Tool */}
      <details className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm group">
        <summary className="flex items-center justify-between cursor-pointer list-none">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-emerald-700" />
            <h2 className="text-sm font-bold text-slate-900">
              Offline Offer Net-Proceeds Comparison Calculator (Sandbox)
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

        <form onSubmit={handleAddSimulationOffer} className="grid grid-cols-2 sm:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Offer Label</label>
            <input
              type="text"
              value={buyerLabel}
              onChange={(e) => setBuyerLabel(e.target.value)}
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
              onChange={(e) => setPricePerKg(Number(e.target.value))}
              className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Qty (kg)</label>
            <input
              type="number"
              min={1}
              value={quantityKg}
              onChange={(e) => setQuantityKg(Number(e.target.value))}
              className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Transport ₹ (blank if unknown)
            </label>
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
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Handling ₹ (blank if unknown)
            </label>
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
                  <th className="py-2 pr-3">Offer</th>
                  <th className="py-2 pr-3 text-right">Price/kg</th>
                  <th className="py-2 pr-3 text-right">Gross</th>
                  <th className="py-2 pr-3 text-right">Transport</th>
                  <th className="py-2 pr-3 text-right">Handling</th>
                  <th className="py-2 text-right">Est. Net Proceeds</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ranked.map((o) => (
                  <tr key={o.offerId} className={o.isBestNetProceeds ? 'bg-emerald-50/70' : ''}>
                    <td className="py-2.5 pr-3 font-bold">#{o.rank}</td>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">
                      <div className="flex items-center gap-1.5">
                        <span>{o.buyerLabel}</span>
                        {o.isBestNetProceeds && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-700 text-white text-[10px]">
                            <CheckCircle2 className="w-3 h-3" /> Best Net
                          </span>
                        )}
                        {o.hasUnknownCosts && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px]">
                            <AlertTriangle className="w-3 h-3" /> Unknown Cost
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">₹{o.offeredPricePerKgInr}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{formatPaiseToInr(o.grossAmountPaise)}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">
                      {o.transportCostPaise !== null ? formatPaiseToInr(o.transportCostPaise) : 'Unknown'}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">
                      {o.handlingCostPaise !== null ? formatPaiseToInr(o.handlingCostPaise) : 'Unknown'}
                    </td>
                    <td className="py-2.5 text-right font-extrabold tabular-nums text-emerald-900">
                      {o.netProceedsPaise !== null
                        ? formatPaiseToInr(o.netProceedsPaise)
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
