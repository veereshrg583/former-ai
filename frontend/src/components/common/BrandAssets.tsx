import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { BrandLogo } from '@/components/brand/BrandLogo';

export const AgriPulseLogo: React.FC<{ collapsed?: boolean }> = ({
  collapsed = false,
}) => {
  return (
    <BrandLogo
      variant={collapsed ? 'icon' : 'horizontal'}
      size={40}
      subtitle="Market Intelligence"
    />
  );
};

export const RollingFieldIllustration: React.FC = () => {
  const prefersReduced = useReducedMotion();

  return (
    <div className="overflow-hidden rounded-2xl border border-[#FFE2AD] bg-[#FFF8ED] p-3 shadow-xs">
      <svg
        viewBox="0 0 230 90"
        className="h-20 w-full rounded-xl"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="skyWarm" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFE2AD" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#FFF8ED" stopOpacity="0.45" />
          </linearGradient>
        </defs>
        <rect width="230" height="90" rx="12" fill="url(#skyWarm)" />

        <motion.circle
          cx="178"
          cy="26"
          r="17"
          fill="#F4A340"
          fillOpacity="0.28"
          animate={prefersReduced ? undefined : { scale: [1, 1.12, 1] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
        />
        <circle cx="178" cy="26" r="9.5" fill="#F4A340" fillOpacity="0.9" />

        <motion.g
          animate={prefersReduced ? undefined : { x: [-4, 8, -4] }}
          transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
        >
          <path
            d="M36 24H64C67 24 69 21.5 68 19C67 16.5 64 16 62 17C60 13.5 54 13.5 52 17C49 16 45 18 45 21H36C34 21 34 24 36 24Z"
            fill="#FFFFFF"
            fillOpacity="0.72"
          />
          <path
            d="M104 18H126C128 18 129 16 128 14.5C127 13 125 13 123 13.5C121 11 117 11 115 13.5C113 13 110 14.5 110 16.5H104C102.5 16.5 102.5 18 104 18Z"
            fill="#FFFFFF"
            fillOpacity="0.58"
          />
        </motion.g>

        <path
          d="M0 54 C48 34, 118 40, 230 52 L230 90 L0 90 Z"
          fill="#63B77A"
          fillOpacity="0.45"
        />
        <path
          d="M0 62 C68 46, 152 50, 230 62 L230 90 L0 90 Z"
          fill="#247A4B"
          fillOpacity="0.75"
        />
        <circle cx="42" cy="52" r="6" fill="#174D35" />
        <rect x="41" y="57" width="2" height="6" fill="#B87520" />
        <circle cx="53" cy="54" r="4.5" fill="#247A4B" />
        <path
          d="M0 70 C74 60, 154 64, 230 72 L230 90 L0 90 Z"
          fill="#174D35"
        />
        <path
          d="M196 84V64M202 84V67M208 84V65"
          stroke="#FFE2AD"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <circle cx="196" cy="63" r="1.8" fill="#F4A340" />
        <circle cx="202" cy="66" r="1.8" fill="#F4A340" />
        <circle cx="208" cy="64" r="1.8" fill="#F4A340" />
      </svg>

      <div className="mt-2.5">
        <div className="inline-flex items-center rounded-full bg-[#FFE2AD]/85 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-[#B87520]">
          HACKIGNITE 1.0
        </div>
        <p className="mt-1.5 text-[11px] leading-snug font-medium text-[#192C22]">
          Predict the Market.
          <br />
          Reduce the Loss.
          <br />
          Maximize Farmer Revenue.
        </p>
      </div>
    </div>
  );
};
