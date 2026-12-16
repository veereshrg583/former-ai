import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Loader2, ShoppingBag, Sprout } from 'lucide-react';
import { AnimatedLogo } from '@/components/brand/AnimatedLogo';
import { useAuth } from '@/context/AuthContext';
import { BuyerProfile, FarmerProfile } from '@/services/authService';

interface OnboardingPageProps {
  onComplete: (targetHash: string) => void;
}

const DISTRICTS = [
  'Davanagere',
  'Chikkamagaluru',
  'Mysuru',
  'Bengaluru',
  'Hubballi-Dharwad',
  'Haveri',
  'Belagavi',
  'Shivamogga',
];

export const OnboardingPage: React.FC<OnboardingPageProps> = ({ onComplete }) => {
  const { user, completeOnboarding } = useAuth();
  const roles = user?.roles ?? ['farmer'];
  const hasFarmer = roles.includes('farmer');
  const hasBuyer = roles.includes('buyer');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [farmer, setFarmer] = useState<FarmerProfile>({
    farm_name: user?.farmer_profile?.farm_name ?? '',
    district: user?.farmer_profile?.district || 'Davanagere',
    taluk_or_village: user?.farmer_profile?.taluk_or_village ?? '',
    primary_crops: user?.farmer_profile?.primary_crops?.length
      ? user.farmer_profile.primary_crops
      : ['Tomato', 'Onion'],
    typical_quantity_quintals: user?.farmer_profile?.typical_quantity_quintals ?? 20,
    storage_available: user?.farmer_profile?.storage_available ?? false,
    preferred_mandi: user?.farmer_profile?.preferred_mandi || 'Davangere',
    phone_contact: user?.farmer_profile?.phone_contact ?? '',
  });

  const [buyer, setBuyer] = useState<BuyerProfile>({
    business_name: user?.buyer_profile?.business_name ?? '',
    buyer_type: user?.buyer_profile?.buyer_type || 'wholesaler',
    district: user?.buyer_profile?.district || 'Davanagere',
    service_radius_km: user?.buyer_profile?.service_radius_km ?? 50,
    preferred_commodities: user?.buyer_profile?.preferred_commodities?.length
      ? user.buyer_profile.preferred_commodities
      : ['Tomato', 'Onion'],
    typical_order_quintals: user?.buyer_profile?.typical_order_quintals ?? 30,
    delivery_preference: user?.buyer_profile?.delivery_preference || 'pickup_or_delivery',
    phone_contact: user?.buyer_profile?.phone_contact ?? '',
  });

  const toggleCrop = (list: string[], crop: string): string[] =>
    list.includes(crop) ? list.filter((c) => c !== crop) : [...list, crop];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const updated = await completeOnboarding({
        roles,
        active_role: user?.active_role ?? roles[0],
        farmer_profile: hasFarmer ? farmer : null,
        buyer_profile: hasBuyer ? buyer : null,
        onboarding_completed: true,
      });
      onComplete(updated.active_role === 'buyer' ? 'buyer-home' : 'farmer-home');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = async () => {
    setSaving(true);
    try {
      const updated = await completeOnboarding({
        roles,
        active_role: user?.active_role ?? roles[0],
        onboarding_completed: true,
      });
      onComplete(updated.active_role === 'buyer' ? 'buyer-home' : 'farmer-home');
    } catch {
      onComplete(user?.active_role === 'buyer' ? 'buyer-home' : 'farmer-home');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F4] py-8 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <AnimatedLogo size={40} />
            <div>
              <h1 className="text-xl font-bold text-[#14261C]">
                Complete Your Marketplace Profile
              </h1>
              <p className="text-xs text-[#54685D]">
                Welcome, <span className="font-semibold">{user?.full_name}</span>. Set up your{' '}
                {roles.join(' & ')} details for accurate matching and market intelligence.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleSkip()}
            className="text-xs font-semibold text-[#54685D] hover:text-[#14261C] px-3 py-1.5 rounded-lg border border-[#DCE6DE] bg-white"
          >
            Skip for now
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
          {hasFarmer && (
            <section className="rounded-3xl bg-white border border-[#DCE6DE] p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2.5 border-b border-[#EEF4EF] pb-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800">
                  <Sprout className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-bold text-base text-[#14261C]">Farmer Profile</h2>
                  <p className="text-xs text-[#54685D]">Farm location, crops, and preferred mandi</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#192C22] mb-1">
                    Farm / Producer Name
                  </label>
                  <input
                    type="text"
                    value={farmer.farm_name}
                    onChange={(e) => setFarmer({ ...farmer, farm_name: e.target.value })}
                    placeholder="e.g., Gowda Green Farms"
                    className="w-full h-10 rounded-xl border border-[#DCE6DE] bg-[#F9FBF9] px-3 text-sm focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#192C22] mb-1">
                    District
                  </label>
                  <select
                    value={farmer.district}
                    onChange={(e) => setFarmer({ ...farmer, district: e.target.value })}
                    className="w-full h-10 rounded-xl border border-[#DCE6DE] bg-[#F9FBF9] px-3 text-sm focus:outline-none focus:border-emerald-700"
                  >
                    {DISTRICTS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#192C22] mb-1">
                    Taluk / Village
                  </label>
                  <input
                    type="text"
                    value={farmer.taluk_or_village}
                    onChange={(e) => setFarmer({ ...farmer, taluk_or_village: e.target.value })}
                    placeholder="e.g., Harihar"
                    className="w-full h-10 rounded-xl border border-[#DCE6DE] bg-[#F9FBF9] px-3 text-sm focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#192C22] mb-1">
                    Typical Harvest Batch (Quintals)
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="0.5"
                    value={farmer.typical_quantity_quintals ?? ''}
                    onChange={(e) =>
                      setFarmer({
                        ...farmer,
                        typical_quantity_quintals: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="w-full h-10 rounded-xl border border-[#DCE6DE] bg-[#F9FBF9] px-3 text-sm focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#192C22] mb-2">
                  Primary Crops
                </span>
                <div className="flex flex-wrap gap-2">
                  {['Tomato', 'Onion', 'Potato', 'Maize', 'Chilli', 'Paddy'].map((crop) => {
                    const active = farmer.primary_crops.includes(crop);
                    return (
                      <button
                        key={crop}
                        type="button"
                        onClick={() =>
                          setFarmer({ ...farmer, primary_crops: toggleCrop(farmer.primary_crops, crop) })
                        }
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                          active
                            ? 'bg-emerald-800 text-white border-emerald-800'
                            : 'bg-[#F5F8F5] text-[#3F5448] border-[#DCE6DE]'
                        }`}
                      >
                        {crop}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#31453A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={farmer.storage_available}
                  onChange={(e) => setFarmer({ ...farmer, storage_available: e.target.checked })}
                  className="rounded border-[#DCE6DE] text-emerald-700"
                />
                <span>I have temporary on-farm or nearby cold/dry storage access</span>
              </label>
            </section>
          )}

          {hasBuyer && (
            <section className="rounded-3xl bg-white border border-[#DCE6DE] p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2.5 border-b border-[#EEF4EF] pb-3">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-800">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-bold text-base text-[#14261C]">Buyer Profile</h2>
                  <p className="text-xs text-[#54685D]">Business details, sourcing radius, and preferred produce</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#192C22] mb-1">
                    Business / Buyer Name
                  </label>
                  <input
                    type="text"
                    value={buyer.business_name}
                    onChange={(e) => setBuyer({ ...buyer, business_name: e.target.value })}
                    placeholder="e.g., FreshMart Traders"
                    className="w-full h-10 rounded-xl border border-[#DCE6DE] bg-[#F9FBF9] px-3 text-sm focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#192C22] mb-1">
                    Buyer Type
                  </label>
                  <select
                    value={buyer.buyer_type}
                    onChange={(e) => setBuyer({ ...buyer, buyer_type: e.target.value })}
                    className="w-full h-10 rounded-xl border border-[#DCE6DE] bg-[#F9FBF9] px-3 text-sm focus:outline-none focus:border-emerald-700"
                  >
                    <option value="wholesaler">Wholesaler / Mandi Trader</option>
                    <option value="retailer">Retailer / Supermarket</option>
                    <option value="restaurant">Restaurant / Catering</option>
                    <option value="processor">Food Processor</option>
                    <option value="consumer">Bulk Consumer / FPO</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#192C22] mb-1">
                    Base District
                  </label>
                  <select
                    value={buyer.district}
                    onChange={(e) => setBuyer({ ...buyer, district: e.target.value })}
                    className="w-full h-10 rounded-xl border border-[#DCE6DE] bg-[#F9FBF9] px-3 text-sm focus:outline-none focus:border-emerald-700"
                  >
                    {DISTRICTS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#192C22] mb-1">
                    Sourcing Radius (km)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={buyer.service_radius_km}
                    onChange={(e) =>
                      setBuyer({ ...buyer, service_radius_km: Number(e.target.value || 50) })
                    }
                    className="w-full h-10 rounded-xl border border-[#DCE6DE] bg-[#F9FBF9] px-3 text-sm focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#192C22] mb-2">
                  Preferred Commodities
                </span>
                <div className="flex flex-wrap gap-2">
                  {['Tomato', 'Onion', 'Potato', 'Maize', 'Chilli', 'Paddy'].map((crop) => {
                    const active = buyer.preferred_commodities.includes(crop);
                    return (
                      <button
                        key={crop}
                        type="button"
                        onClick={() =>
                          setBuyer({
                            ...buyer,
                            preferred_commodities: toggleCrop(buyer.preferred_commodities, crop),
                          })
                        }
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                          active
                            ? 'bg-amber-700 text-white border-amber-700'
                            : 'bg-[#F5F8F5] text-[#3F5448] border-[#DCE6DE]'
                        }`}
                      >
                        {crop}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          <div className="flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={saving}
              data-testid="onboarding-submit"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#174D35] hover:bg-[#103D29] text-white font-semibold text-sm shadow-md disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Saving Profile...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" /> Save & Enter Dashboard
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
