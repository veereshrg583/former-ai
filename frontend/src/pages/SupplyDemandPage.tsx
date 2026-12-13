import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  MapPin, Pause, Play, RotateCcw,
  Info,
  PackageCheck,
  ShoppingBasket,
  Truck,
  Warehouse,
} from 'lucide-react';
import { SupplyDemandBarChart } from '../components/charts/SupplyDemandBarChart';
import { HarvestRoute } from './HarvestRoute';
import './balance.css';
import { AnimatedCard } from '../components/motion/MotionPrimitives';
import { BASE_DEMAND_Q, EXPECTED_ARRIVALS_Q, MARKETS } from '../data/demoData';
import {
  analyzeSupplyDemand,
  MarketBalanceResult,
} from '../services/scenarioService';
import { AlertItem, Commodity, Market, SupplyStatus } from '../types/market';
import {
  formatIndianNumber,
  formatSignedPct,
} from '../utils/formatters';


interface SupplyDemandPageProps {
  commodity: Commodity;
  market: Market;
  alerts: AlertItem[];
}

export const SupplyDemandPage: React.FC<SupplyDemandPageProps> = ({
  commodity,
  market,

}) => {
  const [useAdvancedStock, setUseAdvancedStock] = useState(false);
  const [inputsByMarket, setInputsByMarket] = useState<
    Record<
      Market,
      {
        arrivals: number;
        demand: number;
        freeStorage: number;
        openingStock: number;
        targetClosingStock: number;
      }
    >
  >(() =>
    Object.fromEntries(
      MARKETS.map((m) => [
        m,
        {
          arrivals: EXPECTED_ARRIVALS_Q[commodity][m],
          demand: BASE_DEMAND_Q,
          freeStorage: 100,
          openingStock: 100,
          targetClosingStock: 100,
        },
      ])
    ) as Record<
      Market,
      {
        arrivals: number;
        demand: number;
        freeStorage: number;
        openingStock: number;
        targetClosingStock: number;
      }
    >
  );

  useEffect(() => {
    setInputsByMarket((prev) => {
      const next = { ...prev };
      for (const m of MARKETS) {
        next[m] = {
          ...prev[m],
          arrivals: EXPECTED_ARRIVALS_Q[commodity][m],
        };
      }
      return next;
    });
  }, [commodity]);

  const [retry, setRetry] = useState(0);
  const [backendResults, setBackendResults] = useState<MarketBalanceResult[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);

  useEffect(() => {
    setBackendResults([]);
    setApiError(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void analyzeSupplyDemand(
        {
          use_advanced_stock: useAdvancedStock,
          shortage_alert_pct: 10,
          markets: MARKETS.map((m) => ({
            market: m,
            arrivals_q: Math.max(0, inputsByMarket[m].arrivals),
            demand_q: Math.max(0, inputsByMarket[m].demand),
            free_storage_q: Math.max(0, inputsByMarket[m].freeStorage),
            opening_stock_q: Math.max(0, inputsByMarket[m].openingStock),
            target_closing_stock_q: Math.max(0, inputsByMarket[m].targetClosingStock),
          })),
        },
        controller.signal
      )
        .then((res) => {
          if (!controller.signal.aborted) {
            setBackendResults(res.results);
            setApiError(null);
          }
        })
        .catch((err) => {
          if (!controller.signal.aborted && (err as { name?: string })?.name !== 'CanceledError') {
            setApiError(err instanceof Error ? err.message : 'Supply-demand API unavailable.');
          }
        });
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [inputsByMarket, useAdvancedStock, retry]);

  const activeInput = inputsByMarket[market];
  const activeBackend = useMemo(
    () => backendResults.find((r) => r.market === market) ?? null,
    [backendResults, market]
  );

  const updateMarketField = (
    field: 'arrivals' | 'demand' | 'freeStorage' | 'openingStock' | 'targetClosingStock',
    raw: string
  ) => {
    const val = Math.max(0, Number(raw) || 0);
    setInputsByMarket((prev) => ({
      ...prev,
      [market]: {
        ...prev[market],
        [field]: val,
      },
    }));
  };

  const [paused, setPaused] = useState(false);

  const localRows = MARKETS.map(m => {
    const v = inputsByMarket[m];
    const availableSupply = v.arrivals + (useAdvancedStock ? v.openingStock : 0);
    const netRequirement = v.demand + (useAdvancedStock ? v.targetClosingStock : 0);
    const mismatch = +(availableSupply - netRequirement).toFixed(2);
    return {market:m, commodity, expectedArrivals:v.arrivals, estimatedDemand:v.demand,
      openingStock:v.openingStock, targetClosingStock:v.targetClosingStock, availableSupply, netRequirement,
      mismatch, mismatchPct:netRequirement ? mismatch/netRequirement*100 : 0,
      status:(mismatch < 0 ? 'Shortage' : mismatch > 0 ? 'Surplus' : 'Balanced') as SupplyStatus};
  });
  const rows = localRows.map(row => {
    const b = backendResults.find(r=>r.market===row.market);
    return b ? {...row,availableSupply:b.available_supply_q,netRequirement:b.net_requirement_q,mismatch:b.raw_gap_q} : row
  });
  const {availableSupply:supply,netRequirement:need,mismatch:gap,status} = rows.find(r=>r.market===market)!;
  const stored = activeBackend?.storable_surplus_q ?? Math.min(Math.max(0,gap),activeInput.freeStorage);
  const excess = activeBackend?.excess_beyond_capacity_q ?? Math.max(0,gap-stored);
  const shortage = activeBackend?.shortage_q ?? Math.max(0,-gap);
  const share = activeInput.freeStorage ? stored/activeInput.freeStorage*100 : 0;
  const q = (v:number) => formatIndianNumber(v)+' q';
  const fields = [
    ['arrivals','Expected arrivals',Truck],['demand','Estimated demand',ShoppingBasket],
    ['freeStorage','Free storage',Warehouse],['openingStock','Opening stock',Archive],
    ['targetClosingStock','Target closing stock',PackageCheck]
  ] as const;
  const parts = [
    ['Requirement met',Math.min(supply,need),'#247a4b'],
    ['Can store',stored,'#eba331'],
    [shortage ? 'Shortage' : 'Beyond storage',shortage || excess,'#d95644']
  ] as const;
  const reset = () => setInputsByMarket(prev=>({...prev,[market]:{
    arrivals:EXPECTED_ARRIVALS_Q[commodity][market], demand:BASE_DEMAND_Q,
    freeStorage:100,openingStock:100,targetClosingStock:100
  }}));
  return ( <div className="balance-page space-y-4">
    <section className={'balance-view card-surface'+(paused?' still':'')}>
      <HarvestRoute onion={commodity==='Onion'}/>
      <button className="balance-pause" aria-label={paused?'Play farm animation':'Pause farm animation'} onClick={()=>setPaused(!paused)}>{paused?<Play size={15}/>:<Pause size={15}/>}</button>
      <div className="balance-copy">
        <div className="balance-label"><MapPin size={15}/>{market} · {commodity}</div>
        <h2 aria-live="polite">{gap ? q(Math.abs(gap)) : 'Supply'} <em>{gap ? status.toLowerCase() : 'meets demand'}</em></h2>
        <p>{shortage ? 'Source '+q(shortage)+' from another market to cover the gap.' :
          excess ? 'You can store '+q(stored)+'. Find another buyer or storage for the remaining '+q(excess)+'.' :
          gap ? 'All '+q(stored)+' of surplus fits in storage. '+q(activeInput.freeStorage-stored)+' of space will remain.' :
          'The available supply covers the full requirement with no surplus.'}</p>
        <div className="balance-stats">
          <div>Available supply<strong>{q(supply)}</strong></div>
          <div>Net requirement<strong>{q(need)}</strong></div>
          <div>Mismatch<strong>{need ? formatSignedPct(gap/need*100) : '—'}</strong></div>
        </div>
      </div>
    </section>
    <div className="balance-duo">
      <section className="card-surface balance-box">
        <div className="balance-row"><h3>Market inputs</h3><button onClick={reset}><RotateCcw size={14}/>Reset values</button></div>
        <p>Sample inputs in quintals (q). Edit to test your assumptions.</p>
        <div className="balance-fields">
          {fields.slice(0,useAdvancedStock?5:3).map(([field,label,Icon])=>
            <label key={field}><span><Icon size={15}/>{label}</span>
              <input type="number" min="0" step="any" value={activeInput[field]} onFocus={e=>e.target.select()} onChange={e=>updateMarketField(field,e.target.value)}/>
            </label>)}
        </div>
        <label className="balance-stock"><input type="checkbox" checked={useAdvancedStock} onChange={e=>setUseAdvancedStock(e.target.checked)}/>Advanced Stock Mode</label>
        {useAdvancedStock && <p>Opening stock adds to supply. Target closing stock adds to demand.</p>}
      </section>
      <section className="card-surface balance-box">
        <div className="balance-row"><h3>Supply allocation</h3>
          <span className="balance-source">{activeBackend?'Backend connected':apiError?'Local calculation':'Checking inputs…'}</span></div>
        <p>{need ? (supply/need).toFixed(2)+'× requirement' : 'No requirement'} · {activeInput.freeStorage ? formatIndianNumber(share)+'% of free storage used' : 'No free storage'}</p>
        <div className="balance-track" aria-hidden="true">{parts.map(([label,v,color])=><i key={color} title={label} style={{width:v/Math.max(supply,need,0.001)*100+'%',background:color}}/>)}</div>
        <div className="balance-parts">{parts.map(([label,v,color])=><div key={color}><span><i style={{background:color}}/>{label}</span><strong>{q(v)}</strong></div>)}</div>
        {activeBackend && <p>Warehouse occupancy · {activeBackend.current_storage_utilization_pct}% now → {activeBackend.projected_storage_utilization_pct}% projected</p>}
        {apiError && <div className="balance-row"><p>Server unavailable. Local estimates shown.</p><button onClick={()=>setRetry(v=>v+1)}>Retry</button></div>}
      </section>
    </div>
      {/* Chart + Balance Scale + Alerts */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <AnimatedCard
          index={2}
          hoverLift={false}
          className="card-surface p-4 sm:p-5 lg:col-span-7"
        >
          <h3 className="text-sm font-bold text-[#192C22] sm:text-base">
            Supply vs Net Requirement Across Markets ({commodity})
          </h3>
          <p className="mb-3 text-xs text-[#65756B]">
            Grouped comparison in quintals (q)
          </p>
          <SupplyDemandBarChart rows={rows} height={270} />
        </AnimatedCard>

        <AnimatedCard
          index={3}
          hoverLift={false}
          className="card-surface flex flex-col justify-between gap-4 p-4 sm:p-5 lg:col-span-5"
        >
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold"><Info size={18}/>Market signals</h3>
            {activeBackend ? <p className="text-xs mt-2 leading-relaxed">{activeBackend.price_pressure} · Wastage risk {activeBackend.wastage_risk.toLowerCase()} · Shortage risk {activeBackend.shortage_risk.toLowerCase()}. These are scenario risks, not price forecasts.</p> :
              <p className="text-sm mt-2">{apiError?'Connect to the backend for risk alerts.':'Checking market rules…'}</p>}
            <ul className="mt-2 space-y-2">
              {activeBackend?.alerts.map((a,i)=>({
                id:a.type+i, severity:a.severity,title:a.type,
                detail:a.type==='Potential wastage risk' ? q(gap)+' surplus minus '+q(stored)+' storable leaves '+q(excess)+' without storage.' : a.rule
              })).map((alert) => (
                <li
                  key={alert.id}
                  className={`rounded-2xl border p-3 text-xs ${
                    alert.severity === 'danger'
                      ? 'border-[#F7C6C2] bg-[#FEF1F0]'
                      : alert.severity === 'warning'
                        ? 'border-[#FFE2AD] bg-[#FFF8ED]'
                        : 'border-[#C6E6D0] bg-[#EEF7F1]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-[#192C22]">
                    <AlertTriangle
                      className={`h-4 w-4 shrink-0 ${
                        alert.severity === 'danger'
                          ? 'text-[#DC5B52]'
                          : alert.severity === 'warning'
                            ? 'text-[#B87520]'
                            : 'text-[#174D35]'
                      }`}
                    />
                    <span>{alert.title}</span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#192C22]/80">
                    {alert.detail}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </AnimatedCard>
      </section>

      {/* All-Markets Storage-Aware Comparison Table */}
      {backendResults.length > 0 && <div className="card-surface overflow-hidden">
        <div className="border-b border-[#192C22]/8 px-5 py-3.5">
          <h3 className="text-sm font-bold text-[#192C22]">
            Market balances ({commodity})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead className="bg-[#F7F9F5] text-[#65756B]">
              <tr>
                <th className="px-4 py-3 font-semibold">Market</th>
                <th className="px-4 py-3 font-semibold">Supply</th>
                <th className="px-4 py-3 font-semibold">Net requirement</th>
                <th className="px-4 py-3 font-semibold">Free Storage</th>
                <th className="px-4 py-3 font-semibold">Storable Surplus</th>
                <th className="px-4 py-3 font-semibold">Uncovered Excess</th>
                <th className="px-4 py-3 font-semibold">Shortage</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#192C22]/6">
              {backendResults.map((row) => (
                <tr
                  key={row.market}
                  className={row.market === market ? 'bg-[#FFF8ED]/70' : 'hover:bg-[#F7F9F5]'}
                >
                  <td className="px-4 py-3 font-bold text-[#192C22]">{row.market}</td>
                  <td className="px-4 py-3 tabular-nums">{formatIndianNumber(row.available_supply_q)} q</td>
                  <td className="px-4 py-3 tabular-nums">{formatIndianNumber(row.net_requirement_q)} q</td>
                  <td className="px-4 py-3 tabular-nums">{formatIndianNumber(row.free_storage_q)} q</td>
                  <td className="px-4 py-3 tabular-nums text-[#174D35]">{formatIndianNumber(row.storable_surplus_q)} q</td>
                  <td className="px-4 py-3 font-bold tabular-nums text-[#DC5B52]">{formatIndianNumber(row.excess_beyond_capacity_q)} q</td>
                  <td className="px-4 py-3 font-bold tabular-nums text-[#B87520]">{formatIndianNumber(row.shortage_q)} q</td>
                  <td className="px-4 py-3 font-semibold">{row.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>}
    </div>
  );
};
