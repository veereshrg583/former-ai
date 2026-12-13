import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Calendar,
  Cpu,
  HelpCircle,
  Info,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { PriceTrendChart } from '../components/charts/PriceTrendChart';
import { CropGraphic } from '../components/illustrations/AgriculturalGraphics';
import {
  AnimatedCard,
  AnimatedCounter,
  CropTransition,
} from '../components/motion/MotionPrimitives';
import { normalizeToBackendMarket } from '../services/marketService';
import {
  fetchHistorical,
  fetchHoldoutEvaluation,
  fetchMetrics,
  fetchModelComparison,
  fetchPrediction,
  fetchVolatility,
  HistoricalResponse,
  HoldoutEvaluationRow,
  ML_MODELS,
  MlMetricRecord,
  MlModelName,
  MlPredictResponse,
  ModelComparisonRow,
  VolatilityResponse,
} from '../services/predictionService';
import {
  Commodity,
  ForecastDayCard,
  HorizonDays,
  Market,
  PriceSeriesPoint,
} from '../types/market';
import { formatINR } from '../utils/formatters';

interface PriceForecastingPageProps {
  commodity: Commodity;
  market: Market;
  horizonDays: HorizonDays;
  onChangeHorizon: (h: HorizonDays) => void;
  datasetId?: string;
  datasetLabel?: string;
}

