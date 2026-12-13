import { useEffect, useState } from 'react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fetchLiveMarketBoard, type LiveBoardResponse } from '@/services/marketService';

const sample = {
  Tomato: [1860, 1920, 1890, 2020, 1910, 2100, 2170],
  Onion: [2500, 2530, 2420, 2490, 2340, 2280, 2300],
};
const format = (v: number) => '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 2 });

function Prices({ crop }: { crop: string }) {
  const [board, setBoard] = useState<LiveBoardResponse | null>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setBoard(undefined);
    void fetchLiveMarketBoard({limit: 500}, controller.signal).then(result => {
      if (!controller.signal.aborted) setBoard(result.ok ? result.data : null);
    });
    return () => controller.abort();
  }, [retry]);
  if (board === undefined) return <p role="status">Checking Karnataka reports…</p>;
  const records = board?.records.filter(r => r.commodity.toLowerCase() === crop.toLowerCase())
    .sort((a,b) => b.report_date.localeCompare(a.report_date) || b.modal_price-a.modal_price) ?? [];
  if (!records.length) return <p role="status">{board ? 'No matching reports for this crop.' : 'Government feed unavailable.'} <button onClick={() => setRetry(v => v + 1)}>Retry</button></p>;
  const latest = records[0].report_date;
  return <>
    <p>{board?.cached ? 'Cached · ' : ''}{board?.source} · {latest}</p>
    <table><thead><tr><th>Market</th><th>Variety</th><th>Modal / q</th></tr></thead>
      <tbody>{records.filter(r => r.report_date === latest).slice(0,5).map((r,i) =>
        <tr key={i}><td>{r.market}</td><td>{r.variety}</td><td>{format(r.modal_price)}</td></tr>)}</tbody>
    </table>
    <small>Up to five reports. Prices vary with grade and variety. Transport costs are excluded.</small>
  </>;
}

function Simulator({ supply }: { supply: boolean }) {
  const [arrivals, setArrivals] = useState(supply ? 1200 : 1300);
  const [demand, setDemand] = useState(1000);
  const gap = arrivals - demand;
  return <>
    <label>Arrivals <b>{arrivals} q</b><input type="range" min="500" max="1600" step="50" value={arrivals} onChange={e=>setArrivals(+e.target.value)}/></label>
    <label>Demand <b>{demand} q</b><input type="range" min="500" max="1600" step="50" value={demand} onChange={e=>setDemand(+e.target.value)}/></label>
    <output aria-live="polite">{gap === 0 ? 'Balanced' : Math.abs(gap)+' q '+(gap>0 ? 'surplus' : 'shortage')}</output>
    <p>{supply ? 'With 100 q of free storage, '+Math.max(0,gap-100)+' q remains unstored.' : 'Try changing either slider. These sample quantities do not predict prices.'}</p>
    <button onClick={()=>{setArrivals(1000);setDemand(1000);}}>Reset to balance</button>
  </>;
}

export function LandingDemo({ page }: { page: string }) {
  const [crop, setCrop] = useState<keyof typeof sample>('Tomato');
  const history = sample[crop];
  const average = Math.round(history.reduce((a,b)=>a+b,0)/history.length);
  const series = Array.from({length: 10}, (_,i)=>({
    day: 'Day '+(i+1), sample: history[i], forecast: i<6 ? undefined : i===6 ? history[i] : average,
  }));
  if (page==='what-if' || page==='supply-demand') return <Simulator key={page} supply={page==='supply-demand'}/>;
  return <>
    <div className="ag-choice">{(['Tomato','Onion'] as const).map(c=>
      <button key={c} aria-pressed={crop===c} onClick={()=>setCrop(c)}>{c}</button>)}</div>
    {page==='overview' ? <Prices crop={crop}/> : <>
      <p>Demo · 7-day moving average · {format(average)}/q</p>
      <ResponsiveContainer width="100%" height={184}>
        <LineChart data={series} margin={{top:12,right:22,bottom:0,left:0}}>
          <XAxis dataKey="day" tick={{fontSize:11}} tickLine={false} axisLine={false} interval={2}/>
          <YAxis domain={['auto','auto']} width={48} tick={{fontSize:11}} tickLine={false} axisLine={false}/>
          <Tooltip formatter={v=>format(Number(v))}/>
          <Line name="Sample" dataKey="sample" stroke="#247a4b" strokeWidth={3} isAnimationActive={false}/>
          <Line name="Forecast" dataKey="forecast" stroke="#bc6c14" strokeWidth={3} strokeDasharray="6 4" isAnimationActive={false}/>
        </LineChart>
      </ResponsiveContainer>
      <small>The dashed line uses seven sample prices to estimate the next three days. Actual prices may differ.</small>
    </>}
  </>;
}
