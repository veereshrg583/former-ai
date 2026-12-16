export type Commodity = 'Tomato' | 'Onion';
export type Market = 'Davangere' | 'Chikkamagalore' | 'Mysore (Bandipalya)' | 'Bengaluru';
export type DataMode =
  | 'government'
  | 'historical_ml'
  | 'simulation'
  | 'demo_offline';
export type NavPageId =
  | 'farmer-home'
  | 'buyer-home'
  | 'sell-produce'
  | 'my-listings'
  | 'buy-requests'
  | 'browse-produce'
  | 'my-requests'
  | 'sell-requests'
  | 'offers'
  | 'deals'
  | 'messages'
  | 'notifications'
  | 'profile'
  | 'admin-console'
  | 'price-intelligence'
  | 'overview'
  | 'data-management'
  | 'price-forecasting'
  | 'supply-demand'
  | 'market-recommendation'
  | 'what-if';

export type HorizonDays = 3 | 5 | 7 | 10 | 14;
export type SupplyStatus = 'Surplus' | 'Shortage' | 'Balanced';

export interface PriceSeriesPoint {
  dateLabel: string;
  isoDay: number;
  historicalPrice: number | null;
  forecastPrice: number | null;
  naivePrice?: number | null;
  intervalLow?: number | null;
  intervalHigh?: number | null;
  isBoundary?: boolean;
}

export interface ForecastDayCard {
  dateLabel: string;
  dayIndex: number;
  offset: number;
  predictedPrice: number;
  deltaFromCurrent: number;
  deltaPct: number;
}

export interface SupplyDemandMetrics {
  market: Market;
  commodity: Commodity;
  expectedArrivals: number;
  estimatedDemand: number;
  openingStock: number;
  targetClosingStock: number;
  availableSupply: number;
  netRequirement: number;
  mismatch: number;
  mismatchPct: number;
  status: SupplyStatus;
}

export interface MarketRecommendationRow {
  rank: number;
  destination: Market;
  isOrigin: boolean;
  pricePerQuintal: number;
  distanceKm: number;
  grossRevenue: number;
  transportCost: number;
  netRevenue: number;
  isBest: boolean;
}

export interface AlertItem {
  id: string;
  severity: 'warning' | 'danger' | 'info';
  title: string;
  detail: string;
  commodity: Commodity;
  market: Market;
}

export interface CsvPreviewResult {
  fileName: string;
  fileSizeBytes: number;
  headers: string[];
  previewRows: string[][];
  totalDataRows: number;
  missingCellCount: number;
  duplicateRowCount: number;
  status: 'Passed' | 'Review';
  issues: string[];
}
