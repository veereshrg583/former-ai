import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MapPin,
  Search,
  Sprout,
  Store,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { fetchLiveMarketBoard, LiveBoardRecord } from '@/services/marketService';
import { MatchingSearchPanel } from '@/components/marketplace/MatchingSearchPanel';
import {
  cancelMarketplaceRequest,
  createSellRequest,
  expandRequestRadius,
  fetchFarmerListings,
  fetchMyRequests,
  ProductListing,
  RequestMatchingResponse,
  runRequestMatching,
  TradeRequestRecord,
} from '@/services/marketplaceService';
import {
  calculateGrossValuePaise,
  DeliveryPreference,
  formatPaiseToInr,
  SearchRadiusKm,
  SellRequestDraft,
  toKilograms,
  toQuintals,
  validateSellRequestForm,
  WeightUnit,
} from '@/utils/farmerMarketplace';

const COMMODITIES = ['Tomato', 'Onion', 'Potato', 'Maize', 'Chilli', 'Paddy', 'Garlic', 'Ginger'];
const GRADES = ['Grade A (Premium)', 'Grade B (Standard FAQ)', 'Mixed / Unsorted'];
const RADII: SearchRadiusKm[] = [5, 10, 25, 50];

export const SellProductsPage: React.FC = () => {
  const { user } = useAuth();
  const defaultLocation =
    [user?.farmer_profile?.taluk_or_village, user?.farmer_profile?.district]
      .filter(Boolean)
      .join(', ') || '';

  const [linkedListingId, setLinkedListingId] = useState<number | ''>('');
  const [myListings, setMyListings] = useState<ProductListing[]>([]);
  const [myRequests, setMyRequests] = useState<TradeRequestRecord[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const [form, setForm] = useState<SellRequestDraft>({
    commodity: user?.preferences.preferred_commodity ?? 'Tomato',
    productName: 'Fresh Farm Harvest',
    variety: '',
    quantity: 10,
    unit: 'quintal',
    expectedPricePerKg: 24,
    minAcceptablePricePerKg: '',
    qualityGrade: 'Grade A (Premium)',
    harvestDate: new Date().toISOString().slice(0, 10),
    availableQuantity: 10,
    photoNames: [],
    pickupLocation: defaultLocation,
    deliveryPreference: 'either',
    radiusKm: 25,
    expiresAt: '',
  });

  const [errors, setErrors] = useState<Partial<Record<keyof SellRequestDraft, string>>>({});
  const [publishedNotice, setPublishedNotice] = useState<string | null>(null);
  const [activeMatching, setActiveMatching] = useState<{
    req: TradeRequestRecord;
    matching: RequestMatchingResponse;
  } | null>(null);
  const [matchingBusy, setMatchingBusy] = useState(false);
  const [mandiRef, setMandiRef] = useState<LiveBoardRecord[]>([]);
  const [mandiLoading, setMandiLoading] = useState(false);

  useEffect(() => {
    const raw = sessionStorage.getItem('agripulse_ai_request_draft');
    if (!raw) return;
    try {
      const d = JSON.parse(raw) as Record<string, unknown>;
      if (d.request_type === 'sell') {
        sessionStorage.removeItem('agripulse_ai_request_draft');
        setForm((prev) => ({
          ...prev,
          commodity: typeof d.commodity === 'string' && d.commodity ? d.commodity : prev.commodity,
          quantity: typeof d.quantity === 'number' && d.quantity > 0 ? d.quantity : prev.quantity,
          availableQuantity: typeof d.quantity === 'number' && d.quantity > 0 ? d.quantity : prev.availableQuantity,
          unit: (d.unit === 'kg' || d.unit === 'quintal' || d.unit === 'tonne') ? d.unit : prev.unit,
          expectedPricePerKg: typeof d.expected_price_per_kg_inr === 'number' ? d.expected_price_per_kg_inr : prev.expectedPricePerKg,
          pickupLocation: typeof d.district === 'string' && d.district ? d.district : prev.pickupLocation,
        }));
      }
    } catch {
      // ignore invalid draft
    }
  }, []);

  const refreshMarketplaceData = async () => {
    try {
      const [lsts, reqs] = await Promise.all([
        fetchFarmerListings(),
        fetchMyRequests('sell'),
      ]);
      setMyListings(lsts.filter((l) => l.status === 'active'));
      setMyRequests(reqs);
    } catch {
      // ignore if offline
    }
  };

  useEffect(() => {
    void refreshMarketplaceData();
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
      } else {
        setMandiRef([]);
      }
      setMandiLoading(false);
    });
    return () => controller.abort();
  }, [form.commodity]);

  const handleSelectListing = (idStr: string) => {
    if (!idStr) {
      setLinkedListingId('');
      return;
    }
    const id = Number(idStr);
    setLinkedListingId(id);
    const found = myListings.find((l) => l.listing_id === id);
    if (found) {
      setForm((prev) => ({
        ...prev,
        commodity: found.commodity,
        productName: found.product_name,
        variety: found.variety,
        quantity: found.unallocated_qty_kg,
        availableQuantity: found.unallocated_qty_kg,
        unit: 'kg',
        expectedPricePerKg: found.price_per_kg_inr,
        qualityGrade: found.quality_grade,
        pickupLocation: found.approximate_location,
        deliveryPreference: (found.delivery_preference as DeliveryPreference) || 'either',
      }));
    }
  };

  const qtyNum = Number(form.quantity) || 0;
  const priceNum = Number(form.expectedPricePerKg) || 0;
  const totalKg = useMemo(() => toKilograms(qtyNum, form.unit), [qtyNum, form.unit]);
  const totalQuintals = useMemo(() => toQuintals(qtyNum, form.unit), [qtyNum, form.unit]);
  const grossPaise = useMemo(
    () => calculateGrossValuePaise(priceNum, qtyNum, form.unit),
    [priceNum, qtyNum, form.unit]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError(null);
    setPublishedNotice(null);

    const validationErrors = validateSellRequestForm(form);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    setSubmitting(true);
    try {
      const res = await createSellRequest({
        related_listing_id: linkedListingId === '' ? null : linkedListingId,
        commodity: form.commodity,
        variety: form.variety,
        quantity: qtyNum,
        unit: form.unit,
        expected_price_per_kg_inr: priceNum,
        min_acceptable_price_per_kg_inr:
          form.minAcceptablePricePerKg === '' ? null : Number(form.minAcceptablePricePerKg),
        quality_grade: form.qualityGrade,
        district: user?.farmer_profile?.district || 'Davanagere',
        pickup_location: form.pickupLocation,
        radius_km: form.radiusKm,
        delivery_preference: form.deliveryPreference,
        expires_at: form.expiresAt || null,
        status: 'open',
        idempotency_key: `sell_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      });
      setPublishedNotice(res.message);
      if (res.matching) {
        setActiveMatching({ req: res.request, matching: res.matching });
      }
      await refreshMarketplaceData();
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
      await refreshMarketplaceData();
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
      await refreshMarketplaceData();
    } catch (err) {
      setApiError((err as Error).message);
    } finally {
      setMatchingBusy(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Selling Request Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="lg:col-span-8 rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm space-y-5"
        >
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800">
              <Sprout className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Create Selling Request</h1>
              <p className="text-xs text-slate-500">
                Publish a persistent selling request (optionally linked to your active listing)
              </p>
            </div>
          </div>

          {publishedNotice && (
            <div
              role="status"
              data-testid="sell-form-validated-notice"
              className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 flex items-start gap-2.5"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
              <span>{publishedNotice}</span>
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
              data-testid="sell-form-error-banner"
              className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700 flex items-center gap-2"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Please fix the highlighted fields below before continuing.</span>
            </div>
          )}

          {myListings.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Link Existing Product Listing (Optional — prevents overselling)
              </label>
              <select
                value={linkedListingId}
                onChange={(e) => handleSelectListing(e.target.value)}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm bg-white"
              >
                <option value="">Standalone Selling Request (not linked)</option>
                {myListings.map((l) => (
                  <option key={l.listing_id} value={l.listing_id}>
                    {l.product_name} ({l.unallocated_qty_kg} kg unallocated @ ₹{l.price_per_kg_inr}/kg)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="sell-commodity" className="block text-xs font-semibold text-slate-700 mb-1">
                Commodity *
              </label>
              <select
                id="sell-commodity"
                value={form.commodity}
                onChange={(e) => setForm({ ...form, commodity: e.target.value })}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm bg-white"
              >
                {COMMODITIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="sell-product-name" className="block text-xs font-semibold text-slate-700 mb-1">
                Product Name *
              </label>
              <input
                id="sell-product-name"
                type="text"
                value={form.productName}
                onChange={(e) => setForm({ ...form, productName: e.target.value })}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
              {errors.productName && <p className="text-[11px] text-red-600 mt-1">{errors.productName}</p>}
            </div>

            <div>
              <label htmlFor="sell-variety" className="block text-xs font-semibold text-slate-700 mb-1">
                Variety (Optional)
              </label>
              <input
                id="sell-variety"
                type="text"
                value={form.variety}
                onChange={(e) => setForm({ ...form, variety: e.target.value })}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="sell-quantity" className="block text-xs font-semibold text-slate-700 mb-1">
                Quantity to Sell *
              </label>
              <input
                id="sell-quantity"
                type="number"
                min={0.1}
                step="0.1"
                value={form.quantity}
                onChange={(e) =>
                  setForm({
                    ...form,
                    quantity: e.target.value === '' ? '' : Number(e.target.value),
                    availableQuantity: e.target.value === '' ? '' : Number(e.target.value),
                  })
                }
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
              {errors.quantity && <p className="text-[11px] text-red-600 mt-1">{errors.quantity}</p>}
            </div>

            <div>
              <label htmlFor="sell-unit" className="block text-xs font-semibold text-slate-700 mb-1">
                Weight Unit *
              </label>
              <select
                id="sell-unit"
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value as WeightUnit })}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm bg-white"
              >
                <option value="kg">Kilograms (kg)</option>
                <option value="quintal">Quintals (1 q = 100 kg)</option>
                <option value="tonne">Tonnes (1 t = 1,000 kg)</option>
              </select>
            </div>

            <div>
              <label htmlFor="sell-price-kg" className="block text-xs font-semibold text-slate-700 mb-1">
                Expected Price (₹ / kg) *
              </label>
              <input
                id="sell-price-kg"
                type="number"
                min={0.5}
                step="0.5"
                value={form.expectedPricePerKg}
                onChange={(e) =>
                  setForm({
                    ...form,
                    expectedPricePerKg: e.target.value === '' ? '' : Number(e.target.value),
                  })
                }
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
              {errors.expectedPricePerKg && (
                <p className="text-[11px] text-red-600 mt-1">{errors.expectedPricePerKg}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="sell-min-price" className="block text-xs font-semibold text-slate-700 mb-1">
                Min Acceptable (₹ / kg)
              </label>
              <input
                id="sell-min-price"
                type="number"
                min={0.5}
                step="0.5"
                value={form.minAcceptablePricePerKg}
                onChange={(e) =>
                  setForm({
                    ...form,
                    minAcceptablePricePerKg: e.target.value === '' ? '' : Number(e.target.value),
                  })
                }
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
              {errors.minAcceptablePricePerKg && (
                <p className="text-[11px] text-red-600 mt-1">{errors.minAcceptablePricePerKg}</p>
              )}
            </div>

            <div>
              <label htmlFor="sell-pickup" className="block text-xs font-semibold text-slate-700 mb-1">
                Approximate Pickup Location *
              </label>
              <div className="relative">
                <MapPin className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                <input
                  id="sell-pickup"
                  type="text"
                  value={form.pickupLocation}
                  onChange={(e) => setForm({ ...form, pickupLocation: e.target.value })}
                  placeholder="Village / Taluk / District"
                  className="w-full h-10 rounded-xl border border-slate-200 pl-9 pr-3 text-sm"
                />
              </div>
              {errors.pickupLocation && (
                <p className="text-[11px] text-red-600 mt-1">{errors.pickupLocation}</p>
              )}
            </div>

            <div>
              <label htmlFor="sell-delivery" className="block text-xs font-semibold text-slate-700 mb-1">
                Pickup / Delivery
              </label>
              <select
                id="sell-delivery"
                value={form.deliveryPreference}
                onChange={(e) =>
                  setForm({ ...form, deliveryPreference: e.target.value as DeliveryPreference })
                }
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm bg-white"
              >
                <option value="pickup">Buyer Pickup at Farm</option>
                <option value="delivery">Farmer Delivery Nearby</option>
                <option value="either">Flexible</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Quality / Grade</label>
              <select
                value={form.qualityGrade}
                onChange={(e) => setForm({ ...form, qualityGrade: e.target.value })}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm bg-white"
              >
                {GRADES.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="sell-expiry" className="block text-xs font-semibold text-slate-700 mb-1">
                Request Expiry
              </label>
              <input
                id="sell-expiry"
                type="date"
                value={form.expiresAt}
                onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-1">Search Radius</span>
              <div className="flex flex-wrap gap-1.5">
                {RADII.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setForm({ ...form, radiusKm: r })}
                    className={`px-2.5 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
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
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              data-testid="sell-find-buyers-submit"
              className="inline-flex items-center gap-2 rounded-full bg-[#174D35] hover:bg-[#103D29] px-6 py-3 text-sm font-bold text-white shadow-md cursor-pointer"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Publish Selling Request (Find Buyers)
            </button>
          </div>
        </form>

        {/* Right: Gross Value & Mandi Reference */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-3xl bg-[#143325] text-white p-5 shadow-md space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
              Estimated Gross Selling Value
            </div>
            <div className="text-3xl font-extrabold tabular-nums" data-testid="sell-gross-value">
              {formatPaiseToInr(grossPaise)}
            </div>
            <div className="border-t border-white/15 pt-3 space-y-1.5 text-xs text-emerald-100/90">
              <div className="flex justify-between">
                <span>Normalized Weight:</span>
                <span className="font-bold tabular-nums">{totalKg.toLocaleString('en-IN')} kg</span>
              </div>
              <div className="flex justify-between">
                <span>In Quintals:</span>
                <span className="font-bold tabular-nums">{totalQuintals.toFixed(2)} q</span>
              </div>
            </div>
          </div>

          <div className="rounded-3xl bg-white border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <Store className="h-4 w-4 text-emerald-700" />
              <h2 className="text-sm font-bold text-slate-900">Official {form.commodity} Mandi Prices</h2>
            </div>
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
          role="farmer"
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

      {/* Farmer's Published Selling Requests */}
      <section className="rounded-3xl bg-white border border-slate-200 p-5 shadow-sm space-y-3">
        <h2 className="text-sm font-bold text-slate-900">My Selling Requests ({myRequests.length})</h2>
        {myRequests.length === 0 ? (
          <p className="text-xs text-slate-500">No selling requests created yet.</p>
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
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    Expected: ₹{req.expected_price_per_kg_inr}/kg · {req.location_label}
                    {req.expires_at ? ` · Expires ${req.expires_at}` : ''}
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
