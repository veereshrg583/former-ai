import { Commodity } from '@/types/market';
import { apiClient, extractApiError } from './apiClient';
import { BackendMlMarket } from './marketService';
import { MlModelName } from './predictionService';

export interface ScenarioMarketInput {
  arrivals: number;
  demand: number;
  free_storage: number;
  transport: number;
  arrival_change_pct: number;
  demand_change_pct: number;
}

export interface ScenarioRequest {
  commodity: Commodity;
  day: number;
  quantity: number;
  model: MlModelName;
  inputs: Record<BackendMlMarket, ScenarioMarketInput>;
}

export interface ScenarioMarketResult {
  market: BackendMlMarket;
  date: string;
  price: number;
  excess_q: number;
  shortage_q: number;
  status: 'excess' | 'shortage' | 'within capacity';
  net_revenue: number;
}

export interface ScenarioResponse {
  historical: boolean;
  assumptions: string;
  baseline: ScenarioMarketResult[];
  scenario: ScenarioMarketResult[];
}

export type ScenarioOutcome =
  | { ok: true; data: ScenarioResponse }
  | { ok: false; reason: 'canceled' | 'http' | 'offline'; message: string };

export interface MarketBalanceInputPayload {
  market: string;
  arrivals_q: number;
  demand_q: number;
  free_storage_q: number;
  occupied_storage_q?: number;
  total_storage_q?: number;
  opening_stock_q?: number;
  target_closing_stock_q?: number;
}

export interface BalanceAlertItem {
  type: string;
  severity: 'danger' | 'warning' | 'info';
  rule: string;
}

export interface MarketBalanceResult {
  market: string;
  arrivals_q: number;
  demand_q: number;
  free_storage_q: number;
  occupied_storage_q: number;
  total_storage_q: number;
  opening_stock_q: number;
  target_closing_stock_q: number;
  available_supply_q: number;
  net_requirement_q: number;
  supply_ratio: number | null;
  raw_gap_q: number;
  storable_surplus_q: number;
  excess_beyond_capacity_q: number;
  shortage_q: number;
  mismatch_pct: number | null;
  storage_utilization_pct: number;
  current_storage_utilization_pct: number;
  projected_storage_utilization_pct: number;
  remaining_free_capacity_q: number;
  status:
    | 'Shortage'
    | 'Balanced'
    | 'Surplus Within Storage Capacity'
    | 'Excess Beyond Storage Capacity';
  alerts: BalanceAlertItem[];
  shortage_risk: string;
  wastage_risk: string;
  price_pressure: string;
  explanation: string;
}

export async function fetchMarketConfig(signal?: AbortSignal) {
  const { data } = await apiClient.get('/api/config/markets', { signal });
  return data as {
    provenance: string;
    markets: string[];
    thresholds: {
      acute_shortage_ratio: number;
      excess_supply_ratio: number;
      high_storage_utilization_pct: number;
      shortage_alert_pct: number;
    };
    market_parameters: Record<
      string,
      {
        estimated_daily_demand_q: number;
        total_storage_capacity_q: number;
        occupied_storage_q: number;
        free_storage_capacity_q: number;
      }
    >;
    transport_cost_inr_per_q: Record<string, Record<string, number>>;
    distances_km: Record<string, Record<string, number>>;
    default_rate_inr_per_tonne_km: number;
  };
}

export interface SavedScenarioItem {
  scenario_id: string;
  name: string;
  dataset_id: string;
  dataset_version: string;
  seed: number;
  commodity: string;
  market: string;
  forecast_model: string;
  forecast_date: string;
  arrival_change_pct: number;
  demand_change_pct: number;
  storage_settings: Record<string, unknown>;
  transport_settings: Record<string, unknown>;
  original_values: Record<string, unknown>;
  simulated_outputs: Record<string, unknown>;
  created_at: string;
}

export async function saveScenarioRecord(
  payload: Omit<SavedScenarioItem, 'scenario_id' | 'created_at'> & { scenario_id?: string }
): Promise<SavedScenarioItem> {
  const { data } = await apiClient.post<SavedScenarioItem>('/api/scenarios/save', payload);
  return data;
}

export async function listSavedScenarios(): Promise<SavedScenarioItem[]> {
  const { data } = await apiClient.get<{ scenarios: SavedScenarioItem[] }>('/api/scenarios');
  return data.scenarios;
}

export async function deleteSavedScenario(scenarioId: string): Promise<void> {
  await apiClient.delete(`/api/scenarios/${encodeURIComponent(scenarioId)}`);
}

export async function analyzeSupplyDemand(
  payload: {
    use_advanced_stock: boolean;
    shortage_alert_pct?: number;
    acute_shortage_ratio?: number;
    excess_supply_ratio?: number;
    high_utilization_pct?: number;
    markets: MarketBalanceInputPayload[];
  },
  signal?: AbortSignal
): Promise<{ use_advanced_stock: boolean; results: MarketBalanceResult[] }> {
  const { data } = await apiClient.post<{
    use_advanced_stock: boolean;
    results: MarketBalanceResult[];
  }>('/api/supply-demand/analyze', payload, { signal });
  return data;
}

export interface RedistributionTransfer {
  source_market: string;
  destination_market: string;
  suggested_quantity_q: number;
  transport_cost_per_q: number;
  estimated_transport_cost_rs: number;
  remaining_source_excess_q: number;
  remaining_destination_shortage_q: number;
}

export async function planRedistribution(
  payload: {
    markets: MarketBalanceInputPayload[];
    distances_km: Record<string, Record<string, number>>;
    rate_per_tonne_km: number;
    max_budget_rs?: number;
  },
  signal?: AbortSignal
): Promise<{ mode: string; transfers: RedistributionTransfer[]; note: string }> {
  const { data } = await apiClient.post('/api/redistribution/plan', payload, {
    signal,
  });
  return data;
}

export async function postScenario(
  payload: ScenarioRequest,
  signal?: AbortSignal
): Promise<ScenarioOutcome> {
  try {
    const { data } = await apiClient.post<ScenarioResponse>(
      '/scenario',
      payload,
      { signal }
    );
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
