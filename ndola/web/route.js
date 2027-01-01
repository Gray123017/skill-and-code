// Directions: the best way by road from the player to a place, and what to do next on it.
// Headings are as in ../types.blood: `h` faces (sin h, cos h) and a larger `h` is further left.
import { turn } from './sim.js';
import { Squares } from './map.js';

const M = 0.1;
const OFF = 28; // metres from the route at which the driver has left it
const TURN_ROUND = 80; // metres a driver would rather go than turn round in the road
const SPEED = [1, 1, 1.1, 1.3, 1.5]; // small roads count as longer
const NEAR = 22; // junctions this close together are one turn

export class Route {
  constructor(map) {
    this.map = map; this.n = map.nodes.length / 2;
    this.links = map.links.map(([a, b, half, oneway, road]) => {
      const ax = map.nodes[a * 2] * M, az = map.nodes[a * 2 + 1] * M, bx = map.nodes[b * 2] * M, bz = map.nodes[b * 2 + 1] * M;
      return { a, b, half: half * M, oneway: !!oneway, road, ax, az, bx, bz, len: Math.hypot(bx - ax, bz - az), h: Math.atan2(bx - ax, bz - az) };
    });
    this.ways = Array.from({ length: this.n }, () => []);
    for (const l of this.links) { this.ways[l.a].push({ to: l.b, link: l, wrong: false }); this.ways[l.b].push({ to: l.a, link: l, wrong: l.oneway }); }
    this.squares = new Squares(80); for (const l of this.links) this.squares.cover(l.ax, l.az, l.bx, l.bz, l);
    this.searches = 0; this.clear();
  }

  clear() { this.goal = null; this.points = []; this.turns = []; this.length = 0; this.s = 0; this.at = 0; this.off = 0; this.against = 0; }

  /** The road piece at (x, z). With a heading, a one-way street facing it wins over one that does not. */
  link(x, z, h) {
    let best = null, d = 1e9; const S = this.squares, cx = Math.floor(x / S.size), cz = Math.floor(z / S.size);
    const look = (l) => {
      const t = l.len ? Math.max(0, Math.min(1, ((x - l.ax) * (l.bx - l.ax) + (z - l.az) * (l.bz - l.az)) / (l.len * l.len))) : 0;
      let e = Math.hypot(x - l.ax - t * (l.bx - l.ax), z - l.az - t * (l.bz - l.az));
      if (h !== undefined && l.oneway && Math.cos(turn(l.h, h)) < 0) e += 8;
      if (e < d) { d = e; best = { l, t }; }
    };
    // Squares round the place, ring by ring, until nothing further out can be nearer.
    for (let r = 0; r < 200 && !(best && d <= (r - 1) * S.size); r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j += Math.abs(i) === r ? 1 : Math.max(1, r * 2)) for (const l of S.at(cx + i, cz + j) ?? []) look(l);
    return best;
  }

  /** The nearest place on a road, with its street name. */
  snap(x, z) { const { l, t } = this.link(x, z); return { x: l.ax + t * (l.bx - l.ax), z: l.az + t * (l.bz - l.az), street: this.name(l) }; }

  cost(l, part, wrong) { const c = l.len * part * (SPEED[this.map.roads[l.road].c] ?? 1.5); return wrong ? c * 20 + 300 : c; }

