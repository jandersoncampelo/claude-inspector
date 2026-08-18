import { useState, useEffect } from 'react';
import type { IpcChannelMap } from '../types/ipc';

export function useIpc<K extends keyof IpcChannelMap>(
  channel: K,
  args?: unknown,
  options?: { skip?: boolean }
) {
  const [data, setData] = useState<IpcChannelMap[K] | null>(null);
  const [loading, setLoading] = useState(!options?.skip);
  const [error, setError] = useState<string | null>(null);

  const fetch = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await window.api.invoke(channel, args);
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (options?.skip) return;
    fetch();
  }, [channel, JSON.stringify(args), options?.skip]);

  return { data, loading, error, refetch: fetch };
}
