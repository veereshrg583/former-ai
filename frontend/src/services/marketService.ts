import { Commodity, Market } from '@/types/market';
import { apiClient, extractApiError } from './apiClient';

export type BackendMlMarket =
  | 'Davangere'
  | 'Chikkamagalore'
  | 'Mysore (Bandipalya)';

export const ML_SUPPORTED_MARKETS: readonly BackendMlMarket[] = [
  'Davangere',
  'Chikkamagalore',
  'Mysore (Bandipalya)',
];

const MARKET_NORMALIZATION: Record<string, BackendMlMarket> = {
  davangere: 'Davangere',
  davanagere: 'Davangere',
  chikkamagalore: 'Chikkamagalore',
  chikkamagaluru: 'Chikkamagalore',
  chikmagalur: 'Chikkamagalore',
  'mysore (bandipalya)': 'Mysore (Bandipalya)',
  mysorebandipalya: 'Mysore (Bandipalya)',
  mysurubandipalya: 'Mysore (Bandipalya)',
  mysuru: 'Mysore (Bandipalya)',
  mysore: 'Mysore (Bandipalya)',
};

/**
 * Normalizes user/alias market labels to exact backend ML identifiers.
 * Bengaluru and Chikkamagalore are distinct physical markets and are NEVER conflated.
 */
export function normalizeToBackendMarket(
  market: string
): BackendMlMarket | null {
  const key = market.trim().toLowerCase();
  if (key === 'bengaluru' || key === 'bangalore') {
    return null;
  }
  return MARKET_NORMALIZATION[key] ?? null;
}

export function getMarketDisplayLabel(market: Market | string): string {
  const norm = normalizeToBackendMarket(market);
  if (norm === 'Davangere') return 'Davanagere (Davangere)';
  if (norm === 'Chikkamagalore') return 'Chikkamagalore (Chikkamagaluru)';
  if (norm === 'Mysore (Bandipalya)') return 'Mysuru (Bandipalya)';
  return market;
}

export function isMlSupportedMarket(
  market: Market | string,
  backendMarkets?: string[]
): boolean {
  const norm = normalizeToBackendMarket(market);
  if (!norm) return false;
  if (backendMarkets && backendMarkets.length > 0) {
    return backendMarkets.includes(norm);
  }
  return ML_SUPPORTED_MARKETS.includes(norm);
}

export interface LiveMandiRecord {
  market: string;
  matched_market: string | null;
  variety: string | null;
  grade: string | null;
  report_date: string;
  modal_price: number;
  reported_today: boolean;
}

export interface LiveMandiResponse {
  source: string;
  commodity: string;
  unit: string;
  fetched_at: string;
  fallback: boolean;
  records: LiveMandiRecord[];
}

export type LiveMandiOutcome =
  | { ok: true; data: LiveMandiResponse }
  | {
      ok: false;
      reason: 'missing_key' | 'provider_error' | 'offline' | 'canceled';
      message: string;
    };

export async function fetchLiveMandiPrices(
  commodity: Commodity,
  signal?: AbortSignal
): Promise<LiveMandiOutcome> {
  try {
    const { data } = await apiClient.get<LiveMandiResponse>('/market-prices', {
      params: { commodity },
      signal,
    });
    return { ok: true, data };
  } catch (err) {
    const info = extractApiError(err);
    if (info.kind === 'canceled') {
      return { ok: false, reason: 'canceled', message: info.message };
    }
    if (info.status === 503) {
      return {
        ok: false,
        reason: 'missing_key',
        message: 'DATA_GOV_API_KEY is not configured in backend/.env.',
      };
    }
    if (info.kind === 'http') {
      return { ok: false, reason: 'provider_error', message: info.message };
    }
    return { ok: false, reason: 'offline', message: info.message };
  }
}

export interface LiveBoardRecord {
  state: string;
  district: string;
  market: string;
  commodity: string;
  category: string;
  variety: string;
  grade: string;
  min_price: number | null;
  max_price: number | null;
  modal_price: number;
  unit: string;
  report_date: string;
  source: string;
  previous_modal_price: number | null;
  previous_report_date: string | null;
  price_change: number | null;
  price_change_pct: number | null;
}

export interface LiveBoardResponse {
  source: string;
  resource_id: string;
  state: string;
  connection_status: 'connected' | 'cached' | 'historical';
  cached: boolean;
  is_live?: boolean;
  fetched_at: string;
  latest_report_date: string | null;
  total_records: number;
  limit: number;
  offset: number;
  records: LiveBoardRecord[];
}

export type LiveBoardOutcome =
  | { ok: true; data: LiveBoardResponse }
  | {
      ok: false;
      reason: 'unconfigured' | 'unavailable' | 'offline' | 'canceled';
      message: string;
    };

export async function fetchLiveMarketBoard(
  params: {
    state?: string;
    district?: string;
    market?: string;
    commodity?: string;
    report_date?: string;
    limit?: number;
    offset?: number;
    force_refresh?: boolean;
    mode?: 'live' | 'historical';
  } = {},
  signal?: AbortSignal
): Promise<LiveBoardOutcome> {
  try {
    const { data } = await apiClient.get<LiveBoardResponse>('/api/markets/live', {
      params: { state: 'Karnataka', limit: 150, ...params },
      signal,
    });
    return { ok: true, data };
  } catch (err) {
    const info = extractApiError(err);
    if (info.kind === 'canceled') {
      return { ok: false, reason: 'canceled', message: info.message };
    }
    if (info.status === 503) {
      return {
        ok: false,
        reason: 'unconfigured',
        message: 'Government market feed is not configured.',
      };
    }
    if (info.kind === 'http') {
      return { ok: false, reason: 'unavailable', message: info.message };
    }
    return { ok: false, reason: 'offline', message: info.message };
  }
}

export interface LiveHistoryPoint {
  report_date: string;
  min_price: number | null;
  max_price: number | null;
  modal_price: number;
  fetched_at: string;
}

export async function fetchLiveMarketHistory(
  params: {
    commodity: string;
    market: string;
    variety?: string;
    grade?: string;
    state?: string;
  },
  signal?: AbortSignal
): Promise<LiveHistoryPoint[]> {
  try {
    const { data } = await apiClient.get<{ records: LiveHistoryPoint[] }>(
      '/api/markets/live/history',
      { params, signal }
    );
    return data.records;
  } catch {
    return [];
  }
}
