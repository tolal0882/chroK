import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { SIM_BOUNDS, SIM_MINUTES, SIM_STORMS_MM, simUrl } from '../src/lib/floodSim.ts';

const file = (path) => new URL(`../public${path}`, import.meta.url);

test('the app and the simulation files agree', () => {
  const index = JSON.parse(readFileSync(file('/map-data/flood-sim/index.json'), 'utf8'));
  assert.deepEqual(index.bounds, [...SIM_BOUNDS]);
  assert.deepEqual(index.storms_mm, [...SIM_STORMS_MM]);
  assert.deepEqual(index.minutes, [...SIM_MINUTES]);
  SIM_STORMS_MM.forEach((_, storm) => SIM_MINUTES.forEach((_m, step) => {
    assert.ok(existsSync(file(simUrl({ storm, step }))), simUrl({ storm, step }));
  }));
});
