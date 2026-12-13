import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Commodity, SupplyStatus } from '../../types/market';

export const TomatoGraphic: React.FC<{ className?: string }> = ({
  className = 'h-10 w-10',
}) => (
  <svg
    viewBox="0 0 48 48"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <radialGradient id="tomatoBody" cx="38%" cy="32%" r="65%">
        <stop offset="0%" stopColor="#FF7B6B" />
        <stop offset="55%" stopColor="#DC4A3A" />
        <stop offset="100%" stopColor="#A1241B" />
      </radialGradient>
    </defs>
    <ellipse cx="24" cy="27" rx="16" ry="14.5" fill="url(#tomatoBody)" />
    <ellipse
      cx="18"
      cy="21"
      rx="4.2"
      ry="2.2"
      transform="rotate(-24 18 21)"
      fill="#FFFFFF"
      fillOpacity="0.35"
    />
    <path
      d="M24 13C24 13 18 10 14 14C17.5 14.5 21 15.5 24 15.5C27 15.5 30.5 14.5 34 14C30 10 24 13 24 13Z"
      fill="#247A4B"
    />
    <path
      d="M24 14.5C24 11 25.5 8 28 7"
      stroke="#174D35"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <circle cx="31" cy="24" r="1.4" fill="#FFFFFF" fillOpacity="0.65" />
  </svg>
);

export const OnionGraphic: React.FC<{ className?: string }> = ({
  className = 'h-10 w-10',
}) => (
  <svg
    viewBox="0 0 48 48"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <radialGradient id="onionBody" cx="38%" cy="38%" r="65%">
        <stop offset="0%" stopColor="#C973A8" />
        <stop offset="55%" stopColor="#8E3B72" />
        <stop offset="100%" stopColor="#581C46" />
      </radialGradient>
    </defs>
    <path
      d="M24 10C22 14 11 19 11 29C11 36.5 16.8 41 24 41C31.2 41 37 36.5 37 29C37 19 26 14 24 10Z"
      fill="url(#onionBody)"
    />
    <path
      d="M24 12C20 18 17 25 18 39"
      stroke="#FFE2AD"
      strokeOpacity="0.28"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
    <path
      d="M24 12C28 18 31 25 30 39"
      stroke="#FFE2AD"
      strokeOpacity="0.22"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
    <path
      d="M24 10V5.5"
      stroke="#63B77A"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <ellipse
      cx="18"
      cy="24"
      rx="3"
      ry="5"
      transform="rotate(-14 18 24)"
      fill="#FFFFFF"
      fillOpacity="0.24"
    />
  </svg>
);

export const CropGraphic: React.FC<{
  commodity: Commodity;
  className?: string;
}> = ({ commodity, className }) =>
  commodity === 'Tomato' ? (
    <TomatoGraphic className={className} />
  ) : (
    <OnionGraphic className={className} />
  );

