import { useEffect, useRef, useState } from 'react';
import { LiveBoardRecord } from '@/services/marketService';
import { makeRecordKey } from './useMarketFilters';

export type FlashDirection = 'up' | 'down' | null;

export function usePriceChange(records: LiveBoardRecord[]) {
  const prevPricesRef = useRef<Map<string, number>>(new Map());
  const [flashes, setFlashes] = useState<Record<string, FlashDirection>>({});

  useEffect(() => {
    if (records.length === 0) return;
    const nextFlashes: Record<string, FlashDirection> = {};
    const prevMap = prevPricesRef.current;

    for (const r of records) {
      const k = makeRecordKey(r);
      const oldPrice = prevMap.get(k);
      if (oldPrice !== undefined && oldPrice !== r.modal_price) {
        nextFlashes[k] = r.modal_price > oldPrice ? 'up' : 'down';
      }
      prevMap.set(k, r.modal_price);
    }

    if (Object.keys(nextFlashes).length > 0) {
      setFlashes(nextFlashes);
      const timer = window.setTimeout(() => setFlashes({}), 1600);
      return () => window.clearTimeout(timer);
    }
  }, [records]);

  return flashes;
}
