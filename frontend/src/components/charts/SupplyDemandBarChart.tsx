import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SupplyDemandMetrics } from '../../types/market';

interface SupplyDemandBarChartProps {
  rows: SupplyDemandMetrics[];
  height?: number;
}

export const SupplyDemandBarChart: React.FC<SupplyDemandBarChartProps> = ({
  rows,
  height = 260,
}) => {
  const data = rows.map((r) => ({
    market: r.market,
    availableSupply: Math.round(r.availableSupply),
    netRequirement: Math.round(r.netRequirement),
  }));

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
          barGap={6}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="rgba(29,48,37,0.08)"
          />
          <XAxis
            dataKey="market"
            tick={{ fontSize: 11, fill: '#1D3025', fontWeight: 500 }}
            tickLine={false}
            axisLine={{ stroke: 'rgba(29,48,37,0.12)' }}
          />
          <YAxis
            tick={{ fontSize: 11, fill: '#829187' }}
            tickLine={false}
            axisLine={false}
            width={56}
            tickFormatter={(v: number) => `${v.toLocaleString('en-IN')} q`}
          />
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
              name === 'availableSupply'
                ? 'Available Supply'
                : 'Net Requirement',
            ]}
          />
          <Legend
            wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }}
            formatter={(value) =>
              value === 'availableSupply'
                ? 'Available Supply (q)'
                : 'Net Requirement (q)'
            }
          />
          <Bar
            dataKey="availableSupply"
            fill="#247A4B"
            radius={[10, 10, 4, 4]}
          />
          <Bar
            dataKey="netRequirement"
            fill="#F4A340"
            radius={[10, 10, 4, 4]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};
