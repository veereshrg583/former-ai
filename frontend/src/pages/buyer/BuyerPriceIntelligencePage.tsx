import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, Info, Search, Store, TrendingUp } from 'lucide-react';
import { PurchaseBudgetCalculatorCard } from '@/components/buyer/PurchaseBudgetCalculatorCard';
import { fetchLiveMarketBoard, LiveBoardRecord } from '@/services/marketService';
import { NavPageId } from '@/types/market';

interface BuyerPriceIntelligencePageProps {
  onNavigate: (page: NavPageId) => void;
}

export const BuyerPriceIntelligencePage: React.FC<BuyerPriceIntelligencePageProps> = ({
  onNavigate,
}) => {
  const [commodityFilter, setCommodityFilter] = useState('All');
  const [districtFilter, setDistrictFilter] = useState('');
  const [records, setRecords] = useState<LiveBoardRecord[]>([]);
  const [sourceLabel, setSourceLabel] = useState('AGMARKNET via data.gov.in');
  const [reportDate, setReportDate] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    fetchLiveMarketBoard({ state: 'Karnataka', limit: 100 }, controller.signal).then((res) => {
      if (controller.signal.aborted) return;
      if (res.ok) {
        setRecords(res.data.records);
        setSourceLabel(res.data.source);
        setReportDate(res.data.latest_report_date);
      } else {
        setRecords([]);
      }
      setLoading(false);
    });
    return () => controller.abort();
  }, []);

  const commodities = useMemo(
    () => ['All', ...Array.from(new Set(records.map((r) => r.commodity))).sort()],
    [records]
  );

  const filtered = useMemo(() => {
    const q = districtFilter.trim().toLowerCase();
    return records.filter((r) => {
      if (commodityFilter !== 'All' && r.commodity !== commodityFilter) return false;
      if (q && !`${r.district} ${r.market} ${r.commodity}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [records, commodityFilter, districtFilter]);

  const lowestRecord = useMemo(() => {
    if (filtered.length === 0) return null;
    return filtered.reduce((min, cur) =>
      Number(cur.modal_price) < Number(min.modal_price) ? cur : min
    );
  }, [filtered]);

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Honest Data Source Distinction Banner */}
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950 flex items-start gap-2.5">
        <Info className="h-4 w-4 shrink-0 text-emerald-800 mt-0.5" />
        <div>
          <strong>Wholesale Mandi Benchmarks vs. Farmer Offers:</strong> Prices below are official wholesale mandi modal rates ({sourceLabel}
          {reportDate ? `, latest report: ${reportDate}` : ''}). They are <strong>not</strong> retail consumer prices or guaranteed farm-gate offers.
        </div>
      </div>

      {/* Standalone Purchase Budget Calculator */}
      <PurchaseBudgetCalculatorCard />

      {/* District-wise Wholesale Mandi Comparison & Lowest Reported Mandi Price */}
      <section className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Store className="w-4 h-4 text-emerald-700" />
              District-wise Official Mandi Price Comparison
            </h1>
            <p className="text-xs text-slate-500">
              Compare Karnataka wholesale rates or view historical forecasting trends
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('price-forecasting')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-700 cursor-pointer self-start"
          >
            <TrendingUp className="w-3.5 h-3.5 text-emerald-700" />
            Historical Price Trends & Forecasts
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              placeholder="Filter by district, mandi, or commodity..."
              className="w-full h-10 rounded-xl border border-slate-200 pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={commodityFilter}
            onChange={(e) => setCommodityFilter(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 px-3 text-xs font-semibold bg-white"
          >
            {commodities.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        {lowestRecord && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ArrowDownRight className="w-5 h-5 text-emerald-700" />
              <div>
                <div className="text-xs font-bold text-emerald-950">
                  Lowest Reported Wholesale Mandi Price ({lowestRecord.commodity})
                </div>
                <div className="text-[11px] text-emerald-800">
                  {lowestRecord.market} ({lowestRecord.district || 'Karnataka'}) · Report: {lowestRecord.report_date}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-lg font-extrabold text-emerald-900">
                ₹{Number(lowestRecord.modal_price).toLocaleString('en-IN')}/q
              </div>
              <div className="text-[11px] font-semibold text-emerald-700">
                ₹{(Number(lowestRecord.modal_price) / 100).toFixed(2)}/kg
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <div className="py-6 text-center text-xs text-slate-500">Loading AGMARKNET mandi rates...</div>
        ) : filtered.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            No official mandi records matched your filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <th className="py-2 pr-3">Commodity</th>
                  <th className="py-2 pr-3">Market</th>
                  <th className="py-2 pr-3">District</th>
                  <th className="py-2 pr-3 text-right">Modal (₹/q)</th>
                  <th className="py-2 pr-3 text-right">Est. ₹/kg</th>
                  <th className="py-2 text-right">Report Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.slice(0, 15).map((r, i) => (
                  <tr key={`${r.commodity}-${r.market}-${i}`} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">{r.commodity}</td>
                    <td className="py-2.5 pr-3 text-slate-700">{r.market}</td>
                    <td className="py-2.5 pr-3 text-slate-500">{r.district || 'Karnataka'}</td>
                    <td className="py-2.5 pr-3 text-right font-bold text-emerald-800 tabular-nums">
                      ₹{Number(r.modal_price).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-slate-700">
                      ₹{(Number(r.modal_price) / 100).toFixed(2)}
                    </td>
                    <td className="py-2.5 text-right text-slate-500">{r.report_date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
