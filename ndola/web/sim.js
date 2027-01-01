// The bridge to the Blood simulation: owns the shared memory and reads the structs in
// ../types.blood. Field order here must match that file.
import { Squares } from './map.js';
import { placeStops } from './stops.js';
import { planRoads } from './junctions.js';
const GAME = ['x', 'z', 'h', 'speed', 'in_car', 'car', 'hp', 'money', 'wanted', 'unseen', 'bust', 'state', 'state_t',
  'seed', 'time', 'job', 'job_from', 'job_to', 'job_t', 'job_pay', 'jobs_done', 'events', 'hit', 'paid', 'clock', 'role', 'own', 'signal',
  'aboard', 'jolt', 'got_on', 'got_off'];
const GAME_INTS = new Set(['in_car', 'car', 'state', 'seed', 'job', 'job_from', 'job_to', 'jobs_done', 'events', 'role', 'own', 'signal', 'aboard', 'got_on', 'got_off']);
export const CAR = { x: 0, z: 1, h: 2, vx: 3, vz: 4, steer: 5, hp: 6, kind: 7, paint: 8, mode: 9, from: 10, to: 11, stuck: 13, stun: 14, speed: 15, trip: 16, signal: 17, go: 18, passing: 20, SIZE: 22 };
const CAR_INTS = new Set([7, 8, 9, 10, 11, 16, 17, 18, 20]);
export const ROLE = { TAXI: 0, BUS: 1, BIKE: 2 }, KIND = { BUS: 1, POLICE: 3, TAXI: 5, BIKE: 6 };
export const PED = { x: 0, z: 1, h: 2, mode: 5, t: 6, looks: 10, phase: 11, SIZE: 12 };
export const MODE = { OFF: 0, PARKED: 1, TRAFFIC: 2, POLICE: 3, PLAYER: 4 };
export const EV = { CRASH: 1, PED: 2, PICKUP: 4, PAID: 8, LATE: 16, ENTER: 32, EXIT: 64, KO: 128, ARREST: 256, STAR: 512, RESPAWN: 1024, HUMP: 2048, STOP: 4096 };
export const STEP = 1 / 60;
const LAYOUT = 128 * 65536 + 88 * 256 + 48;
const CELL = 32, GRID = 560, NEAR = 360, NEAR_MAX = 6000;
export const N_CARS = 46, N_PEDS = 72;

const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

export class Sim {
  static async load(map, bytes) {
    const { instance } = await WebAssembly.instantiate(bytes, {});
    return new Sim(map, instance.exports);
  }

