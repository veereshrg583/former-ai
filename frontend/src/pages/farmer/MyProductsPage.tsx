import React, { useEffect, useState } from 'react';
import {
  Archive,
  Camera,
  CheckCircle2,
  Edit2,
  Loader2,
  PackageCheck,
  PauseCircle,
  PlayCircle,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  createProductListing,
  deleteProductImage,
  fetchFarmerListings,
  ProductListing,
  updateProductListing,
  uploadProductImage,
} from '@/services/marketplaceService';
import { COMMODITY_CATALOG } from '@/utils/buyerMarketplace';
import { WeightUnit } from '@/utils/farmerMarketplace';

export const MyProductsPage: React.FC = () => {
  const { user } = useAuth();
  const [listings, setListings] = useState<ProductListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [commodity, setCommodity] = useState('Tomato');
  const [category, setCategory] = useState('Vegetables');
  const [productName, setProductName] = useState('');
  const [variety, setVariety] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState<number>(5);
  const [unit, setUnit] = useState<WeightUnit>('quintal');
  const [pricePerKg, setPricePerKg] = useState<number>(24);
  const [minOrderKg, setMinOrderKg] = useState<number>(10);
  const [qualityGrade, setQualityGrade] = useState('Grade A (Premium)');
  const [harvestDate, setHarvestDate] = useState(new Date().toISOString().slice(0, 10));
  const [district, setDistrict] = useState(user?.farmer_profile?.district || 'Davanagere');
  const [approxLocation, setApproxLocation] = useState(
    [user?.farmer_profile?.taluk_or_village, user?.farmer_profile?.district].filter(Boolean).join(', ') || 'Davanagere'
  );
  const [deliveryPref, setDeliveryPref] = useState('either');
  const [photos, setPhotos] = useState<string[]>([]);

  const loadListings = async () => {
    setLoading(true);
    try {
      const items = await fetchFarmerListings();
      setListings(items);
    } catch {
      setListings([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadListings();
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setCommodity('Tomato');
    setCategory('Vegetables');
    setProductName('');
    setVariety('');
    setDescription('');
    setQuantity(5);
    setUnit('quintal');
    setPricePerKg(24);
    setMinOrderKg(10);
    setQualityGrade('Grade A (Premium)');
    setHarvestDate(new Date().toISOString().slice(0, 10));
    setPhotos([]);
    setShowForm(false);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 5 - photos.length);
    if (files.length === 0) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const uploaded: string[] = [];
      for (const f of files) {
        const info = await uploadProductImage(f);
        uploaded.push(info.url);
      }
      setPhotos((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const handleRemovePhoto = async (url: string) => {
    setPhotos((prev) => prev.filter((p) => p !== url));
    try {
      await deleteProductImage(url);
    } catch {
      // Ignore if already removed
    }
  };

  const handleSave = async (targetStatus: 'draft' | 'active') => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!productName.trim() || quantity <= 0 || pricePerKg <= 0 || minOrderKg <= 0) {
      setErrorMsg('Please enter a valid product name, positive quantity, price, and minimum order.');
      return;
    }
    setSaving(true);
    try {
      if (editingId !== null) {
        await updateProductListing(editingId, {
          product_name: productName.trim(),
          variety: variety.trim(),
          description: description.trim(),
          photos,
          available_quantity: quantity,
          unit,
          price_per_kg_inr: pricePerKg,
          min_order_quantity: minOrderKg,
          quality_grade: qualityGrade,
          approximate_location: approxLocation.trim(),
          delivery_preference: deliveryPref,
          status: targetStatus,
        });
        setSuccessMsg('Listing updated in database.');
      } else {
        await createProductListing({
          commodity,
          category,
          product_name: productName.trim(),
          variety: variety.trim(),
          description: description.trim(),
          photos,
          available_quantity: quantity,
          unit,
          price_per_kg_inr: pricePerKg,
          min_order_quantity: minOrderKg,
          quality_grade: qualityGrade,
          harvest_date: harvestDate,
          district: district.trim(),
          approximate_location: approxLocation.trim(),
          delivery_preference: deliveryPref,
          status: targetStatus,
          idempotency_key: `lst_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        });
        setSuccessMsg(
          targetStatus === 'active'
            ? 'Product listing published to the marketplace.'
            : 'Draft listing saved to your account.'
        );
      }
      resetForm();
      await loadListings();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (item: ProductListing) => {
    setEditingId(item.listing_id);
    setCommodity(item.commodity);
    setCategory(item.category);
    setProductName(item.product_name);
    setVariety(item.variety);
    setDescription(item.description);
    setQuantity(item.available_qty_kg);
    setUnit('kg');
    setPricePerKg(item.price_per_kg_inr);
    setMinOrderKg(item.min_order_qty_kg);
    setQualityGrade(item.quality_grade);
    setHarvestDate(item.harvest_date || new Date().toISOString().slice(0, 10));
    setDistrict(item.district);
    setApproxLocation(item.approximate_location);
    setDeliveryPref(item.delivery_preference);
    setPhotos(item.photos || []);
    setShowForm(true);
  };

  const handleStatusChange = async (listingId: number, status: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await updateProductListing(listingId, { status });
      setSuccessMsg(`Listing marked as ${status}.`);
      await loadListings();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">My Products</h1>
          <p className="text-xs text-slate-500">
            Total listings: {listings.length} · Active:{' '}
            {listings.filter((l) => l.status === 'active').length}
          </p>
        </div>
        <button
          type="button"
          data-testid="my-products-add-btn"
          onClick={() => {
            if (showForm) resetForm();
            else setShowForm(true);
          }}
          className="inline-flex items-center gap-2 rounded-full bg-[#174D35] hover:bg-[#103D29] px-4 py-2.5 text-xs font-bold text-white cursor-pointer self-start"
        >
          <Plus className="h-4 w-4" />
          {showForm ? 'Close Form' : 'Add Produce Listing'}
        </button>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div role="status" className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-700" />
          <span>{successMsg}</span>
        </div>
      )}

      {showForm && (
        <div className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-slate-900">
            {editingId !== null ? 'Edit Product Listing' : 'New Product Listing'}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Commodity</label>
              <select
                value={commodity}
                disabled={editingId !== null}
                onChange={(e) => {
                  const sel = COMMODITY_CATALOG.find((c) => c.name === e.target.value);
                  setCommodity(e.target.value);
                  if (sel) setCategory(sel.category);
                }}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm bg-white disabled:bg-slate-50"
              >
                {COMMODITY_CATALOG.map((c) => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Product Name *</label>
              <input
                type="text"
                data-testid="listing-product-name"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="e.g., Fresh Hybrid Tomato"
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Variety</label>
              <input
                type="text"
                value={variety}
                onChange={(e) => setVariety(e.target.value)}
                placeholder="e.g., Hybrid / Nati"
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Available Quantity *</label>
              <input
                type="number"
                min={0.5}
                step="0.5"
                data-testid="listing-qty"
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as WeightUnit)}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm bg-white"
              >
                <option value="kg">Kilograms (kg)</option>
                <option value="quintal">Quintals (100 kg)</option>
                <option value="tonne">Tonnes (1,000 kg)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Price (₹ / kg) *</label>
              <input
                type="number"
                min={0.5}
                step="0.5"
                data-testid="listing-price"
                value={pricePerKg}
                onChange={(e) => setPricePerKg(Number(e.target.value))}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Min Order (kg) *</label>
              <input
                type="number"
                min={0.5}
                step="0.5"
                data-testid="listing-min-order"
                value={minOrderKg}
                onChange={(e) => setMinOrderKg(Number(e.target.value))}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">District</label>
              <input
                type="text"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Approximate Location</label>
              <input
                type="text"
                value={approxLocation}
                onChange={(e) => setApproxLocation(e.target.value)}
                placeholder="Taluk / Village"
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Product Photographs (EXIF/GPS stripped automatically)
            </label>
            <div className="flex flex-wrap items-center gap-3">
              {photos.map((url) => (
                <div key={url} className="relative w-16 h-16 rounded-xl overflow-hidden border border-slate-200">
                  <img src={url} alt="Uploaded produce" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => void handleRemovePhoto(url)}
                    aria-label="Remove photo"
                    className="absolute top-0.5 right-0.5 bg-white/90 rounded-full p-0.5 text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
              {photos.length < 5 && (
                <label className="inline-flex items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-600 cursor-pointer hover:bg-slate-100">
                  {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4 text-emerald-700" />}
                  <span>{uploading ? 'Uploading...' : 'Upload Photo'}</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => void handlePhotoUpload(e)} className="hidden" />
                </label>
              )}
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave('draft')}
              className="px-4 py-2 rounded-xl border border-emerald-700 text-emerald-800 text-xs font-bold hover:bg-emerald-50 cursor-pointer"
            >
              Save as Draft
            </button>
            <button
              type="button"
              disabled={saving}
              data-testid="listing-publish-btn"
              onClick={() => void handleSave('active')}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#174D35] hover:bg-[#103D29] text-white text-xs font-bold cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Publish Listing
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-xs text-slate-500">
          Loading your produce listings...
        </div>
      ) : listings.length === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 mx-auto">
            <PackageCheck className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900">0 Produce Listings Yet</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Click <strong>Add Produce Listing</strong> above to publish your harvest or save a draft. Published listings become discoverable by registered buyers immediately.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {listings.map((item) => (
            <div
              key={item.listing_id}
              data-testid={`farmer-listing-card-${item.listing_id}`}
              className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  {item.photos?.[0] && (
                    <img
                      src={item.photos[0]}
                      alt={item.product_name}
                      className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
                    />
                  )}
                  <div>
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        item.status === 'active'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : item.status === 'paused'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {item.status}
                    </span>
                    <h3 className="font-bold text-base text-slate-900 mt-1">
                      {item.product_name} ({item.commodity})
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {item.variety ? `${item.variety} · ` : ''}
                      {item.approximate_location}
                    </p>
                  </div>
                </div>

                <div className="flex gap-1">
                  <button
                    type="button"
                    aria-label="Edit listing"
                    onClick={() => startEdit(item)}
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  {item.status === 'active' ? (
                    <button
                      type="button"
                      aria-label="Pause listing"
                      onClick={() => void handleStatusChange(item.listing_id, 'paused')}
                      className="p-1.5 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50 cursor-pointer"
                    >
                      <PauseCircle className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    item.status !== 'expired' && (
                      <button
                        type="button"
                        aria-label="Activate listing"
                        onClick={() => void handleStatusChange(item.listing_id, 'active')}
                        className="p-1.5 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                      >
                        <PlayCircle className="w-3.5 h-3.5" />
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    aria-label="Archive listing"
                    onClick={() => void handleStatusChange(item.listing_id, 'archived')}
                    className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
                <div>
                  <div className="text-slate-500 text-[11px]">Unallocated / Total</div>
                  <div className="font-bold text-slate-900">
                    {item.unallocated_qty_kg} / {item.available_qty_kg} kg
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 text-[11px]">Price</div>
                  <div className="font-bold text-emerald-800">₹{item.price_per_kg_inr}/kg</div>
                </div>
                <div>
                  <div className="text-slate-500 text-[11px]">Min Order</div>
                  <div className="font-semibold text-slate-700">{item.min_order_qty_kg} kg</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
