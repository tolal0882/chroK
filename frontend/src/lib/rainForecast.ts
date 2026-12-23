const HOUR_MS = 3_600_000;

/** The slider: now, and 1, 2 and 3 hours from now. */
const STEPS = 4;

/** An older forecast is not shown. */
const MAX_AGE_MS = HOUR_MS;

export interface RainStep {
  /** The clock time of the step. */
  at: number;
  /** The clock hour the rain falls in. */
  from: number;
  to: number;
  mm: number;
}

export type RainForecast = { status: 'loading' } | { status: 'failed' } | { status: 'ok'; steps: RainStep[] };

/** Rain in mm by the end of its hour. Open-Meteo's number at 18:00 is the rain from 17:00 to 18:00. */
export type HourlyRain = Map<number, number>;

/** Reads an Open-Meteo reply in Phnom Penh time, or throws. Hours without a number are left out, never 0. */
export function parseHourlyRain(json: unknown): HourlyRain {
  const reply = json as { utc_offset_seconds?: unknown; hourly_units?: { precipitation?: unknown }; hourly?: { time?: unknown; precipitation?: unknown } } | null;
  const time = reply?.hourly?.time;
  const rain = reply?.hourly?.precipitation;
  if (!Array.isArray(time) || !Array.isArray(rain) || time.length !== rain.length) throw new Error('no hourly rain');
  if (reply?.utc_offset_seconds !== 7 * 3600 || reply.hourly_units?.precipitation !== 'mm') throw new Error('wrong time zone or unit');
  const hours: HourlyRain = new Map();
  time.forEach((text, i) => {
    const end = Date.parse(`${text}:00+07:00`);
    const mm: unknown = rain[i];
    if (Number.isFinite(end) && typeof mm === 'number' && Number.isFinite(mm) && mm >= 0) hours.set(end, mm);
  });
  return hours;
}

/** The four steps, or "failed" when one of them has no number or the forecast is old. */
export function forecastAt(hours: HourlyRain, fetchedAt: number, now: number): RainForecast {
  if (now - fetchedAt > MAX_AGE_MS) return { status: 'failed' };
  const steps: RainStep[] = [];
  for (let step = 0; step < STEPS; step += 1) {
    const at = now + step * HOUR_MS;
    const from = Math.floor(at / HOUR_MS) * HOUR_MS;
    const mm = hours.get(from + HOUR_MS);
    if (mm === undefined) return { status: 'failed' };
    steps.push({ at, from, to: from + HOUR_MS, mm });
  }
  return { status: 'ok', steps };
}
