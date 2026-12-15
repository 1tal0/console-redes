import { useEffect, useState } from 'react';
import api from './api';
import { startPolling } from './polling';

export function mergeHistory(current, page) {
  if (!current || !page.history.length) return page;
  const last = page.history.at(-1).id;
  if (!current.history.some(row => row.id === last)) return page;
  const older = current.history.filter(row => row.id < last);
  return older.length ? { ...page, history: [...page.history, ...older], nextBefore: current.nextBefore } : page;
}

export function useServicePoll(path, refresh, describeError, history = false) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  useEffect(() => startPolling(
    async (signal, headers) => {
      const { data } = await api.get(path, { signal, headers, timeout: 4900 });
      if (data.available === false) throw new Error('Concessões indisponíveis no Kea.');
      return data;
    },
    result => {
      setData(previous => history ? mergeHistory(previous, result) : result);
      setError('');
      setLoading(false);
    },
    err => {
      setError(err.message === 'Concessões indisponíveis no Kea.' ? err.message : describeError(err));
      setLoading(false);
    }, setStale
  ), [path, refresh, describeError, history]);
  return { data, setData, loading, error, stale };
}