export const PriceForecastingPage: React.FC<PriceForecastingPageProps> = ({
  commodity,
  market,
  horizonDays,
  onChangeHorizon,
  datasetId = 'bundled',
  datasetLabel = 'Karnataka 2023–2024 Historical Dataset',
}) => {
  const [selectedModel, setSelectedModel] = useState<MlModelName>('SeasonalMA');
  const [mlForecast, setMlForecast] = useState<MlPredictResponse | null>(null);
  const [naiveForecast, setNaiveForecast] = useState<MlPredictResponse | null>(null);
  const [historicalData, setHistoricalData] = useState<HistoricalResponse | null>(null);
  const [volatility, setVolatility] = useState<VolatilityResponse | null>(null);
  const [comparisonRows, setComparisonRows] = useState<ModelComparisonRow[]>([]);
  const [holdoutRows, setHoldoutRows] = useState<HoldoutEvaluationRow[]>([]);
  const [mlMetrics, setMlMetrics] = useState<MlMetricRecord[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorState, setErrorState] = useState<{
    kind: 'unsupported_market' | 'offline' | 'http';
    message: string;
  } | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setHoldoutRows([]);
    if (datasetId !== 'bundled' && datasetId !== 'synthetic') return;
    void fetchMetrics(controller.signal).then((m) => {
      if (m) setMlMetrics(m);
    });
    void fetchModelComparison(controller.signal).then((rows) => {
      setComparisonRows(rows);
    });
    void fetchHoldoutEvaluation(
      datasetId === 'bundled' ? 'bundled' : 'synthetic',
      controller.signal
    ).then((rows) => {
      if (!controller.signal.aborted) setHoldoutRows(rows);
    });
    return () => controller.abort();
  }, [reloadTick, datasetId]);

  useEffect(() => {
    const controller = new AbortController();

    const backendMarket = datasetId === 'bundled' || datasetId === 'synthetic'
      ? normalizeToBackendMarket(market) : market;
    if (!backendMarket) {
      setMlForecast(null);
      setNaiveForecast(null);
      setHistoricalData(null);
      setVolatility(null);
      setLoading(false);
      setErrorState({
        kind: 'unsupported_market',
        message: 'Forecast unavailable for this market.',
      });
      return () => controller.abort();
    }

    setLoading(true);
    setErrorState(null);

    void Promise.all([
      fetchPrediction(commodity, market, horizonDays, selectedModel, controller.signal, datasetId),
      fetchPrediction(commodity, market, horizonDays, 'Naive', controller.signal, datasetId),
      fetchHistorical(commodity, market, 21, controller.signal, datasetId),
      fetchVolatility(commodity, market, 7, datasetId, controller.signal),
    ])
      .then(([predRes, naiveRes, histRes, volRes]) => {
        if (controller.signal.aborted) return;
        setLoading(false);
        if (predRes.ok) {
          setMlForecast(predRes.data);
          setNaiveForecast(naiveRes.ok ? naiveRes.data : null);
          setHistoricalData(histRes);
          setVolatility(volRes);
          setErrorState(null);
        } else if (predRes.reason !== 'canceled') {
          setMlForecast(null);
          setNaiveForecast(null);
          setHistoricalData(null);
          setVolatility(null);
          setErrorState({
            kind: predRes.reason,
            message: predRes.message,
          });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [commodity, market, horizonDays, selectedModel, datasetId, reloadTick]);

  const activeMetric = useMemo(() => {
    const backendMarket = normalizeToBackendMarket(market);
    if (!mlMetrics || !backendMarket || datasetId !== 'bundled') return null;
    return (
      mlMetrics.find(
        (m) =>
          m.commodity === commodity &&
          m.market === backendMarket &&
          m.model === selectedModel
      ) ?? null
    );
  }, [mlMetrics, commodity, market, selectedModel, datasetId]);

  const pairComparison = useMemo(() => {
    const backendMarket = normalizeToBackendMarket(market);
    if (!backendMarket) return [];
    return comparisonRows.filter(
      (r) => r.commodity === commodity && r.market === backendMarket
    );
  }, [comparisonRows, commodity, market]);

  const latestHistoricalPrice = useMemo(() => {
    if (!historicalData || historicalData.records.length === 0) {
      return mlForecast?.predicted_prices[0] ?? 0;
    }
    return historicalData.records[historicalData.records.length - 1].modal_price;
  }, [historicalData, mlForecast]);

  const series: PriceSeriesPoint[] = useMemo(() => {
    if (!mlForecast) return [];
    const points: PriceSeriesPoint[] = [];
    const histRecords = historicalData?.records ?? [];

    histRecords.forEach((rec, idx) => {
      const isLast = idx === histRecords.length - 1;
      points.push({
        dateLabel: rec.date.slice(5),
        isoDay: idx + 1,
        historicalPrice: rec.modal_price,
        forecastPrice: isLast ? rec.modal_price : null,
        naivePrice: isLast ? rec.modal_price : null,
        isBoundary: isLast,
      });
    });

    mlForecast.dates.forEach((dt, idx) => {
      const pred = Math.round(mlForecast.predicted_prices[idx] ?? 0);
      const naiveP = naiveForecast ? Math.round(naiveForecast.predicted_prices[idx] ?? pred) : null;
      const iv = mlForecast.interval95?.[idx];
      points.push({
        dateLabel: dt.slice(5),
        isoDay: histRecords.length + idx + 1,
        historicalPrice: null,
        forecastPrice: pred,
        naivePrice: naiveP,
        intervalLow: iv ? Math.max(0, Math.round(iv[0])) : null,
        intervalHigh: iv ? Math.round(iv[1]) : null,
      });
    });

    return points;
  }, [mlForecast, naiveForecast, historicalData]);

  const cards: ForecastDayCard[] = useMemo(() => {
    if (!mlForecast) return [];
    const basePrice = latestHistoricalPrice || mlForecast.predicted_prices[0] || 0;
    return mlForecast.dates.map((dt, idx) => {
      const pred = Math.round(mlForecast.predicted_prices[idx] ?? 0);
      const delta = pred - Math.round(basePrice);
      const deltaPct = basePrice === 0 ? 0 : (delta / basePrice) * 100;
      return {
        dateLabel: dt,
        dayIndex: idx + 1,
        offset: delta,
        predictedPrice: pred,
        deltaFromCurrent: delta,
        deltaPct,
      };
    });
  }, [mlForecast, latestHistoricalPrice]);

  return (
    <div className="space-y-5">
      {/* Crop-Specific Hero Strip & Controls */}
      <AnimatedCard
        index={0}
        hoverLift={false}
        className="card-surface flex flex-wrap items-center justify-between gap-4 border-[#FFE2AD] bg-gradient-to-r from-[#FFF8ED] via-white to-white p-4 sm:p-5"
      >
        <div className="flex items-center gap-3.5">
          <CropTransition cropKey={commodity}>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF8ED] ring-1 ring-[#FFE2AD]">
              <CropGraphic commodity={commodity} className="h-9 w-9" />
            </div>
          </CropTransition>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[#192C22] sm:text-lg">
                {commodity} Price Forecast — {market}
              </h2>
              <span className="rounded-full bg-[#EEF7F1] px-2.5 py-0.5 text-[11px] font-semibold text-[#174D35]">
                {datasetId === 'bundled' ? 'Historical ML Forecast' : `Imported: ${datasetLabel}`}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#65756B]">
              {mlForecast
                ? `Cutoff ${mlForecast.as_of} (${formatINR(latestHistoricalPrice)}/q) → ${horizonDays}-day ${mlForecast.model} vs Naive baseline`
                : 'Price history and modeled forecasts for the selected dataset'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {activeMetric && (
            <div className="flex items-center gap-2 rounded-full border border-[#FFE2AD] bg-[#FFF8ED] px-3.5 py-1.5 text-xs">
              <span className="font-medium text-[#65756B]">
                {selectedModel} MAE:
              </span>
              <span className="font-bold text-[#192C22] tabular-nums">
                ₹{Math.round(activeMetric.MAE)}/q
              </span>
              <span className="text-[#65756B]">·</span>
              <span className="font-medium text-[#65756B]">RMSE:</span>
              <span className="font-bold text-[#192C22] tabular-nums">
                ₹{Math.round(activeMetric.RMSE)}/q
              </span>
            </div>
          )}

          <div
            role="group"
            aria-label="ML model selector"
            className="inline-flex items-center gap-0.5 rounded-full border border-[#192C22]/12 bg-[#F7F9F5] p-1"
          >
            <Cpu className="ml-2 mr-1 h-3.5 w-3.5 text-[#174D35]" />
            {ML_MODELS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setSelectedModel(m)}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                  selectedModel === m
                    ? 'bg-[#174D35] text-white shadow-xs'
                    : 'text-[#192C22]/75 hover:text-[#192C22]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Forecast horizon selector"
            className="inline-flex rounded-full border border-[#192C22]/12 bg-[#F7F9F5] p-1"
          >
            {([3, 5, 7, 10, 14] as HorizonDays[]).map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => onChangeHorizon(h)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                  horizonDays === h
                    ? 'bg-[#174D35] text-white shadow-xs'
                    : 'text-[#192C22]/75 hover:text-[#192C22]'
                }`}
              >
                {h}d
              </button>
            ))}
          </div>
        </div>
      </AnimatedCard>

      {/* Unavailable / Offline / Loading States */}
      {loading && (
        <div className="card-surface p-6 text-center text-xs font-medium text-[#65756B]">
          Loading {selectedModel} forecast, Naive baseline, and historical volatility...
        </div>
      )}

      {!loading && errorState && (
        <div
          role="alert"
          className="card-surface flex flex-wrap items-center justify-between gap-3 border-[#F7C6C2] bg-[#FEF1F0] p-5"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC5B52]" />
            <div>
              <p className="text-sm font-bold text-[#DC5B52]">
                {errorState.kind === 'unsupported_market'
                  ? 'Forecast unavailable for this market.'
                  : 'Forecast unavailable for this selection'}
              </p>
              <p className="mt-0.5 text-xs text-[#192C22]/85">
                {errorState.kind === 'unsupported_market'
                  ? `${market} does not have a trained 2023–2024 ML model (supported markets: Davangere, Chikkamagalore, Mysore (Bandipalya)). Bengaluru is never conflated with Chikkamagalore.`
                  : errorState.message}
              </p>
            </div>
          </div>
          {errorState.kind !== 'unsupported_market' && (
            <button
              type="button"
              onClick={() => setReloadTick((t) => t + 1)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-[#192C22] shadow-xs hover:bg-[#F7F9F5]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          )}
        </div>
      )}

      {/* Connected Historical & Forecast Chart */}
      {!loading && mlForecast && series.length > 0 && (
        <>
          <AnimatedCard index={1} hoverLift={false} className="card-surface p-4 sm:p-6">
            <PriceTrendChart data={series} height={310} />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#192C22]/6 pt-3 text-xs text-[#65756B]">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-5 rounded-full bg-[#247A4B]" />
                  Observed History (up to {historicalData?.as_of ?? mlForecast.as_of})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-5 border-t-2 border-dashed border-[#F4A340]" />
                  {mlForecast.model} Forecast
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-5 border-t-2 border-dotted border-[#65756B]" />
                  Naive Baseline
                </span>
                {mlForecast.interval95 && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-4 rounded-xs bg-[#FFE2AD]" />
                    ARIMA 95% Interval
                  </span>
                )}
              </div>
              <span>Cutoff: {mlForecast.as_of} · {mlForecast.unit}</span>
            </div>
          </AnimatedCard>

          {/* Volatility Engine Summary */}
          {volatility && (
            <AnimatedCard index={2} hoverLift={false} className="card-surface p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Activity className="h-5 w-5 text-[#174D35]" />
                  <div>
                    <h3 className="text-sm font-bold text-[#192C22]">
                      Historical Price Volatility ({volatility.window_days}-Day Window)
                    </h3>
                    <p className="text-xs text-[#65756B]">
                      {volatility.thresholds_note}
                    </p>
                  </div>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    volatility.volatility_level === 'High volatility'
                      ? 'bg-[#FEF1F0] text-[#DC5B52]'
                      : volatility.volatility_level === 'Moderate volatility'
                        ? 'bg-[#FFF8ED] text-[#B87520]'
                        : 'bg-[#EEF7F1] text-[#174D35]'
                  }`}
                >
                  {volatility.volatility_level} ({volatility.seven_day_volatility_pct}%)
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div className="rounded-xl bg-[#F7F9F5] p-3">
                  <p className="text-[#65756B]">7-Day Return Std Dev</p>
                  <p className="mt-0.5 font-bold text-[#192C22] tabular-nums">
                    {volatility.seven_day_volatility_pct}%
                  </p>
                </div>
                <div className="rounded-xl bg-[#F7F9F5] p-3">
                  <p className="text-[#65756B]">Largest Observed Drop</p>
                  <p className="mt-0.5 font-bold text-[#DC5B52] tabular-nums">
                    {volatility.largest_observed_drop_pct}%
                  </p>
                </div>
                <div className="rounded-xl bg-[#F7F9F5] p-3">
                  <p className="text-[#65756B]">Movement Trend</p>
                  <p className="mt-0.5 font-bold text-[#192C22]">{volatility.price_trend}</p>
                </div>
                <div className="rounded-xl bg-[#F7F9F5] p-3">
                  <p className="text-[#65756B]">Observations</p>
                  <p className="mt-0.5 font-bold text-[#192C22] tabular-nums">
                    {volatility.observations} days (as of {volatility.as_of})
                  </p>
                </div>
              </div>
            </AnimatedCard>
          )}

          {/* Per-Date Forecast Cards */}
          <section aria-label="Per-date forecast cards">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#192C22]">
                Daily Outlook ({cards.length} Forecast Days)
              </h3>
              <span className="text-xs text-[#65756B]">
                Compared against {mlForecast.as_of} price ({formatINR(latestHistoricalPrice)}/q)
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {cards.map((card, idx) => {
                const isUp = card.deltaFromCurrent >= 0;
                return (
                  <AnimatedCard
                    key={card.dateLabel}
                    index={idx}
                    className="card-surface flex flex-col justify-between p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#65756B]">
                        <Calendar className="h-3.5 w-3.5 text-[#B87520]" />
                        {card.dateLabel} (Day +{card.dayIndex})
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                          isUp
                            ? 'bg-[#EEF7F1] text-[#174D35]'
                            : 'bg-[#FEF1F0] text-[#DC5B52]'
                        }`}
                      >
                        {isUp ? (
                          <TrendingUp className="h-3 w-3" />
                        ) : (
                          <TrendingDown className="h-3 w-3" />
                        )}
                        {isUp ? '+' : ''}
                        {formatINR(card.deltaFromCurrent)}
                      </span>
                    </div>
                    <div className="mt-3 text-xl font-bold text-[#192C22] tabular-nums">
                      <AnimatedCounter
                        value={card.predictedPrice}
                        format={(n) => formatINR(n)}
                      />{' '}
                      <span className="text-xs font-medium text-[#65756B]">
                        / q
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#65756B] tabular-nums">
                      {card.deltaPct >= 0 ? '+' : ''}
                      {card.deltaPct.toFixed(2)}% vs {mlForecast.as_of}
                    </p>
                  </AnimatedCard>
                );
              })}
            </div>
          </section>

          {mlForecast.evaluation && (
            <section className="card-surface p-5">
              <h3 className="font-bold">Imported data · {mlForecast.evaluation.N} held-out dates</h3>
              <p>{mlForecast.model} MAE ₹{mlForecast.evaluation.MAE} / q · Naive MAE ₹{mlForecast.evaluation.naive_MAE} / q
                · RMSE ₹{mlForecast.evaluation.RMSE} / q · MAPE {mlForecast.evaluation.MAPE ?? '—'}%</p>
            </section>
          )}
          {/* Final 14-Calendar-Day Holdout Evaluation Table */}
          {(datasetId === 'bundled' || datasetId === 'synthetic') && holdoutRows.length > 0 && (
            <div className="card-surface overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#192C22]/8 px-5 py-3.5">
                <h3 className="text-sm font-bold text-[#192C22]">
                  Final 14-Calendar-Day Holdout Evaluation ({commodity} · {market})
                </h3>
                <span className="text-[11px] text-[#65756B]">
                  Forecasts are modeled estimates, not observed market prices.
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] border-collapse text-left text-xs">
                  <thead className="bg-[#F7F9F5] text-[#65756B]">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Model</th>
                      <th className="px-4 py-2.5 font-semibold">N</th>
                      <th className="px-4 py-2.5 font-semibold">MAE (₹/q)</th>
                      <th className="px-4 py-2.5 font-semibold">RMSE (₹/q)</th>
                      <th className="px-4 py-2.5 font-semibold">MAPE (%)</th>
                      <th className="px-4 py-2.5 font-semibold">Naive MAE</th>
                      <th className="px-4 py-2.5 font-semibold">Improvement %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#192C22]/6">
                    {holdoutRows
                      .filter(
                        (r) =>
                          r.commodity === commodity &&
                          r.market === (normalizeToBackendMarket(market) ?? market)
                      )
                      .map((row) => (
                        <tr
                          key={`holdout-${row.model}`}
                          className={row.is_best ? 'bg-[#EEF7F1]/75 font-semibold' : 'hover:bg-[#F7F9F5]'}
                        >
                          <td className="px-4 py-2.5 text-[#192C22]">
                            {row.model}
                            {row.is_best && (
                              <span className="ml-2 rounded-full bg-[#174D35] px-2 py-0.5 text-[10px] text-[#FFE2AD]">
                                Best
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 tabular-nums">{row.N}</td>
                          <td className="px-4 py-2.5 tabular-nums">₹{row.MAE.toFixed(2)}</td>
                          <td className="px-4 py-2.5 tabular-nums">₹{row.RMSE.toFixed(2)}</td>
                          <td className="px-4 py-2.5 tabular-nums">
                            {row.MAPE !== null ? `${row.MAPE.toFixed(2)}%` : 'N/A'}
                          </td>
                          <td className="px-4 py-2.5 tabular-nums">₹{row.naive_MAE.toFixed(2)}</td>
                          <td
                            className={`px-4 py-2.5 font-bold tabular-nums ${
                              row.improvement_pct > 0
                                ? 'text-[#174D35]'
                                : row.improvement_pct < 0
                                  ? 'text-[#DC5B52]'
                                  : 'text-[#65756B]'
                            }`}
                          >
                            {row.improvement_pct > 0 ? '+' : ''}
                            {row.improvement_pct.toFixed(2)}%
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Model Comparison Table */}
          {pairComparison.length > 0 && datasetId === 'bundled' && (
            <div className="card-surface overflow-hidden">
              <div className="border-b border-[#192C22]/8 px-5 py-3.5">
                <h3 className="text-sm font-bold text-[#192C22]">
                  Model Comparison vs Naive Baseline ({commodity} · {market})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                  <thead className="bg-[#F7F9F5] text-[#65756B]">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Model</th>
                      <th className="px-4 py-2.5 font-semibold">Horizon</th>
                      <th className="px-4 py-2.5 font-semibold">N</th>
                      <th className="px-4 py-2.5 font-semibold">MAE (₹/q)</th>
                      <th className="px-4 py-2.5 font-semibold">RMSE (₹/q)</th>
                      <th className="px-4 py-2.5 font-semibold">Naive MAE</th>
                      <th className="px-4 py-2.5 font-semibold">Improvement %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#192C22]/6">
                    {pairComparison.map((row) => (
                      <tr
                        key={row.model}
                        className={row.is_best ? 'bg-[#EEF7F1]/75 font-semibold' : 'hover:bg-[#F7F9F5]'}
                      >
                        <td className="px-4 py-2.5 text-[#192C22]">
                          {row.model}
                          {row.is_best && (
                            <span className="ml-2 rounded-full bg-[#174D35] px-2 py-0.5 text-[10px] text-[#FFE2AD]">
                              Best
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 tabular-nums">{row.horizon_days}d</td>
                        <td className="px-4 py-2.5 tabular-nums">{row.N}</td>
                        <td className="px-4 py-2.5 tabular-nums">₹{row.MAE.toFixed(2)}</td>
                        <td className="px-4 py-2.5 tabular-nums">₹{row.RMSE.toFixed(2)}</td>
                        <td className="px-4 py-2.5 tabular-nums">₹{row.naive_MAE.toFixed(2)}</td>
                        <td
                          className={`px-4 py-2.5 font-bold tabular-nums ${
                            row.improvement_pct > 0
                              ? 'text-[#174D35]'
                              : row.improvement_pct < 0
                                ? 'text-[#DC5B52]'
                                : 'text-[#65756B]'
                          }`}
                        >
                          {row.improvement_pct > 0 ? '+' : ''}
                          {row.improvement_pct.toFixed(2)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Methodology & Plain-Language Explainers */}
          <div className="card-surface space-y-2 border-[#FFE2AD] bg-[#FFF8ED] p-4 text-xs text-[#192C22]/85">
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#B87520]" />
              <p className="leading-relaxed">
                <strong>{mlForecast.model} Forecast Notice:</strong>{' '}
                {mlForecast.disclaimer ?? 'Forecasts are modeled estimates, not observed market prices.'}{' '}
                Uncertainty: {mlForecast.uncertainty_status ?? 'Unavailable'}.{' '}
                Uses arrival features: {mlForecast.uses_arrivals ? 'Yes' : 'No (price-only series)'}.
                Cutoff: {mlForecast.as_of}.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl bg-white/80 p-2.5">
                <span className="inline-flex items-center gap-1 font-bold text-[#174D35]">
                  <HelpCircle className="h-3.5 w-3.5" /> Naive &amp; MA7
                </span>
                <p className="mt-0.5 text-[11px] text-[#65756B]">
                  Naive repeats the last observed price; MA7 averages the last 7 days to smooth short-term noise.
                </p>
              </div>
              <div className="rounded-xl bg-white/80 p-2.5">
                <span className="inline-flex items-center gap-1 font-bold text-[#174D35]">
                  <HelpCircle className="h-3.5 w-3.5" /> ARIMA &amp; Random Forest
                </span>
                <p className="mt-0.5 text-[11px] text-[#65756B]">
                  For imported CSVs, ARIMA(1,1,0) models price changes. Random Forest uses the previous seven prices to predict the next one.
                </p>
              </div>
              <div className="rounded-xl bg-white/80 p-2.5">
                <span className="inline-flex items-center gap-1 font-bold text-[#174D35]">
                  <HelpCircle className="h-3.5 w-3.5" /> MAE &amp; RMSE
                </span>
                <p className="mt-0.5 text-[11px] text-[#65756B]">
                  MAE is average absolute error (₹/q); RMSE penalizes larger misses more heavily.
                </p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
