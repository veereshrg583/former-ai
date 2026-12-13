import {
  BASE_DEMAND_Q,
  DISTANCE_MATRIX_KM,
  EXPECTED_ARRIVALS_Q,
  FORECAST_OFFSETS,
  HISTORICAL_OFFSETS,
  MARKETS,
  MODAL_PRICES,
  OPENING_STOCK_Q,
  TARGET_CLOSING_STOCK_Q,
} from '../data/demoData';
import {
  AlertItem,
  Commodity,
  ForecastDayCard,
  HorizonDays,
  Market,
  MarketRecommendationRow,
  PriceSeriesPoint,
  SupplyDemandMetrics,
  SupplyStatus,
} from '../types/market';

export function getModalPrice(commodity: Commodity, market: Market): number {
  return MODAL_PRICES[commodity][market];
}

export function getDistanceKm(origin: Market, destination: Market): number {
  const i = MARKETS.indexOf(origin);
  const j = MARKETS.indexOf(destination);
  if (i === -1 || j === -1) return 0;
  return DISTANCE_MATRIX_KM[i][j];
}

export function getPriceSeries(
  commodity: Commodity,
  market: Market,
  horizonDays: HorizonDays
): PriceSeriesPoint[] {
  const modal = getModalPrice(commodity, market);
  const points: PriceSeriesPoint[] = HISTORICAL_OFFSETS.map((offset, idx) => {
    const day = idx + 1;
    const price = modal + offset;
    const isBoundary = day === 13;
    return {
      dateLabel: `Jun ${day}`,
      isoDay: day,
      historicalPrice: price,
      forecastPrice: isBoundary ? price : null,
      isBoundary,
    };
  });

  for (let i = 0; i < horizonDays; i++) {
    const day = 14 + i;
    points.push({
      dateLabel: `Jun ${day}`,
      isoDay: day,
      historicalPrice: null,
      forecastPrice: modal + FORECAST_OFFSETS[i],
    });
  }

  return points;
}

export function getForecastCards(
  commodity: Commodity,
  market: Market,
  horizonDays: HorizonDays
): ForecastDayCard[] {
  const modal = getModalPrice(commodity, market);
  return FORECAST_OFFSETS.slice(0, horizonDays).map((offset, idx) => {
    const predictedPrice = modal + offset;
    const deltaPct = modal === 0 ? 0 : (offset / modal) * 100;
    return {
      dateLabel: `Jun ${14 + idx}`,
      dayIndex: idx + 1,
      offset,
      predictedPrice,
      deltaFromCurrent: offset,
      deltaPct,
    };
  });
}

export function getPredictedPriceForHorizon(
  commodity: Commodity,
  market: Market,
  horizonDays: HorizonDays
): number {
  const modal = getModalPrice(commodity, market);
  return modal + FORECAST_OFFSETS[horizonDays - 1];
}

export function getSupplyStatus(mismatch: number): SupplyStatus {
  if (Math.abs(mismatch) < 1e-9) return 'Balanced';
  return mismatch > 0 ? 'Surplus' : 'Shortage';
}

export function getSupplyDemandMetrics(
  commodity: Commodity,
  market: Market,
  arrivalsDeltaPct = 0,
  demandDeltaPct = 0
): SupplyDemandMetrics {
  const baseArrivals = EXPECTED_ARRIVALS_Q[commodity][market];
  const expectedArrivals = baseArrivals * (1 + arrivalsDeltaPct / 100);
  const estimatedDemand = BASE_DEMAND_Q * (1 + demandDeltaPct / 100);
  const availableSupply = expectedArrivals + OPENING_STOCK_Q;
  const netRequirement = estimatedDemand + TARGET_CLOSING_STOCK_Q;
  const mismatch = availableSupply - netRequirement;
  const mismatchPct =
    netRequirement === 0 ? 0 : (100 * mismatch) / netRequirement;

  return {
    market,
    commodity,
    expectedArrivals,
    estimatedDemand,
    openingStock: OPENING_STOCK_Q,
    targetClosingStock: TARGET_CLOSING_STOCK_Q,
    availableSupply,
    netRequirement,
    mismatch,
    mismatchPct,
    status: getSupplyStatus(mismatch),
  };
}

export interface RecommendationParams {
  commodity: Commodity;
  origin: Market;
  destinations: Market[];
  quantityQuintals: number;
  transportRatePerTonneKm: number;
}

