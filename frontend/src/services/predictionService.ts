import { Commodity, HorizonDays, Market } from '@/types/market';
import { apiClient, extractApiError } from './apiClient';
import { BackendMlMarket, normalizeToBackendMarket } from './marketService';

export type MlModelName =
  | 'SeasonalMA'
  | 'ARIMA'
  | 'RandomForest'
  | 'MA7'
  | 'Naive';

export const ML_MODELS: readonly MlModelName[] = [
  'SeasonalMA',
  'ARIMA',
  'RandomForest',
  'MA7',
  'Naive',
];

export interface MlPredictResponse {
  dataset_id?: string;
  commodity: Commodity;
  market: BackendMlMarket;
  model: MlModelName;
  as_of: string;
  dates: string[];
  predicted_prices: number[];
  unit: string;
  interval95: [number, number][] | null;
  evaluation?: { N: number; MAE: number; RMSE: number; MAPE: number | null; naive_MAE: number } | null;
  uncertainty_status?: string;
  historical: boolean;
  uses_arrivals: boolean;
  disclaimer?: string;
}

export interface MlMetricRecord {
  commodity: string;
  market: string;
  model: MlModelName;
  N: number;
  MAE: number;
  RMSE: number;
}

export interface HistoricalObservation {
  date: string;
  modal_price: number;
  arrival_quantity_q: number | null;
}

export interface HistoricalResponse {
  commodity: Commodity;
  market: BackendMlMarket;
  unit: string;
  dataset_total_records: number;
  pair_total_records: number;
  as_of: string;
  records: HistoricalObservation[];
}

export type PredictOutcome =
  | { ok: true; data: MlPredictResponse }
  | {
      ok: false;
      reason: 'unsupported_market' | 'offline' | 'http' | 'canceled';
      message: string;
    };

export async function fetchPrediction(
  commodity: Commodity,
  market: Market | string,
  days: HorizonDays,
  model: MlModelName,
  signal?: AbortSignal,
  datasetId = 'bundled',
  arrivalChangePct = 0
): Promise<PredictOutcome> {
  const backendMarket =
    datasetId === 'bundled' || datasetId === 'synthetic'
      ? normalizeToBackendMarket(market)
      : market;
  if (!backendMarket) {
    return {
      ok: false,
      reason: 'unsupported_market',
      message: 'Forecast unavailable for this market.',
    };
  }

  try {
    const { data } = await apiClient.get<MlPredictResponse>('/api/forecast', {
      params: {
        commodity,
        market: backendMarket,
        days,
        model,
        dataset_id: datasetId,
        arrival_change_pct: arrivalChangePct,
      },
      signal,
    });
    return { ok: true, data };
  } catch (err) {
    const info = extractApiError(err);
    if (info.kind === 'canceled') {
      return { ok: false, reason: 'canceled', message: info.message };
    }
    return {
      ok: false,
      reason: info.kind === 'http' ? 'http' : 'offline',
      message: info.message,
    };
  }
}

export interface HoldoutEvaluationRow {
  dataset_id: string;
  evaluation_method: string;
  commodity: string;
  market: string;
  model: MlModelName;
  training_range: string;
  testing_range: string;
  forecast_origin: string;
  horizon_days: number;
  N: number;
  MAE: number;
  RMSE: number;
  MAPE: number | null;
  zeros_excluded_from_mape: number;
  naive_MAE: number;
  naive_MAPE: number | null;
  improvement_pct: number;
  is_best: boolean;
}

export async function fetchHoldoutEvaluation(
  datasetId = 'synthetic',
  signal?: AbortSignal
): Promise<HoldoutEvaluationRow[]> {
  try {
    const { data } = await apiClient.get<{ rows: HoldoutEvaluationRow[] }>(
      '/api/evaluation/holdout',
      { params: { dataset_id: datasetId }, signal }
    );
    return data.rows;
  } catch {
    return [];
  }
}

export async function fetchMetrics(
  signal?: AbortSignal
): Promise<MlMetricRecord[] | null> {
  try {
    const { data } = await apiClient.get<MlMetricRecord[]>('/metrics', {
      signal,
    });
    return data;
  } catch {
    return null;
  }
}

export interface VolatilityPoint {
  date: string;
  modal_price: number;
  daily_pct_change: number;
  rolling_mean: number;
  rolling_std: number;
}

export interface VolatilityResponse {
  commodity: string;
  market: string;
  dataset_id: string;
  window_days: number;
  observations: number;
  as_of: string;
  seven_day_volatility_pct: number;
  volatility_level: 'Low volatility' | 'Moderate volatility' | 'High volatility';
  largest_observed_drop_pct: number;
  price_trend: 'Rising' | 'Falling' | 'Stable';
  thresholds_note: string;
  series: VolatilityPoint[];
}

export interface ModelComparisonRow {
  commodity: string;
  market: string;
  model: MlModelName;
  horizon_days: number;
  training_cutoff: string;
  evaluation_period: string;
  N: number;
  MAE: number;
  RMSE: number;
  naive_MAE: number;
  naive_RMSE: number;
  improvement_pct: number;
  is_best: boolean;
}

export async function fetchHistorical(
  commodity: Commodity | string,
  market: Market | string,
  days = 14,
  signal?: AbortSignal,
  datasetId = 'bundled'
): Promise<HistoricalResponse | null> {
  const backendMarket =
    datasetId === 'bundled' ? normalizeToBackendMarket(market) : market;
  if (!backendMarket) return null;
  try {
    const { data } = await apiClient.get<HistoricalResponse>('/historical', {
      params: { commodity, market: backendMarket, days, dataset_id: datasetId },
      signal,
    });
    return data;
  } catch {
    return null;
  }
}

export async function fetchVolatility(
  commodity: Commodity | string,
  market: Market | string,
  window = 7,
  datasetId = 'bundled',
  signal?: AbortSignal
): Promise<VolatilityResponse | null> {
  const backendMarket =
    datasetId === 'bundled' ? normalizeToBackendMarket(market) : market;
  if (!backendMarket) return null;
  try {
    const { data } = await apiClient.get<VolatilityResponse>('/volatility', {
      params: { commodity, market: backendMarket, window, dataset_id: datasetId },
      signal,
    });
    return data;
  } catch {
    return null;
  }
}

export async function fetchModelComparison(
  signal?: AbortSignal
): Promise<ModelComparisonRow[]> {
  try {
    const { data } = await apiClient.get<{ rows: ModelComparisonRow[] }>(
      '/model-comparison',
      { signal }
    );
    return data.rows;
  } catch {
    return [];
  }
}
