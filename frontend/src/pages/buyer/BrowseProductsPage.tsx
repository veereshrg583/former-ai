import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  MapPin,
  Search,
  ShieldAlert,
  ShoppingBag,
  SlidersHorizontal,
  Store,
  X,
} from 'lucide-react';
import { fetchPublicListings, ProductListing } from '@/services/marketplaceService';
import { NavPageId } from '@/types/market';
import {
  COMMODITY_CATEGORIES,
  CommodityCategory,
  searchCatalogCommodities,
} from '@/utils/buyerMarketplace';

interface BrowseProductsPageProps {
  initialQuery?: string;
  initialCategory?: CommodityCategory | 'All';
  onNavigate: (page: NavPageId) => void;
  onRequestToBuy?: (listing: ProductListing) => void;
}

export const BrowseProductsPage: React.FC<BrowseProductsPageProps> = ({
  initialQuery = '',
  initialCategory = 'All',
  onNavigate,
  onRequestToBuy,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState<CommodityCategory | 'All'>(initialCategory);
  const [district, setDistrict] = useState('');
  const [maxPriceInr, setMaxPriceInr] = useState<string>('');
  const [sortBy, setSortBy] = useState<'newest' | 'lowest_price' | 'highest_qty'>('newest');
  const [deliveryFilter, setDeliveryFilter] = useState<'all' | 'pickup' | 'delivery'>('all');

  const [listings, setListings] = useState<ProductListing[]>([]);
  const [totalListings, setTotalListings] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedListing, setSelectedListing] = useState<ProductListing | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchPublicListings({
      search: query || undefined,
      category: category === 'All' ? undefined : category,
      district: district || undefined,
      max_price_inr: maxPriceInr ? Number(maxPriceInr) : undefined,
      delivery_preference: deliveryFilter === 'all' ? undefined : deliveryFilter,
      sort_by: sortBy,
      limit: 24,
      offset: 0,
    })
      .then((res) => {
        if (!active) return;
        setListings(res.items);
        setTotalListings(res.total);
      })
      .catch(() => {
        if (!active) return;
        setListings([]);
        setTotalListings(0);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, category, district, maxPriceInr, deliveryFilter, sortBy]);

  const catalogMatches = useMemo(
    () => searchCatalogCommodities(query, category),
    [query, category]
  );

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Search & Filters */}
      <section className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              data-testid="browse-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search in English, ಕನ್ನಡ, or हिन्दी (e.g., Tomato, ಟೊಮೆಟೊ, ಈರುಳ್ಳಿ)..."
              className="w-full h-10 rounded-xl border border-slate-200 pl-10 pr-3 text-sm"
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as CommodityCategory | 'All')}
            className="h-10 rounded-xl border border-slate-200 px-3 text-xs font-semibold bg-white"
          >
            <option value="All">All Categories</option>
            {COMMODITY_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            aria-label="Sort listings"
            className="h-10 rounded-xl border border-slate-200 px-3 text-xs font-semibold bg-white"
          >
            <option value="newest">Sort: Newest Listing</option>
            <option value="lowest_price">Sort: Lowest Price</option>
            <option value="highest_qty">Sort: Highest Quantity</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1 font-semibold">
            <SlidersHorizontal className="h-3.5 w-3.5" /> Filters:
          </span>
          <input
            type="text"
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            placeholder="Filter district..."
            className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs w-36"
          />
          <input
            type="number"
            min={1}
            value={maxPriceInr}
            onChange={(e) => setMaxPriceInr(e.target.value)}
            placeholder="Max ₹/kg"
            className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs w-28"
          />
          <select
            value={deliveryFilter}
            onChange={(e) => setDeliveryFilter(e.target.value as typeof deliveryFilter)}
            className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs bg-white"
          >
            <option value="all">Pickup or Delivery</option>
            <option value="pickup">Farm Pickup Only</option>
            <option value="delivery">Delivery Available</option>
          </select>
        </div>
      </section>

      {/* Published Farmer Listings */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h1 className="text-base font-bold text-slate-900">
            Published Farmer Listings ({totalListings})
          </h1>
          <span className="text-[11px] text-slate-500">
            Actual farmer-offered prices (distinct from AGMARKNET wholesale benchmarks)
          </span>
        </div>

        {loading ? (
          <div className="rounded-3xl bg-white border border-slate-200 p-8 text-center text-xs text-slate-500">
            Loading published farmer listings...
          </div>
        ) : listings.length === 0 ? (
          <div className="rounded-3xl bg-white border border-slate-200 p-7 text-center shadow-sm space-y-2.5">
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 mx-auto">
              <Store className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">0 Farmer Listings Available Yet</h2>
            <p className="text-xs text-slate-500 max-w-lg mx-auto">
              No active farmer listings matched your filters. You can post a purchase request or browse the commodity catalog below.
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onNavigate('my-requests')}
                className="px-4 py-2 rounded-full bg-[#174D35] text-white text-xs font-bold hover:bg-[#103D29] cursor-pointer"
              >
                Create Purchase Request
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {listings.map((item) => (
              <div
                key={item.listing_id}
                data-testid={`public-listing-card-${item.listing_id}`}
                className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm flex flex-col justify-between gap-3 hover:border-emerald-600 transition-colors"
              >
                <div className="space-y-2">
                  {item.photos?.[0] && (
                    <img
                      src={item.photos[0]}
                      alt={item.product_name}
                      className="w-full h-36 object-cover rounded-xl border border-slate-100"
                    />
                  )}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-[10px] font-bold">
                        {item.category} · {item.quality_grade}
                      </span>
                      <h3 className="font-bold text-base text-slate-900 mt-1">
                        {item.product_name}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {item.commodity}{item.variety ? ` · ${item.variety}` : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="text-base font-extrabold text-emerald-800">
                        ₹{item.price_per_kg_inr}/kg
                      </div>
                      <div className="text-[10px] text-slate-500">Farmer price</div>
                    </div>
                  </div>

                  <div className="text-xs text-slate-600 flex flex-wrap gap-3">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                      {item.approximate_location}
                    </span>
                    <span>Stock: <strong>{item.unallocated_qty_kg} kg</strong></span>
                    <span>Min: {item.min_order_qty_kg} kg</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500 truncate">
                    {item.seller_display_name}
                  </span>
                  <button
                    type="button"
                    data-testid={`open-listing-${item.listing_id}`}
                    onClick={() => setSelectedListing(item)}
                    className="px-3.5 py-1.5 rounded-xl bg-[#174D35] text-white text-xs font-bold hover:bg-[#103D29] cursor-pointer"
                  >
                    View & Request
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Commodity Reference Catalog */}
      <section className="space-y-3 pt-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">
            Supported Commodity Catalog ({catalogMatches.length})
          </h2>
          <span className="text-[11px] text-slate-500">Catalog reference — distinct from live farm stock</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {catalogMatches.slice(0, 9).map((item) => (
            <div
              key={item.id}
              className="rounded-2xl bg-white border border-slate-200 p-4 flex flex-col justify-between gap-2"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-slate-900">{item.name}</span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600">
                    {item.category}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {item.knName} · {item.hiName}
                </div>
              </div>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                <span className="text-slate-500">Varieties: {item.commonVarieties.join(', ')}</span>
                <button
                  type="button"
                  onClick={() => onNavigate('my-requests')}
                  className="font-bold text-emerald-800 hover:underline cursor-pointer"
                >
                  Request →
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Product Detail Modal */}
      {selectedListing && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-800">
                  Listing #{selectedListing.listing_id} · {selectedListing.quality_grade}
                </span>
                <h2 className="text-xl font-bold text-slate-900 mt-1">
                  {selectedListing.product_name}
                </h2>
                <p className="text-xs text-slate-500">
                  {selectedListing.commodity}
                  {selectedListing.variety ? ` · ${selectedListing.variety}` : ''}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close listing details"
                onClick={() => setSelectedListing(null)}
                className="p-1.5 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedListing.photos?.[0] && (
              <img
                src={selectedListing.photos[0]}
                alt={selectedListing.product_name}
                className="w-full h-48 object-cover rounded-2xl border border-slate-200"
              />
            )}

            <div className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs">
              <div>
                <div className="text-slate-500">Listed Price</div>
                <div className="text-base font-extrabold text-emerald-800">
                  ₹{selectedListing.price_per_kg_inr}/kg
                </div>
              </div>
              <div>
                <div className="text-slate-500">Available Stock</div>
                <div className="text-base font-bold text-slate-900">
                  {selectedListing.unallocated_qty_kg} kg
                </div>
              </div>
              <div>
                <div className="text-slate-500">Min Order Quantity</div>
                <div className="font-semibold text-slate-800">{selectedListing.min_order_qty_kg} kg</div>
              </div>
              <div>
                <div className="text-slate-500">Approximate Location</div>
                <div className="font-semibold text-slate-800">{selectedListing.approximate_location}</div>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-600 px-1">
              <span>
                Seller: <strong>{selectedListing.seller_display_name}</strong>
              </span>
              <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                {selectedListing.seller_verification_status === 'verified' ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" /> Verified
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-3.5 h-3.5" /> Unverified (KYC Phase 10)
                  </>
                )}
              </span>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedListing(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                data-testid="request-to-buy-btn"
                onClick={() => {
                  const target = selectedListing;
                  setSelectedListing(null);
                  onRequestToBuy?.(target);
                }}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#174D35] hover:bg-[#103D29] text-white text-xs font-bold cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                Request to Buy
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