  search(x, z, h, goal) {
    this.searches++;
    const from = this.link(x, z, h), to = this.link(goal.x, goal.z), back = new Array(this.n), cost = new Float64Array(this.n).fill(Infinity), heap = [];
    // Ordered by the way so far plus the straight line to the goal, so that the search heads there.
    const push = (c, i, sofar) => { let k = heap.length; heap.push([c, i, sofar]); while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= c) break; heap[k] = heap[p]; k = p; } heap[k] = [c, i, sofar]; };
    const pop = () => { const top = heap[0], end = heap.pop(); if (heap.length) { let k = 0; for (;;) { let c = k * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= end[0]) break; heap[k] = heap[c]; k = c; } heap[k] = end; } return top; };
    const round = (forward) => (Math.cos(turn(from.l.h, h)) * (forward ? 1 : -1) < -0.5 ? TURN_ROUND : 0);
    const reach = (i, c, via) => { if (c < cost[i]) { cost[i] = c; back[i] = via; push(c + Math.hypot(this.map.nodes[i * 2] * M - goal.x, this.map.nodes[i * 2 + 1] * M - goal.z), i, c); } };
    reach(from.l.b, this.cost(from.l, 1 - from.t, false) + round(true), { link: from.l, prev: -1, wrong: false });
    reach(from.l.a, this.cost(from.l, from.t, from.l.oneway) + round(false), { link: from.l, prev: -1, wrong: from.l.oneway });
    // The last piece: along the goal's link from either end, or straight there on the same link.
    let best = Infinity, last = null;
    const finish = (c, i, wrong) => { if (c < best) { best = c; last = { i, wrong }; } };
    if (from.l === to.l) { const ahead = to.t >= from.t; finish(this.cost(to.l, Math.abs(to.t - from.t), !ahead && to.l.oneway) + round(ahead), -1, !ahead && to.l.oneway); }
    while (heap.length) {
      const [f, i, c] = pop(); if (f >= best + 1) break; if (c > cost[i]) continue;
      if (i === to.l.a) finish(c + this.cost(to.l, to.t, false), i, false);
      if (i === to.l.b) finish(c + this.cost(to.l, 1 - to.t, to.l.oneway), i, to.l.oneway);
      for (const w of this.ways[i]) reach(w.to, c + this.cost(w.link, 1, w.wrong), { link: w.link, prev: i, wrong: w.wrong });
    }
    const on = (p, node = -1) => ({ x: p.l.ax + p.t * (p.l.bx - p.l.ax), z: p.l.az + p.t * (p.l.bz - p.l.az), node });
    const points = [{ ...on(to), link: to.l, wrong: false }];
    let link = to.l, wrong = last?.wrong ?? false;
    for (let i = last?.i ?? -1; i >= 0; i = back[i].prev) { points.unshift({ x: this.map.nodes[i * 2] * M, z: this.map.nodes[i * 2 + 1] * M, node: i, link, wrong }); link = back[i].link; wrong = back[i].wrong; }
    points.unshift({ ...on(from), link, wrong });
    // Each point knows the piece that follows it; pieces of no length would have no direction.
    this.points = points.filter((p, i) => i === 0 || i === points.length - 1 || Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) > 0.05);
    let s = 0; this.points.forEach((p, i) => { const q = this.points[i - 1]; if (q) s += Math.hypot(p.x - q.x, p.z - q.z); p.s = s; });
    this.length = s; this.goal = { x: goal.x, z: goal.z }; this.s = 0; this.at = 0; this.off = 0; this.findTurns();
    this.against = this.facesAway(h) ? 9 : 0;
  }

  /** The point `s` metres along the route. */
  spot(s) {
    const p = this.points; s = Math.max(0, Math.min(this.length, s)); let i = 0, j = p.length - 1;
    while (j - i > 1) { const m = (i + j) >> 1; if (p[m].s <= s) i = m; else j = m; }
    const a = p[i], b = p[j] ?? a, len = b.s - a.s, t = len ? (s - a.s) / len : 0;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, link: a.link, i };
  }

  heading(from, to) { const a = this.spot(from), b = this.spot(to); return Math.atan2(b.x - a.x, b.z - a.z); }

  facesAway(h) { return this.length - this.s > 6 && Math.cos(turn(this.heading(this.s, this.s + 5), h)) < -0.5; }

  name(link) { return this.map.roads[link.road].n || ''; }

  findTurns() {
    const p = this.points, groups = []; this.turns = [];
    for (let i = 1; i < p.length - 1; i++) {
      const branches = new Set(this.ways[p[i].node].map((w) => w.to)).size;
      if (branches < 3 && this.name(p[i].link) === this.name(p[i - 1].link)) continue;
      const g = groups.at(-1); if (g && p[i].s - g.end < NEAR) g.end = p[i].s; else groups.push({ s: p[i].s, end: p[i].s });
    }
    for (const g of groups) {
      const angle = turn(this.heading(g.s - 12, g.s), this.heading(g.end, g.end + 12)), size = Math.abs(angle);
      let street = ''; for (let d = 1; d < 45 && !street; d += 4) street = g.end + d < this.length ? this.name(this.spot(g.end + d).link) : '';
      const same = street && street === this.name(this.spot(g.s - 1).link);
      if (size < 0.6 || (same && size < 1)) continue;
      this.turns.push({ kind: size > 2.5 ? 'uturn' : angle > 0 ? 'left' : 'right', street, at: g.s, end: g.end });
    }
  }

  /** Follows the driver. Finds a new way when the goal changes or the driver has left the route. */
  update(x, z, h, goal, dt = 0) {
    if (!this.goal || goal.x !== this.goal.x || goal.z !== this.goal.z) { this.search(x, z, h, goal); return; }
    const p = this.points; let best = 1e9;
    for (let i = this.at, step = -1; ; i += step) {
      // Look back a little, then ahead, so that a route that crosses itself is followed in order.
      if (step < 0 && (i < 0 || p[i + 1]?.s < this.s - 40)) { i = this.at; step = 1; continue; }
      if (step > 0 && (i >= p.length - 1 || p[i].s > this.s + 90)) break;
      if (i >= p.length - 1) continue;
      const a = p[i], b = p[i + 1], dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1))), s = a.s + t * (b.s - a.s);
      const d = Math.hypot(x - a.x - t * dx, z - a.z - t * dz), score = d + Math.abs(s - this.s) * 0.02;
      if (score < best) { best = score; this.near = { d, s, i }; }
    }
    this.s = this.near.s; this.at = this.near.i;
    this.off = this.near.d > OFF ? this.off + dt : 0; if (this.off > 0.7) { this.search(x, z, h, goal); return; }
    this.against = this.facesAway(h) ? this.against + dt : 0;
  }

  /** What the driver has to do next: { kind: left | right | uturn | arrive, street, distance, at }. */
  next() {
    if (!this.goal) return null;
    if (this.against > 1.2) return { kind: 'uturn', street: '', distance: 0, at: -1 };
    const t = this.turns.find((q) => q.end > this.s);
    return t ? { kind: t.kind, street: t.street, distance: Math.max(0, t.at - this.s), at: t.at } : { kind: 'arrive', street: '', distance: this.length - this.s, at: this.length };
  }

  /** Places for arrows on the road ahead, in the left lane, at fixed spots so that they stand still. */
  arrows(reach, gap) {
    const out = [];
    for (let s = Math.ceil((this.s + 9) / gap) * gap; s < Math.min(this.length - 3, this.s + reach); s += gap) {
      const p = this.spot(s), h = this.heading(s - 3, s + 3), side = p.link.oneway ? 0 : p.link.half / 2;
      out.push({ x: p.x + Math.cos(h) * side, z: p.z - Math.sin(h) * side, h });
    }
    return out;
  }

  /** Every `step` metres of the route, as a perfect driver would take it. */
  walk(step) { const out = []; for (let s = this.s; s < this.length; s += step) out.push({ ...this.spot(s), h: this.heading(s, s + 1) }); out.push({ ...this.spot(this.length), h: this.heading(this.length - 1, this.length) }); return out; }
}
