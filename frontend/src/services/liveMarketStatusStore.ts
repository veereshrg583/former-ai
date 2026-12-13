import { useSyncExternalStore } from 'react';
import type { BoardConnectionStatus } from '@/hooks/useLiveMarketPrices';

export interface LiveMarketStatusSnapshot {
  status: BoardConnectionStatus;
  statusMessage: string;
  recordCount: number;
  latestReportDate: string | null;
  fetchedAt: string | null;
}

let snapshot: LiveMarketStatusSnapshot = {
  status: 'loading',
  statusMessage: 'Connecting to AGMARKNET...',
  recordCount: 0,
  latestReportDate: null,
  fetchedAt: null,
};

const listeners = new Set<() => void>();

export function setLiveMarketStatusSnapshot(next: LiveMarketStatusSnapshot): void {
  snapshot = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): LiveMarketStatusSnapshot {
  return snapshot;
}

export function useLiveMarketStatusSnapshot(): LiveMarketStatusSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
