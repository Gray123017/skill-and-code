// Checks directions and the key guide with no page: `node --test tools/route_test.mjs`.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Route } from '../web/route.js';
import { GUIDE } from '../web/guide.js';
import { Passenger } from '../web/passenger.js';
import { map as city } from './city.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');


// Units in map.json are tenths of a metre. Facing south (+z), east (+x) is on the left.
// A cross: 0 north, 1 centre, 2 south, 3 east, 4 west, 5 further east.
const cross = (oneway = 0) => ({
  roads: [{ n: 'Main Street', c: 1 }, { n: 'Side Road', c: 2 }],
  nodes: [0, -2000, 0, 0, 0, 2000, 2000, 0, -2000, 0, 4000, 0],
  links: [[0, 1, 40, 0, 0], [1, 2, 40, 0, 0], [1, 3, 30, oneway, 1], [1, 4, 30, 0, 1], [3, 5, 30, 0, 1]],
});
const go = (map, x, z, h, gx, gz) => { const r = new Route(map); r.update(x, z, h, { x: gx, z: gz }); return r; };

test('says left and right from the driver\'s seat', () => {
  const left = go(cross(), 0, -100, 0, 150, 0).next(), right = go(cross(), 0, -100, 0, -150, 0).next();
  assert.equal(left.kind, 'left'); assert.equal(left.street, 'Side Road'); assert.ok(Math.abs(left.distance - 100) < 1);
  assert.equal(right.kind, 'right');
  assert.equal(go(cross(), 0, 100, Math.PI, 150, 0).next().kind, 'right', 'coming the other way, the same street is on the right');
});

test('going straight on needs no turn', () => {
  const n = go(cross(), 0, -100, 0, 0, 150).next();
  assert.equal(n.kind, 'arrive'); assert.ok(Math.abs(n.distance - 250) < 1);
});

test('tells a driver who faces the wrong way to turn round', () => {
  assert.equal(go(cross(), 0, -100, Math.PI, 0, 150).next().kind, 'uturn');
});

test('follows the driver, and finds a new way when they leave it', () => {
  const r = go(cross(), 0, -100, 0, 150, 0);
  r.update(0, -40, 0, { x: 150, z: 0 }); assert.ok(Math.abs(r.next().distance - 40) < 1);
  r.update(0, 80, 0, { x: 150, z: 0 }, 5); assert.equal(r.next().kind, 'uturn', 'the turn was missed');
  r.update(-60, 0, Math.PI / 2, { x: 150, z: 0 }, 5); assert.equal(r.next().kind, 'arrive');
});

test('never sends a car the wrong way down a one-way street when there is another way', () => {
  const map = cross(); map.links[2] = [3, 1, 30, 1, 1]; map.nodes.push(2000, 2000); map.links.push([2, 6, 30, 0, 1], [6, 3, 30, 0, 1]);
  const r = go(map, 0, -100, 0, 300, 0);
  assert.ok(r.length > 600, 'it has to go round'); assert.equal(r.next().kind, 'left'); assert.ok(r.next().distance > 250);
});

test('every landmark in Ndola can be reached from every other', () => {
  const r = new Route(city); const times = []; let runs = 0;
  for (const a of city.marks) for (const b of city.marks) {
    if (a === b) continue; r.clear(); r.searches = 0; const goal = { x: b.rx / 10, z: b.rz / 10 }, t = performance.now(); r.update(a.rx / 10, a.rz / 10, 0, goal); const took = performance.now() - t; times.push(took); runs++;
    const end = r.points.at(-1); assert.ok(Math.hypot(end.x - goal.x, end.z - goal.z) < 15, `${a.n} to ${b.n} ends ${Math.hypot(end.x - goal.x, end.z - goal.z).toFixed(0)} m away`);
    for (let i = 1; i < r.points.length; i++) assert.ok(!r.points[i].wrong, `${a.n} to ${b.n} drives against a one-way street`);
    // Drive it: each instruction must come closer and the last one is the arrival.
    let kinds = 0, last = null; for (const s of r.walk(5)) { r.update(s.x, s.z, s.h, goal, 0.4); const n = r.next(); assert.ok(Number.isFinite(n.distance) && n.distance >= 0); if (n.at !== last) { last = n.at; kinds++; } }
    assert.equal(r.next().kind, 'arrive', `${a.n} to ${b.n}`); assert.ok(kinds < 25, `${a.n} to ${b.n} gives ${kinds} instructions`); assert.equal(r.searches, 1, `${a.n} to ${b.n}: a driver on the route was sent a new way`);
  }
  // Not the very worst: one pause for garbage says nothing about the search.
  times.sort((a, b) => a - b); const most = times[Math.floor(runs * 0.99)]; console.log(`${runs} routes, 99 of 100 within ${most.toFixed(1)} ms`); assert.ok(most < 30);
});

test('the key guide lists every key the game listens to', () => {
  const listed = new Set(GUIDE.flatMap((s) => s.keys.flatMap((k) => k.codes ?? [])));
  for (const code of new Set(read('../web/game.js').match(/\b(Key[A-Z]|Digit\d|Space|Shift(?:Left|Right)|Arrow(?:Up|Down|Left|Right)|Escape|Enter|F1)\b(?=['":,)]|: )/g))) assert.ok(listed.has(code), `${code} is not in the guide`);
});

test('a place picked beside the road becomes a place on it', () => {
  const p = new Route(cross()).snap(60, 90); assert.ok(Math.abs(p.x) < 0.01 && Math.abs(p.z - 90) < 0.01); assert.equal(p.street, 'Main Street');
});

test('a passenger talks, takes answers, asks for a song and tips for a good ride', () => {
  const ride = { kmh: 40, crash: 0, station: 0, left: 90 }, p = new Passenger(['A', 'B', 'C'], () => 0.4); p.board('Civic Centre', 0); assert.ok(p.line.text);
  let asked = 0, sang = false; for (let i = 0; i < 60 * 70; i++) { p.update(1 / 60, ride); if (p.line?.answers) { asked++; assert.ok(p.answer(i % 2)); } if (p.wish >= 0) { sang = true; ride.station = p.wish; } }
  assert.ok(asked >= 2); assert.ok(sang); assert.ok(p.mood > 0.7); assert.ok(p.arrive(100) > 10); assert.equal(p.answer(0), false);
});

test('a rough ride earns no extra tip', () => {
  const p = new Passenger(['A', 'B', 'C'], () => 0.1); p.board('Civic Centre', 0);
  for (let i = 0; i < 60 * 40; i++) p.update(1 / 60, { kmh: 50, crash: i % 600 === 0 ? 9 : 0, station: 0, left: 90 });
  assert.ok(p.mood < 0.5); assert.equal(p.arrive(100), 0);
});

test('each thing a passenger says has its own number, even after a silence', () => {
  const p = new Passenger(['A', 'B', 'C'], () => 0.4), ids = new Set(); let lines = 0, last = null; p.board('Civic Centre', 0);
  for (let i = 0; i < 60 * 60; i++) { if (p.line && p.line !== last) { last = p.line; lines++; ids.add(p.line.id); } p.update(1 / 60, { kmh: 40, crash: 0, station: 0, left: 90 }); }
  assert.ok(lines > 2); assert.equal(ids.size, lines);
});
