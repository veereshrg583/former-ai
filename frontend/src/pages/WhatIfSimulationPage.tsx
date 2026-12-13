import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Boxes,
  Layers,
  RotateCcw,
  ShoppingBag,
  SlidersHorizontal,
} from 'lucide-react';
import { EXPECTED_ARRIVALS_Q, BASE_DEMAND_Q } from '../data/demoData';
import { ML_SUPPORTED_MARKETS, normalizeToBackendMarket } from '../services/marketService';
import {
  analyzeSupplyDemand,
  deleteSavedScenario,
  listSavedScenarios,
  MarketBalanceResult,
  postScenario,
  SavedScenarioItem,
  saveScenarioRecord,
  ScenarioResponse,
} from '../services/scenarioService';
import { SimulationComparisonChart } from '../components/charts/SimulationComparisonChart';
import { StatusPill } from '../components/common/StatusPill';
import { BalanceGaugeIllustration } from '../components/illustrations/AgriculturalGraphics';
import {
  AnimatedButton,
  AnimatedCard,
  AnimatedCounter,
} from '../components/motion/MotionPrimitives';
import { Commodity, Market } from '../types/market';
import {
  formatIndianNumber,
  formatSignedPct,
  formatSignedQuintals,
} from '../utils/formatters';
import { getSupplyDemandMetrics } from '../utils/marketCalculations';

interface WhatIfSimulationPageProps {
  commodity: Commodity;
  market: Market;
  datasetId?: string;
  arrivalsDeltaPct?: number;
  demandDeltaPct?: number;
  onChangeSimulation?: (arrPct: number, demPct: number) => void;
}

