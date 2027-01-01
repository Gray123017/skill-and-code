// Measures how the traffic behaves at every stop: `node tools/traffic_probe.mjs`.
import { Sim, CAR, PED, MODE, N_CARS, N_PEDS } from '../web/sim.js';
import { Squares } from '../web/map.js';
import { map, wasm } from './city.mjs';

const links = map.links.map(([a, b, half]) => [map.nodes[a * 2] / 10, map.nodes[a * 2 + 1] / 10, map.nodes[b * 2] / 10, map.nodes[b * 2 + 1] / 10, half / 10]);

// Half the length and width of what is drawn for each kind of vehicle: see ../web/bodywork.js.
const SIZE = [[1.95, 0.85], [2.35, 0.93], [2.37, 0.92], [2.17, 0.87], [2.17, 0.87], [2.17, 0.87], [1.05, 0.35]];

/** How deep two cars stand in each other. 0 when they are apart. */
export function overlap(a, b) {
  let least = Infinity;
  const ax = [[Math.sin(a.h), Math.cos(a.h)], [Math.cos(a.h), -Math.sin(a.h)], [Math.sin(b.h), Math.cos(b.h)], [Math.cos(b.h), -Math.sin(b.h)]];
  for (const [x, z] of ax) {
    const reach = (c) => SIZE[c.kind][0] * Math.abs(Math.sin(c.h) * x + Math.cos(c.h) * z) + SIZE[c.kind][1] * Math.abs(Math.cos(c.h) * x - Math.sin(c.h) * z);
    least = Math.min(least, reach(a) + reach(b) - Math.abs((a.x - b.x) * x + (a.z - b.z) * z));
  }
  return Math.max(0, least);
}

const squares = new Squares(60); for (const l of links) squares.cover(l[0], l[1], l[2], l[3], l);

export function onRoad(x, z) {
  for (const [ax, az, bx, bz, half] of squares.near(x, z, 8)) {
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(x - ax - t * dx, z - az - t * dz) < half - 0.4) return true;
  }
  return false;
}

export async function probe(seconds = 30, marks = map.marks) {
  const sim = await Sim.load(map, wasm()), g = sim.game;
  const out = { pairSeconds: 0, deep: 0, carSeconds: 0, moving: 0, pedSeconds: 0, pedsOnRoad: 0, knocked: 0 };
  for (const m of marks) {
    const at = sim.stops[map.marks.findIndex((k) => k.n === m.n)]; // beside the road: traffic waits for a player who stands on it
    Object.assign(g, { hp: 100, seed: 7 + m.rx * m.rx, time: 0, wanted: 0, job: 0, in_car: 0, state: 0, x: at.x, z: at.z });
    for (let i = 0; i < N_CARS; i++) sim.setCar(i, { mode: MODE.OFF });
    for (let s = 0; s < seconds * 60; s++) {
      sim.step(0, 0, 0); g.hp = 100;
      if (s < 180 || s % 15) continue;
      const cars = [];
      for (let i = 0; i < N_CARS; i++) { const mode = sim.car(i, CAR.mode); if (mode) cars.push({ x: sim.car(i, CAR.x), z: sim.car(i, CAR.z), h: sim.car(i, CAR.h), v: sim.car(i, CAR.speed), kind: sim.car(i, CAR.kind), mode }); }
      for (let i = 0; i < cars.length; i++) {
        if (cars[i].mode === MODE.TRAFFIC) { out.carSeconds += 0.25; if (cars[i].v > 1) out.moving += 0.25; }
        for (let k = i + 1; k < cars.length; k++) { const o = overlap(cars[i], cars[k]); if (o > 0.02) out.pairSeconds += 0.25; if (o > 0.5) out.deep += 0.25; }
      }
      if (s % 60) continue;
      for (let i = 0; i < N_PEDS; i++) { const mode = sim.ped(i, PED.mode); if (mode === 3) out.knocked++; if (mode === 1) { out.pedSeconds++; if (onRoad(sim.ped(i, PED.x), sim.ped(i, PED.z))) out.pedsOnRoad++; } }
    }
  }
  return out;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const r = await probe(), per = (v) => (v / r.carSeconds * 100).toFixed(2);
  console.log(`cars inside each other: ${per(r.pairSeconds)}% of the time a car is driving (${per(r.deep)}% deeper than half a metre)`);
  console.log(`moving ${per(r.moving)}%; people in the road ${(r.pedsOnRoad / r.pedSeconds * 100).toFixed(1)}%; people lying down, seen ${r.knocked} times`);
}
