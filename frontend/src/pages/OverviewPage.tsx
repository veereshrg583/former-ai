import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  Database,
  IndianRupee,
  RefreshCw,
  Scale,
  TrendingUp,
} from 'lucide-react';
import {
  fetchLiveMandiPrices,
  LiveMandiOutcome,
  normalizeToBackendMarket,
} from '@/services/marketService';
import {
  fetchHistorical,
  fetchPrediction,
  HistoricalResponse,
  MlPredictResponse,
} from '@/services/predictionService';
import { MarketPriceComparisonChart } from '@/components/charts/MarketPriceComparisonChart';
import { PriceTrendChart } from '@/components/charts/PriceTrendChart';
import { SupplyDemandBarChart } from '@/components/charts/SupplyDemandBarChart';
import { LiveMarketBoard } from '@/components/mandi/LiveMarketBoard';
import { formatISTTimestamp } from '@/utils/formatters';
import { MetricCard } from '@/components/common/MetricCard';
import { StatusPill } from '@/components/common/StatusPill';
import { CinematicHero } from '@/components/hero/CinematicHero';
import { SparklineMini } from '@/components/illustrations/AgriculturalGraphics';
import {
  AnimatedButton,
  AnimatedCard,
  AnimatedCounter,
} from '@/components/motion/MotionPrimitives';
import {
  DEFAULT_RECOMMENDATION_QUANTITY_Q,
  DEFAULT_TRANSPORT_RATE_RS_PER_TONNE_KM,
  DEMO_RECORDS_COUNT,
  MARKETS,
} from '@/data/demoData';
import {
  AlertItem,
  Commodity,
  HorizonDays,
  Market,
  NavPageId,
  PriceSeriesPoint,
} from '@/types/market';
import {
  formatIndianNumber,
  formatINR,
  formatSignedPct,
  formatSignedQuintals,
} from '@/utils/formatters';
import {
  getMarketRecommendations,
  getModalPrice,
  getPredictedPriceForHorizon,
  getPriceSeries,
  getSupplyDemandMetrics,
} from '@/utils/marketCalculations';

