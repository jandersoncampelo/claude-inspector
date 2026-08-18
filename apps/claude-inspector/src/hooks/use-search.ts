import { useState, useEffect } from 'react';
import type { SearchResult } from '../types/ipc';

export function useSearch(query: string, debounceMs = 300) {
  const [debounced, setDebounced] = useState(query);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), debounceMs);
    return () => clearTimeout(t);
  }, [query, debounceMs]);

  useEffect(() => {
    const q = debounced.trim();
    if (q.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    window.api
      .invoke('search', { query: q, limit: 50 })
      .then((r) => { if (!cancelled) setResults(r as SearchResult[]); })
      .catch(() => { if (!cancelled) setResults([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [debounced]);

  return { results, loading };
}
