import React from 'react';
import {
  CheckCircle2,
  MapPin,
  Radar,
  RefreshCw,
  ShieldAlert,
  Truck,
  XCircle,
} from 'lucide-react';
import { RequestMatchingResponse } from '@/services/marketplaceService';

interface MatchingSearchPanelProps {
  role: 'farmer' | 'buyer';
  commodity: string;
  quantityLabel: string;
  locationLabel: string;
  radiusKm: number;
  matching: RequestMatchingResponse;
  loading?: boolean;
  onRefresh: () => void;
  onExpandRadius: (nextRadiusKm: number) => void;
  onCancelRequest: () => void;
}

export const MatchingSearchPanel: React.FC<MatchingSearchPanelProps> = ({
  role,
  commodity,
  quantityLabel,
  locationLabel,
  radiusKm,
  matching,
  loading = false,
  onRefresh,
  onExpandRadius,
  onCancelRequest,
}) => {
  const nextRadius = radiusKm < 25 ? 25 : radiusKm < 50 ? 50 : 100;
  const targetLabel = role === 'farmer' ? 'Buyers' : 'Farmers';

  return (
    <section
      data-testid="matching-search-panel"
      className="rounded-3xl bg-white border-2 border-emerald-700/25 p-5 sm:p-6 shadow-md space-y-4"
    >
      {/* Top Rapido-style Search Header + Schematic Radar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3.5">
          <div className="relative w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 shrink-0">
            <Radar className={`w-6 h-6 ${loading ? 'animate-spin' : ''}`} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-bold uppercase">
                {matching.matching_status.replace('_', ' ')}
              </span>
              <span className="text-xs text-slate-500">
                Request #{matching.request_id} · {commodity} ({quantityLabel})
              </span>
            </div>
            <h2 className="text-lg font-extrabold text-slate-900 mt-1" data-testid="matching-count-heading">
              {matching.match_count === 0
                ? `No Eligible ${targetLabel} Found Within ${radiusKm} km`
                : `Found ${matching.match_count} Eligible ${targetLabel} Within ${radiusKm} km`}
            </h2>
            <p className="text-[11px] text-slate-500">
              Schematic radar around {locationLabel || 'your area'} · Approximate straight-line distance only (not road distance).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <a
            href="#offers"
            data-testid="view-all-offers-link"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3 py-2 text-xs font-bold text-white shadow-xs transition-colors"
          >
            View All Offers
          </a>
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {radiusKm < 100 && (
            <button
              type="button"
              disabled={loading}
              data-testid="expand-radius-btn"
              onClick={() => onExpandRadius(nextRadius)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 px-3 py-2 text-xs font-bold text-emerald-900 cursor-pointer"
            >
              Expand to {nextRadius} km
            </button>
          )}
          <button
            type="button"
            onClick={onCancelRequest}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 px-3 py-2 text-xs font-semibold cursor-pointer"
          >
            <XCircle className="w-3.5 h-3.5" />
            Cancel
          </button>
        </div>
      </div>

      {/* Match Cards or Honest Empty State */}
      {matching.matches.length === 0 ? (
        <div className="rounded-2xl bg-slate-50 border border-dashed border-slate-300 p-6 text-center space-y-2">
          <p className="text-sm font-bold text-slate-800">
            0 eligible {targetLabel.toLowerCase()} matched right now
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Try expanding your search radius to {nextRadius} km, or check back after other participants opt in to discovery for {commodity}.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {matching.matches.map((m) => (
            <div
              key={m.match_id}
              data-testid={`matched-card-${m.match_id}`}
              className="rounded-2xl border border-slate-200 bg-[#FAFDFB] p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-bold uppercase">
                      {m.match_tier.replace('_', ' ')}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-500">
                      Score {m.match_score}
                    </span>
                  </div>
                  <h3 className="font-bold text-sm text-slate-900 mt-1">
                    {m.matched_display_name}
                  </h3>
                  <p className="text-[11px] text-slate-500 capitalize">
                    {m.matched_category} ·{' '}
                    {m.matched_verification_status === 'verified' ? (
                      <span className="text-emerald-700 font-semibold">Verified</span>
                    ) : (
                      <span className="inline-flex items-center gap-0.5 text-amber-800">
                        <ShieldAlert className="w-3 h-3" /> Unverified
                      </span>
                    )}
                  </p>
                </div>
                <div className="text-right">
                  {m.matched_price_per_kg_inr ? (
                    <div className="text-sm font-extrabold text-emerald-800">
                      ₹{m.matched_price_per_kg_inr}/kg
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-500">Price not listed</div>
                  )}
                  {m.matched_available_qty_kg !== null && (
                    <div className="text-[11px] text-slate-600 font-semibold">
                      {m.matched_available_qty_kg} kg
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-3 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                  {m.matched_location_label || m.matched_district}
                  {m.distance_km !== null ? ` (~${m.distance_km} km)` : ' (district match)'}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Truck className="w-3.5 h-3.5 text-emerald-700" />
                  {m.matched_delivery_preference}
                </span>
              </div>

              <ul className="space-y-1 pt-1 border-t border-slate-200/80">
                {m.reasons.slice(0, 3).map((r) => (
                  <li key={r} className="flex items-start gap-1.5 text-[11px] text-slate-600">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
