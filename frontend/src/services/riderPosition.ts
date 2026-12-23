import type { LatLng } from '../types';

export interface RiderFix {
  at: LatLng;
  accuracyM: number;
}

/** A report needs a place this exact. If not, the rider moves a pin. */
export const GOOD_FIX_M = 50;
const WAIT_MS = 10_000;
/** A phone that stands still may send no new point, so after this wait its latest one is good too. */
const FRESH_WAIT_MS = 3_000;
const LATEST_AGE_MS = 60_000;

/** The rider's own GPS point: the first exact one, or the best one after 10 seconds. Null when GPS is off. */
export function currentFix(): Promise<RiderFix | null> {
  if (!('geolocation' in navigator)) return Promise.resolve(null);
  return new Promise((resolve) => {
    let best: RiderFix | null = null;
    let watch: number | undefined;
    const finish = () => {
      clearTimeout(end);
      clearTimeout(latest);
      if (watch !== undefined) navigator.geolocation.clearWatch(watch);
      resolve(best);
    };
    const onFix = ({ coords }: GeolocationPosition) => {
      if (!best || coords.accuracy < best.accuracyM) best = { at: [coords.latitude, coords.longitude], accuracyM: coords.accuracy };
      if (best.accuracyM <= GOOD_FIX_M) finish();
    };
    const onError = (error: GeolocationPositionError) => {
      if (error.code === error.PERMISSION_DENIED) finish();
    };
    const end = setTimeout(finish, WAIT_MS);
    const latest = setTimeout(
      () => navigator.geolocation.getCurrentPosition(onFix, onError, { enableHighAccuracy: true, maximumAge: LATEST_AGE_MS, timeout: WAIT_MS }),
      FRESH_WAIT_MS,
    );
    watch = navigator.geolocation.watchPosition(onFix, onError, { enableHighAccuracy: true, maximumAge: 0, timeout: WAIT_MS });
  });
}