export function getMarketRecommendations({
  commodity,
  origin,
  destinations,
  quantityQuintals,
  transportRatePerTonneKm,
}: RecommendationParams): MarketRecommendationRow[] {
  if (
    destinations.length === 0 ||
    !Number.isFinite(quantityQuintals) ||
    quantityQuintals <= 0 ||
    !Number.isFinite(transportRatePerTonneKm) ||
    transportRatePerTonneKm < 0
  ) {
    return [];
  }

  const tonnes = quantityQuintals / 10;

  const rawRows = destinations.map((destination) => {
    const pricePerQuintal = getModalPrice(commodity, destination);
    const distanceKm = getDistanceKm(origin, destination);
    const grossRevenue = pricePerQuintal * quantityQuintals;
    const transportCost = distanceKm * transportRatePerTonneKm * tonnes;
    const netRevenue = grossRevenue - transportCost;

    return {
      destination,
      isOrigin: destination === origin,
      pricePerQuintal,
      distanceKm,
      grossRevenue,
      transportCost,
      netRevenue,
    };
  });

  rawRows.sort((a, b) => {
    if (b.netRevenue !== a.netRevenue) {
      return b.netRevenue - a.netRevenue;
    }
    if (a.distanceKm !== b.distanceKm) {
      return a.distanceKm - b.distanceKm;
    }
    return MARKETS.indexOf(a.destination) - MARKETS.indexOf(b.destination);
  });

  const bestNet = rawRows[0]?.netRevenue ?? 0;

  return rawRows.map((row, idx) => ({
    ...row,
    rank: idx + 1,
    isBest: Math.abs(row.netRevenue - bestNet) < 1e-6,
  }));
}

export function getContextualAlerts(
  commodity: Commodity,
  market: Market
): AlertItem[] {
  const currentSupply = getSupplyDemandMetrics(commodity, market);
  const allMarkets = MARKETS.map((m) => getSupplyDemandMetrics(commodity, m));
  const recs = getMarketRecommendations({
    commodity,
    origin: market,
    destinations: [...MARKETS],
    quantityQuintals: 10,
    transportRatePerTonneKm: 4,
  });
  const bestMarket = recs[0];
  const localRec = recs.find((r) => r.destination === market);

  const alerts: AlertItem[] = [];

  if (currentSupply.status === 'Surplus') {
    alerts.push({
      id: `supply-${commodity}-${market}`,
      severity: 'warning',
      title: `${market} ${commodity} Surplus (+${Math.round(currentSupply.mismatch)} q)`,
      detail: `Available supply (${Math.round(currentSupply.availableSupply)} q) exceeds net requirement (${Math.round(currentSupply.netRequirement)} q) by ${currentSupply.mismatchPct.toFixed(2)}%.`,
      commodity,
      market,
    });
  } else if (currentSupply.status === 'Shortage') {
    alerts.push({
      id: `supply-${commodity}-${market}`,
      severity: 'danger',
      title: `${market} ${commodity} Shortage (${Math.round(currentSupply.mismatch)} q)`,
      detail: `Net requirement (${Math.round(currentSupply.netRequirement)} q) exceeds available supply (${Math.round(currentSupply.availableSupply)} q).`,
      commodity,
      market,
    });
  } else {
    alerts.push({
      id: `supply-${commodity}-${market}`,
      severity: 'info',
      title: `${market} ${commodity} Balanced (0 q)`,
      detail: `Available supply matches the ${Math.round(currentSupply.netRequirement)} q net market requirement.`,
      commodity,
      market,
    });
  }

  if (bestMarket && localRec && bestMarket.destination !== market) {
    const netGain = bestMarket.netRevenue - localRec.netRevenue;
    alerts.push({
      id: `route-${commodity}-${market}`,
      severity: 'info',
      title: `Higher net return in ${bestMarket.destination}`,
      detail: `For 10 q at ₹4/tonne-km, ${bestMarket.destination} nets ₹${Math.round(netGain).toLocaleString('en-IN')} more than selling locally in ${market}.`,
      commodity,
      market: bestMarket.destination,
    });
  }

  const shortageMarket = allMarkets.find(
    (m) => m.status === 'Shortage' && m.market !== market
  );
  if (shortageMarket) {
    alerts.push({
      id: `cross-${commodity}-${shortageMarket.market}`,
      severity: 'danger',
      title: `${shortageMarket.market} deficit watch`,
      detail: `${shortageMarket.market} shows a ${Math.abs(Math.round(shortageMarket.mismatch))} q ${commodity.toLowerCase()} deficit against target closing stock.`,
      commodity,
      market: shortageMarket.market,
    });
  }

  return alerts;
}