  constructor(map, wasm) {
    this.wasm = wasm;
    wasm.__wasm_call_ctors?.();
    if (wasm.g_root() !== LAYOUT) throw new Error('sim.wasm does not match sim.js: rebuild the game');
    this.stops = placeStops(map); this.plan = planRoads(map, this.stops);
    const { ways, group, humps } = this.plan, total = ways.reduce((n, w) => n + w.length, 0);
    // Walls: x, z, x, z and height, five numbers each.
    const walls = []; this.walls = walls;
    map.tiles(({ buildings }) => { for (const b of buildings) { const height = b[1] * 3.2 + 0.6; for (let i = 2; i < b.length; i += 2) { const j = i + 2 < b.length ? i + 2 : 2; walls.push(b[i] / 10, b[i + 1] / 10, b[j] / 10, b[j + 1] / 10, height); } } });
    // Cars cannot drive through the back of a passenger shelter.
    for (const s of this.stops) { const bx = s.x - Math.sin(s.h) * 0.75, bz = s.z - Math.cos(s.h) * 0.75, lx = Math.cos(s.h) * 1.9, lz = -Math.sin(s.h) * 1.9; walls.push(bx - lx, bz - lz, bx + lx, bz + lz, 0); }
    // Nor over the island of a roundabout.
    for (const r of this.plan.rings) { const N = 14, R = Math.max(1.5, r.r - 0.9), at = (i) => [r.x + Math.cos(i / N * Math.PI * 2) * R, r.z + Math.sin(i / N * Math.PI * 2) * R]; for (let i = 0; i < N; i++) walls.push(...at(i), ...at(i + 1), 0); }
    // The edge of the city.
    const ex = map.size[0] / 10 + 12, ez = map.size[1] / 10 + 12;
    walls.push(-ex, -ez, ex, -ez, 0, ex, -ez, ex, ez, 0, ex, ez, -ex, ez, 0, -ex, ez, -ex, -ez, 0);
    // Which walls touch which square: count, then fill.
    const at = (v) => Math.min(GRID - 1, Math.max(0, Math.floor((v + GRID * CELL / 2) / CELL))), starts = this.starts = new Uint32Array(GRID * GRID + 1);
    const each = (fn) => { for (let w = 0; w < walls.length; w += 5) { const x0 = at(Math.min(walls[w], walls[w + 2]) - 1.2), x1 = at(Math.max(walls[w], walls[w + 2]) + 1.2), z1 = at(Math.max(walls[w + 1], walls[w + 3]) + 1.2); for (let cz = at(Math.min(walls[w + 1], walls[w + 3]) - 1.2); cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) fn(cz * GRID + cx, w); } };
    each((c) => { starts[c + 1]++; }); for (let c = 0; c < GRID * GRID; c++) starts[c + 1] += starts[c];
    const listed = starts[GRID * GRID], fill = starts.slice(), list = this.list = new Uint32Array(listed); each((c, w) => { list[fill[c]++] = w; });
    const need = { game: GAME.length, cars: N_CARS * CAR.SIZE, peds: N_PEDS * PED.SIZE, nodes: ways.length * 6, ways: total * 8, walls: listed * 4, starts: GRID * GRID + 1, marks: map.marks.length * 2, humps: humps.length * 4, near: NEAR_MAX };
    this.places = new Squares(128); ways.forEach((_, i) => this.places.put(map.nodes[i * 2] / 10, map.nodes[i * 2 + 1] / 10, i)); this.nodeAt = map.nodes; this.nearCount = 0;
    this.ptr = {}; this.len = {};
    for (const k in need) {
      this.ptr[k] = wasm.blood_alloc(need[k] * 4, 16) >>> 0;
      if (!this.ptr[k]) throw new Error('out of memory');
      this.len[k] = need[k];
    }
    this.view();
    this.f.fill(0, this.ptr.game / 4, this.ptr.game / 4 + GAME.length);
    this.u.fill(0, this.ptr.cars / 4, this.ptr.cars / 4 + need.cars);
    this.u.fill(0, this.ptr.peds / 4, this.ptr.peds / 4 + need.peds);
    let n = this.ptr.nodes / 4, w = this.ptr.ways / 4, first = 0;
    ways.forEach((list, i) => {
      this.f[n++] = map.nodes[i * 2] / 10; this.f[n++] = map.nodes[i * 2 + 1] / 10;
      this.u[n++] = first; this.u[n++] = list.length; this.u[n++] = group[i]; this.u[n++] = 0; first += list.length;
      for (const q of list) { this.u[w++] = q.to; this.f[w++] = q.half; this.u[w++] = q.oneway; this.u[w++] = q.cls; this.u[w++] = q.rules; this.f[w++] = q.stop; this.f[w++] = q.phase; this.f[w++] = q.len; }
    });
    this.u.set(starts, this.ptr.starts / 4);
    for (let i = 0, q = this.ptr.walls / 4; i < listed; i++) for (let k = 0; k < 4; k++) this.f[q++] = walls[list[i] + k];
    map.marks.forEach((m, i) => { this.f[this.ptr.marks / 4 + i * 2] = m.rx / 10; this.f[this.ptr.marks / 4 + i * 2 + 1] = m.rz / 10; });
    humps.forEach((q, i) => this.f.set([q.x, q.z, q.h, q.half], this.ptr.humps / 4 + i * 4));
    this.game = {};
    GAME.forEach((name, i) => Object.defineProperty(this.game, name, {
      enumerable: true,
      get: () => (GAME_INTS.has(name) ? this.u : this.f)[this.ptr.game / 4 + i],
      set: (v) => { (GAME_INTS.has(name) ? this.u : this.f)[this.ptr.game / 4 + i] = v; },
    }));
    this.prev = { cars: new Float32Array(need.cars), peds: new Float32Array(need.peds), x: 0, z: 0, h: 0 };
  }

  view() {
    if (this.f?.buffer === this.wasm.memory.buffer) return;
    this.f = new Float32Array(this.wasm.memory.buffer);
    this.u = new Uint32Array(this.wasm.memory.buffer);
  }

  car(i, field) { const k = this.ptr.cars / 4 + i * CAR.SIZE + field; return CAR_INTS.has(field) ? this.u[k] : this.f[k]; }
  ped(i, field) { const k = this.ptr.peds / 4 + i * PED.SIZE + field; return field === PED.mode || field === PED.looks ? this.u[k] : this.f[k]; }
  setCar(i, values) {
    const k = this.ptr.cars / 4 + i * CAR.SIZE;
    for (const name in values) (CAR_INTS.has(CAR[name]) ? this.u : this.f)[k + CAR[name]] = values[name];
  }

