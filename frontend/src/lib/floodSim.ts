/** The flood simulation made by `backend/pipeline/simulate_flood.py`. It is not a live or a forecast flood map. */
export const SIM_STORMS_MM = [30, 60, 105] as const;
export const SIM_MINUTES = [60, 90, 120, 150, 180, 210, 240] as const;
/** [west, south, east, north] */
export const SIM_BOUNDS = [104.78, 11.45, 104.97, 11.65] as const;

export interface SimPick {
  /** Index in SIM_STORMS_MM. */
  storm: number;
  /** Index in SIM_MINUTES. */
  step: number;
}

export type SimStatus = 'loading' | 'ok' | 'failed';

export interface FloodSim {
  status: SimStatus;
  pick: SimPick;
  /** The picture to draw, or null while there is none for this pick. An old picture never stays under a new time. */
  url: string | null;
}

export const simUrl = ({ storm, step }: SimPick): string => `/map-data/flood-sim/${SIM_STORMS_MM[storm]}-${SIM_MINUTES[step]}.png`;
