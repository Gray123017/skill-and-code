// Checks the rules of the road that are worked out from the map: `node --test tools/junctions_test.mjs`.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { planRoads, humpHeight, RULE } from '../web/junctions.js';
import { placeStops } from '../web/stops.js';

const map = JSON.parse(readFileSync(new URL('../web/map.json', import.meta.url))), plan = planRoads(map, placeStops(map));
const into = (node) => plan.ways.flat().filter((w) => w.to === node && w.oneway !== 2);

test('the real roundabouts are found, and everyone who enters gives way', () => {
  assert.ok(plan.rings.length >= 3, `${plan.rings.length} roundabouts`);
  let entries = 0;
  for (const w of plan.ways.flat()) {
    if (w.rules & RULE.RING || w.oneway === 2 || !plan.ways[w.to].some((q) => q.rules & RULE.RING && q.oneway === 1)) continue;
    assert.ok(w.rules & RULE.YIELD, 'a road enters a roundabout without giving way'); entries++;
  }
  assert.ok(entries >= plan.rings.length * 2);
  for (const w of plan.ways.flat()) if (w.rules & RULE.RING) assert.ok(!(w.rules & RULE.YIELD), 'traffic on a roundabout gives way');
});

test('at every junction somebody has priority and somebody waits', () => {
  const sides = new Map();
  for (const w of plan.ways.flat()) { const j = plan.group[w.to]; if (!j || j === plan.group[w.from] || w.oneway === 2) continue; if (!sides.has(j)) sides.set(j, []); sides.get(j).push(w); }
  let open = 0; for (const list of sides.values()) { if (list.length < 3) continue; const waits = list.filter((w) => w.rules & (RULE.YIELD | RULE.LIGHT_A | RULE.LIGHT_B)).length; if (!waits || waits === list.length && !(list[0].rules & (RULE.LIGHT_A | RULE.LIGHT_B))) open++; }
  assert.ok(open <= sides.size * 0.04, `${open} of ${sides.size} junctions have no clear rule`);
});

test('robots never show both sides of a junction the same way', () => {
  assert.ok(plan.lights.length >= 12, `${plan.lights.length} robots`);
  const by = Map.groupBy(plan.lights, (l) => l.junction);
  for (const list of by.values()) { assert.equal(new Set(list.map((l) => l.side)).size, 2); assert.equal(new Set(list.map((l) => l.phase)).size, 1); }
});

test('humps lie on quiet roads, away from junctions', () => {
  assert.ok(plan.humps.length > 25, `${plan.humps.length} humps`);
  for (const q of plan.humps) { assert.ok(plan.junctions.every((j) => Math.hypot(j.x - q.x, j.z - q.z) >= 20)); assert.ok(humpHeight(plan.humps, q.x, q.z) > 0.1); assert.equal(humpHeight(plan.humps, q.x + Math.sin(q.h) * 4, q.z + Math.cos(q.h) * 4), 0); }
});

test('people can walk beside most roads, main roads included, but not on roundabouts', () => {
  const real = plan.ways.flat().filter((w) => w.len > 20), free = (w) => w.rules & (RULE.WALK_LEFT | RULE.WALK_RIGHT);
  assert.ok(real.filter(free).length / real.length > 0.9); const main = real.filter((w) => w.cls < 2); assert.ok(main.filter(free).length / main.length > 0.6, 'nobody can walk along the main roads');
  for (const w of plan.ways.flat()) if (w.rules & RULE.RING) assert.ok(!free(w));
});

test('a stop line lies before the road it protects', () => {
  for (let i = 0; i < plan.ways.length; i++) if (plan.group[i]) for (const w of into(i)) if (plan.group[w.from] !== plan.group[i]) assert.ok(w.stop > 3 && w.stop <= 11, `stop ${w.stop}`);
});
