import { useEffect, useState } from 'react';
import { KEEP_MS, type LiveReports } from '../lib/liveReports';
import { fetchLiveReports, startVisibilityPolling } from '../services/apiClient';

const REFRESH_MS = 30_000;

/** Rider reports from the last 3 hours, read again every 30 seconds. */
export function useLiveReports(): LiveReports {
  const [live, setLive] = useState<LiveReports>({ status: 'loading', spots: [] });
  useEffect(() => {
    let active = true;
    let latest = 0;
    const load = () => {
      const request = ++latest;
      const show = (next: (prev: LiveReports) => LiveReports) => active && request === latest && setLive(next);
      fetchLiveReports().then(
        (spots) => show(() => ({ status: 'ok', spots })),
        () => show((prev) => ({ status: 'failed', spots: prev.spots.filter((spot) => Date.now() - spot.lastReport < KEEP_MS) })),
      );
    };
    const stop = startVisibilityPolling(load, REFRESH_MS);
    window.addEventListener('online', load);
    return () => {
      active = false;
      stop();
      window.removeEventListener('online', load);
    };
  }, []);
  return live;
}
