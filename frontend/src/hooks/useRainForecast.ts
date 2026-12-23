import { useEffect, useState } from 'react';
import { forecastAt, parseHourlyRain, type HourlyRain, type RainForecast } from '../lib/rainForecast';
import { startVisibilityPolling } from '../services/apiClient';

/* The middle of Phnom Penh: one forecast for the whole city. The rider's own position is never sent. */
const URL =
  'https://api.open-meteo.com/v1/forecast?latitude=11.5564&longitude=104.9282&hourly=precipitation&timezone=Asia%2FPhnom_Penh&forecast_days=2';
const REFRESH_MS = 10 * 60_000;
const RETRY_MS = 60_000;
const TIMEOUT_MS = 12_000;

/** The hourly rain forecast, straight from Open-Meteo. It moves with the clock every minute. */
export function useRainForecast(): RainForecast {
  const [forecast, setForecast] = useState<RainForecast>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    let busy = false;
    let hours: HourlyRain | null = null;
    let fetchedAt = 0;

    const show = () => active && setForecast(hours ? forecastAt(hours, fetchedAt, Date.now()) : { status: 'failed' });
    const load = async () => {
      if (busy) return;
      busy = true;
      try {
        const response = await fetch(URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        hours = parseHourlyRain(await response.json());
        fetchedAt = Date.now();
      } catch (error) {
        console.warn('[Chrok] rain forecast could not load:', error instanceof Error ? error.message : error);
      }
      busy = false;
      show();
    };
    const tick = () => {
      if (hours) show();
      if (Date.now() - fetchedAt >= REFRESH_MS) void load();
    };
    const stop = startVisibilityPolling(tick, RETRY_MS);
    window.addEventListener('online', tick);
    return () => {
      active = false;
      stop();
      window.removeEventListener('online', tick);
    };
  }, []);

  return forecast;
}
