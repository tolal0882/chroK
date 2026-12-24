import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { createServer } from 'vite';

/* Vite reads the TypeScript, so the tests need no other package. */
const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
after(() => server.close());
const { compareRoutes, streetsOnRoute } = await server.ssrLoadModule('/src/lib/routeReports.ts');
const { metersToStreet, parseReportedStreets } = await server.ssrLoadModule('/src/lib/reportedStreets.ts');
const { forecastAt, parseHourlyRain } = await server.ssrLoadModule('/src/lib/rainForecast.ts');
const { liveTitle, nearestSpot, parseLiveReports } = await server.ssrLoadModule('/src/lib/liveReports.ts');
const { copyFor } = await server.ssrLoadModule('/src/i18n/index.ts');
const { rainNowFrom } = await server.ssrLoadModule('/src/lib/rain.ts');

/** A point so many metres east and north of a corner in Phnom Penh. */
const at = (east, north) => [11.55 + north / 110600, 104.9 + east / 109080];
const street = (name, ...parts) => ({ street: name, area: 'x', when: 'x', depth: 'hub', verified: false, source: 'x', parts });
const main = street('Main', [at(0, 0), at(500, 0)]);
const meters = (path, streets = [main]) => streetsOnRoute(path, streets).map((use) => use.meters);
const near = (value, want) => assert.ok(Math.abs(value - want) <= 6, `${value} is not about ${want}`);

test('a route along the street counts its metres, in both directions', () => {
  near(meters([at(100, 0), at(400, 0)])[0], 300);
  near(meters([at(400, 0), at(100, 0)])[0], 300);
});

test('a route that crosses at a junction does not count', () => {
  assert.deepEqual(meters([at(250, -300), at(250, 300)]), []);
});

test('20 m away counts, more does not', () => {
  near(meters([at(100, 19), at(400, 19)])[0], 300);
  assert.deepEqual(meters([at(100, 21), at(400, 21)]), []);
});

test('30 degrees or less counts, more does not', () => {
  const slanted = (degrees) => {
    const [dx, dy] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
    return [at(250 - 200 * dx, -200 * dy), at(250 + 200 * dx, 200 * dy)];
  };
  assert.equal(meters(slanted(28)).length, 1);
  assert.deepEqual(meters(slanted(32)), []);
});

test('under 40 m does not count, and short touches do not add up', () => {
  assert.deepEqual(meters([at(485, 0), at(600, 0)]), []); // 15 m on it, and 20 m past its end is still "near"
  assert.equal(meters([at(450, 0), at(600, 0)]).length, 1);
  assert.deepEqual(meters([at(0, 0), at(30, 0), at(30, 60), at(200, 60), at(200, 0), at(230, 0), at(230, 60)]), []);
});

test('a street with more than one part is one street', () => {
  const split = street('Split', [at(0, 0), at(200, 0)], [at(300, 0), at(500, 0)]);
  const uses = streetsOnRoute([at(0, 0), at(500, 0)], [split]);
  assert.equal(uses.length, 1);
  near(uses[0].meters, 440); // 20 m past each inner end is still "near"
});

const direct = { kind: 'fast', path: [at(0, 0), at(500, 0)], km: 0.5 };
const around = { kind: 'dry', path: [at(0, 0), at(0, 200), at(500, 200), at(500, 0)], km: 0.9 };

test('Plov Chrok avoids the reported street of the shortest route, by name', () => {
  const { plovChrok, reports } = compareRoutes([direct, around], [main]);
  assert.equal(plovChrok, 'dry');
  assert.deepEqual(reports.get('dry').avoids, ['Main']);
  assert.equal(reports.get('dry').meters, 0);
  assert.equal(reports.get('fast').uses[0].street.street, 'Main');
});

test('a street with two reports is not "avoided" while the route still uses one of them', () => {
  const again = street('Main', [at(0, 200), at(100, 200)]);
  const { plovChrok, reports } = compareRoutes([direct, around], [main, again]);
  assert.equal(plovChrok, 'dry');
  assert.deepEqual(reports.get('dry').avoids, []);
});

test('no Plov Chrok when the routes are about the same, or nothing is reported', () => {
  assert.equal(compareRoutes([direct, around], []).plovChrok, null);
  const short = street('Short', [at(0, 0), at(70, 0)]); // about 90 m, under the 100 m difference
  assert.equal(compareRoutes([direct, around], [short]).plovChrok, null);
});

test('no Plov Chrok when the shortest route already has the fewest reported metres', () => {
  const north = street('North', [at(0, 200), at(500, 200)]);
  assert.equal(compareRoutes([direct, around], [north]).plovChrok, null);
});

const file = () => JSON.parse(readFileSync(new URL('../public/map-data/flooded-streets.geojson', import.meta.url), 'utf8'));

test('the real file reads in full, and distance to a street works', () => {
  const json = file();
  const { streets } = parseReportedStreets(json);
  assert.equal(streets.length, json.features.length);
  for (const one of streets) assert.ok(metersToStreet(one.parts[0][0], one) < 1);
});

test('a broken file fails, it is never an empty list', () => {
  for (const bad of [null, {}, [], { type: 'FeatureCollection', features: [] }]) assert.throws(() => parseReportedStreets(bad));
  const oneBad = file();
  oneBad.features[0].geometry.coordinates = [];
  assert.throws(() => parseReportedStreets(oneBad));
});