export const WhatIfSimulationPage: React.FC<WhatIfSimulationPageProps> = ({
  commodity,
  market,
  datasetId = 'bundled',
  arrivalsDeltaPct: controlledArr,
  demandDeltaPct: controlledDem,
  onChangeSimulation,
}) => {
  const [localArr, setLocalArr] = useState<number>(0);
  const [localDem, setLocalDem] = useState<number>(0);

  const arrivalsDeltaPct = controlledArr ?? localArr;
  const demandDeltaPct = controlledDem ?? localDem;
  const [freeStorageQ, setFreeStorageQ] = useState<number>(100);
  const [backendScenario, setBackendScenario] = useState<ScenarioResponse | null>(null);
  const [simBalance, setSimBalance] = useState<MarketBalanceResult | null>(null);
  const [scenarioError, setScenarioError] = useState<string | null>(null);
  const [scenarioName, setScenarioName] = useState<string>('Monsoon Arrival Shock');
  const [savedScenarios, setSavedScenarios] = useState<SavedScenarioItem[]>([]);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  useEffect(() => {
    void listSavedScenarios()
      .then(setSavedScenarios)
      .catch(() => {});
  }, []);

  const handleSaveScenario = async () => {
    try {
      const saved = await saveScenarioRecord({
        name: scenarioName.trim() || `${commodity} ${market} (${arrivalsDeltaPct}%/${demandDeltaPct}%)`,
        dataset_id: datasetId,
        dataset_version: '1.0',
        seed: 42,
        commodity,
        market,
        forecast_model: 'SeasonalMA',
        forecast_date: '2025-01-01',
        arrival_change_pct: arrivalsDeltaPct,
        demand_change_pct: demandDeltaPct,
        storage_settings: { free_storage_q: freeStorageQ },
        transport_settings: {},
        original_values: {
          arrivals: original.expectedArrivals,
          demand: original.estimatedDemand,
          mismatch: original.mismatch,
        },
        simulated_outputs: {
          arrivals: simulated.expectedArrivals,
          demand: simulated.estimatedDemand,
          mismatch: simulated.mismatch,
          status: simBalance?.status ?? simulated.status,
          excess_beyond_capacity_q: simBalance?.excess_beyond_capacity_q ?? 0,
        },
      });
      setSavedScenarios((prev) => [saved, ...prev.filter((s) => s.scenario_id !== saved.scenario_id)]);
      setSaveMessage(`Saved scenario ${saved.scenario_id}`);
    } catch {
      setSaveMessage('Failed to save scenario.');
    }
  };

  const handleLoadScenario = (sc: SavedScenarioItem) => {
    applyPreset(sc.arrival_change_pct, sc.demand_change_pct);
    const fs = Number((sc.storage_settings as { free_storage_q?: number }).free_storage_q ?? 100);
    setFreeStorageQ(Number.isFinite(fs) ? fs : 100);
    setSaveMessage(`Loaded "${sc.name}" (${sc.scenario_id})`);
  };

  const handleExportScenarioJson = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            dataset_id: datasetId,
            seed: 42,
            commodity,
            market,
            arrival_change_pct: arrivalsDeltaPct,
            demand_change_pct: demandDeltaPct,
            free_storage_q: freeStorageQ,
            simulated_outputs: simBalance ?? simulated,
          },
          null,
          2
        ),
      ],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agripulse_scenario_${commodity.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const targetBackend = normalizeToBackendMarket(market);
      const inputs = Object.fromEntries(
        ML_SUPPORTED_MARKETS.map((m) => [
          m,
          {
            arrivals: EXPECTED_ARRIVALS_Q[commodity][m],
            demand: BASE_DEMAND_Q,
            free_storage: freeStorageQ,
            transport: 50,
            arrival_change_pct: !targetBackend || targetBackend === m ? arrivalsDeltaPct : 0,
            demand_change_pct: !targetBackend || targetBackend === m ? demandDeltaPct : 0,
          },
        ])
      ) as Record<(typeof ML_SUPPORTED_MARKETS)[number], {
        arrivals: number;
        demand: number;
        free_storage: number;
        transport: number;
        arrival_change_pct: number;
        demand_change_pct: number;
      }>;

      void postScenario(
        { commodity, day: 1, quantity: 10, model: 'ARIMA', inputs },
        controller.signal
      ).then((res) => {
        if (controller.signal.aborted) return;
        if (res.ok) {
          setBackendScenario(res.data);
          setScenarioError(null);
        } else if (res.reason !== 'canceled') {
          setBackendScenario(null);
          setScenarioError(res.message);
        }
      });

      const baseArr = EXPECTED_ARRIVALS_Q[commodity][market];
      const simArr = baseArr * (1 + arrivalsDeltaPct / 100);
      const simDem = BASE_DEMAND_Q * (1 + demandDeltaPct / 100);
      void analyzeSupplyDemand(
        {
          use_advanced_stock: false,
          markets: [
            {
              market,
              arrivals_q: Math.max(0, simArr),
              demand_q: Math.max(0, simDem),
              free_storage_q: Math.max(0, freeStorageQ),
            },
          ],
        },
        controller.signal
      )
        .then((res) => {
          if (!controller.signal.aborted && res.results[0]) {
            setSimBalance(res.results[0]);
          }
        })
        .catch(() => {});
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [commodity, market, arrivalsDeltaPct, demandDeltaPct, freeStorageQ]);

  const setArrivalsDeltaPct = (val: number) => {
    setLocalArr(val);
    onChangeSimulation?.(val, demandDeltaPct);
  };

  const setDemandDeltaPct = (val: number) => {
    setLocalDem(val);
    onChangeSimulation?.(arrivalsDeltaPct, val);
  };

  const original = getSupplyDemandMetrics(commodity, market, 0, 0);
  const simulated = getSupplyDemandMetrics(
    commodity,
    market,
    arrivalsDeltaPct,
    demandDeltaPct
  );

  const applyPreset = (arr: number, dem: number) => {
    setLocalArr(arr);
    setLocalDem(dem);
    onChangeSimulation?.(arr, dem);
  };

  const activePreset =
    arrivalsDeltaPct === 30 && demandDeltaPct === 0
      ? 'A'
      : arrivalsDeltaPct === 0 && demandDeltaPct === 20
        ? 'B'
        : arrivalsDeltaPct === 30 && demandDeltaPct === 20
          ? 'C'
          : arrivalsDeltaPct === 0 && demandDeltaPct === 0
            ? 'RESET'
            : null;

  const scenarios = [
    {
      id: 'A',
      title: 'Scenario A: Arrivals +30%',
      desc: 'Multiple produce crates arrive at the mandi while demand stays unchanged.',
      Icon: Boxes,
      arr: 30,
      dem: 0,
    },
    {
      id: 'B',
      title: 'Scenario B: Demand +20%',
      desc: 'Retail & wholesale buying increases while arrivals stay at baseline.',
      Icon: ShoppingBag,
      arr: 0,
      dem: 20,
    },
    {
      id: 'C',
      title: 'Scenario C: Both (+30% / +20%)',
      desc: 'Combined arrival surge and stronger market demand occur together.',
      Icon: Layers,
      arr: 30,
      dem: 20,
    },
  ] as const;

  return (
    <div className="space-y-5">
      {/* Explicit Price Exclusion Banner */}
      <AnimatedCard
        index={0}
        hoverLift={false}
        className="card-surface flex flex-wrap items-center justify-between gap-3 border-[#FFE2AD] bg-[#FFF8ED] p-4"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FFE2AD]/80 text-[#B87520]">
            <AlertCircle className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#192C22]">
              This simulation does not predict prices.
            </p>
            <p className="text-xs text-[#192C22]/80">
              Adjustments apply to original {commodity} baseline values in{' '}
              {market} (stocks stay fixed at {original.openingStock} q opening /{' '}
              {original.targetClosingStock} q closing).
            </p>
          </div>
        </div>
        <StatusPill status={simulated.status} />
      </AnimatedCard>

      {/* Three Interactive Scenario Cards */}
      <section
        aria-label="Simulation scenario cards"
        className="grid grid-cols-1 gap-3.5 md:grid-cols-3"
      >
        {scenarios.map((sc, idx) => {
          const isActive = activePreset === sc.id;
          const Icon = sc.Icon;
          return (
            <AnimatedCard key={sc.id} index={idx}>
              <button
                type="button"
                onClick={() => applyPreset(sc.arr, sc.dem)}
                aria-pressed={isActive}
                className={`card-surface flex h-full w-full flex-col justify-between p-4 text-left transition-colors ${
                  isActive
                    ? 'border-[#174D35] bg-[#EEF7F1]/80 ring-2 ring-[#174D35]/20'
                    : 'hover:bg-[#FFF8ED]/55'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        isActive
                          ? 'bg-[#174D35] text-[#FFE2AD]'
                          : 'bg-[#FFF8ED] text-[#B87520]'
                      }`}
                    >
                      Preset {sc.id}
                    </span>
                    <h3 className="mt-2 text-sm font-bold text-[#192C22]">
                      {sc.title}
                    </h3>
                  </div>
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                      isActive
                        ? 'bg-[#174D35] text-[#FFE2AD]'
                        : 'bg-[#FFF8ED] text-[#B87520]'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#65756B]">
                  {sc.desc}
                </p>
              </button>
            </AnimatedCard>
          );
        })}
      </section>

      {/* Independent Shock Sliders & Reset */}
      <AnimatedCard
        index={2}
        hoverLift={false}
        className="card-surface p-4 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4.5 w-4.5 text-[#174D35]" />
            <h2 className="text-base font-bold text-[#192C22]">
              Independent Shock Sliders
            </h2>
          </div>

          <AnimatedButton
            type="button"
            onClick={() => applyPreset(0, 0)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#192C22]/15 bg-[#F7F9F5] px-4 py-2 text-xs font-semibold text-[#192C22] hover:bg-[#FFF8ED]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to zero
          </AnimatedButton>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-3">
          {/* Arrivals Slider */}
          <div className="rounded-2xl border border-[#192C22]/8 bg-[#F7F9F5]/75 p-4">
            <div className="flex items-center justify-between">
              <label
                htmlFor="slider-arrivals"
                className="text-xs font-bold text-[#192C22]"
              >
                Expected Arrivals Change
              </label>
              <span className="rounded-full bg-[#174D35] px-3 py-0.5 text-xs font-bold text-[#FFE2AD] tabular-nums">
                {arrivalsDeltaPct > 0
                  ? `+${arrivalsDeltaPct}%`
                  : `${arrivalsDeltaPct}%`}
              </span>
            </div>
            <input
              id="slider-arrivals"
              type="range"
              min={-50}
              max={100}
              step={1}
              value={arrivalsDeltaPct}
              onChange={(e) => setArrivalsDeltaPct(Number(e.target.value))}
              className="agripulse-slider mt-3 w-full"
            />
            <div className="mt-1.5 flex justify-between text-[11px] text-[#65756B] tabular-nums">
              <span>-50%</span>
              <span>
                0% (Baseline: {formatIndianNumber(original.expectedArrivals)} q)
              </span>
              <span>+100%</span>
            </div>
          </div>

          {/* Demand Slider */}
          <div className="rounded-2xl border border-[#192C22]/8 bg-[#F7F9F5]/75 p-4">
            <div className="flex items-center justify-between">
              <label
                htmlFor="slider-demand"
                className="text-xs font-bold text-[#192C22]"
              >
                Estimated Demand Change
              </label>
              <span className="rounded-full bg-[#B87520] px-3 py-0.5 text-xs font-bold text-white tabular-nums">
                {demandDeltaPct > 0
                  ? `+${demandDeltaPct}%`
                  : `${demandDeltaPct}%`}
              </span>
            </div>
            <input
              id="slider-demand"
              type="range"
              min={-50}
              max={100}
              step={1}
              value={demandDeltaPct}
              onChange={(e) => setDemandDeltaPct(Number(e.target.value))}
              className="agripulse-slider mt-3 w-full"
            />
            <div className="mt-1.5 flex justify-between text-[11px] text-[#65756B] tabular-nums">
              <span>-50%</span>
              <span>
                0% (Baseline: {formatIndianNumber(original.estimatedDemand)} q)
              </span>
              <span>+100%</span>
            </div>
          </div>

          {/* Storage Capacity Slider */}
          <div className="rounded-2xl border border-[#192C22]/8 bg-[#F7F9F5]/75 p-4">
            <div className="flex items-center justify-between">
              <label
                htmlFor="slider-storage"
                className="text-xs font-bold text-[#192C22]"
              >
                Free Storage Capacity
              </label>
              <span className="rounded-full bg-[#658000] px-3 py-0.5 text-xs font-bold text-white tabular-nums">
                {freeStorageQ} q
              </span>
            </div>
            <input
              id="slider-storage"
              type="range"
              min={0}
              max={500}
              step={10}
              value={freeStorageQ}
              onChange={(e) => setFreeStorageQ(Number(e.target.value))}
              className="agripulse-slider mt-3 w-full"
            />
            <div className="mt-1.5 flex justify-between text-[11px] text-[#65756B] tabular-nums">
              <span>0 q</span>
              <span>Default: 100 q</span>
              <span>500 q</span>
            </div>
          </div>
        </div>
      </AnimatedCard>

      {/* Original vs Simulated Comparison + Chart */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <AnimatedCard
          index={3}
          hoverLift={false}
          className="card-surface flex flex-col justify-between p-4 sm:p-5 lg:col-span-5"
        >
          <div>
            <h3 className="text-sm font-bold text-[#192C22] sm:text-base">
              Before vs After Summary ({market})
            </h3>
            <div className="mt-3 divide-y divide-[#192C22]/8 text-xs">
              <div className="grid grid-cols-3 py-2 font-semibold text-[#65756B]">
                <span>Metric</span>
                <span className="text-right">Original</span>
                <span className="text-right">Simulated</span>
              </div>
              <div className="grid grid-cols-3 py-2.5">
                <span className="font-medium text-[#192C22]">Arrivals</span>
                <span className="text-right tabular-nums">
                  {formatIndianNumber(original.expectedArrivals)} q
                </span>
                <span className="text-right font-bold text-[#174D35] tabular-nums">
                  <AnimatedCounter
                    value={simulated.expectedArrivals}
                    format={(n) => `${formatIndianNumber(n)} q`}
                  />
                </span>
              </div>
              <div className="grid grid-cols-3 py-2.5">
                <span className="font-medium text-[#192C22]">Demand</span>
                <span className="text-right tabular-nums">
                  {formatIndianNumber(original.estimatedDemand)} q
                </span>
                <span className="text-right font-bold text-[#174D35] tabular-nums">
                  <AnimatedCounter
                    value={simulated.estimatedDemand}
                    format={(n) => `${formatIndianNumber(n)} q`}
                  />
                </span>
              </div>
              <div className="grid grid-cols-3 py-2.5">
                <span className="font-medium text-[#192C22]">
                  Avail. Supply
                </span>
                <span className="text-right tabular-nums">
                  {formatIndianNumber(original.availableSupply)} q
                </span>
                <span className="text-right font-bold tabular-nums">
                  <AnimatedCounter
                    value={simulated.availableSupply}
                    format={(n) => `${formatIndianNumber(n)} q`}
                  />
                </span>
              </div>
              <div className="grid grid-cols-3 py-2.5">
                <span className="font-medium text-[#192C22]">Net Req.</span>
                <span className="text-right tabular-nums">
                  {formatIndianNumber(original.netRequirement)} q
                </span>
                <span className="text-right font-bold tabular-nums">
                  <AnimatedCounter
                    value={simulated.netRequirement}
                    format={(n) => `${formatIndianNumber(n)} q`}
                  />
                </span>
              </div>
              <div className="grid grid-cols-3 py-2.5">
                <span className="font-medium text-[#192C22]">Mismatch</span>
                <span className="text-right font-semibold tabular-nums">
                  {formatSignedQuintals(original.mismatch)}
                </span>
                <span
                  className={`text-right font-bold tabular-nums ${
                    simulated.mismatch < 0
                      ? 'text-[#DC5B52]'
                      : simulated.mismatch > 0
                        ? 'text-[#B87520]'
                        : 'text-[#174D35]'
                  }`}
                >
                  <AnimatedCounter
                    value={simulated.mismatch}
                    format={(n) => formatSignedQuintals(n)}
                  />
                </span>
              </div>
              <div className="grid grid-cols-3 py-2.5">
                <span className="font-medium text-[#192C22]">Mismatch %</span>
                <span className="text-right tabular-nums">
                  {formatSignedPct(original.mismatchPct)}
                </span>
                <span className="text-right font-bold tabular-nums">
                  {formatSignedPct(simulated.mismatchPct)}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <BalanceGaugeIllustration
              supply={simulated.availableSupply}
              requirement={simulated.netRequirement}
              status={simulated.status}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#F7F9F5] p-3 text-xs">
              <div>
                <span className="text-[#65756B]">Original: </span>
                <StatusPill status={original.status} size="sm" />
              </div>
              <div>
                <span className="text-[#65756B]">Simulated: </span>
                <StatusPill status={simulated.status} size="sm" />
              </div>
            </div>
          </div>
        </AnimatedCard>

        <AnimatedCard
          index={4}
          hoverLift={false}
          className="card-surface p-4 sm:p-5 lg:col-span-7"
        >
          <h3 className="text-sm font-bold text-[#192C22] sm:text-base">
            Original vs Simulated Balance Chart
          </h3>
          <p className="mb-3 text-xs text-[#65756B]">
            Supports negative mismatch values below zero
          </p>
          <SimulationComparisonChart
            original={original}
            simulated={simulated}
            height={320}
          />
        </AnimatedCard>
      </section>
      {/* Backend /scenario & Storage-Aware Verification Strip */}
      <div className="card-surface space-y-1.5 border-[#C6E6D0] bg-white p-4 text-xs">
        {simBalance && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#174D35] px-2.5 py-0.5 font-semibold text-[#FFE2AD]">
              Storage-Aware Status: {simBalance.status}
            </span>
            <span className="text-[#192C22]">
              Storable Surplus: <strong>{simBalance.storable_surplus_q} q</strong> ·
              Uncovered Excess: <strong className="text-[#DC5B52]">{simBalance.excess_beyond_capacity_q} q</strong> ·
              Shortage: <strong className="text-[#B87520]">{simBalance.shortage_q} q</strong> ·
              Storage Utilization: <strong>{simBalance.storage_utilization_pct}%</strong>
            </span>
          </div>
        )}
        {backendScenario ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="rounded-full bg-[#EEF7F1] px-2.5 py-0.5 font-semibold text-[#174D35]">
                Backend POST /scenario Connected
              </span>
              <span className="ml-2 text-[#192C22]">
                {(() => {
                  const target = normalizeToBackendMarket(market) ?? 'Davangere';
                  const baseRow = backendScenario.baseline.find((r) => r.market === target);
                  const simRow = backendScenario.scenario.find((r) => r.market === target);
                  if (!baseRow || !simRow) return backendScenario.assumptions;
                  return `${target} (${simRow.date}): Baseline ${baseRow.status} (excess ${baseRow.excess_q} q / shortage ${baseRow.shortage_q} q) → Simulated ${simRow.status} (excess ${simRow.excess_q} q / shortage ${simRow.shortage_q} q) · Free storage: ${freeStorageQ} q.`;
                })()}
              </span>
            </div>
          </div>
        ) : (
          <span className="text-[#65756B]">
            {scenarioError
              ? `Backend /scenario offline (${scenarioError}). Showing local stock-balance simulation.`
              : 'Syncing scenario with POST /scenario...'}
          </span>
        )}
      </div>

      {/* Reproducible Scenario Save / Load / Export / Compare */}
      <div className="card-surface space-y-3 p-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#192C22]">
            Reproducible Saved Scenarios (SQLite)
          </h3>
          {saveMessage && <span className="font-semibold text-[#174D35]">{saveMessage}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={scenarioName}
            onChange={(e) => setScenarioName(e.target.value)}
            placeholder="Scenario name..."
            className="h-9 rounded-full border border-[#192C22]/15 bg-[#F7F9F5] px-3.5 text-xs font-medium"
          />
          <AnimatedButton
            type="button"
            onClick={handleSaveScenario}
            className="rounded-full bg-[#174D35] px-4 py-2 font-semibold text-white hover:bg-[#103D29]"
          >
            Save Scenario
          </AnimatedButton>
          <button
            type="button"
            onClick={handleExportScenarioJson}
            className="rounded-full border border-[#192C22]/15 bg-white px-4 py-2 font-semibold text-[#192C22] hover:bg-[#F5F8F5]"
          >
            Export Scenario JSON
          </button>
        </div>
        {savedScenarios.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left">
              <thead className="bg-[#F7F9F5] text-[#65756B]">
                <tr>
                  <th className="px-3 py-2">ID</th>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Pair</th>
                  <th className="px-3 py-2">Shocks</th>
                  <th className="px-3 py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#192C22]/6">
                {savedScenarios.slice(0, 5).map((sc) => (
                  <tr key={sc.scenario_id}>
                    <td className="px-3 py-2 font-mono text-[11px]">{sc.scenario_id}</td>
                    <td className="px-3 py-2 font-semibold">{sc.name}</td>
                    <td className="px-3 py-2">{sc.commodity} · {sc.market}</td>
                    <td className="px-3 py-2 tabular-nums">
                      Arr {sc.arrival_change_pct >= 0 ? '+' : ''}{sc.arrival_change_pct}% / Dem {sc.demand_change_pct >= 0 ? '+' : ''}{sc.demand_change_pct}%
                    </td>
                    <td className="px-3 py-2 space-x-2">
                      <button
                        type="button"
                        onClick={() => handleLoadScenario(sc)}
                        className="font-semibold text-[#174D35] hover:underline"
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteSavedScenario(sc.scenario_id);
                          setSavedScenarios((prev) => prev.filter((x) => x.scenario_id !== sc.scenario_id));
                        }}
                        className="font-semibold text-[#DC5B52] hover:underline"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
