// The rules of the road, worked out once from the map: who gives way at each junction, where the robots
// (traffic lights), roundabouts and speed humps are, and where there is room to walk beside a road.
// sim.js hands this to the simulation and city.js draws it, so what you see is what traffic obeys.
import { Squares } from './map.js';

const M = 0.1;
/** Bits of `Way.rules` in ../types.blood. */
export const RULE = { YIELD: 1, LIGHT_A: 2, LIGHT_B: 4, RING: 8, WALK_LEFT: 16, WALK_RIGHT: 32, BLIND: 64 };
export const WALK = 1.8; // metres from the edge of a road to the middle of its footpath

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// A fixed "random" number for a place, so that every start of the game has the same humps and timing.
const pick = (i) => { let s = (i + 1) * 2654435761 >>> 0; s ^= s >>> 15; s = Math.imul(s, 2246822519) >>> 0; s ^= s >>> 13; return (s >>> 0) / 4294967296; };

/**
 * { ways: per node [{ to, half, oneway (2 = against a one-way street), cls, rules, stop, phase, len }],
 *   group: junction number per node (0 = none), lights, rings, humps, lines }
 */
export function planRoads(map, stops = []) {
  const n = map.nodes.length / 2, X = (i) => map.nodes[i * 2] * M, Z = (i) => map.nodes[i * 2 + 1] * M;
  const ways = Array.from({ length: n }, () => []);
  for (const [a, b, half, oneway, road] of map.links) {
    const len = Math.hypot(X(b) - X(a), Z(b) - Z(a)), h = Math.atan2(X(b) - X(a), Z(b) - Z(a)), same = { half: half * M, cls: map.roads[road].c, road, len, rules: 0, stop: 0, phase: 0 };
    ways[a].push({ ...same, from: a, to: b, h, oneway: oneway ? 1 : 0 }); ways[b].push({ ...same, from: b, to: a, h: wrap(h + Math.PI), oneway: oneway ? 2 : 0 });
  }

  // Roundabouts are one-way roads that close on themselves.
  const rings = [], ringNode = new Set(), ringRoad = new Set();
  map.roads.forEach((r, k) => {
    const p = r.p, m = p.length; if (!r.o || Math.hypot(p[0] - p[m - 2], p[1] - p[m - 1]) > 1) return;
    let x = 0, z = 0; for (let i = 0; i + 2 < m; i += 2) { x += p[i] * M; z += p[i + 1] * M; } const c = (m - 2) / 2; x /= c; z /= c;
    let inner = Infinity; for (let i = 0; i + 2 < m; i += 2) inner = Math.min(inner, Math.hypot(p[i] * M - x, p[i + 1] * M - z));
    if (inner > 60) return;
    rings.push({ x, z, r: inner - r.w * M }); ringRoad.add(k);
  });
  for (const list of ways) for (const w of list) if (ringRoad.has(w.road)) { w.rules |= RULE.RING; ringNode.add(w.from); ringNode.add(w.to); }

  // Nodes where three or more roads meet, joined when they are really one junction.
  const top = Array.from({ length: n }, (_, i) => i), find = (i) => { while (top[i] !== i) i = top[i] = top[top[i]]; return i; };
  const meets = ways.map((l) => new Set(l.map((w) => w.to)).size > 2);
  for (let i = 0; i < n; i++) if (meets[i] && !ringNode.has(i)) for (const w of ways[i]) {
    let from = i, at = w.to, d = w.len;
    while (!meets[at] && ways[at].length === 2 && d < 16) { const next = ways[at].find((q) => q.to !== from); if (!next) break; from = at; at = next.to; d += next.len; }
    if (d < 16 && at !== i && meets[at] && !ringNode.has(at)) {
      // The short pieces between belong to the junction too.
      let b = i, c = w.to; top[find(i)] = find(at); while (c !== at) { top[find(c)] = find(at); const next = ways[c].find((q) => q.to !== b); b = c; c = next.to; }
    }
  }
  const members = new Map(); for (let i = 0; i < n; i++) { const f = find(i); if (meets[i] || f !== i || members.has(f)) { if (!members.has(f)) members.set(f, []); members.get(f).push(i); } }
  for (const [f, list] of members) if (!list.some((i) => meets[i])) members.delete(f); else if (!list.includes(f)) list.push(f);

  const group = new Uint32Array(n), lights = [], lines = []; let id = 0;
  const centre = [...members.values()].map((list) => ({ list, x: list.reduce((s, i) => s + X(i), 0) / list.length, z: list.reduce((s, i) => s + Z(i), 0) / list.length }));
  for (const j of centre) { id++; j.id = id; for (const i of j.list) group[i] = id; }
  const robots = [];
  for (const j of centre) {
    const inside = new Set(j.list);
    // Arms: the ways that lead out. `h` points away from the junction.
    j.arms = j.list.flatMap((i) => ways[i].filter((w) => !inside.has(w.to)));
    const ring = j.list.some((i) => ringNode.has(i));
    if (ring) { for (const a of j.arms) if (!(a.rules & RULE.RING)) a.minor = true; continue; }
    // The through road is the line that carries the most important pair of arms.
    let best = -1, axis = 0;
    for (const a of j.arms) {
      const line = j.arms.filter((b) => Math.abs(Math.cos(b.h - a.h)) > 0.72), opposite = line.some((b) => Math.cos(b.h - a.h) < -0.72);
      const score = line.reduce((s, b) => s + (6 - b.cls) ** 2, 0) + (opposite ? 12 : 0); if (score > best) { best = score; axis = a.h; }
    }
    for (const a of j.arms) a.minor = Math.abs(Math.cos(a.h - axis)) <= 0.72;
    // A fork like a Y has no straight line: the two biggest and straightest arms go first.
    if (j.arms.length > 2 && (j.arms.every((a) => a.minor) || !j.arms.some((a) => a.minor))) {
      let top = -Infinity, pair = []; for (const a of j.arms) for (const b of j.arms) if (a.from + a.to * 1e6 < b.from + b.to * 1e6) { const s = -Math.cos(a.h - b.h) * 3 - a.cls - b.cls; if (s > top) { top = s; pair = [a, b]; } }
      for (const a of j.arms) a.minor = !pair.includes(a);
    }
    const major = j.arms.filter((a) => !a.minor), minor = j.arms.filter((a) => a.minor); if (!major.length || !minor.length) continue;
    const enters = (a) => a.oneway !== 1;
    const main = Math.min(...major.map((a) => a.cls)), side = Math.min(...minor.map((a) => a.cls));
    // Robots belong where busy roads cross. OpenStreetMap does not say where Ndola's real ones stand.
    if (main <= 2 && side <= 3 && major.some(enters) && minor.some(enters) && (side <= 2 || j.arms.length > 3)) robots.push([main * 2 + side - Math.min(5, j.arms.length) * 0.3, j]);
  }
  const lit = new Set(); for (const [, j] of robots.sort((a, b) => a[0] - b[0])) if (lit.size < 26 && ![...lit].some((k) => Math.hypot(k.x - j.x, k.z - j.z) < 130) && !rings.some((r) => Math.hypot(r.x - j.x, r.z - j.z) < r.r + 45)) lit.add(j);

  for (const j of centre) {
    const phase = Math.floor(pick(j.id) * 38);
    for (const a of j.arms) {
      // `a` leads out; the rules belong to the way in, which ends at the same node.
      const w = ways[a.to].find((q) => q.to === a.from && q.road === a.road); if (!w || w.oneway === 2) continue;
      const others = j.arms.filter((b) => b !== a && Math.abs(Math.sin(b.h - a.h)) > 0.35), wide = Math.max(w.half, ...others.map((b) => b.half));
      w.stop = Math.min(wide + 2.6, 11); if (lit.has(j)) { w.rules |= a.minor ? RULE.LIGHT_B : RULE.LIGHT_A; w.phase = phase; } else if (a.minor) w.rules |= RULE.YIELD;
      if (w.rules & RULE.RING) w.stop = w.half + 2;
      if (w.len < w.stop && !lit.has(j)) continue;
      // Where the line is painted, and the pole beside it: a = direction of travel.
      const s = Math.min(w.stop, w.len * 0.95), x = X(w.to) - Math.sin(w.h) * s, z = Z(w.to) - Math.cos(w.h) * s, line = { x, z, h: w.h, half: w.half, oneway: w.oneway, kind: lit.has(j) ? 'stop' : w.rules & RULE.YIELD ? 'yield' : '' };
      if (line.kind && !map.roads[w.road].d) lines.push(line); if (lit.has(j)) lights.push({ ...line, side: a.minor ? 1 : 0, phase, junction: j.id });
    }
  }

  // Ways that lead only to dead ends: every way on from there is such a way too.
  const real = ways.flat().filter((w) => w.oneway !== 2), onward = (w) => ways[w.to].filter((q) => q.oneway !== 2 && q.to !== w.from), before = ways.map(() => []); for (const w of real) before[w.to].push(w);
  const open = new Map(real.map((w) => [w, onward(w).length])), todo = real.filter((w) => !open.get(w));
  while (todo.length) { const w = todo.pop(); w.rules |= RULE.BLIND; for (const q of before[w.from]) if (q.from !== w.to) { open.set(q, open.get(q) - 1); if (!open.get(q)) todo.push(q); } }

  // Footpaths: a side of a road is free when it lies on no other road.
  const SIZE = 60, cells = new Map(), key = (x, z) => (Math.floor(x / SIZE) + 4096) * 8192 + Math.floor(z / SIZE) + 4096, middle = new Squares(100); for (const j of centre) middle.put(j.x, j.z, j);
  for (const list of ways) for (const w of list) if (w.oneway !== 2) { const a = w.from, b = w.to; for (let x = Math.floor((Math.min(X(a), X(b)) - 12) / SIZE); x <= Math.floor((Math.max(X(a), X(b)) + 12) / SIZE); x++) for (let z = Math.floor((Math.min(Z(a), Z(b)) - 12) / SIZE); z <= Math.floor((Math.max(Z(a), Z(b)) + 12) / SIZE); z++) { const k = (x + 4096) * 8192 + z + 4096; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(w); } }
  const roadAt = (x, z, but) => (cells.get(key(x, z)) ?? []).some((w) => { if (w === but || (w.from === but.to && w.to === but.from)) return false; const ax = X(w.from), az = Z(w.from), dx = X(w.to) - ax, dz = Z(w.to) - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - t * dx, z - az - t * dz) < w.half + 0.5; });
  // Some back streets are quiet, with nobody on foot. Main roads and the streets round a stop never are.
  const busy = new Squares(100); for (const q of stops) busy.cover(q.x - 170, q.z - 170, q.x + 170, q.z + 170, q);
  const quiet = (w) => w.cls > 2 && pick(w.road * 13 + 5) < 0.3 && ![...busy.near(X(w.from), Z(w.from), 0)].length && ![...busy.near(X(w.to), Z(w.to), 0)].length;
  for (const list of ways) for (const w of list) {
    if (w.rules & RULE.RING || quiet(w)) continue;
    for (const [bit, sign] of [[RULE.WALK_LEFT, 1], [RULE.WALK_RIGHT, -1]]) {
      const off = (w.half + WALK) * sign; let blocked = 0, seen = 0;
      for (let t = 0.1; t < 0.95; t += 0.2) { const d = w.len * t; if (Math.min(d, w.len - d) < 9 && w.len > 20) continue; const x = X(w.from) + Math.sin(w.h) * d + Math.cos(w.h) * off, z = Z(w.from) + Math.cos(w.h) * d - Math.sin(w.h) * off; seen++; if (roadAt(x, z, w)) blocked++; }
      if (!blocked || (w.len < 20 && blocked < seen)) w.rules |= bit;
    }
  }

  // Humps: first beside schools, the hospital and churches, then along quiet streets.
  const humps = [], calm = map.marks.filter((m) => ['school', 'hospital', 'church'].includes(m.k)), spots = [];
  for (const list of ways) for (const w of list) {
    if (w.from > w.to || w.cls < 2 || w.len < 24 || w.oneway || map.roads[w.road].d) continue;
    const x = (X(w.from) + X(w.to)) / 2, z = (Z(w.from) + Z(w.to)) / 2; if ([...middle.near(x, z, 20)].some((j) => Math.hypot(j.x - x, j.z - z) < 20) || stops.some((s) => Math.hypot(s.x - x, s.z - z) < 16)) continue;
    const near = calm.some((m) => Math.hypot(m.rx * M - x, m.rz * M - z) < 190); if (!near && w.cls < 3) continue;
    spots.push([near ? 0 : 1, pick(w.from * 7 + w.to), { x, z, h: w.h, half: w.half }]);
  }
  for (const [far, , s] of spots.sort((a, b) => a[0] - b[0] || a[1] - b[1])) if (humps.length < 320 && !humps.some((q) => Math.hypot(q.x - s.x, q.z - s.z) < (far ? 190 : 85))) humps.push(s);

  return { ways, group, lights, rings, humps, lines, junctions: centre.map(({ id: k, x, z, arms }) => ({ id: k, x, z, arms: arms.length })) };
}

/** Height of the road over its humps at (x, z), in metres. */
export function humpHeight(humps, x, z) {
  for (const q of humps) {
    const dx = x - q.x, dz = z - q.z; if (Math.abs(dx) > 7 || Math.abs(dz) > 7) continue;
    const along = Math.abs(dx * Math.sin(q.h) + dz * Math.cos(q.h)), side = Math.abs(dx * Math.cos(q.h) - dz * Math.sin(q.h));
    if (along < HUMP.reach && side < q.half + 0.3) return HUMP.height * (0.5 + 0.5 * Math.cos(along / HUMP.reach * Math.PI));
  }
  return 0;
}
export const HUMP = { reach: 1.6, height: 0.11 };
