import React from 'react';
import { cn } from '@/lib/utils';

export type BrandLogoVariant =
  | 'primary'
  | 'icon'
  | 'horizontal'
  | 'white'
  | 'dark';

interface BrandLogoProps {
  variant?: BrandLogoVariant;
  size?: number;
  className?: string;
  subtitle?: string;
}

export const AgriPulseMark: React.FC<{
  size?: number;
  monochrome?: 'white' | 'dark';
  className?: string;
}> = ({ size = 40, monochrome, className }) => {
  const bg =
    monochrome === 'white'
      ? 'rgba(255,255,255,0.18)'
      : monochrome === 'dark'
        ? '#192C22'
        : '#174D35';
  const leaf =
    monochrome === 'white'
      ? 'rgba(255,255,255,0.45)'
      : monochrome === 'dark'
        ? '#2E4639'
        : '#247A4B';
  const sun =
    monochrome === 'white'
      ? '#FFFFFF'
      : monochrome === 'dark'
        ? '#829187'
        : '#F4A340';
  const pulse =
    monochrome === 'white'
      ? '#FFFFFF'
      : monochrome === 'dark'
        ? '#FFF8ED'
        : '#FFF8ED';
  const node =
    monochrome === 'white'
      ? '#FFFFFF'
      : monochrome === 'dark'
        ? '#FFFFFF'
        : '#FFE2AD';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn('shrink-0', className)}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="18" fill={bg} />
      {/* Golden rising sun */}
      <circle cx="44" cy="20" r="10" fill={sun} fillOpacity="0.28" />
      <circle cx="44" cy="20" r="6" fill={sun} />
      {/* Organic agricultural leaf */}
      <path d="M16 45C16 27 28 16 46 16C46 34 35 45 16 45Z" fill={leaf} />
      {!monochrome && (
        <path
          d="M16 45C24 35 33 27 45 17"
          stroke="#658000"
          strokeWidth="2"
          strokeLinecap="round"
        />
      )}
      {/* Market pulse line */}
      <path
        d="M12 40H21L26 32L31 44L37 26L42 35H52"
        stroke={pulse}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Interconnected AI intelligence nodes */}
      <circle cx="26" cy="32" r="2.6" fill={node} />
      <circle
        cx="37"
        cy="26"
        r="2.9"
        fill={sun}
        stroke={pulse}
        strokeWidth="1.2"
      />
      <circle cx="42" cy="35" r="2.4" fill={node} />
    </svg>
  );
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'horizontal',
  size = 40,
  className,
  subtitle = 'Market Intelligence',
}) => {
  const monochrome =
    variant === 'white' ? 'white' : variant === 'dark' ? 'dark' : undefined;

  if (variant === 'icon' || variant === 'primary') {
    return (
      <AgriPulseMark
        size={size}
        monochrome={monochrome}
        className={className}
      />
    );
  }

  return (
    <div className={cn('inline-flex items-center gap-2.5', className)}>
      <AgriPulseMark size={size} monochrome={monochrome} />
      <div className="min-w-0 leading-tight">
        <div
          className={cn(
            'text-base font-bold tracking-tight',
            variant === 'white' ? 'text-white' : 'text-[#192C22]'
          )}
        >
          AgriPulse{' '}
          <span
            className={
              variant === 'white' ? 'text-[#FFE2AD]' : 'text-[#247A4B]'
            }
          >
            AI
          </span>
        </div>
        <div
          className={cn(
            'text-[10px] font-semibold tracking-wider uppercase',
            variant === 'white' ? 'text-white/75' : 'text-[#658000]'
          )}
        >
          {subtitle}
        </div>
      </div>
    </div>
  );
};
