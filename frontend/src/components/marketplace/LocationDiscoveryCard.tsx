import React, { useEffect, useState } from 'react';
import { CheckCircle2, Compass, Loader2, MapPin, Shield } from 'lucide-react';
import {
  fetchMatchingPreferences,
  MatchingPreferences,
  updateMatchingPreferences,
} from '@/services/marketplaceService';
import { UserRole } from '@/services/authService';

interface LocationDiscoveryCardProps {
  role: UserRole;
}

const RADII = [5, 10, 25, 50];

export const LocationDiscoveryCard: React.FC<LocationDiscoveryCardProps> = ({ role }) => {
  const [prefs, setPrefs] = useState<MatchingPreferences | null>(null);
  const [district, setDistrict] = useState('');
  const [approxArea, setApproxArea] = useState('');
  const [radiusKm, setRadiusKm] = useState<number>(25);
  const [discoveryEnabled, setDiscoveryEnabled] = useState(true);
  const [matchingAvailable, setMatchingAvailable] = useState(true);
  const [lat, setLat] = useState<number | null>(null);
  const [lon, setLon] = useState<number | null>(null);
  const [locSource, setLocSource] = useState('manual');
  const [locStatusMsg, setLocStatusMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchMatchingPreferences(role)
      .then((p) => {
        if (!active) return;
        setPrefs(p);
        setDistrict(p.district);
        setApproxArea(p.approx_area);
        setRadiusKm(p.preferred_radius_km);
        setDiscoveryEnabled(p.discovery_enabled);
        setMatchingAvailable(p.matching_available);
        setLat(p.latitude);
        setLon(p.longitude);
        setLocSource(p.location_source);
      })
      .catch(() => {
        // ignore if offline
      });
    return () => {
      active = false;
    };
  }, [role]);

  const handleUseCurrentLocation = () => {
    setErrorMsg(null);
    setLocStatusMsg(null);
    if (!navigator.geolocation) {
      setErrorMsg('Browser geolocation is unavailable. Enter your district/town manually.');
      return;
    }
    setLocStatusMsg('Requesting location permission...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(6)));
        setLon(Number(pos.coords.longitude.toFixed(6)));
        setLocSource('gps');
        setLocStatusMsg(`Approximate coordinates captured (±${Math.round(pos.coords.accuracy)} m). Save to apply.`);
      },
      () => {
        setLocStatusMsg(null);
        setErrorMsg('Location permission denied or unavailable. You can still match by district.');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSavedMsg(null);
    try {
      const updated = await updateMatchingPreferences(role, {
        district: district.trim(),
        approx_area: approxArea.trim(),
        preferred_radius_km: radiusKm,
        discovery_enabled: discoveryEnabled,
        matching_available: matchingAvailable,
        latitude: lat,
        longitude: lon,
        clear_coordinates: lat === null || lon === null,
        location_source: locSource,
      });
      setPrefs(updated);
      setSavedMsg('Location & discovery preferences saved.');
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800">
            <Compass className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 capitalize">
              {role} Location & Discovery Preferences
            </h2>
            <p className="text-xs text-slate-500">
              Exact coordinates are never shown publicly. Straight-line radius is used for matching.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
        >
          <MapPin className="w-3.5 h-3.5" />
          Use Current Location
        </button>
      </div>

      {locStatusMsg && (
        <div className="rounded-xl bg-blue-50 border border-blue-200 px-3.5 py-2 text-xs text-blue-800">
          {locStatusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2 text-xs text-red-700">
          {errorMsg}
        </div>
      )}
      {savedMsg && (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="w-4 h-4" /> {savedMsg}
        </div>
      )}

      <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">District</label>
            <input
              type="text"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              placeholder="e.g., Davanagere"
              className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Approximate Trading / Pickup Area
            </label>
            <input
              type="text"
              value={approxArea}
              onChange={(e) => setApproxArea(e.target.value)}
              placeholder="e.g., Harihar Taluk"
              className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
            />
          </div>
        </div>

        <div>
          <span className="block text-xs font-semibold text-slate-700 mb-1.5">
            Preferred Search Radius (km)
          </span>
          <div className="flex flex-wrap gap-2">
            {RADII.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRadiusKm(r)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                  radiusKm === r
                    ? 'bg-[#174D35] text-white border-[#174D35]'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {r} km
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-4 pt-1">
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={discoveryEnabled}
              onChange={(e) => setDiscoveryEnabled(e.target.checked)}
              className="rounded border-slate-300 text-emerald-700"
            />
            <span>Allow marketplace discovery (opt-in to location matching)</span>
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={matchingAvailable}
              onChange={(e) => setMatchingAvailable(e.target.checked)}
              className="rounded border-slate-300 text-emerald-700"
            />
            <span>Available to receive nearby requests</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <Shield className="w-3.5 h-3.5 text-emerald-700" />
            Source: {locSource} · {prefs?.has_coordinates ? 'Coordinates set (private)' : 'District-level matching only'}
          </span>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#174D35] hover:bg-[#103D29] text-white text-xs font-bold cursor-pointer"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Save Location Settings
          </button>
        </div>
      </form>
    </section>
  );
};
