import React, { useState } from 'react';
import { CheckCircle2, Loader2, ShieldAlert, ShoppingBag, Sprout, UserCheck } from 'lucide-react';
import { LocationDiscoveryCard } from '@/components/marketplace/LocationDiscoveryCard';
import { VerificationRequestCard } from '@/components/marketplace/VerificationRequestCard';
import { useAuth } from '@/context/AuthContext';
import { UserRole } from '@/services/authService';

export const ProfileSettingsPage: React.FC = () => {
  const { user, saveProfile, switchRole } = useAuth();
  const [fullName, setFullName] = useState(user?.full_name ?? '');
  const [roles, setRoles] = useState<UserRole[]>(user?.roles ?? ['farmer']);
  const [preferredMarket, setPreferredMarket] = useState(
    user?.preferences.preferred_market ?? 'Davangere'
  );
  const [farmName, setFarmName] = useState(user?.farmer_profile?.farm_name ?? '');
  const [farmerDistrict, setFarmerDistrict] = useState(
    user?.farmer_profile?.district ?? 'Davanagere'
  );
  const [businessName, setBusinessName] = useState(user?.buyer_profile?.business_name ?? '');
  const [buyerDistrict, setBuyerDistrict] = useState(
    user?.buyer_profile?.district ?? 'Davanagere'
  );
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!user) return null;

  const toggleRole = (role: UserRole) => {
    if (roles.includes(role)) {
      if (roles.length === 1) return; // Must keep at least one role
      setRoles(roles.filter((r) => r !== role));
    } else {
      setRoles([...roles, role]);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      const nextActive = roles.includes(user.active_role) ? user.active_role : roles[0];
      await saveProfile({
        full_name: fullName,
        preferred_market: preferredMarket,
        roles,
        active_role: nextActive,
        farmer_profile: roles.includes('farmer')
          ? {
              farm_name: farmName,
              district: farmerDistrict,
              taluk_or_village: user.farmer_profile?.taluk_or_village ?? '',
              primary_crops: user.farmer_profile?.primary_crops ?? ['Tomato', 'Onion'],
              typical_quantity_quintals: user.farmer_profile?.typical_quantity_quintals ?? 20,
              storage_available: user.farmer_profile?.storage_available ?? false,
              preferred_mandi: preferredMarket,
              phone_contact: user.farmer_profile?.phone_contact ?? '',
            }
          : null,
        buyer_profile: roles.includes('buyer')
          ? {
              business_name: businessName,
              buyer_type: user.buyer_profile?.buyer_type ?? 'wholesaler',
              district: buyerDistrict,
              service_radius_km: user.buyer_profile?.service_radius_km ?? 50,
              preferred_commodities: user.buyer_profile?.preferred_commodities ?? ['Tomato', 'Onion'],
              typical_order_quintals: user.buyer_profile?.typical_order_quintals ?? 30,
              delivery_preference: user.buyer_profile?.delivery_preference ?? 'pickup_or_delivery',
              phone_contact: user.buyer_profile?.phone_contact ?? '',
            }
          : null,
      });
      setSavedMsg('Profile and role settings saved.');
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Account & Role Settings</h1>
              <p className="text-xs text-slate-500">
                @{user.username} · Active Role:{' '}
                <span className="font-semibold capitalize text-emerald-800">{user.active_role}</span>
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
            <ShieldAlert className="w-3.5 h-3.5" />
            Verification:{' '}
            {user.verification_status === 'verified'
              ? 'Verified'
              : user.verification_status === 'verification_requested'
                ? 'Verification Requested'
                : user.verification_status === 'verification_rejected'
                  ? 'Verification Rejected'
                  : 'Unverified'}
          </div>
        </div>

        {savedMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="w-4 h-4" /> {savedMsg}
          </div>
        )}
        {errorMsg && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
            {errorMsg}
          </div>
        )}

        <form onSubmit={(e) => void handleSave(e)} className="mt-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm focus:outline-none focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Preferred Reference Mandi
              </label>
              <select
                value={preferredMarket}
                onChange={(e) => setPreferredMarket(e.target.value)}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm focus:outline-none focus:border-emerald-700"
              >
                <option value="Davangere">Davangere</option>
                <option value="Chikkamagalore">Chikkamagalore</option>
                <option value="Mysore (Bandipalya)">Mysore (Bandipalya)</option>
              </select>
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-2">
              Enabled Account Roles
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => toggleRole('farmer')}
                className={`flex items-center justify-between p-3.5 rounded-xl border-2 text-left transition-all ${
                  roles.includes('farmer')
                    ? 'border-emerald-700 bg-emerald-50/70'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Sprout className="w-4 h-4 text-emerald-700" />
                  <div>
                    <div className="text-xs font-bold text-slate-900">Farmer Role</div>
                    <div className="text-[11px] text-slate-500">Sell produce & view mandi intelligence</div>
                  </div>
                </div>
                <span className="text-[11px] font-bold text-emerald-800">
                  {roles.includes('farmer') ? 'Enabled' : 'Enable'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => toggleRole('buyer')}
                className={`flex items-center justify-between p-3.5 rounded-xl border-2 text-left transition-all ${
                  roles.includes('buyer')
                    ? 'border-emerald-700 bg-emerald-50/70'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <ShoppingBag className="w-4 h-4 text-amber-700" />
                  <div>
                    <div className="text-xs font-bold text-slate-900">Buyer Role</div>
                    <div className="text-[11px] text-slate-500">Source produce & send purchase requests</div>
                  </div>
                </div>
                <span className="text-[11px] font-bold text-emerald-800">
                  {roles.includes('buyer') ? 'Enabled' : 'Enable'}
                </span>
              </button>
            </div>
          </div>

          {roles.includes('farmer') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Farm Name</label>
                <input
                  type="text"
                  value={farmName}
                  onChange={(e) => setFarmName(e.target.value)}
                  placeholder="Your farm or FPO name"
                  className="w-full h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Farm District</label>
                <input
                  type="text"
                  value={farmerDistrict}
                  onChange={(e) => setFarmerDistrict(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                />
              </div>
            </div>
          )}

          {roles.includes('buyer') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-amber-50/40 border border-amber-200/70">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Business Name</label>
                <input
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Your shop, restaurant, or trading firm"
                  className="w-full h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Buyer District</label>
                <input
                  type="text"
                  value={buyerDistrict}
                  onChange={(e) => setBuyerDistrict(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            {user.roles.length > 1 && (
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <span>Quick Switch:</span>
                {user.roles.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => void switchRole(r)}
                    className={`px-3 py-1 rounded-full font-semibold capitalize border ${
                      user.active_role === r
                        ? 'bg-emerald-800 text-white border-emerald-800'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}
            <button
              type="submit"
              disabled={saving}
              className="ml-auto inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#174D35] hover:bg-[#103D29] text-white text-xs font-semibold shadow-sm"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Changes
            </button>
          </div>
        </form>
      </div>

      <LocationDiscoveryCard role={user.active_role} />
      <VerificationRequestCard />
    </div>
  );
};
