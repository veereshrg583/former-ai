import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchLiveMarketBoard,
  LiveBoardRecord,
  LiveBoardResponse,
} from '@/services/marketService';
import { setLiveMarketStatusSnapshot } from '@/services/liveMarketStatusStore';

export type BoardConnectionStatus =
  | 'loading'
  | 'connected'
  | 'cached'
  | 'historical'
  | 'no_reports'
  | 'offline'
  | 'unconfigured'
  | 'unavailable';

const REFRESH_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

export function useLiveMarketPrices() {
  const [records, setRecords] = useState<LiveBoardRecord[]>([]);
  const [meta, setMeta] = useState<Omit<LiveBoardResponse, 'records'> | null>(null);
  const [status, setStatus] = useState<BoardConnectionStatus>('loading');
  const [statusMessage, setStatusMessage] = useState<string>('Connecting to AGMARKNET...');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const bgFollowupRef = useRef<number | null>(null);
  const lastSuccessfulRef = useRef<LiveBoardResponse | null>(null);
  const requestedModeRef = useRef<'live' | 'historical'>('live');

  const load = useCallback(async (forceRefresh = false, mode: 'live' | 'historical' = 'live') => {
    requestedModeRef.current = mode;
    if (bgFollowupRef.current !== null) {
      window.clearTimeout(bgFollowupRef.current);
      bgFollowupRef.current = null;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsRefreshing(true);

    let outcome = await fetchLiveMarketBoard(
      { state: 'Karnataka', limit: 200, force_refresh: forceRefresh, mode },
      controller.signal
    );

    if (controller.signal.aborted) return;

    // If the live provider is unavailable, show only clearly labeled archive data.
    // The regular live polling and Try Live Feed action continue to retry the provider.
    const liveUnavailable = mode === 'live' && !outcome.ok && outcome.reason !== 'canceled';
    const previous = lastSuccessfulRef.current;
    if (liveUnavailable && previous && previous.records.length > 0 && previous.connection_status !== 'historical') {
      outcome = { ok: true, data: { ...previous, connection_status: 'cached', cached: true, is_live: false, refresh_in_progress: false } };
    } else if (liveUnavailable) {
      const historical = await fetchLiveMarketBoard(
        { state: 'Karnataka', limit: 200, mode: 'historical' },
        controller.signal
      );
      if (controller.signal.aborted) return;
      if (historical.ok && historical.data.connection_status === 'historical' && !historical.data.is_live) {
        outcome = historical;
      }
    }

    setIsRefreshing(false);

    if (outcome.ok) {
      lastSuccessfulRef.current = outcome.data;
      const { records: recs, ...rest } = outcome.data;
      setRecords(recs);
      setMeta(rest);
      if (rest.connection_status === 'historical') {
        setStatus('historical');
        setStatusMessage(
          `${liveUnavailable ? 'Live feed unavailable — ' : ''}Historical Market Prices (Not Live) — Archive up to ${rest.latest_report_date ?? '2024-12-31'}`
        );
      } else if (rest.connection_status === 'no_reports' || recs.length === 0) {
        setStatus('no_reports');
        setStatusMessage('No government mandi reports published yet for this filter today');
      } else {
        setStatus(rest.cached ? 'cached' : 'connected');
        setStatusMessage(
          rest.cached
            ? `Cached Market Data — Report date ${rest.latest_report_date ?? 'N/A'}`
            : 'AGMARKNET Connected — Latest reports available'
        );
      }
      if (rest.refresh_in_progress && !bgFollowupRef.current) {
        bgFollowupRef.current = window.setTimeout(() => {
          bgFollowupRef.current = null;
          void load(false, 'live');
        }, 8000);
      }
      return;
    }

    if (outcome.reason === 'canceled') return;
    const errReason = outcome.reason;

    if (previous?.connection_status === 'historical' && previous.records.length > 0) {
      setStatus('historical');
      setStatusMessage(`Live feed unavailable — Historical Market Prices (Not Live) — Archive up to ${previous.latest_report_date ?? '2024-12-31'}`);
    } else {
      setStatus(errReason);
      setStatusMessage(outcome.message);
      setRecords([]);
      setMeta(null);
    }
  }, []);

  useEffect(() => {
    void load(false, 'live');
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load(false, 'live');
      }
    }, REFRESH_INTERVAL_MS);
    return () => {
      window.clearInterval(id);
      abortRef.current?.abort();
      if (bgFollowupRef.current !== null) {
        window.clearTimeout(bgFollowupRef.current);
        bgFollowupRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setLiveMarketStatusSnapshot({
      status,
      statusMessage,
      recordCount: records.length,
      latestReportDate: meta?.latest_report_date ?? null,
      fetchedAt: meta?.fetched_at ?? null,
    });
  }, [status, statusMessage, records.length, meta?.latest_report_date, meta?.fetched_at]);

  const refresh = useCallback(() => {
    void load(true, requestedModeRef.current);
  }, [load]);

  const loadHistoricalFallback = useCallback(() => {
    void load(false, 'historical');
  }, [load]);

  const tryLiveFeed = useCallback(() => {
    void load(true, 'live');
  }, [load]);

  return {
    records,
    meta,
    status,
    statusMessage,
    isRefreshing,
    refresh,
    loadHistoricalFallback,
    tryLiveFeed,
  };
}
