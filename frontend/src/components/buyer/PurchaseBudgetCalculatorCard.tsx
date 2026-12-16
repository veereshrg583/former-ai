import React, { useMemo, useState } from 'react';
import { AlertTriangle, Calculator, CheckCircle2 } from 'lucide-react';
import {
  calculatePurchaseBudget,
  COMMODITY_CATALOG,
  formatPaiseToInr,
} from '@/utils/buyerMarketplace';
import { WeightUnit } from '@/utils/farmerMarketplace';

export const PurchaseBudgetCalculatorCard: React.FC = () => {
  const [commodity, setCommodity] = useState('Tomato');
  const [availableBudgetInr, setAvailableBudgetInr] = useState<number>(1000);
  const [pricePerKgInr, setPricePerKgInr] = useState<number>(25);
  const [transportInr, setTransportInr] = useState<number>(50);
  const [additionalInr, setAdditionalInr] = useState<number>(0);
  const [requestedQty, setRequestedQty] = useState<number>(30);
  const [unit, setUnit] = useState<WeightUnit>('kg');

  const result = useMemo(
    () =>
      calculatePurchaseBudget({
        availableBudgetInr,
        pricePerKgInr,
        transportInr,
        additionalInr,
        requestedQty,
        unit,
      }),
    [availableBudgetInr, pricePerKgInr, transportInr, additionalInr, requestedQty, unit]
  );

  return (
    <section className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-800">
            <Calculator className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Purchase Budget Calculator</h2>
            <p className="text-[11px] text-slate-500">
              Standalone estimate — works independently of live farmer matching
            </p>
          </div>
        </div>
        <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600">
          Estimated Values Only
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Commodity</label>
          <select
            value={commodity}
            onChange={(e) => setCommodity(e.target.value)}
            className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs bg-white"
          >
            {COMMODITY_CATALOG.map((c) => (
              <option key={c.id} value={c.name}>{c.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Available Budget (₹)
          </label>
          <input
            type="number"
            min={0}
            data-testid="budget-calc-budget"
            value={availableBudgetInr}
            onChange={(e) => setAvailableBudgetInr(Math.max(0, Number(e.target.value) || 0))}
            className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Est. Price (₹ / kg)
          </label>
          <input
            type="number"
            min={0.5}
            step="0.5"
            data-testid="budget-calc-price"
            value={pricePerKgInr}
            onChange={(e) => setPricePerKgInr(Math.max(0, Number(e.target.value) || 0))}
            className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Transport Expense (₹)
          </label>
          <input
            type="number"
            min={0}
            data-testid="budget-calc-transport"
            value={transportInr}
            onChange={(e) => setTransportInr(Math.max(0, Number(e.target.value) || 0))}
            className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Additional / Handling (₹)
          </label>
          <input
            type="number"
            min={0}
            value={additionalInr}
            onChange={(e) => setAdditionalInr(Math.max(0, Number(e.target.value) || 0))}
            className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Planned Qty
          </label>
          <input
            type="number"
            min={0}
            step="0.5"
            data-testid="budget-calc-qty"
            value={requestedQty}
            onChange={(e) => setRequestedQty(Math.max(0, Number(e.target.value) || 0))}
            className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Unit</label>
          <select
            value={unit}
            onChange={(e) => setUnit(e.target.value as WeightUnit)}
            className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-xs bg-white"
          >
            <option value="kg">Kilograms (kg)</option>
            <option value="quintal">Quintals (100 kg)</option>
            <option value="tonne">Tonnes (1,000 kg)</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
          <div className="text-[11px] text-emerald-800 font-semibold">Max Affordable Qty</div>
          <div className="text-lg font-extrabold text-emerald-950 tabular-nums" data-testid="budget-calc-max-kg">
            {result.maxAffordableKg.toLocaleString('en-IN')} kg
          </div>
          <div className="text-[10px] text-emerald-700">
            ({result.maxAffordableQuintals.toFixed(2)} q of {commodity})
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
          <div className="text-[11px] text-slate-600 font-semibold">Est. Product Expense</div>
          <div className="text-lg font-extrabold text-slate-900 tabular-nums">
            {formatPaiseToInr(result.estimatedProductPaise)}
          </div>
          <div className="text-[10px] text-slate-500">
            For {result.requestedKg.toLocaleString('en-IN')} kg
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
          <div className="text-[11px] text-slate-600 font-semibold">Total Est. Expense</div>
          <div className="text-lg font-extrabold text-slate-900 tabular-nums" data-testid="budget-calc-total">
            {formatPaiseToInr(result.totalEstimatedPaise)}
          </div>
          <div className="text-[10px] text-slate-500">Product + transport + handling</div>
        </div>

        <div
          className={`rounded-xl border p-3 ${
            result.exceedsBudget
              ? 'bg-red-50 border-red-200'
              : 'bg-emerald-50/70 border-emerald-200'
          }`}
        >
          <div
            className={`text-[11px] font-semibold flex items-center gap-1 ${
              result.exceedsBudget ? 'text-red-800' : 'text-emerald-800'
            }`}
          >
            {result.exceedsBudget ? (
              <AlertTriangle className="w-3.5 h-3.5" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            <span>{result.exceedsBudget ? 'Exceeds Budget By' : 'Remaining Budget'}</span>
          </div>
          <div
            className={`text-lg font-extrabold tabular-nums ${
              result.exceedsBudget ? 'text-red-900' : 'text-emerald-900'
            }`}
            data-testid="budget-calc-remaining"
          >
            {formatPaiseToInr(Math.abs(result.remainingBudgetPaise))}
          </div>
        </div>
      </div>
    </section>
  );
};