export const SparklineMini: React.FC<{
  points: number[];
  strokeColor?: string;
  fillColor?: string;
}> = ({ points, strokeColor = '#247A4B', fillColor = '#63B77A' }) => {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const width = 96;
  const height = 28;
  const coords = points.map((p, i) => {
    const x = (i / (points.length - 1)) * width;
    const y = height - 4 - ((p - min) / range) * (height - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const linePath = `M ${coords.join(' L ')}`;
  const areaPath = `${linePath} L ${width},${height} L 0,${height} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-7 w-24 overflow-visible"
      aria-hidden="true"
    >
      <path d={areaPath} fill={fillColor} fillOpacity="0.18" />
      <path
        d={linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const SupplyChainFlowIllustration: React.FC<{
  arrivalsQ: number;
  demandQ: number;
  status: SupplyStatus;
}> = ({ arrivalsQ, demandQ, status }) => {
  const prefersReduced = useReducedMotion();
  const statusColor =
    status === 'Shortage'
      ? '#DC5B52'
      : status === 'Surplus'
        ? '#E9A23B'
        : '#247A4B';

  return (
    <div className="card-surface overflow-hidden p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#192C22]">
            Agricultural Supply Chain Flow
          </h3>
          <p className="text-xs text-[#65756B]">
            Farm Harvest → Mandi Arrivals → Market Warehouse → Consumer Demand
          </p>
        </div>
        <span
          className="rounded-full px-3 py-1 text-[11px] font-semibold text-white"
          style={{ backgroundColor: statusColor }}
        >
          {status} State
        </span>
      </div>

      <svg
        viewBox="0 0 760 116"
        className="w-full h-auto"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Illustrated agricultural supply flow from farm to demand"
      >
        {/* Connecting Dashed Track */}
        <path
          d="M 110 54 H 650"
          stroke="#CFE0D5"
          strokeWidth="3"
          strokeDasharray="6 6"
        />
        {!prefersReduced && (
          <motion.circle
            cy="54"
            r="4.5"
            fill="#E9A23B"
            animate={{ cx: [110, 650] }}
            transition={{ duration: 4.5, repeat: Infinity, ease: 'linear' }}
          />
        )}

        {/* Stage 1: Farm */}
        <g transform="translate(20, 12)">
          <rect
            width="136"
            height="88"
            rx="18"
            fill="#FFF8ED"
            stroke="#FFE2AD"
          />
          <path
            d="M24 58 C46 44, 88 46, 112 58 L112 68 L24 68 Z"
            fill="#63B77A"
            fillOpacity="0.45"
          />
          <circle cx="96" cy="28" r="8" fill="#E9A23B" fillOpacity="0.7" />
          <path d="M52 54V36" stroke="#174D35" strokeWidth="2" />
          <path
            d="M52 43C52 38 46 35 42 36C43 41 47 43 52 43Z"
            fill="#247A4B"
          />
          <text
            x="68"
            y="80"
            textAnchor="middle"
            fontSize="11"
            fontWeight="700"
            fill="#192C22"
          >
            1. Farm Harvest
          </text>
        </g>

        {/* Stage 2: Arrivals (Truck + Crates) */}
        <g transform="translate(205, 12)">
          <rect
            width="150"
            height="88"
            rx="18"
            fill="#EEF7F1"
            stroke="#C6E6D0"
          />
          <rect x="34" y="34" width="38" height="22" rx="4" fill="#174D35" />
          <path
            d="M72 41H86L92 48V56H72V41Z"
            fill="#247A4B"
          />
          <circle cx="46" cy="58" r="5" fill="#192C22" />
          <circle cx="82" cy="58" r="5" fill="#192C22" />
          <rect x="40" y="25" width="12" height="8" rx="2" fill="#E9A23B" />
          <rect x="54" y="25" width="12" height="8" rx="2" fill="#B87520" />
          <text
            x="75"
            y="78"
            textAnchor="middle"
            fontSize="11"
            fontWeight="700"
            fill="#192C22"
          >
            2. Arrivals ({Math.round(arrivalsQ)} q)
          </text>
        </g>

        {/* Stage 3: Market Warehouse */}
        <g transform="translate(405, 12)">
          <rect
            width="150"
            height="88"
            rx="18"
            fill="#FFF8ED"
            stroke="#FFE2AD"
          />
          <path
            d="M42 40L75 22L108 40V62H42V40Z"
            fill="#B87520"
            fillOpacity="0.2"
            stroke="#B87520"
            strokeWidth="2"
          />
          <rect x="64" y="44" width="22" height="18" rx="2" fill="#174D35" />
          <text
            x="75"
            y="78"
            textAnchor="middle"
            fontSize="11"
            fontWeight="700"
            fill="#192C22"
          >
            3. Market Hub (+100 q)
          </text>
        </g>

        {/* Stage 4: Demand */}
        <g transform="translate(604, 12)">
          <rect
            width="136"
            height="88"
            rx="18"
            fill="#FFFFFF"
            stroke="#CFE0D5"
          />
          <path
            d="M48 34H88L84 56H52L48 34Z"
            fill="#E9A23B"
            fillOpacity="0.3"
            stroke="#B87520"
            strokeWidth="2"
          />
          <path
            d="M58 34C58 26 78 26 78 34"
            stroke="#174D35"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <text
            x="68"
            y="78"
            textAnchor="middle"
            fontSize="11"
            fontWeight="700"
            fill="#192C22"
          >
            4. Demand ({Math.round(demandQ)} q)
          </text>
        </g>
      </svg>
    </div>
  );
};

export const BalanceGaugeIllustration: React.FC<{
  supply: number;
  requirement: number;
  status: SupplyStatus;
}> = ({ supply, requirement, status }) => {
  const ratio = requirement > 0 ? supply / requirement : 1;
  const clampedAngle = Math.max(-16, Math.min(16, (1 - ratio) * 42));
  const pillColor =
    status === 'Shortage'
      ? '#DC5B52'
      : status === 'Surplus'
        ? '#E9A23B'
        : '#247A4B';

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-[#192C22]/8 bg-[#F7F9F5] p-3">
      <svg
        viewBox="0 0 220 96"
        className="h-22 w-52"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path d="M110 18V82" stroke="#174D35" strokeWidth="3" strokeLinecap="round" />
        <path d="M84 82H136" stroke="#174D35" strokeWidth="4" strokeLinecap="round" />
        <g transform={`rotate(${clampedAngle} 110 28)`}>
          <path
            d="M42 28H178"
            stroke="#192C22"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle cx="42" cy="28" r="4" fill="#247A4B" />
          <circle cx="178" cy="28" r="4" fill="#E9A23B" />
          <path d="M30 56H54L48 34H36L30 56Z" fill="#247A4B" fillOpacity="0.22" stroke="#247A4B" strokeWidth="1.6" />
          <path d="M166 56H190L184 34H172L166 56Z" fill="#E9A23B" fillOpacity="0.25" stroke="#B87520" strokeWidth="1.6" />
        </g>
        <circle cx="110" cy="28" r="5" fill={pillColor} />
      </svg>
      <div className="flex w-full justify-between px-2 text-[11px] font-semibold text-[#65756B] tabular-nums">
        <span>Supply: {Math.round(supply)} q</span>
        <span>Req: {Math.round(requirement)} q</span>
      </div>
    </div>
  );
};

export const SchematicRouteMap: React.FC<{
  origin: string;
  bestDestination: string;
  rows: {
    destination: string;
    distanceKm: number;
    transportCost: number;
    netRevenue: number;
  }[];
}> = ({ origin, bestDestination, rows }) => {
  const prefersReduced = useReducedMotion();
  const coords: Record<string, { x: number; y: number }> = {
    Davanagere: { x: 110, y: 58 },
    Bengaluru: { x: 350, y: 110 },
    Mysuru: { x: 215, y: 158 },
  };

  const originPt = coords[origin] ?? coords.Davanagere;
  const bestPt = coords[bestDestination] ?? coords.Bengaluru;

  return (
    <div className="card-surface p-4 sm:p-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#192C22]">
            Schematic Market Route Visualization
          </h3>
          <p className="text-xs text-[#65756B]">
            Illustrative schematic hub distances from {origin}
          </p>
        </div>
        <span className="rounded-full border border-[#FFE2AD] bg-[#FFF8ED] px-2.5 py-0.5 text-[11px] font-semibold text-[#B87520]">
          Illustrative Schematic
        </span>
      </div>

      <svg
        viewBox="0 0 470 195"
        className="w-full max-h-52 rounded-2xl bg-[#F7F9F5]"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={`Illustrative schematic route from ${origin} to ${bestDestination}`}
      >
        {/* Subtle terrain contours */}
        <path
          d="M0 140 C120 110, 290 165, 470 120 L470 195 L0 195 Z"
          fill="#63B77A"
          fillOpacity="0.1"
        />

        {/* Route Lines from Origin to each candidate */}
        {rows.map((r) => {
          const destPt = coords[r.destination];
          if (!destPt || r.destination === origin) return null;
          const isBest = r.destination === bestDestination;
          return (
            <g key={r.destination}>
              <line
                x1={originPt.x}
                y1={originPt.y}
                x2={destPt.x}
                y2={destPt.y}
                stroke={isBest ? '#174D35' : '#B7C6BC'}
                strokeWidth={isBest ? 3 : 2}
                strokeDasharray={isBest ? undefined : '5 5'}
              />
              <rect
                x={(originPt.x + destPt.x) / 2 - 28}
                y={(originPt.y + destPt.y) / 2 - 11}
                width="56"
                height="20"
                rx="10"
                fill={isBest ? '#174D35' : '#FFFFFF'}
                stroke={isBest ? '#174D35' : '#CFE0D5'}
              />
              <text
                x={(originPt.x + destPt.x) / 2}
                y={(originPt.y + destPt.y) / 2 + 2.5}
                textAnchor="middle"
                fontSize="10"
                fontWeight="700"
                fill={isBest ? '#FFE2AD' : '#192C22'}
              >
                {r.distanceKm} km
              </text>
            </g>
          );
        })}

        {/* Animated Delivery Dot along best route */}
        {!prefersReduced && origin !== bestDestination && (
          <motion.circle
            r="5"
            fill="#E9A23B"
            stroke="#174D35"
            strokeWidth="1.5"
            animate={{
              cx: [originPt.x, bestPt.x],
              cy: [originPt.y, bestPt.y],
            }}
            transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
          />
        )}

        {/* Hub Nodes */}
        {Object.entries(coords).map(([name, pt]) => {
          const isOrigin = name === origin;
          const isBest = name === bestDestination;
          const rowInfo = rows.find((r) => r.destination === name);
          return (
            <g key={name} transform={`translate(${pt.x}, ${pt.y})`}>
              <circle
                r={isOrigin || isBest ? 12 : 9}
                fill={isOrigin ? '#E9A23B' : isBest ? '#174D35' : '#FFFFFF'}
                stroke={isOrigin ? '#B87520' : '#174D35'}
                strokeWidth="2.5"
              />
              <text
                y="-17"
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill="#192C22"
              >
                {name}
                {isOrigin ? ' (Origin)' : isBest ? ' ★' : ''}
              </text>
              {rowInfo && (
                <text
                  y="24"
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fill="#247A4B"
                >
                  Net ₹{Math.round(rowInfo.netRevenue).toLocaleString('en-IN')}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
