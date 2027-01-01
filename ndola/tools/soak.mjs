// Runs the built simulation on the real map with no page: `node tools/soak.mjs`.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { Sim, CAR, PED, MODE, N_CARS, N_PEDS, EV } from '../web/sim.js';

const map = JSON.parse(readFileSync(new URL('../web/map.json', import.meta.url)));
const sim = await Sim.load(map, readFileSync(new URL('../web/sim.wasm', import.meta.url))), g = sim.game;
const count = (n, of, mode) => { let c = 0; for (let i = 0; i < n; i++) c += of(i) === mode; return c; };
const finite = () => { for (let i = 0; i < N_CARS; i++) assert(Number.isFinite(sim.car(i, CAR.x)) && Number.isFinite(sim.car(i, CAR.h))); assert(Number.isFinite(g.x) && Number.isFinite(g.z)); };
const place = (m) => { const s = sim.stops[map.marks.indexOf(m)]; g.x = s.x; g.z = s.z; };

// Every landmark has living streets, with traffic that keeps moving.
let ms = 0, steps = 0, moving = 0, traffic = 0;
for (const m of map.marks) {
  Object.assign(g, { hp: 100, seed: 99 + steps, time: 0, wanted: 0, job: 0, in_car: 0, state: 0 }); place(m);
  for (let i = 0; i < N_CARS; i++) sim.setCar(i, { mode: MODE.OFF });
  const t = performance.now(); for (let i = 0; i < 1800; i++) { sim.step(0, 0, 0); g.hp = 100; } ms += performance.now() - t; steps += 1800; finite();
  const cars = count(N_CARS, (i) => sim.car(i, CAR.mode), MODE.TRAFFIC), peds = N_PEDS - count(N_PEDS, (i) => sim.ped(i, PED.mode), 0); let go = 0;
  for (let i = 0; i < N_CARS; i++) if (sim.car(i, CAR.mode) === MODE.TRAFFIC && sim.car(i, CAR.speed) > 1) go++;
  moving += go; traffic += cars; console.log(`${m.n.padEnd(28)} ${String(cars).padStart(2)} cars, ${String(go).padStart(2)} moving, ${peds} people`);
  assert(peds > 25, `${m.n}: too few people`); assert(cars > 8, `${m.n}: too few cars`);
}
console.log(`one step takes ${(ms / steps).toFixed(3)} ms; ${Math.round(moving / traffic * 100)}% of traffic is moving`);
assert(moving / traffic > 0.55, 'traffic is jammed');

// Drive a whole job by following the road graph, the way a player would.
const nodes = map.nodes.length / 2, X = (i) => map.nodes[i * 2] / 10, Z = (i) => map.nodes[i * 2 + 1] / 10, adj = Array.from({ length: nodes }, () => []);
for (const [a, b] of map.links) { const d = Math.hypot(X(a) - X(b), Z(a) - Z(b)); adj[a].push([b, d]); adj[b].push([a, d]); }
const closest = (x, z) => { let k = 0, d = 1e9; for (let i = 0; i < nodes; i++) { const e = Math.hypot(X(i) - x, Z(i) - z); if (e < d) { d = e; k = i; } } return k; };
function route(from, to) { const cost = new Float64Array(nodes).fill(1e9), back = new Int32Array(nodes).fill(-1), open = new Set([from]); cost[from] = 0; while (open.size) { let u = -1; for (const i of open) if (u < 0 || cost[i] < cost[u]) u = i; open.delete(u); if (u === to) break; for (const [v, d] of adj[u]) if (cost[u] + d < cost[v]) { cost[v] = cost[u] + d; back[v] = u; open.add(v); } } const out = []; for (let i = to; i >= 0; i = back[i]) out.unshift(i); return out; }
for (const a of map.marks) assert(route(closest(map.marks[0].rx / 10, map.marks[0].rz / 10), closest(a.rx / 10, a.rz / 10)).length > 0 && (a === map.marks[0] || route(closest(map.marks[0].rx / 10, map.marks[0].rz / 10), closest(a.rx / 10, a.rz / 10)).length > 1), `${a.n} cannot be reached by road`);
let events = 0; Object.assign(g, { hp: 100, seed: 4242, time: 0, wanted: 0, job: 0, in_car: 0, state: 0, money: 0, jobs_done: 0 }); place(map.marks[2]);
for (let i = 0; i < N_CARS; i++) sim.setCar(i, { mode: MODE.OFF }); sim.setCar(32, { x: g.x + 2, z: g.z, h: 0, hp: 100, kind: 4, mode: MODE.PARKED, vx: 0, vz: 0, speed: 0 });
events |= sim.step(0, 0, 1); assert(g.in_car === 1, 'could not get in the car');
let path = [], goal = -1, tick = 0, stuck = 0;
for (; tick < 60 * 600 && g.jobs_done < 1; tick++) {
  g.wanted = 0; g.hp = 100; sim.setCar(g.car, { hp: 100 }); const want = g.job === 2 ? g.job_to : g.job === 1 ? g.job_from : -1; if (want !== goal && want >= 0) { goal = want; path = route(closest(g.x, g.z), closest(map.marks[goal].rx / 10, map.marks[goal].rz / 10)); }
  while (path.length > 1 && Math.hypot(X(path[0]) - g.x, Z(path[0]) - g.z) < 9) path.shift();
  const m = map.marks[goal] ?? map.marks[0], end = Math.hypot(m.rx / 10 - g.x, m.rz / 10 - g.z), tx = path.length > 1 ? X(path[0]) : m.rx / 10, tz = path.length > 1 ? Z(path[0]) : m.rz / 10;
  let off = Math.atan2(tx - g.x, tz - g.z) - g.h; off = Math.atan2(Math.sin(off), Math.cos(off)); const top = end < 25 ? Math.max(0, (end - 5) * 0.6) : 13 / (1 + Math.abs(off) * 2);
  stuck = Math.abs(g.speed) < 0.6 && end > 9 ? stuck + 1 : Math.max(0, stuck - 0.4); const reverse = stuck > 90 && stuck < 170; if (stuck > 170) stuck = 0;
  events |= sim.step(reverse ? Math.sign(off) : Math.max(-1, Math.min(1, -off * 1.8)), reverse ? -1 : g.speed < top ? 0.8 : end < 9 && g.speed < 0.5 ? 0 : -0.7, 0);
}
finite(); assert(events & EV.PICKUP, 'no passenger was picked up'); assert(g.jobs_done === 1, `the job did not finish: ${JSON.stringify(g)}`);
console.log(`a full job took ${Math.round(tick / 60)} s and paid K${Math.round(g.money)}`);

// A wanted driver is chased: police arrive and close in.
g.wanted = 4; g.time = 5; let nearest = 1e9; for (let i = 0; i < 60 * 45; i++) { g.wanted = 4; g.hp = 100; g.bust = 0; sim.step(0, 0, 0); for (let k = 0; k < N_CARS; k++) if (sim.car(k, CAR.mode) === MODE.POLICE) nearest = Math.min(nearest, Math.hypot(sim.car(k, CAR.x) - g.x, sim.car(k, CAR.z) - g.z)); }
console.log(`police came within ${nearest.toFixed(1)} m`); assert(nearest < 9, 'police never reached the player');
console.log('ok');
