import { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';

export type ScrollSpeed = 'slow' | 'normal' | 'fast';

const SPEED_PX_PER_SEC: Record<ScrollSpeed, number> = {
  slow: 14,
  normal: 21,
  fast: 34,
};

export function useAutoScroll(enabledContentCount: number) {
  const prefersReduced = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<ScrollSpeed>('normal');
  const [canScroll, setCanScroll] = useState(false);

  const pauseReasonsRef = useRef<Set<string>>(new Set());
  const manualPauseTimerRef = useRef<number | null>(null);

  const setPausedReason = useCallback((reason: string, active: boolean) => {
    if (active) {
      pauseReasonsRef.current.add(reason);
    } else {
      pauseReasonsRef.current.delete(reason);
    }
  }, []);

  const notifyManualScroll = useCallback(() => {
    pauseReasonsRef.current.add('manual');
    if (manualPauseTimerRef.current !== null) {
      window.clearTimeout(manualPauseTimerRef.current);
    }
    manualPauseTimerRef.current = window.setTimeout(() => {
      pauseReasonsRef.current.delete('manual');
    }, 2500);
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      setPausedReason('hidden', document.visibilityState !== 'visible');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [setPausedReason]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const checkOverflow = () => {
      // Single-set half height when mirrored or full scrollHeight when static
      setCanScroll(el.scrollHeight > el.clientHeight + 8);
    };
    checkOverflow();
    const ro = new ResizeObserver(checkOverflow);
    ro.observe(el);
    return () => ro.disconnect();
  }, [enabledContentCount]);

  useEffect(() => {
    if (prefersReduced || !isPlaying || !canScroll) return;

    let rafId = 0;
    let lastTs = performance.now();
    let carry = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      const el = containerRef.current;
      if (el && pauseReasonsRef.current.size === 0) {
        const halfHeight = el.scrollHeight / 2;
        if (halfHeight > el.clientHeight) {
          carry += SPEED_PX_PER_SEC[speed] * dt;
          if (carry >= 1) {
            const step = Math.floor(carry);
            carry -= step;
            el.scrollTop += step;
            if (el.scrollTop >= halfHeight) {
              el.scrollTop -= halfHeight;
            }
          }
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (manualPauseTimerRef.current !== null) {
        window.clearTimeout(manualPauseTimerRef.current);
      }
    };
  }, [prefersReduced, isPlaying, canScroll, speed]);

  return {
    containerRef,
    isPlaying: isPlaying && !prefersReduced && canScroll,
    canScroll,
    speed,
    setSpeed,
    togglePlay: () => setIsPlaying((p) => !p),
    setPausedReason,
    notifyManualScroll,
  };
}