interface OverviewPageProps {
  commodity: Commodity;
  market: Market;
  horizonDays: HorizonDays;
  onChangeHorizon: (h: HorizonDays) => void;
  onNavigate: (page: NavPageId) => void;
  alerts: AlertItem[];
  datasetId?: string;
  datasetLabel?: string;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  commodity,
  market,
  horizonDays,
  onChangeHorizon,
  onNavigate,
  alerts,
  datasetId = 'bundled',
  datasetLabel = 'Karnataka 2023–2024 Historical Dataset',
}) => {
  const [mlForecast, setMlForecast] = useState<MlPredictResponse | null>(null);
  const [historicalData, setHistoricalData] = useState<HistoricalResponse | null>(null);
  const [mandiOutcome, setMandiOutcome] = useState<LiveMandiOutcome | null>(null);
  const [mandiRefreshTick, setMandiRefreshTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setMlForecast(null);
    setHistoricalData(null);

    void fetchPrediction(commodity, market, horizonDays, 'SeasonalMA', controller.signal, datasetId)
      .then((res) => {
        if (!controller.signal.aborted && res.ok) {
          setMlForecast(res.data);
        }
      })
      .catch(() => { });

    void fetchHistorical(commodity, market, 14, controller.signal, datasetId)
      .then((hist) => {
        if (!controller.signal.aborted) {
          setHistoricalData(hist);
        }
      })
      .catch(() => { });

    return () => controller.abort();
  }, [commodity, market, horizonDays, datasetId]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchLiveMandiPrices(commodity, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted && (res.ok || res.reason !== 'canceled')) {
          setMandiOutcome(res);
        }
      })
      .catch(() => { });
    return () => controller.abort();
  }, [commodity, mandiRefreshTick]);

  const matchedMandiRecord = useMemo(() => {
    if (!mandiOutcome || !mandiOutcome.ok) return null;
    const norm = normalizeToBackendMarket(market) ?? market;
    return (
      mandiOutcome.data.records.find(
        (r) =>
          r.matched_market === norm ||
          r.market.toLowerCase().includes(market.toLowerCase())
      ) ?? null
    );
  }, [mandiOutcome, market]);

  const modalPrice =
    matchedMandiRecord?.modal_price ??
    historicalData?.records[historicalData.records.length - 1]?.modal_price ??
    getModalPrice(commodity, market);

  const sevenDayPrice = mlForecast
    ? Math.round(
      mlForecast.predicted_prices[mlForecast.predicted_prices.length - 1] ??
      modalPrice
    )
    : getPredictedPriceForHorizon(commodity, market, 7);
  const sevenDayDelta = sevenDayPrice - modalPrice;

  const supplyMetrics = getSupplyDemandMetrics(commodity, market);
  const allMarketSupply = MARKETS.map((m) =>
    getSupplyDemandMetrics(commodity, m)
  );

  const priceSeries = useMemo(() => {
    if (mlForecast && historicalData && historicalData.records.length > 0) {
      const pts: PriceSeriesPoint[] = historicalData.records.map((rec, idx) => {
        const isLast = idx === historicalData.records.length - 1;
        return {
          dateLabel: rec.date.slice(5),
          isoDay: idx + 1,
          historicalPrice: rec.modal_price,
          forecastPrice: isLast ? rec.modal_price : null,
          isBoundary: isLast,
        };
      });
      mlForecast.dates.forEach((dt, idx) => {
        pts.push({
          dateLabel: dt.slice(5),
          isoDay: historicalData.records.length + idx + 1,
          historicalPrice: null as number | null,
          forecastPrice: Math.round(mlForecast.predicted_prices[idx] ?? 0),
          isBoundary: false,
        });
      });
      return pts;
    }
    return getPriceSeries(commodity, market, horizonDays);
  }, [mlForecast, historicalData, commodity, market, horizonDays]);

  const totalRecordCount =
    historicalData?.dataset_total_records ?? DEMO_RECORDS_COUNT;
  const activeModeLabel = matchedMandiRecord
    ? `Government Market Report (${matchedMandiRecord.report_date})`
    : mlForecast
      ? `${datasetId === 'synthetic' ? 'Synthetic Dataset' : datasetId === 'bundled' ? 'Historical ML Forecast' : 'Imported Dataset'} (as of ${mlForecast.as_of})`
      : 'Demo / Offline Mode';

  const histSpark = priceSeries
    .filter((p) => p.historicalPrice !== null)
    .slice(-7)
    .map((p) => p.historicalPrice ?? 0);

  const forecastSpark = priceSeries
    .filter((p) => p.forecastPrice !== null)
    .map((p) => p.forecastPrice ?? 0);

  const recommendations = getMarketRecommendations({
    commodity,
    origin: market,
    destinations: [...MARKETS],
    quantityQuintals: DEFAULT_RECOMMENDATION_QUANTITY_Q,
    transportRatePerTonneKm: DEFAULT_TRANSPORT_RATE_RS_PER_TONNE_KM,
  });
  const bestRoute = recommendations[0];
  const localRoute = recommendations.find((r) => r.destination === market);

  const recentActivity = priceSeries
    .filter((p) => p.historicalPrice !== null)
    .slice(-5)
    .reverse();

  return (
    <div className="space-y-5">
      {/* Cinematic Glassmorphism Hero */}
      <CinematicHero
        commodity={commodity}
        market={market}
        modalPrice={modalPrice}
        predictedSevenDayPrice={sevenDayPrice}
        marketStatus={supplyMetrics.status}
        onNavigate={onNavigate}
      />

      {/* Active Data Mode + Live Government Market Strip */}
      <div className="card-surface flex flex-wrap items-center justify-between gap-3 border-[#C6E6D0] bg-white/90 px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[#174D35] px-2.5 py-0.5 font-semibold text-[#FFE2AD]">
            {activeModeLabel}
          </span>
          {mandiOutcome?.ok && matchedMandiRecord ? (
            <span className="text-[#192C22]">
              <strong>{mandiOutcome.data.source}:</strong> {matchedMandiRecord.market} ·{' '}
              {matchedMandiRecord.variety ?? 'Standard'} ({matchedMandiRecord.grade ?? 'FAQ'}) ·{' '}
              ₹{Math.round(matchedMandiRecord.modal_price)}/q · Fetched {formatISTTimestamp(mandiOutcome.data.fetched_at)}
              {mandiOutcome.data.fallback ? ' (Cached fallback)' : ''}
            </span>
          ) : mandiOutcome && !mandiOutcome.ok ? (
            <span className="text-[#65756B]">
              Gov Feed: {mandiOutcome.message}
            </span>
          ) : (
            <span className="text-[#65756B]">Checking live AGMARKNET feed...</span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setMandiRefreshTick((t) => t + 1)}
          className="inline-flex items-center gap-1 rounded-full border border-[#192C22]/15 bg-[#F5F8F5] px-3 py-1 font-semibold text-[#174D35] hover:bg-[#EEF7F1]"
        >
          <RefreshCw className="h-3 w-3" />
          Refresh Gov Prices
        </button>
      </div>

      {/* Four Redesigned KPI Cards */}
      <section
        aria-label="Key market indicators"
        className="grid grid-cols-2 gap-3.5 lg:grid-cols-4"
      >
        <MetricCard
          index={0}
          label="Total Market Records"
          value={
            <AnimatedCounter
              value={totalRecordCount}
              format={(n) => formatIndianNumber(n, 0)}
            />
          }
          annotation={historicalData ? datasetLabel : 'Illustrative dataset records'}
          icon={Database}
          tone="olive"
        />

        <MetricCard
          index={1}
          label="Current Modal Price"
          value={
            <>
              <AnimatedCounter
                value={modalPrice}
                format={(n) => formatINR(n)}
              />{' '}
              <span className="text-xs font-medium text-[#65756B]">
                / quintal
              </span>
            </>
          }
          annotation={`${commodity} in ${market}`}
          icon={IndianRupee}
          tone="amber"
          accentGraphic={
            <SparklineMini
              points={histSpark}
              strokeColor="#247A4B"
              fillColor="#63B77A"
            />
          }
        />

        <MetricCard
          index={2}
          label="Predicted Price (7 days)"
          value={
            <>
              <AnimatedCounter
                value={sevenDayPrice}
                format={(n) => formatINR(n)}
              />{' '}
              <span className="text-xs font-medium text-[#65756B]">
                / quintal
              </span>
            </>
          }
          annotation={`Jun 20 (${sevenDayDelta >= 0 ? '+' : ''}${formatINR(sevenDayDelta)})`}
          icon={TrendingUp}
          tone="forest"
          accentGraphic={
            <SparklineMini
              points={forecastSpark}
              strokeColor="#F4A340"
              fillColor="#FFE2AD"
            />
          }
        />

        <MetricCard
          index={3}
          label="Market Status"
          value={`${supplyMetrics.status} Detected`}
          annotation={`Mismatch ${formatSignedQuintals(supplyMetrics.mismatch)} (${formatSignedPct(supplyMetrics.mismatchPct)})`}
          icon={Scale}
          tone={
            supplyMetrics.status === 'Shortage'
              ? 'danger'
              : supplyMetrics.status === 'Surplus'
                ? 'amber'
                : 'forest'
          }
          badge={<StatusPill status={supplyMetrics.status} size="sm" />}
        />
      </section>

      {/* Live Mandi Market Price Board (AGMARKNET) */}
      <LiveMarketBoard />

      {/* Primary Charts Row: Trend + Market Comparison */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <AnimatedCard
          index={4}
          hoverLift={false}
          className="card-surface p-4 sm:p-5 lg:col-span-7"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#192C22] sm:text-base">
                {commodity} Price Trend &amp; Forecast — {market}
              </h3>
              <p className="text-xs text-[#65756B]">
                Sample Jun 1–13 history connected to {horizonDays}-day
                illustrative outlook
              </p>
            </div>
            <div
              role="group"
              aria-label="Forecast horizon"
              className="inline-flex rounded-full border border-[#192C22]/10 bg-[#F5F8F5] p-0.5"
            >
              {([3, 5, 7] as HorizonDays[]).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => onChangeHorizon(h)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${horizonDays === h
                    ? 'bg-[#174D35] text-white shadow-xs'
                    : 'text-[#192C22]/70 hover:text-[#192C22]'
                    }`}
                >
                  {h}d
                </button>
              ))}
            </div>
          </div>

          <PriceTrendChart data={priceSeries} height={240} />

          <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-[#65756B]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded-full bg-[#247A4B]" />
              Sample History (Jun 1–13)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 border-t-2 border-dashed border-[#F4A340]" />
              Illustrative Forecast ({horizonDays}d)
            </span>
          </div>
        </AnimatedCard>

        <AnimatedCard
          index={5}
          hoverLift={false}
          className="card-surface flex flex-col justify-between p-4 sm:p-5 lg:col-span-5"
        >
          <div>
            <h3 className="text-sm font-bold text-[#192C22] sm:text-base">
              Market Price Comparison ({commodity})
            </h3>
            <p className="text-xs text-[#65756B]">
              Highest modal price highlighted in forest green
            </p>
          </div>
          <div className="mt-2">
            <MarketPriceComparisonChart
              commodity={commodity}
              selectedMarket={market}
              height={235}
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-[#65756B]">
            <span>Units: ₹ / quintal</span>
            <button
              type="button"
              onClick={() => onNavigate('market-recommendation')}
              className="inline-flex items-center gap-1 font-semibold text-[#174D35] hover:underline"
            >
              Net revenue ranking <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </AnimatedCard>
      </section>

      {/* Secondary Row: Supply-Demand Chart + Best Route + Alerts + Recent Activity */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <AnimatedCard
          index={6}
          hoverLift={false}
          className="card-surface p-4 sm:p-5 lg:col-span-6"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#192C22] sm:text-base">
                Available Supply vs Net Requirement
              </h3>
              <p className="text-xs text-[#65756B]">
                Includes 100 q opening &amp; 100 q target closing stock
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('supply-demand')}
              className="text-xs font-semibold text-[#174D35] hover:underline"
            >
              Details
            </button>
          </div>
          <SupplyDemandBarChart rows={allMarketSupply} height={235} />
        </AnimatedCard>

        <div className="flex flex-col gap-4 lg:col-span-6">
          {bestRoute && (
            <AnimatedCard
              index={7}
              className="card-surface border-[#C6E6D0] bg-gradient-to-br from-white to-[#EEF7F1]/60 p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center rounded-full bg-[#174D35] px-2.5 py-0.5 text-[11px] font-semibold text-[#FFE2AD]">
                    Best Net Market · 10 q @ ₹4/t-km
                  </span>
                  <h3 className="mt-2 text-base font-bold text-[#192C22]">
                    {bestRoute.destination} —{' '}
                    <span className="text-[#174D35] tabular-nums">
                      <AnimatedCounter
                        value={bestRoute.netRevenue}
                        format={(n) => formatINR(n)}
                      />
                    </span>{' '}
                    net
                  </h3>
                  <p className="mt-1 text-xs text-[#192C22]/75">
                    Gross {formatINR(bestRoute.grossRevenue)} minus{' '}
                    {formatINR(bestRoute.transportCost)} transport (
                    {bestRoute.distanceKm} km from {market}).
                    {localRoute && bestRoute.destination !== market
                      ? ` Nets ${formatINR(bestRoute.netRevenue - localRoute.netRevenue)} more than selling locally.`
                      : ' Local sale avoids transport cost.'}
                  </p>
                </div>
                <AnimatedButton
                  type="button"
                  onClick={() => onNavigate('market-recommendation')}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#174D35] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#103D29]"
                >
                  Compare markets
                  <ArrowRight className="h-3.5 w-3.5 text-[#FFE2AD]" />
                </AnimatedButton>
              </div>
            </AnimatedCard>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <AnimatedCard index={8} className="card-surface p-4">
              <div className="mb-2.5 flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#B87520]" />
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#192C22]">
                  Market Alerts
                </h3>
              </div>
              <ul className="space-y-2">
                {alerts.slice(0, 2).map((alert) => (
                  <li
                    key={alert.id}
                    className="rounded-xl bg-[#FFF8ED] px-3 py-2 text-xs"
                  >
                    <p className="font-semibold text-[#192C22]">
                      {alert.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#65756B]">
                      {alert.detail}
                    </p>
                  </li>
                ))}
              </ul>
            </AnimatedCard>

            <AnimatedCard index={9} className="card-surface p-4">
              <div className="mb-2.5 flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#247A4B]" />
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#192C22]">
                  Recent Sample Prices
                </h3>
              </div>
              <ul className="divide-y divide-[#192C22]/6 text-xs">
                {recentActivity.map((pt) => (
                  <li
                    key={pt.dateLabel}
                    className="flex items-center justify-between py-1.5"
                  >
                    <span className="text-[#65756B]">
                      {pt.dateLabel} · {market}
                    </span>
                    <span className="font-semibold text-[#192C22] tabular-nums">
                      {formatINR(pt.historicalPrice ?? 0)} / q
                    </span>
                  </li>
                ))}
              </ul>
            </AnimatedCard>
          </div>
        </div>
      </section>
    </div>
  );
};
