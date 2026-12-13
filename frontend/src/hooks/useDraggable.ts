import { useCallback, useEffect, useState } from 'react';

export interface Position {
  x: number;
  y: number;
}

interface UseDraggableOptions {
  storageKey: string;
  elementSize: number;
  margin?: number;
  bottomSafeClearance?: number;
}

function getDefaultPosition(
  elementSize: number,
  margin: number,
  bottomSafeClearance: number
): Position {
  if (typeof window === 'undefined') {
    return { x: 24, y: 24 };
  }
  return {
    x: Math.max(margin, window.innerWidth - elementSize - margin),
    y: Math.max(
      margin,
      window.innerHeight - elementSize - bottomSafeClearance
    ),
  };
}

function clampPosition(
  pos: Position,
  elementSize: number,
  margin: number
): Position {
  if (typeof window === 'undefined') return pos;
  const maxX = Math.max(margin, window.innerWidth - elementSize - margin);
  const maxY = Math.max(margin, window.innerHeight - elementSize - margin);
  return {
    x: Math.min(Math.max(margin, pos.x), maxX),
    y: Math.min(Math.max(margin, pos.y), maxY),
  };
}

export function useDraggable({
  storageKey,
  elementSize,
  margin = 16,
  bottomSafeClearance = 108,
}: UseDraggableOptions) {
  const [position, setPosition] = useState<Position>(() => {
    if (typeof window === 'undefined') return { x: 24, y: 24 };
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Position;
        if (
          typeof parsed.x === 'number' &&
          typeof parsed.y === 'number' &&
          Number.isFinite(parsed.x) &&
          Number.isFinite(parsed.y)
        ) {
          return clampPosition(parsed, elementSize, margin);
        }
      }
    } catch {
      // Ignore storage errors
    }
    return getDefaultPosition(elementSize, margin, bottomSafeClearance);
  });

  const persistPosition = useCallback(
    (next: Position) => {
      const clamped = clampPosition(next, elementSize, margin);
      setPosition(clamped);
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(clamped));
      } catch {
        // Ignore storage errors
      }
    },
    [elementSize, margin, storageKey]
  );

  const resetPosition = useCallback(() => {
    const def = getDefaultPosition(elementSize, margin, bottomSafeClearance);
    setPosition(def);
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Ignore storage errors
    }
  }, [bottomSafeClearance, elementSize, margin, storageKey]);

  const moveBy = useCallback(
    (dx: number, dy: number) => {
      setPosition((prev) => {
        const clamped = clampPosition(
          { x: prev.x + dx, y: prev.y + dy },
          elementSize,
          margin
        );
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(clamped));
        } catch {
          // Ignore storage errors
        }
        return clamped;
      });
    },
    [elementSize, margin, storageKey]
  );

  useEffect(() => {
    const onResize = () => {
      setPosition((prev) => clampPosition(prev, elementSize, margin));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [elementSize, margin]);

  return {
    position,
    setPosition: persistPosition,
    resetPosition,
    moveBy,
  };
}
