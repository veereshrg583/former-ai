import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MARKETS } from '../../data/demoData';
import { Commodity, Market } from '../../types/market';
import { formatINR } from '../../utils/formatters';
import { getModalPrice } from '../../utils/marketCalculations';

interface MarketPriceComparisonChartProps {
  commodity: Commodity;
  selectedMarket: Market;
  height?: number;
}

export const MarketPriceComparisonChart: React.FC<
  MarketPriceComparisonChartProps
> = ({ commodity, selectedMarket, height = 230 }) => {
  const data = MARKETS.map((market) => ({
    market,
    price: getModalPrice(commodity, market),
  }));

  const maxPrice = Math.max(...data.map((d) => d.price));

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 24, right: 10, left: 0, bottom: 4 }}
          barCategoryGap="26%"
        >
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="rgba(25,44,34,0.08)"
          />
          <XAxis
            dataKey="market"
            tick={{ fontSize: 11, fill: '#192C22', fontWeight: 500 }}
            tickLine={false}
            axisLine={{ stroke: 'rgba(25,44,34,0.12)' }}
          />
          <YAxis
            tick={{ fontSize: 11, fill: '#65756B' }}
            tickLine={false}
            axisLine={false}
            width={58}
            domain={[0, Math.ceil((maxPrice + 450) / 500) * 500]}
            tickFormatter={(v: number) => `₹${v.toLocaleString('en-IN')}`}
          />
          <Tooltip
            cursor={{ fill: 'rgba(23,77,53,0.04)' }}
            contentStyle={{
              backgroundColor: 'rgba(255,255,255,0.96)',
              backdropFilter: 'blur(8px)',
              borderRadius: '14px',
              border: '1px solid rgba(25,44,34,0.1)',
              boxShadow: '0 8px 24px rgba(23,77,53,0.09)',
              fontSize: '12px',
            }}
            formatter={(value: unknown) => [
              typeof value === 'number' ? `${formatINR(value)} / q` : '—',
              `${commodity} Modal Price`,
            ]}
          />
          <Bar dataKey="price" radius={[12, 12, 4, 4]} animationDuration={700}>
            <LabelList
              dataKey="price"
              position="top"
              formatter={(v: unknown) =>
                typeof v === 'number' ? `₹${v.toLocaleString('en-IN')}` : ''
              }
              style={{
                fill: '#192C22',
                fontSize: 11,
                fontWeight: 700,
              }}
            />
            {data.map((entry) => {
              const isHighest = entry.price === maxPrice;
              const isSelected = entry.market === selectedMarket;
              let fill = '#CFE4D5';
              if (isHighest) fill = '#174D35';
              else if (isSelected) fill = '#63B77A';
              return <Cell key={entry.market} fill={fill} />;
            })}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};
