import { useMemo } from 'react';
import {
  DEFAULT_RECOMMENDATION_QUANTITY_Q,
  DEFAULT_TRANSPORT_RATE_RS_PER_TONNE_KM,
  MARKETS,
} from '@/data/demoData';
import { useAssistantContext } from '@/context/AssistantContext';
import {
  getForecastCards,
  getMarketRecommendations,
  getModalPrice,
  getPredictedPriceForHorizon,
  getPriceSeries,
  getSupplyDemandMetrics,
} from '@/utils/marketCalculations';

export function useDashboardContext() {
  const { dashboard } = useAssistantContext();
  const {
    activePage,
    commodity,
    market,
    horizonDays,
    datasetId,
    datasetLabel,
    simulationArrivalsPct,
    simulationDemandPct,
    csvPreview,
    shareCsvWithAi,
  } = dashboard;

  return useMemo(() => {
    const modalPrice = getModalPrice(commodity, market);
    const predictedPrice = getPredictedPriceForHorizon(
      commodity,
      market,
      horizonDays
    );
    const forecastCards = getForecastCards(commodity, market, horizonDays);
    const priceSeries = getPriceSeries(commodity, market, horizonDays);
    const supplyDemand = getSupplyDemandMetrics(commodity, market);
    const allMarketSupply = MARKETS.map((m) =>
      getSupplyDemandMetrics(commodity, m)
    );
    const recommendations = getMarketRecommendations({
      commodity,
      origin: market,
      destinations: [...MARKETS],
      quantityQuintals: DEFAULT_RECOMMENDATION_QUANTITY_Q,
      transportRatePerTonneKm: DEFAULT_TRANSPORT_RATE_RS_PER_TONNE_KM,
    });
    const simulated = getSupplyDemandMetrics(
      commodity,
      market,
      simulationArrivalsPct,
      simulationDemandPct
    );

    return {
      activePage,
      commodity,
      market,
      horizonDays,
      datasetId,
      datasetLabel,
      modalPrice,
      predictedPrice,
      forecastCards,
      historicalPrices: priceSeries.filter((p) => p.historicalPrice !== null),
      supplyDemand,
      allMarketSupply,
      recommendations,
      simulation: {
        arrivalsDeltaPct: simulationArrivalsPct,
        demandDeltaPct: simulationDemandPct,
        simulated,
      },
      csvSummary:
        csvPreview && shareCsvWithAi
          ? {
              fileName: csvPreview.fileName,
              totalDataRows: csvPreview.totalDataRows,
              missingCellCount: csvPreview.missingCellCount,
              duplicateRowCount: csvPreview.duplicateRowCount,
              status: csvPreview.status,
              headers: csvPreview.headers,
            }
          : null,
    };
  }, [
    activePage,
    commodity,
    csvPreview,
    datasetId,
    datasetLabel,
    horizonDays,
    market,
    shareCsvWithAi,
    simulationArrivalsPct,
    simulationDemandPct,
  ]);
}
