// Checks where the passenger stops stand: `node --test tools/stops_test.mjs`.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { placeStops } from '../web/stops.js';

const map = JSON.parse(readFileSync(new URL('../web/map.json', import.meta.url))), stops = placeStops(map);

test('every landmark has a stop', () => assert.deepEqual(stops.map((s) => s.name), map.marks.map((m) => m.n)));
for (const [i, s] of stops.entries()) test(`${s.name}: beside the road, clear of walls, in reach of a waiting car`, () => {
  assert.ok(s.road > 1.6, `only ${s.road.toFixed(1)} m from a road`); assert.ok(s.wall > 1.8, `only ${s.wall.toFixed(1)} m from a wall`);
  // A car at the kerb in front of the shelter has to be inside the 9 m pick-up circle of main.blood.
  const car = [s.x + Math.sin(s.h) * 4.2, s.z + Math.cos(s.h) * 4.2]; assert.ok(Math.hypot(car[0] - map.marks[i].rx / 10, car[1] - map.marks[i].rz / 10) < 8);
});
