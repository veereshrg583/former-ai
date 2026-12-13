import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SupplyDemandMetrics } from '../../types/market';

interface SimulationComparisonChartProps {
  original: SupplyDemandMetrics;
  simulated: SupplyDemandMetrics;
  height?: number;
}

export const SimulationComparisonChart: React.FC<
  SimulationComparisonChartProps
> = ({ original, simulated, height = 280 }) => {
  const data = [
    {
      metric: 'Arrivals',
      original: Math.round(original.expectedArrivals),
      simulated: Math.round(simulated.expectedArrivals),
    },
    {
      metric: 'Demand',
      original: Math.round(original.estimatedDemand),
      simulated: Math.round(simulated.estimatedDemand),
    },
    {
      metric: 'Avail. Supply',
      original: Math.round(original.availableSupply),
      simulated: Math.round(simulated.availableSupply),
    },
    {
      metric: 'Net Req.',
      original: Math.round(original.netRequirement),
      simulated: Math.round(simulated.netRequirement),
    },
    {
      metric: 'Mismatch',
      original: Math.round(original.mismatch),
      simulated: Math.round(simulated.mismatch),
    },
  ];

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 12, right: 12, left: 0, bottom: 4 }}
          barGap={6}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="rgba(29,48,37,0.08)"
          />
          <XAxis
            dataKey="metric"
            tick={{ fontSize: 11, fill: '#1D3025', fontWeight: 500 }}
            tickLine={false}
            axisLine={{ stroke: 'rgba(29,48,37,0.12)' }}
          />
          <YAxis
            tick={{ fontSize: 11, fill: '#829187' }}
            tickLine={false}
            axisLine={false}
            width={62}
            tickFormatter={(v: number) => `${v.toLocaleString('en-IN')} q`}
          />
          <ReferenceLine y={0} stroke="#1D3025" strokeOpacity={0.35} />
          <Tooltip
            cursor={{ fill: 'rgba(23,77,53,0.04)' }}
            contentStyle={{
              backgroundColor: '#FFFFFF',
              borderRadius: '14px',
              border: '1px solid rgba(29,48,37,0.1)',
              boxShadow: '0 8px 20px rgba(23,77,53,0.08)',
              fontSize: '12px',
            }}
            formatter={(value: unknown, name: string) => [
              typeof value === 'number'
                ? `${value.toLocaleString('en-IN')} q`
                : '—',
              name === 'original' ? 'Original Baseline' : 'Simulated Scenario',
            ]}
          />
          <Legend
            wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }}
            formatter={(value) =>
              value === 'original' ? 'Original (q)' : 'Simulated (q)'
            }
          />
          <Bar dataKey="original" fill="#829187" radius={[8, 8, 4, 4]} />
          <Bar dataKey="simulated" fill="#174D35" radius={[8, 8, 4, 4]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};
