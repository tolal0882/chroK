import type { FloodSpot, RainCell } from '../types';

/**
 * 5-step flood depth progression (cm) for Now, +15m, +30m, +45m, +60m:
 * - Now:  0 cm (dry, green)
 * - +15m: 5–9 cm (expanding, still green)
 * - +30m: 15–22 cm (larger, yellow/watch)
 * - +45m: 26–33 cm (larger, red/avoid)
 * - +60m: 36–46 cm (largest & red, reaching motorbike exhaust height 35+ cm)
 */
/* Two hotspots in each of Steung Meanchey, Chaktomuk and Sen Sok, at the places as mapped in OpenStreetMap.
   Names and order must match prototypes/lowground-fill/fill_all.py, which draws their flood images. */
export const spots: FloodSpot[] = [
  { n: 'Phsar Steung Meanchey', k: 'ផ្សារស្ទឹងមានជ័យ', p: [11.54453, 104.89437], d: [0, 9, 22, 33, 46] },
  { n: 'Steung Meanchey Sky Bridge', k: 'ស្ពានអាកាសស្ទឹងមានជ័យ', p: [11.54917, 104.89929], d: [0, 8, 19, 30, 41] },
  { n: 'Chaktomuk Hall', k: 'សាលសន្និសីទចតុមុខ', p: [11.56268, 104.93489], d: [0, 6, 15, 26, 36] },
  { n: 'Sisowath Quay, Chaktomuk', k: 'តីរវិថីព្រះស៊ីសុវត្ថិ ចតុមុខ', p: [11.55834, 104.93421], d: [0, 7, 17, 27, 37] },
  { n: 'AEON Mall Sen Sok', k: 'អ៊ីអន ម៉ល សែនសុខ', p: [11.60022, 104.88537], d: [0, 8, 20, 31, 43] },
  { n: 'Borey Piphup Thmey', k: 'បុរីពិភពថ្មី', p: [11.59723, 104.88881], d: [0, 9, 21, 32, 42] },
];

export const RAIN_CELLS: RainCell[] = [
  { lat: 11.588, lon: 104.898, r: 1.7, ph: 0.0 },
  { lat: 11.568, lon: 104.912, r: 1.1, ph: 1.7 },
  { lat: 11.548, lon: 104.939, r: 1.5, ph: 3.1 },
  { lat: 11.532, lon: 104.959, r: 1.3, ph: 4.6 },
  { lat: 11.576, lon: 104.932, r: 0.9, ph: 5.4 },
];
