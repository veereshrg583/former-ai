import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils';

interface AnimatedLogoProps {
  size?: number;
  state?: 'idle' | 'hover' | 'dragging' | 'thinking' | 'response';
  className?: string;
}

export const AnimatedLogo: React.FC<AnimatedLogoProps> = ({
  size = 44,
  state = 'idle',
  className,
}) => {
  const prefersReduced = useReducedMotion();
  const isThinking = state === 'thinking';

  return (
    <div
      className={cn(
        'relative inline-flex items-center justify-center',
        className
      )}
      style={{ width: size, height: size }}
    >
      {/* Thinking state orbital golden ring */}
      {isThinking && !prefersReduced && (
        <motion.svg
          viewBox="0 0 64 64"
          className="pointer-events-none absolute -inset-1.5 h-[calc(100%+12px)] w-[calc(100%+12px)]"
          animate={{ rotate: 360 }}
          transition={{ duration: 2.2, repeat: Infinity, ease: 'linear' }}
          aria-hidden="true"
        >
          <circle
            cx="32"
            cy="32"
            r="29"
            stroke="#F4A340"
            strokeWidth="2.2"
            strokeDasharray="34 24 10 24"
            strokeLinecap="round"
            fill="none"
          />
        </motion.svg>
      )}

      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect width="64" height="64" rx="20" fill="#174D35" />

        {/* Golden Rising Sun */}
        <motion.circle
          cx="44"
          cy="20"
          r="9"
          fill="#F4A340"
          fillOpacity="0.3"
          animate={
            prefersReduced
              ? undefined
              : isThinking
                ? { scale: [1, 1.24, 1], opacity: [0.3, 0.7, 0.3] }
                : { scale: [1, 1.1, 1], opacity: [0.25, 0.45, 0.25] }
          }
          transition={{
            duration: isThinking ? 1.4 : 4.2,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />
        <circle cx="44" cy="20" r="5.5" fill="#F4A340" />

        {/* Organic Leaf gently opening */}
        <motion.path
          d="M16 45C16 27 28 16 46 16C46 34 35 45 16 45Z"
          fill="#247A4B"
          initial={prefersReduced ? false : { scale: 0.9, opacity: 0.7 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          style={{ transformOrigin: '16px 45px' }}
        />
        <path
          d="M16 45C24 35 33 27 45 17"
          stroke="#658000"
          strokeWidth="2"
          strokeLinecap="round"
        />

        {/* Animated Market Pulse Line */}
        <motion.path
          d="M12 40H21L26 32L31 44L37 26L42 35H52"
          stroke="#FFF8ED"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={prefersReduced ? false : { pathLength: 0.2, opacity: 0.6 }}
          animate={
            prefersReduced
              ? { pathLength: 1, opacity: 1 }
              : isThinking
                ? { pathLength: [0.2, 1, 0.2], opacity: [0.7, 1, 0.7] }
                : { pathLength: 1, opacity: 1 }
          }
          transition={{
            duration: isThinking ? 1.5 : 0.75,
            repeat: isThinking && !prefersReduced ? Infinity : 0,
            ease: 'easeInOut',
          }}
        />

        {/* Interconnected AI Nodes */}
        <circle cx="26" cy="32" r="2.6" fill="#FFE2AD" />
        <motion.circle
          cx="37"
          cy="26"
          r="3"
          fill="#F4A340"
          stroke="#FFF8ED"
          strokeWidth="1.2"
          animate={
            prefersReduced
              ? undefined
              : { scale: [1, 1.2, 1] }
          }
          transition={{
            duration: 2.6,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />
        <circle cx="42" cy="35" r="2.4" fill="#FFE2AD" />
      </motion.svg>
    </div>
  );
};
