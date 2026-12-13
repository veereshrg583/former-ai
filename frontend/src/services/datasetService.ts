import { apiClient, API_BASE_URL } from './apiClient';

export interface ImportedDatasetSummary {
  dataset_id: string;
  name: string;
  created_at: string;
  total_rows: number;
  accepted_rows: number;
  rejected_rows: number;
  imputed_prices?: number;
  missing_values: number;
  duplicate_rows: number;
  unit_conversions: number;
  outlier_count: number;
  markets: string[];
  commodities: string[];
  earliest_date: string | null;
  latest_date: string | null;
}

export interface DatasetImportResponse extends ImportedDatasetSummary {
  rejected_samples: { row: number; reason: string }[];
  preview: {
    date: string;
    commodity: string;
    market: string;
    modal_price_inr_per_q: number;
    arrivals_q: number | null;
    variety: string | null;
    grade: string | null;
    is_outlier: number;
  }[];
}

export interface DatasetListResponse {
  bundled: {
    dataset_id: string;
    name: string;
    total_rows: number;
    markets: string[];
    commodities: string[];
    earliest_date: string;
    latest_date: string;
  };
  imported: ImportedDatasetSummary[];
}

export async function importDatasetCsv(payload: {
  file_name: string;
  csv_text: string;
  price_unit: string;
  arrival_unit: string;
  column_mapping?: Record<string, string>;
}): Promise<DatasetImportResponse> {
  const { data } = await apiClient.post<DatasetImportResponse>(
    '/api/datasets/import',
    payload
  );
  return data;
}

export async function listDatasets(
  signal?: AbortSignal
): Promise<DatasetListResponse> {
  const { data } = await apiClient.get<DatasetListResponse>('/api/datasets', {
    signal,
  });
  return data;
}

export async function deleteImportedDataset(datasetId: string): Promise<void> {
  await apiClient.delete(`/api/datasets/${encodeURIComponent(datasetId)}`);
}

export function getExportDatasetCsvUrl(datasetId: string): string {
  return `${API_BASE_URL}/api/datasets/${encodeURIComponent(datasetId)}/export`;
}

export async function generateSyntheticDataset(seed = 42): Promise<{
  dataset_id: string;
  records_after_imputation: number;
  metadata: Record<string, unknown>;
}> {
  const { data } = await apiClient.post('/api/synthetic/generate', null, {
    params: { seed },
  });
  return data;
}
