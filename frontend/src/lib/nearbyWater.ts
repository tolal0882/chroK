import type { FloodSpot, LatLng } from '../types';
import { distanceMeters } from './geometry';

/** How close a flood place must be before a card says there is water "near" somewhere. */
export const NEAR_WATER_M = 500;

/** The closest flood place within NEAR_WATER_M, or null when none is really near. */
export function nearbySpot(point: LatLng, spots: FloodSpot[]): FloodSpot | null {
  let best: FloodSpot | null = null;
  let bestDistance = NEAR_WATER_M;
  spots.forEach((spot) => {
    const distance = distanceMeters(spot.p, point);
    if (distance <= bestDistance) {
      bestDistance = distance;
      best = spot;
    }
  });
  return best;
}
