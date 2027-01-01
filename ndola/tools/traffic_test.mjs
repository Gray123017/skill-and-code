// Traffic that behaves, at a few busy places: `node --test tools/traffic_test.mjs`. Needs web/sim.wasm.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { probe } from './traffic_probe.mjs';

const { marks } = JSON.parse(readFileSync(new URL('../web/map.json', import.meta.url)));

for (const place of ['Civic Centre', 'Fire Station', 'Kansenshi Secondary School', 'Cathedral']) test(`traffic at the ${place}`, async () => {
  const r = await probe(150, marks.filter((m) => m.n === place));
  assert.ok(r.carSeconds > 2000, 'there is traffic');
  assert.ok(r.moving / r.carSeconds > 0.7, `${(r.moving / r.carSeconds * 100).toFixed(0)}% of the cars move`);
  assert.equal(r.deep, 0, 'no car stands inside another');
  assert.ok(r.pairSeconds / r.carSeconds < 0.005, 'cars do not touch');
  assert.ok(r.pedsOnRoad / r.pedSeconds < 0.02, 'people keep to the footpath');
  assert.ok(r.knocked < 8, 'nobody is run over');
});
