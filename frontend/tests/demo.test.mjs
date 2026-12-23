import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { createServer } from 'vite';

process.env.VITE_API_URL = 'http://backend.test';
const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
after(() => server.close());
const { deliverReport, demoSpot, EXAMPLE_PLACE, withSecondRider } = await server.ssrLoadModule('/src/lib/demoReports.ts');
const { sendFloodReport } = await server.ssrLoadModule('/src/services/apiClient.ts');
const { parseReportedStreets } = await server.ssrLoadModule('/src/lib/reportedStreets.ts');
const { createRouteService } = await server.ssrLoadModule('/src/lib/routeService.ts');

const at = [11.5814, 104.9034];
const water = { kind: 'water', depth: 'hub' };

/** Runs `work` and returns every address it called. */
async function calls(work) {
  const real = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url) => {
    seen.push(String(url));
    return new Response('{"stored_postgres":true}', { status: 200 });
  };
  try {
    await work();
  } finally {
    globalThis.fetch = real;
  }
  return seen;
}

test('in Demo mode a report sends nothing to the backend', async () => {
  let spot;
  const seen = await calls(async () => {
    for (const kind of ['blocked', 'receded', 'dry']) await deliverReport({ kind, depth: null }, at, true, sendFloodReport, () => {});
    assert.equal(await deliverReport(water, at, true, sendFloodReport, (next) => { spot = next; }), 'saved');
  });
  assert.deepEqual(seen, []);
  assert.deepEqual([spot.at, spot.riders, spot.depth, spot.example], [at, 1, 'hub', false]);
});

test('with Demo mode off the same report is sent, and nothing is simulated', async () => {
  const seen = await calls(() => deliverReport(water, at, false, sendFloodReport, () => assert.fail('simulated')));
  assert.deepEqual(seen, ['http://backend.test/events/track']);
});

test('without a place, Demo mode uses the example place', () => {
  const spot = demoSpot(water, null, 0);
  assert.deepEqual([spot.at, spot.example], [EXAMPLE_PLACE, true]);
});

test('a second rider makes 2 at the same spot; dry reports show no marker', () => {
  const spot = demoSpot(water, at, 0);
  const two = withSecondRider(spot, 4000);
  assert.deepEqual([two.riders, two.at, two.depth, two.lastReport], [2, at, 'hub', 4000]);
  assert.equal(spot.riders, 1);
  for (const kind of ['dry', 'receded']) assert.equal(demoSpot({ kind, depth: null }, at, 0), null);
});

test('a demo report on a route changes no route name, time or street count', async () => {
  const { streets } = parseReportedStreets(JSON.parse(readFileSync(new URL('../public/map-data/flooded-streets.geojson', import.meta.url), 'utf8')));
  const line = streets.find((s) => s.street === 'Street 528').parts[0];
  const away = line.map(([lat, lng]) => [lat + 0.003, lng]);
  const service = createRouteService({ home: line[0], resolve: () => ({ p: line.at(-1) }), getStreets: () => streets });
  const route = { fast: line, dry: away, alt: away, availableKinds: ['fast', 'dry'], fk: 0.5, dk: 0.6, ak: 0.6, etaF: 3, etaD: 4, etaMode: 0 };
  const all = () => JSON.stringify([
    service.bestKind(route, route.availableKinds),
    [...service.roles(route, route.availableKinds)],
    route.availableKinds.map((kind) => [service.eta(route, kind, 0), service.reportFor(route, kind)]),
    streets,
  ]);
  const before = all();
  assert.match(before, /Street 528/);
  await deliverReport({ kind: 'blocked', depth: null }, line[0], true, () => assert.fail('sent'), () => {});
  assert.equal(all(), before);
});