test('an unknown depth word becomes "not known", never a guess', () => {
  const json = file();
  json.features[0].properties.depth = 'waist';
  assert.equal(parseReportedStreets(json).streets[0].depth, 'unknown');
});

test('rain counts only when it is live and fresh', () => {
  const now = Date.parse('2026-12-22T17:50:00+07:00');
  const live = { mm_per_hr: 1.2, source: 'open-meteo-live-15m+rainfall-mlp-15s', observed_at: '2026-12-22T17:45' };
  assert.deepEqual(rainNowFrom(live, now), { status: 'ok', mmPerHour: 1.2 });
  assert.equal(rainNowFrom({ ...live, source: 'climatology-2015-2026-fallback' }, now).status, 'none');
  assert.equal(rainNowFrom({ ...live, observed_at: '2026-12-22T15:00' }, now).status, 'none');
  assert.equal(rainNowFrom(null, now).status, 'none');
});

const time = (text) => Date.parse(`${text}:00+07:00`);
const reply = (precipitation, more = {}) => ({
  utc_offset_seconds: 25200,
  hourly_units: { precipitation: 'mm' },
  hourly: { time: ['2026-12-22T22:00', '2026-12-22T23:00', '2026-12-23T00:00', '2026-12-23T01:00', '2026-12-23T02:00'], precipitation },
  ...more,
});

test('the rain slider reads the hour each step falls in, over midnight', () => {
  const now = time('2026-12-22T21:35');
  const { steps } = forecastAt(parseHourlyRain(reply([0.4, 1.5, 0, 7, 9])), now, now);
  assert.deepEqual(steps.map((step) => step.mm), [0.4, 1.5, 0, 7]); // 22:00 holds the rain from 21:00 to 22:00
  assert.equal(steps[3].at, time('2026-12-23T00:35'));
  assert.equal(steps[0].from, time('2026-12-22T21:00'));
});

test('missing or old rain is "failed", never 0 mm', () => {
  const now = time('2026-12-22T21:35');
  assert.equal(forecastAt(parseHourlyRain(reply([0.4, null, 0, 7, 9])), now, now).status, 'failed');
  assert.equal(forecastAt(parseHourlyRain(reply([0, 0, 0, 0, 0])), now, now + 2 * 3_600_000).status, 'failed');
  assert.equal(forecastAt(new Map(), now, now).status, 'failed');
  for (const bad of [null, {}, reply([1]), reply([0, 0, 0, 0, 0], { utc_offset_seconds: 0 })]) assert.throws(() => parseHourlyRain(bad));
});

const spot = (more) => ({ lat: 11.56, lng: 104.88, level: 'one', riders: 1, mixed: false, blocked: false, depth: 'hub', last_report: '2026-12-22T12:00:00+00:00', ...more });

test('a live marker says who reported what, and when', () => {
  const now = Date.parse('2026-12-22T12:05:30Z');
  const says = (more) => liveTitle(copyFor('en'), parseLiveReports({ spots: [spot(more)] })[0], now);
  assert.equal(says({}), '1 rider reported water, 5 min ago');
  assert.equal(says({ riders: 3 }), '3 riders reported water, 5 min ago');
  assert.equal(says({ blocked: true, depth: null }), '1 rider reported a blocked road, 5 min ago');
  assert.equal(says({ blocked: true, riders: 2 }), '2 riders reported water or a blocked road, 5 min ago');
});

test('every depth a rider can pick is read back, in the same words', () => {
  for (const depth of ['ankle', 'hub', 'exhaust', 'knee']) {
    assert.equal(parseLiveReports({ spots: [spot({ depth })] })[0].depth, depth);
    for (const lang of ['en', 'km']) assert.equal(copyFor(lang).repDepths[depth], copyFor(lang).depthWord[depth]);
  }
});

test('a broken live answer fails, and is never read as "no reports"', () => {
  assert.deepEqual(parseLiveReports({ spots: [] }), []);
  for (const bad of [null, {}, [], { spots: [null] }, { spots: [spot({ lat: 'x' })] }, { spots: [spot({ last_report: '' })] }]) assert.throws(() => parseLiveReports(bad));
});

test('the nearest live spot is found only within its distance', () => {
  const spots = parseLiveReports({ spots: [spot({ lat: 11.561 }), spot({ lat: 11.5605 })] });
  assert.equal(nearestSpot(spots, [11.56, 104.88], 500), spots[1]);
  assert.equal(nearestSpot(spots, [11.58, 104.88], 500), undefined);
});

test('fresh corroborated blockages inform the suggested route without treating stale or mixed reports as a closure', () => {
  const now = Date.parse('2026-12-25T10:00:00Z');
  const routes = [
    { kind: 'dry', path: [at(0, 0), at(400, 0)], km: 0.4 },
    { kind: 'fast', path: [at(0, 60), at(600, 60)], km: 0.6 },
  ];
  const blocked = { at: at(234, 0), lastReport: now - 60_000, riders: 2, blocked: true, mixed: false, depth: null };
  const first = compareRoutes(routes, [], [blocked], now);
  assert.equal(first.plovChrok, 'fast');
  assert.deepEqual(first.reports.get('dry').nearbyLive, [blocked]);
  assert.equal(first.reports.get('fast').nearbyLive.length, 0);
  for (const spot of [{ ...blocked, mixed: true }, { ...blocked, riders: 1 }, { ...blocked, lastReport: now - 10_800_000 }]) {
    assert.equal(compareRoutes(routes, [], [spot], now).plovChrok, null);
  }
});
