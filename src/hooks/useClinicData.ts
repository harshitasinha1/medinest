import { useCallback, useEffect, useRef, useState } from 'react';
import { ENV } from '@/config/env';
import { subscribeDb } from '@/services/mock/store';

const dataListeners = new Set<() => void>();

/**
 * Call after any mutation so active views refetch fresh data from the active adapter
 * (MongoDB REST API when VITE_USE_MOCKS=false, or local mock store when true).
 */
export function notifyDataChanged(): void {
  dataListeners.forEach((fn) => fn());
}

export function useDataRefreshVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    dataListeners.add(bump);
    const unsubMock = ENV.useMocks ? subscribeDb(bump) : () => {};
    return () => {
      dataListeners.delete(bump);
      unsubMock();
    };
  }, []);
  return version;
}

export interface AsyncState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

export function useAsyncData<T>(
  fetcher: () => Promise<T>,
  deps: ReadonlyArray<unknown> = [],
  options?: { enabled?: boolean; pollIntervalMs?: number }
): AsyncState<T> {
  const enabled = options?.enabled ?? true;
  const pollIntervalMs = options?.pollIntervalMs ?? 0;
  const refreshVersion = useDataRefreshVersion();

  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<string | null>(null);
  const [manualTick, setManualTick] = useState(0);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const refetch = useCallback(() => {
    setManualTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading((prev) => (data === null ? true : prev));
    setError(null);

    fetcherRef
      .current()
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load data.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, refreshVersion, manualTick, ...deps]);

  useEffect(() => {
    if (!enabled || pollIntervalMs <= 0) return;
    const id = setInterval(() => {
      setManualTick((t) => t + 1);
    }, pollIntervalMs);
    return () => clearInterval(id);
  }, [enabled, pollIntervalMs]);

  return { data, loading, error, refetch };
}