  /** Lists the road points around the player, where traffic and people may appear. */
  look() {
    const { x, z } = this.game; if (this.nearCount && Math.hypot(x - this.nearX, z - this.nearZ) < 60) return;
    let n = 0; const k = this.ptr.near / 4;
    for (const i of this.places.near(x, z, NEAR)) if (n < NEAR_MAX && Math.hypot(this.nodeAt[i * 2] / 10 - x, this.nodeAt[i * 2 + 1] / 10 - z) < NEAR) this.u[k + n++] = i;
    this.nearCount = n; this.nearX = x; this.nearZ = z;
  }

  /** Runs one step and returns its events. */
  step(ix, iz, buttons) {
    const { ptr: p, len: n, prev, game } = this;
    prev.cars.set(this.f.subarray(p.cars / 4, p.cars / 4 + n.cars));
    prev.peds.set(this.f.subarray(p.peds / 4, p.peds / 4 + n.peds));
    prev.x = game.x; prev.z = game.z; prev.h = game.h;
    game.events = 0; game.hit = 0; this.look();
    const events = this.wasm.g_tick(p.game, p.cars, N_CARS, p.peds, N_PEDS, p.nodes, n.nodes / 6, p.ways, n.ways / 8, p.near, this.nearCount,
      p.walls, n.walls / 4, p.starts, n.starts, p.marks, n.marks / 2, p.humps, n.humps / 4, ix, iz, buttons, STEP) >>> 0;
    this.view();
    return events;
  }

  /** What the robot for one side of a junction shows: 0 red, 1 amber, 2 green. */
  light(phase, side) { return this.wasm.g_light(this.game.clock, phase, side); }

  /** Position between the last two steps, so that motion stays smooth at any frame rate. */
  pose(kind, i, t, out) {
    const size = kind === 'cars' ? CAR.SIZE : PED.SIZE, k = this.ptr[kind] / 4 + i * size, q = i * size, prev = this.prev[kind];
    const x = this.f[k], z = this.f[k + 1], h = this.f[k + 2];
    if (dist(x, z, prev[q], prev[q + 1]) > 4) { out.x = x; out.z = z; out.h = h; return out; }
    out.x = prev[q] + (x - prev[q]) * t; out.z = prev[q + 1] + (z - prev[q + 1]) * t;
    out.h = prev[q + 2] + turn(prev[q + 2], h) * t;
    return out;
  }

  playerPose(t, out) {
    const { prev, game } = this;
    if (dist(game.x, game.z, prev.x, prev.z) > 4) { out.x = game.x; out.z = game.z; out.h = game.h; return out; }
    out.x = prev.x + (game.x - prev.x) * t; out.z = prev.z + (game.z - prev.z) * t; out.h = prev.h + turn(prev.h, game.h) * t;
    return out;
  }

  /** How much of the sight line from (ax, ay, az) to (bx, by, bz) is free of buildings, from 0 to 1. */
  sight(ax, ay, az, bx, by, bz) {
    let best = 1;
    const seen = new Set(), steps = Math.ceil(dist(ax, az, bx, bz) / 8) + 1;
    for (let s = 0; s <= steps; s++) {
      const cx = Math.floor((ax + (bx - ax) * s / steps + GRID * CELL / 2) / CELL), cz = Math.floor((az + (bz - az) * s / steps + GRID * CELL / 2) / CELL);
      if (cx < 0 || cz < 0 || cx >= GRID || cz >= GRID || seen.has(cz * GRID + cx)) continue;
      seen.add(cz * GRID + cx);
      for (let i = this.starts[cz * GRID + cx]; i < this.starts[cz * GRID + cx + 1]; i++) {
        const q = this.list[i], x1 = this.walls[q], z1 = this.walls[q + 1], x2 = this.walls[q + 2], z2 = this.walls[q + 3], height = this.walls[q + 4];
        const rx = bx - ax, rz = bz - az, sx = x2 - x1, sz = z2 - z1, d = rx * sz - rz * sx;
        if (Math.abs(d) < 1e-6) continue;
        const t = ((x1 - ax) * sz - (z1 - az) * sx) / d, v = ((x1 - ax) * rz - (z1 - az) * rx) / d;
        if (t > 0 && t < best && v >= -0.02 && v <= 1.02 && ay + (by - ay) * t < height) best = t;
      }
    }
    return best;
  }
}

export function turn(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
