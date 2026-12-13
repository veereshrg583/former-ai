import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AnimatePresence,
  motion,
  MotionValue,
  SpringOptions,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion';
import { cn } from '@/lib/utils';

export const DEFAULT_MAGNIFICATION = 72;
export const DEFAULT_DISTANCE = 135;
export const DEFAULT_PANEL_HEIGHT = 72;
const DEFAULT_BASE_SIZE = 46;

const DEFAULT_SPRING: SpringOptions = {
  mass: 0.35,
  stiffness: 280,
  damping: 22,
};

export interface DockContextValue {
  mouseX: MotionValue<number>;
  spring: SpringOptions;
  magnification: number;
  distance: number;
  baseSize: number;
  isTouchDevice: boolean;
}

export const DockContext = createContext<DockContextValue | undefined>(undefined);

export function useDock(): DockContextValue {
  const ctx = useContext(DockContext);
  if (!ctx) {
    throw new Error('useDock must be used within a DockProvider');
  }
  return ctx;
}

export interface DockProviderProps {
  children: React.ReactNode;
  value: DockContextValue;
}

export const DockProvider: React.FC<DockProviderProps> = ({
  children,
  value,
}) => {
  return <DockContext.Provider value={value}>{children}</DockContext.Provider>;
};

export interface DockProps {
  children: React.ReactNode;
  className?: string;
  distance?: number;
  panelHeight?: number;
  magnification?: number;
  baseSize?: number;
  spring?: SpringOptions;
  ariaLabel?: string;
}

export const Dock: React.FC<DockProps> = ({
  children,
  className,
  distance = DEFAULT_DISTANCE,
  panelHeight = DEFAULT_PANEL_HEIGHT,
  magnification = DEFAULT_MAGNIFICATION,
  baseSize = DEFAULT_BASE_SIZE,
  spring = DEFAULT_SPRING,
  ariaLabel = 'Primary dock navigation',
}) => {
  const mouseX = useMotionValue(Infinity);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(hover: none), (pointer: coarse)');
    const update = () => setIsTouchDevice(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const contextValue = useMemo<DockContextValue>(
    () => ({
      mouseX,
      spring,
      magnification,
      distance,
      baseSize,
      isTouchDevice,
    }),
    [mouseX, spring, magnification, distance, baseSize, isTouchDevice]
  );

  return (
    <DockProvider value={contextValue}>
      <nav
        aria-label={ariaLabel}
        onMouseMove={(e) => {
          if (!isTouchDevice) {
            mouseX.set(e.clientX);
          }
        }}
        onMouseLeave={() => mouseX.set(Infinity)}
        style={{ height: panelHeight }}
        className={cn(
          'glass-dock mx-auto flex w-fit max-w-[calc(100vw-20px)] items-end gap-1.5 rounded-[32px] px-2.5 py-2.5 sm:gap-2.5 sm:px-3.5',
          className
        )}
      >
        {children}
      </nav>
    </DockProvider>
  );
};

export interface DockItemProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  isActive?: boolean;
  ariaLabel: string;
  tooltipAlignment?: 'left' | 'center' | 'right';
}

export const DockItem: React.FC<DockItemProps> = ({
  children,
  className,
  onClick,
  isActive = false,
  ariaLabel,
  tooltipAlignment = 'center',
}) => {
  const ref = useRef<HTMLButtonElement>(null);
  const prefersReduced = useReducedMotion();
  const { mouseX, spring, magnification, distance, baseSize, isTouchDevice } =
    useDock();
  const [isHoveredOrFocused, setIsHoveredOrFocused] = useState(false);

  const mouseDistance = useTransform(mouseX, (val) => {
    if (!Number.isFinite(val) || !ref.current || isTouchDevice || prefersReduced) {
      return Infinity;
    }
    const rect = ref.current.getBoundingClientRect();
    return val - rect.left - rect.width / 2;
  });

  const targetSize = useTransform(
    mouseDistance,
    [-distance, 0, distance],
    [baseSize, isTouchDevice || prefersReduced ? baseSize : magnification, baseSize]
  );

  const size = useSpring(targetSize, spring);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsHoveredOrFocused(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <motion.button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-current={isActive ? 'page' : undefined}
      onMouseEnter={() => !isTouchDevice && setIsHoveredOrFocused(true)}
      onMouseLeave={() => setIsHoveredOrFocused(false)}
      onFocus={() => setIsHoveredOrFocused(true)}
      onBlur={() => setIsHoveredOrFocused(false)}
      whileTap={prefersReduced ? undefined : { scale: 0.92 }}
      style={{
        width: size,
        height: size,
      }}
      className={cn(
        'relative flex shrink-0 cursor-pointer items-center justify-center rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#174D35]',
        className
      )}
    >
      {React.Children.map(children, (child) => {
        if (React.isValidElement(child) && (child.type === DockLabel || child.type === DockIcon)) {
          return React.cloneElement(
            child as React.ReactElement<{
              isHovered?: boolean;
              tooltipAlignment?: 'left' | 'center' | 'right';
            }>,
            child.type === DockLabel
              ? { isHovered: isHoveredOrFocused, tooltipAlignment }
              : { isHovered: isHoveredOrFocused }
          );
        }
        return child;
      })}
    </motion.button>
  );
};

export interface DockLabelProps {
  children: React.ReactNode;
  className?: string;
  isHovered?: boolean;
  tooltipAlignment?: 'left' | 'center' | 'right';
}

export const DockLabel: React.FC<DockLabelProps> = ({
  children,
  className,
  isHovered = false,
  tooltipAlignment = 'center',
}) => {
  const prefersReduced = useReducedMotion();

  const alignClass =
    tooltipAlignment === 'left'
      ? 'left-0'
      : tooltipAlignment === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <AnimatePresence>
      {isHovered && (
        <motion.span
          role="tooltip"
          initial={prefersReduced ? false : { opacity: 0, y: 8, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefersReduced ? undefined : { opacity: 0, y: 5, scale: 0.96 }}
          transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
          className={cn(
            'glass-dark-green pointer-events-none absolute -top-11 z-50 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold text-white shadow-lg',
            alignClass,
            className
          )}
        >
          {children}
        </motion.span>
      )}
    </AnimatePresence>
  );
};

export interface DockIconProps {
  children: React.ReactNode;
  className?: string;
  isHovered?: boolean;
}

export const DockIcon: React.FC<DockIconProps> = ({ children, className }) => {
  return (
    <span
      className={cn(
        'flex h-full w-full items-center justify-center rounded-2xl',
        className
      )}
    >
      {children}
    </span>
  );
};
