import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MapPin,
  Search,
  ShoppingBag,
  Store,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { fetchLiveMarketBoard, LiveBoardRecord } from '@/services/marketService';
import { MatchingSearchPanel } from '@/components/marketplace/MatchingSearchPanel';
import {
  cancelMarketplaceRequest,
  createBuyRequest,
  createListingInquiry,
  expandRequestRadius,
  fetchMyRequests,
  ProductListing,
  RequestMatchingResponse,
  runRequestMatching,
  TradeRequestRecord,
} from '@/services/marketplaceService';
import {
  BuyRequestDraft,
  COMMODITY_CATALOG,
  formatPaiseToInr,
  toKilograms,
  toQuintals,
  validateBuyRequestForm,
} from '@/utils/buyerMarketplace';
import {
  DeliveryPreference,
  inrToPaise,
  SearchRadiusKm,
  WeightUnit,
} from '@/utils/farmerMarketplace';

const GRADES = ['Any Quality', 'Grade A (Premium)', 'Grade B (Standard FAQ)'];
const RADII: SearchRadiusKm[] = [5, 10, 25, 50];

interface BuyProductsPageProps {
  prefillListing?: ProductListing | null;
  onClearPrefill?: () => void;
}

export const BuyProductsPage: React.FC<BuyProductsPageProps> = ({
  prefillListing,
  onClearPrefill,
}) => {
  const { user } = useAuth();
  const [form, setForm] = useState<BuyRequestDraft>({
    commodity: prefillListing?.commodity || user?.preferences.preferred_commodity || 'Tomato',
    variety: prefillListing?.variety || '',
    requiredQuantity: prefillListing ? Math.max(prefillListing.min_order_qty_kg, 10) : 5,
    unit: 'kg',
    preferredPricePerKg: prefillListing?.price_per_kg_inr ?? 25,
    maxTotalBudgetInr: '',
    qualityGrade: prefillListing?.quality_grade || 'Any Quality',
    requiredDate: new Date().toISOString().slice(0, 10),
    purchaseLocation: user?.buyer_profile?.district || '',
    deliveryPreference: (prefillListing?.delivery_preference as DeliveryPreference) || 'either',
    radiusKm: 25,
    expiresAt: '',
    allowPartialFulfillment: true,
    notes: '',
  });

  useEffect(() => {
    if (prefillListing) {
      setForm((prev) => ({
        ...prev,
        commodity: prefillListing.commodity,
        variety: prefillListing.variety || '',
        requiredQuantity: Math.max(prefillListing.min_order_qty_kg, 10),
        unit: 'kg',
        preferredPricePerKg: prefillListing.price_per_kg_inr,
        qualityGrade: prefillListing.quality_grade || 'Any Quality',
        deliveryPreference: (prefillListing.delivery_preference as DeliveryPreference) || 'either',
      }));
    }
  }, [prefillListing]);

  useEffect(() => {
    const raw = sessionStorage.getItem('agripulse_ai_request_draft');
    if (!raw) return;
    try {
      const d = JSON.parse(raw) as Record<string, unknown>;
      if (d.request_type === 'buy') {
        sessionStorage.removeItem('agripulse_ai_request_draft');
        setForm((prev) => ({
          ...prev,
          commodity: typeof d.commodity === 'string' && d.commodity ? d.commodity : prev.commodity,
          requiredQuantity: typeof d.quantity === 'number' && d.quantity > 0 ? d.quantity : prev.requiredQuantity,
          unit: (d.unit === 'kg' || d.unit === 'quintal' || d.unit === 'tonne') ? d.unit : prev.unit,
          preferredPricePerKg: typeof d.expected_price_per_kg_inr === 'number' ? d.expected_price_per_kg_inr : prev.preferredPricePerKg,
          maxTotalBudgetInr: typeof d.max_total_budget_inr === 'number' ? d.max_total_budget_inr : prev.maxTotalBudgetInr,
          purchaseLocation: typeof d.district === 'string' && d.district ? d.district : prev.purchaseLocation,
        }));
      }
    } catch {
      // ignore invalid draft
    }
  }, []);

  const [estTransportInr, setEstTransportInr] = useState<string>('');
  const [errors, setErrors] = useState<Partial<Record<keyof BuyRequestDraft, string>>>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [publishedMsg, setPublishedMsg] = useState<string | null>(null);
  const [activeMatching, setActiveMatching] = useState<{
    req: TradeRequestRecord;
    matching: RequestMatchingResponse;
  } | null>(null);
  const [matchingBusy, setMatchingBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [myRequests, setMyRequests] = useState<TradeRequestRecord[]>([]);
  const [mandiRef, setMandiRef] = useState<LiveBoardRecord[]>([]);
  const [mandiSource, setMandiSource] = useState<string>('AGMARKNET via data.gov.in');
  const [mandiLoading, setMandiLoading] = useState(false);

  const loadMyRequests = async () => {
    try {
      const items = await fetchMyRequests('buy');
      setMyRequests(items);
    } catch {
      // ignore if offline
    }
  };

  useEffect(() => {
    void loadMyRequests();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setMandiLoading(true);
    fetchLiveMarketBoard(
      { state: 'Karnataka', commodity: form.commodity, limit: 6 },
      controller.signal
    ).then((res) => {
      if (controller.signal.aborted) return;
      if (res.ok && res.data.records.length > 0) {
        setMandiRef(res.data.records.slice(0, 3));
        setMandiSource(res.data.source || 'AGMARKNET via data.gov.in');
      } else {
        setMandiRef([]);
      }
      setMandiLoading(false);
    });
    return () => controller.abort();
  }, [form.commodity]);

  const qtyNum = Number(form.requiredQuantity) || 0;
  const priceNum = Number(form.preferredPricePerKg) || 0;
  const totalKg = useMemo(() => toKilograms(qtyNum, form.unit), [qtyNum, form.unit]);
  const totalQuintals = useMemo(() => toQuintals(qtyNum, form.unit), [qtyNum, form.unit]);
  const productCostPaise = useMemo(
    () => (totalKg > 0 && priceNum > 0 ? Math.round(inrToPaise(priceNum) * totalKg) : 0),
    [totalKg, priceNum]
  );
  const hasTransportEst = estTransportInr.trim() !== '' && Number(estTransportInr) >= 0;
  const transportPaise = hasTransportEst ? inrToPaise(Number(estTransportInr)) : null;
  const totalCostPaise = productCostPaise + (transportPaise ?? 0);

  const maxBudgetNum = form.maxTotalBudgetInr === '' ? null : Number(form.maxTotalBudgetInr);
  const budgetDiffPaise =
    maxBudgetNum !== null && Number.isFinite(maxBudgetNum)
      ? inrToPaise(maxBudgetNum) - totalCostPaise
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError(null);
    setPublishedMsg(null);
    const errs = validateBuyRequestForm(form);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      const idem = `buy_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      if (prefillListing) {
        const res = await createListingInquiry({
          related_listing_id: prefillListing.listing_id,
          commodity: form.commodity,
          variety: form.variety,
          required_quantity: qtyNum,
          unit: form.unit,
          preferred_price_per_kg_inr: priceNum,
          required_date: form.requiredDate,
          purchase_location: form.purchaseLocation,
          delivery_preference: form.deliveryPreference,
          notes: form.notes,
          idempotency_key: idem,
        });
        setPublishedMsg(res.message);
        onClearPrefill?.();
      } else {
        const res = await createBuyRequest({
          commodity: form.commodity,
          variety: form.variety,
          required_quantity: qtyNum,
          unit: form.unit,
          preferred_price_per_kg_inr: priceNum,
          max_total_budget_inr: maxBudgetNum,
          quality_grade: form.qualityGrade,
          required_date: form.requiredDate,
          district: user?.buyer_profile?.district || 'Karnataka',
          purchase_location: form.purchaseLocation,
          radius_km: form.radiusKm,
          delivery_preference: form.deliveryPreference,
          allow_partial_fulfillment: form.allowPartialFulfillment,
          expires_at: form.expiresAt || null,
          notes: form.notes,
          status: 'open',
          idempotency_key: idem,
        });
        setPublishedMsg(res.message);
        if (res.matching) {
          setActiveMatching({ req: res.request, matching: res.matching });
        }
      }
      await loadMyRequests();
    } catch (err) {
      setApiError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (requestId: number) => {
    setApiError(null);
    try {
      await cancelMarketplaceRequest(requestId);
      if (activeMatching?.req.request_id === requestId) {
        setActiveMatching(null);
      }
      await loadMyRequests();
    } catch (err) {
      setApiError((err as Error).message);
    }
  };

  const handleRefreshMatch = async (requestId: number) => {
    setMatchingBusy(true);
    try {
      const m = await runRequestMatching(requestId);
      setActiveMatching((prev) => (prev ? { ...prev, matching: m } : null));
    } catch (err) {
      setApiError((err as Error).message);
    } finally {
      setMatchingBusy(false);
    }
  };

  const handleExpandRadius = async (requestId: number, nextRadiusKm: number) => {
    setMatchingBusy(true);
    try {
      const m = await expandRequestRadius(requestId, nextRadiusKm);
      setActiveMatching((prev) =>
        prev
          ? {
              req: { ...prev.req, search_radius_km: nextRadiusKm },
              matching: m,
            }
          : null
      );
      await loadMyRequests();
    } catch (err) {
      setApiError((err as Error).message);
    } finally {
      setMatchingBusy(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {prefillListing && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Direct Inquiry for Listing #{prefillListing.listing_id}:</strong>{' '}
            {prefillListing.product_name} ({prefillListing.unallocated_qty_kg} kg available · Min order{' '}
            {prefillListing.min_order_qty_kg} kg @ ₹{prefillListing.price_per_kg_inr}/kg)
          </span>
          <button
            type="button"
            onClick={() => onClearPrefill?.()}
            className="text-xs font-bold text-emerald-800 hover:underline cursor-pointer"
          >
            Switch to General Purchase Request
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="lg:col-span-8 rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm space-y-5"
        >
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-800">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                {prefillListing ? 'Send Direct Purchase Inquiry' : 'Create Purchase Request'}
              </h1>
              <p className="text-xs text-slate-500">
                Supports both household quantities and bulk business orders
              </p>
            </div>
          </div>

          {publishedMsg && (
            <div
              role="status"
              data-testid="buy-form-validated-notice"
              className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 flex items-start gap-2.5"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
              <span>{publishedMsg}</span>
            </div>
          )}

          {apiError && (
            <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700">
              {apiError}
            </div>
          )}

          {Object.keys(errors).length > 0 && (
            <div
              role="alert"
              data-testid="buy-form-error-banner"
              className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700 flex items-center gap-2"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Please fix the highlighted fields below before continuing.</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="buy-commodity" className="block text-xs font-semibold text-slate-700 mb-1">
                Commodity *
              </label>
              <select
                id="buy-commodity"
                disabled={Boolean(prefillListing)}
                value={form.commodity}
                onChange={(e) => setForm({ ...form, commodity: e.target.value })}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm bg-white disabled:bg-slate-50"
              >
                {COMMODITY_CATALOG.map((c) => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="buy-variety" className="block text-xs font-semibold text-slate-700 mb-1">
                Variety (Optional)
              </label>
              <input
                id="buy-variety"
                type="text"
                value={form.variety}
                onChange={(e) => setForm({ ...form, variety: e.target.value })}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label htmlFor="buy-grade" className="block text-xs font-semibold text-slate-700 mb-1">
                Quality Requirement
              </label>
              <select
                id="buy-grade"
                value={form.qualityGrade}
                onChange={(e) => setForm({ ...form, qualityGrade: e.target.value })}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm bg-white"
              >
                {GRADES.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="buy-quantity" className="block text-xs font-semibold text-slate-700 mb-1">
                Required Quantity *
              </label>
              <input
                id="buy-quantity"
                type="number"
                min={0.5}
                step="0.5"
                value={form.requiredQuantity}
                onChange={(e) =>
                  setForm({
                    ...form,
                    requiredQuantity: e.target.value === '' ? '' : Number(e.target.value),
                  })
                }
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
              {errors.requiredQuantity && (
                <p className="text-[11px] text-red-600 mt-1">{errors.requiredQuantity}</p>
              )}
            </div>

            <div>
              <label htmlFor="buy-unit" className="block text-xs font-semibold text-slate-700 mb-1">
                Unit *
              </label>
              <select
                id="buy-unit"
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value as WeightUnit })}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm bg-white"
              >
                <option value="kg">Kilograms (kg)</option>
                <option value="quintal">Quintals (100 kg)</option>
                <option value="tonne">Tonnes (1,000 kg)</option>
              </select>
            </div>

            <div>
              <label htmlFor="buy-price-kg" className="block text-xs font-semibold text-slate-700 mb-1">
                Preferred Price (₹ / kg) *
              </label>
              <input
                id="buy-price-kg"
                type="number"
                min={0.5}
                step="0.5"
                value={form.preferredPricePerKg}
                onChange={(e) =>
                  setForm({
                    ...form,
                    preferredPricePerKg: e.target.value === '' ? '' : Number(e.target.value),
                  })
                }
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
              {errors.preferredPricePerKg && (
                <p className="text-[11px] text-red-600 mt-1">{errors.preferredPricePerKg}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="buy-max-budget" className="block text-xs font-semibold text-slate-700 mb-1">
                Max Total Budget (₹)
              </label>
              <input
                id="buy-max-budget"
                type="number"
                min={1}
                value={form.maxTotalBudgetInr}
                onChange={(e) =>
                  setForm({
                    ...form,
                    maxTotalBudgetInr: e.target.value === '' ? '' : Number(e.target.value),
                  })
                }
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
              {errors.maxTotalBudgetInr && (
                <p className="text-[11px] text-red-600 mt-1">{errors.maxTotalBudgetInr}</p>
              )}
            </div>

            <div>
              <label htmlFor="buy-transport-est" className="block text-xs font-semibold text-slate-700 mb-1">
                Est. Transport (₹, Optional)
              </label>
              <input
                id="buy-transport-est"
                type="number"
                min={0}
                value={estTransportInr}
                onChange={(e) => setEstTransportInr(e.target.value)}
                placeholder="Blank if unknown"
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label htmlFor="buy-req-date" className="block text-xs font-semibold text-slate-700 mb-1">
                Required Date
              </label>
              <input
                id="buy-req-date"
                type="date"
                value={form.requiredDate}
                onChange={(e) => setForm({ ...form, requiredDate: e.target.value })}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="buy-location" className="block text-xs font-semibold text-slate-700 mb-1">
                Approximate Location *
              </label>
              <div className="relative">
                <MapPin className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                <input
                  id="buy-location"
                  type="text"
                  value={form.purchaseLocation}
                  onChange={(e) => setForm({ ...form, purchaseLocation: e.target.value })}
                  placeholder="District / Town / Area"
                  className="w-full h-10 rounded-xl border border-slate-200 pl-9 pr-3 text-sm"
                />
              </div>
              {errors.purchaseLocation && (
                <p className="text-[11px] text-red-600 mt-1">{errors.purchaseLocation}</p>
              )}
            </div>

            <div>
              <label htmlFor="buy-delivery" className="block text-xs font-semibold text-slate-700 mb-1">
                Pickup / Delivery
              </label>
              <select
                id="buy-delivery"
                value={form.deliveryPreference}
                onChange={(e) =>
                  setForm({ ...form, deliveryPreference: e.target.value as DeliveryPreference })
                }
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm bg-white"
              >
                <option value="pickup">Buyer Pickup at Farm</option>
                <option value="delivery">Farmer Delivery to Buyer</option>
                <option value="either">Flexible</option>
              </select>
            </div>

            <div>
              <label htmlFor="buy-expiry" className="block text-xs font-semibold text-slate-700 mb-1">
                Optional Expiry
              </label>
              <input
                id="buy-expiry"
                type="date"
                value={form.expiresAt}
                onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">Search Radius</span>
            <div className="flex flex-wrap gap-2">
              {RADII.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setForm({ ...form, radiusKm: r })}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                    form.radiusKm === r
                      ? 'bg-[#174D35] text-white border-[#174D35]'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {r} km
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="buy-notes" className="block text-xs font-semibold text-slate-700 mb-1">
              Optional Notes
            </label>
            <textarea
              id="buy-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full rounded-xl border border-slate-200 p-3 text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              data-testid="buy-find-farmers-submit"
              className="inline-flex items-center gap-2 rounded-full bg-[#174D35] hover:bg-[#103D29] px-6 py-3 text-sm font-bold text-white shadow-md cursor-pointer"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              {prefillListing ? 'Send Direct Purchase Inquiry' : 'Publish Purchase Request'}
            </button>
          </div>
        </form>

        {/* Right: Cost Breakdown & Mandi Reference */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-3xl bg-[#143325] text-white p-5 shadow-md space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
              Estimated Total Purchase Cost
            </div>
            <div className="text-3xl font-extrabold tabular-nums" data-testid="buy-total-cost">
              {formatPaiseToInr(totalCostPaise)}
            </div>
            <div className="border-t border-white/15 pt-3 space-y-1.5 text-xs text-emerald-100/90">
              <div className="flex justify-between">
                <span>Normalized Quantity:</span>
                <span className="font-bold tabular-nums">
                  {totalKg.toLocaleString('en-IN')} kg ({totalQuintals.toFixed(2)} q)
                </span>
              </div>
              <div className="flex justify-between">
                <span>Est. Product Cost:</span>
                <span className="font-bold tabular-nums">{formatPaiseToInr(productCostPaise)}</span>
              </div>
              <div className="flex justify-between">
                <span>Est. Transport Cost:</span>
                <span className="font-bold tabular-nums">
                  {transportPaise !== null ? formatPaiseToInr(transportPaise) : 'Unknown / Not entered'}
                </span>
              </div>
              {budgetDiffPaise !== null && (
                <div className="flex justify-between pt-1 border-t border-white/10">
                  <span>{budgetDiffPaise >= 0 ? 'Budget Remaining:' : 'Budget Exceeded By:'}</span>
                  <span
                    className={`font-extrabold tabular-nums ${
                      budgetDiffPaise >= 0 ? 'text-emerald-300' : 'text-red-300'
                    }`}
                  >
                    {formatPaiseToInr(Math.abs(budgetDiffPaise))}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-3xl bg-white border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <Store className="h-4 w-4 text-emerald-700" />
              <h2 className="text-sm font-bold text-slate-900">Wholesale {form.commodity} Reference</h2>
            </div>
            <p className="text-[11px] text-slate-500">Source: {mandiSource}</p>
            {mandiLoading ? (
              <p className="text-xs text-slate-500">Checking AGMARKNET feed...</p>
            ) : mandiRef.length === 0 ? (
              <p className="text-xs text-slate-500">No recent AGMARKNET records found.</p>
            ) : (
              <div className="space-y-2">
                {mandiRef.map((r, i) => (
                  <div key={`${r.market}-${i}`} className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <div className="flex justify-between text-xs font-bold text-slate-900">
                      <span>{r.market}</span>
                      <span className="text-emerald-800">₹{(Number(r.modal_price) / 100).toFixed(2)}/kg</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-500 mt-0.5">
                      <span>Modal: ₹{Number(r.modal_price).toLocaleString('en-IN')}/q</span>
                      <span>{r.report_date}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {activeMatching && (
        <MatchingSearchPanel
          role="buyer"
          commodity={activeMatching.req.commodity}
          quantityLabel={`${activeMatching.req.requested_qty_kg} kg`}
          locationLabel={activeMatching.req.location_label}
          radiusKm={activeMatching.req.search_radius_km}
          matching={activeMatching.matching}
          loading={matchingBusy}
          onRefresh={() => void handleRefreshMatch(activeMatching.req.request_id)}
          onExpandRadius={(r) => void handleExpandRadius(activeMatching.req.request_id, r)}
          onCancelRequest={() => void handleCancel(activeMatching.req.request_id)}
        />
      )}

      {/* Buyer's Published Requests & Direct Inquiries */}
      <section className="rounded-3xl bg-white border border-slate-200 p-5 shadow-sm space-y-3">
        <h2 className="text-sm font-bold text-slate-900">My Purchase Requests & Inquiries ({myRequests.length})</h2>
        {myRequests.length === 0 ? (
          <p className="text-xs text-slate-500">No purchase requests created yet.</p>
        ) : (
          <div className="space-y-2.5">
            {myRequests.map((req) => (
              <div
                key={req.request_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">
                      #{req.request_id} · {req.commodity} ({req.requested_qty_kg} kg)
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        req.status === 'open'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {req.status}
                    </span>
                    {req.related_listing_id && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
                        Listing #{req.related_listing_id} Inquiry
                      </span>
                    )}
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    Preferred: ₹{req.expected_price_per_kg_inr}/kg · {req.location_label}
                  </div>
                </div>
                {req.status === 'open' && (
                  <button
                    type="button"
                    onClick={() => void handleCancel(req.request_id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-red-200 text-red-600 font-semibold hover:bg-red-50 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Cancel
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
