import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils';

type GlassVariant = 'light' | 'warm' | 'dark-green';

const VARIANT_CLASSES: Record<GlassVariant, string> = {
  light: 'glass-light text-[#192C22]',
  warm: 'glass-warm text-[#192C22]',
  'dark-green': 'glass-dark-green text-white',
};

export const GlassPanel: React.FC<{
  variant?: GlassVariant;
  className?: string;
  children: React.ReactNode;
}> = ({ variant = 'light', className, children }) => {
  return (
    <div
      className={cn(
        'rounded-2xl transition-shadow',
        VARIANT_CLASSES[variant],
        className
      )}
    >
      {children}
    </div>
  );
};

export const GlassCard: React.FC<{
  variant?: GlassVariant;
  className?: string;
  children: React.ReactNode;
  index?: number;
  onClick?: () => void;
}> = ({ variant = 'light', className, children, index = 0, onClick }) => {
  const prefersReduced = useReducedMotion();
  const Component = onClick ? motion.button : motion.div;

  return (
    <Component
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      initial={prefersReduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.4,
        delay: prefersReduced ? 0 : 0.28 + index * 0.08,
        ease: [0.22, 1, 0.36, 1],
      }}
      whileHover={
        prefersReduced
          ? undefined
          : {
              y: -3,
              boxShadow:
                '0 14px 36px rgba(23, 77, 53, 0.16), inset 0 1px 1px rgba(255,255,255,0.85)',
              transition: { duration: 0.2 },
            }
      }
      whileTap={onClick && !prefersReduced ? { scale: 0.98 } : undefined}
      className={cn(
        'group relative overflow-hidden rounded-[20px] text-left',
        VARIANT_CLASSES[variant],
        onClick && 'cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#174D35]',
        className
      )}
    >
      {/* Subtle glossy top reflection on hover */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/90 to-transparent opacity-65 transition-opacity group-hover:opacity-100"
      />
      {children}
    </Component>
  );
};

export const GlassBadge: React.FC<{
  variant?: GlassVariant;
  className?: string;
  children: React.ReactNode;
}> = ({ variant = 'warm', className, children }) => {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-bold tracking-widest uppercase',
        VARIANT_CLASSES[variant],
        className
      )}
    >
      {children}
    </span>
  );
};

interface GlassButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: GlassVariant;
  className?: string;
  children: React.ReactNode;
}

export const GlassButton: React.FC<GlassButtonProps> = ({
  variant = 'dark-green',
  className,
  children,
  ...rest
}) => {
  const prefersReduced = useReducedMotion();
  return (
    <motion.button
      whileHover={
        prefersReduced
          ? undefined
          : {
              scale: 1.035,
              y: -2,
              transition: { type: 'spring', stiffness: 420, damping: 24 },
            }
      }
      whileTap={
        prefersReduced
          ? undefined
          : {
              scale: 0.96,
              transition: { type: 'spring', stiffness: 500, damping: 28 },
            }
      }
      className={cn(
        'inline-flex cursor-pointer items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#174D35]',
        VARIANT_CLASSES[variant],
        className
      )}
      {...(rest as React.ComponentProps<typeof motion.button>)}
    >
      {children}
    </motion.button>
  );
};
