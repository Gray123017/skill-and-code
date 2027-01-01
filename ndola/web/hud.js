// The map, directions, street names and messages.
import { Squares } from './map.js';
import { Route } from './route.js';
import { ROLES } from './roles.js';

const M = 0.1, MAX_ZOOM = 90, ROAD = ['#f1b84b', '#e8dcc0', '#d8d2c4', '#b9b6ad', '#a9a79f'], DIRT = '#a8896c';
const COARSE = 0.13, FINE = 1.25, NEARBY = 440; // pixels for a metre on the two kept pictures, and how far the near one reaches

/** A distance for people: 340 m, 2.6 km. */
const far = (d) => (d < 1000 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(1)} km`);

export class Hud {
  constructor(map, sim) {
    this.map = map; this.sim = sim; this.$ = (id) => document.getElementById(id); this.big = false; this.said = 0;
    this.hw = map.size[0] * M; this.hh = map.size[1] * M; this.route = new Route(map); this.picked = null; this.hinted = -1; this.hintLeft = 0;
    this.tiles = new Map(); this.roads = new Squares(300);
    for (const r of map.roads) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < r.p.length; i += 2) { x0 = Math.min(x0, r.p[i]); x1 = Math.max(x1, r.p[i]); z0 = Math.min(z0, r.p[i + 1]); z1 = Math.max(z1, r.p[i + 1]); } this.roads.cover(x0 * M, z0 * M, x1 * M, z1 * M, r); }
    const c = this.sheet = document.createElement('canvas'); c.width = this.hw * 2 * COARSE; c.height = this.hh * 2 * COARSE;
    const g = c.getContext('2d'); g.scale(COARSE, COARSE); g.translate(this.hw, this.hh); this.paint(g, -this.hw, -this.hh, this.hw, this.hh, COARSE);
    this.near = { c: document.createElement('canvas'), x: 1e9, z: 1e9 }; this.near.c.width = this.near.c.height = NEARBY * 2 * FINE;
    this.view = { x: 0, z: 0, scale: 1 }; // the part of the city on the big map: its middle, and how far in
    // Road pieces by map square, to look up the street under the player.
    this.cells = new Squares(60);
    for (const r of map.roads) if (r.n) for (let i = 0; i + 3 < r.p.length; i += 2) { const s = [r.p[i] * M, r.p[i + 1] * M, r.p[i + 2] * M, r.p[i + 3] * M, r.n]; this.cells.cover(Math.min(s[0], s[2]) - 30, Math.min(s[1], s[3]) - 30, Math.max(s[0], s[2]) + 30, Math.max(s[1], s[3]) + 30, s); }
  }

  street(x, z) {
    let best = 26, name = '';
    for (const [ax, az, bx, bz, n] of this.cells.near(x, z, 0)) { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(x - ax - t * dx, z - az - t * dz); if (d < best) { best = d; name = n; } }
    if (name) return name;
    // Most small streets have no name on any map: say which part of town it is.
    let d = 1100; for (const a of this.map.areas) { const e = Math.hypot(a.x * M - x, a.z * M - z); if (e < d) { d = e; name = a.n; } }
    return name;
  }

  target() { const { job, job_from, job_to } = this.sim.game; return job === 1 ? this.map.marks[job_from] : job >= 2 ? this.map.marks[job_to] : null; }

  /** Where directions lead: a place picked on the map, or else the job when the player is driving. */
  goal() { if (this.picked) return this.picked; const m = this.target(); return m && this.sim.game.in_car ? { x: m.rx * M, z: m.rz * M, name: m.n } : null; }

  /** Picks the landmark or the spot on a road nearest to (x, z). */
  pick(x, z, within = 0) {
    let mark = null, d = within; for (const m of this.map.marks) { const e = Math.min(Math.hypot(m.x * M - x, m.z * M - z), Math.hypot(m.rx * M - x, m.rz * M - z)); if (e < d) { d = e; mark = m; } }
    if (mark) this.picked = { x: mark.rx * M, z: mark.rz * M, name: mark.n }; else { const p = this.route.snap(x, z); this.picked = { x: p.x, z: p.z, name: p.street || 'the place you picked' }; }
  }

  roadsIn(x0, z0, x1, z1) { const s = this.roads.size, out = new Set(); for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++) for (let j = Math.floor(z0 / s); j <= Math.floor(z1 / s); j++) for (const r of this.roads.at(i, j) ?? []) out.add(r); return [...out]; }

  /** The ground, buildings, railway and roads between two corners, in metres. `zoom` is pixels for a metre. */
  paint(g, x0, z0, x1, z1, zoom) {
    const { map } = this, path = (p, from = 0) => { g.beginPath(); for (let i = from; i < p.length; i += 2) g[i === from ? 'moveTo' : 'lineTo'](p[i] * M, p[i + 1] * M); }, thin = 1 / zoom;
    g.fillStyle = '#33412f'; g.fillRect(x0, z0, x1 - x0, z1 - z0);
    g.fillStyle = '#4b6b3c'; for (const p of map.pitches) { path(p); g.fill(); }
    if (zoom > 0.55) {
      const S = map.side; if (this.tiles.size > 160) this.tiles.clear(); g.fillStyle = '#5b6458'; g.beginPath();
      for (let i = Math.floor(x0 / S); i <= Math.floor(x1 / S); i++) for (let j = Math.floor(z0 / S); j <= Math.floor(z1 / S); j++) { const k = `${i},${j}`; let t = this.tiles.get(k); if (!t) this.tiles.set(k, t = map.tile(i, j).buildings); for (const b of t) { for (let n = 2; n < b.length; n += 2) g[n === 2 ? 'moveTo' : 'lineTo'](b[n] * M, b[n + 1] * M); g.closePath(); } }
      g.fill();
    }
    g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#1b211a'; g.lineWidth = Math.max(2, thin); g.setLineDash([5, 4]); for (const r of map.rails) { path(r); g.stroke(); } g.setLineDash([]);
    const roads = this.roadsIn(x0, z0, x1, z1).sort((a, b) => b.c - a.c);
    for (const extra of [3, 0]) { if (extra && zoom < 0.4) continue; for (const r of roads) { path(r.p); g.lineWidth = Math.max(r.w * M * 2 + extra, thin * (r.c < 2 ? 2.4 : r.c < 3 ? 1.6 : 0.7)); g.globalAlpha = zoom < 0.25 && r.c > 2 ? 0.6 : 1; g.strokeStyle = extra ? '#232a22' : r.d ? DIRT : ROAD[r.c]; g.stroke(); } }
    g.globalAlpha = 1;
  }

  /** The small map shows a part of this picture, which is painted again when the player nears its edge. */
  paintNear(x, z) { const g = this.near.c.getContext('2d'); this.near.x = x; this.near.z = z; g.setTransform(FINE, 0, 0, FINE, (NEARBY - x) * FINE, (NEARBY - z) * FINE); this.paint(g, x - NEARBY, z - NEARBY, x + NEARBY, z + NEARBY, FINE); }

  /** Screen pixels for one metre on the big map, when all of the city fits and now. */
  scale(c = this.$('bigmap')) { return Math.min(c.clientWidth / (this.hw * 2), c.clientHeight / (this.hh * 2)) * this.view.scale; }

  /** Map position of a click on the big map. */
  spot(e) { const c = this.$('bigmap'), r = c.getBoundingClientRect(), zoom = this.scale(c); return { x: this.view.x + (e.clientX - r.left - r.width / 2) / zoom, z: this.view.z + (e.clientY - r.top - r.height / 2) / zoom, px: 1 / zoom }; }

  /** Zooms the big map, and keeps what is under `e` (or the middle) where it is. */
  zoom(by, e) {
    const v = this.view, old = e && this.spot(e); v.scale = Math.max(1, Math.min(MAX_ZOOM, v.scale * by));
    if (e) { const now = this.spot(e); this.pan(old.x - now.x, old.z - now.z); } else this.pan(0, 0);
  }

  /** Moves the big map, but never past the edge of the city. */
  pan(dx, dz) {
    const v = this.view, mx = this.hw * (1 - 1 / v.scale), mz = this.hh * (1 - 1 / v.scale);
    v.x = Math.max(-mx, Math.min(mx, v.x + dx)); v.z = Math.max(-mz, Math.min(mz, v.z + dz));
  }

  /** Street names along their streets, each where it is longest, and never on top of each other. */
  names(g, px, half, high) {
    const taken = []; g.textBaseline = 'middle'; g.font = `600 ${11 * px}px "Archivo", sans-serif`;
    for (const r of this.roadsIn(this.view.x - half, this.view.z - high, this.view.x + half, this.view.z + high).sort((a, b) => a.c - b.c)) {
      if (!r.n) continue; let best = null;
      for (let i = 0; i + 3 < r.p.length; i += 2) { const ax = r.p[i] * M, az = r.p[i + 1] * M, dx = r.p[i + 2] * M - ax, dz = r.p[i + 3] * M - az, x = ax + dx / 2, z = az + dz / 2, d = Math.hypot(dx, dz); if (Math.abs(x - this.view.x) < half && Math.abs(z - this.view.z) < high && (!best || d > best.d)) best = { x, z, d, turn: Math.atan2(dz, dx) }; }
      if (!best) continue; const room = g.measureText(r.n).width / 2; if (taken.some((t) => Math.hypot(t.x - best.x, t.z - best.z) < (t.n === r.n ? 260 * px : t.room + room))) continue; taken.push({ ...best, room, n: r.n });
      let { turn } = best; if (Math.abs(turn) > Math.PI / 2) turn += Math.PI; g.save(); g.translate(best.x, best.z); g.rotate(turn); g.lineWidth = 3 * px; g.strokeStyle = '#f5efdf'; g.fillStyle = '#1b211a'; g.strokeText(r.n, 0, 0); g.fillText(r.n, 0, 0); g.restore();
    }
    g.textBaseline = 'alphabetic';
  }

  guide(dt) {
    const g = this.sim.game, goal = this.goal(), nav = this.$('nav');
    if (this.picked && Math.hypot(this.picked.x - g.x, this.picked.z - g.z) < 12) { this.say('You have arrived', this.picked.name, 3); this.picked = null; }
    if (!goal) { this.route.clear(); nav.hidden = true; return; }
    this.route.update(g.x, g.z, g.h, goal, dt); const n = this.route.next(), d = n.distance, on = n.street ? ` onto ${n.street}` : ''; nav.hidden = false;
    this.text('way', n.kind === 'left' ? `Turn left${on}` : n.kind === 'right' ? `Turn right${on}` : n.kind === 'uturn' ? 'Turn round' : d < 60 ? `${goal.name} is just ahead` : `Straight on to ${goal.name}`);
    this.text('far', n.kind === 'uturn' && !d ? 'You are going the wrong way' : d < 15 ? 'Now' : `in ${far(d)}`);
    if (this.arrow !== n.kind) { this.arrow = n.kind; this.sign(n.kind); }
  }

  sign(kind) {
    const g = this.$('turn').getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 112, 112); g.translate(56, 56); if (kind === 'right') g.scale(-1, 1);
    g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 13; g.lineJoin = 'round'; g.beginPath(); const head = (x, y, a) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, -24); g.lineTo(21, 4); g.lineTo(-21, 4); g.fill(); g.restore(); };
    if (kind === 'arrive') { g.moveTo(0, 44); g.lineTo(0, -16); g.stroke(); head(0, -18, 0); } else if (kind === 'uturn') { g.moveTo(24, 42); g.lineTo(24, -8); g.arc(2, -8, 22, 0, Math.PI, true); g.lineTo(-20, 12); g.stroke(); head(-20, 14, Math.PI); } else { g.moveTo(22, 44); g.lineTo(22, 0); g.quadraticCurveTo(22, -14, 8, -14); g.lineTo(-16, -14); g.stroke(); head(-18, -14, -Math.PI / 2); }
  }

  hint(dt) {
    const car = this.sim.game.in_car; if (this.hinted !== car) { this.hinted = car; this.hintLeft = 20; this.$('hint').innerHTML = (car ? [['F', 'Get out'], ['Space', 'Handbrake'], ['R', 'Radio'], ['B', 'Next song'], ['Y', 'Map'], ['T', 'Menu'], ['K', 'All keys']] : [['F', 'Get in a car'], ['Shift', 'Run'], ['Y', 'Map'], ['T', 'Menu'], ['K', 'All keys']]).map(([k, t]) => `<span><b>${k}</b> ${t}</span>`).join(''); }
    this.hintLeft -= dt; this.$('hint').classList.toggle('off', this.hintLeft <= 0);
  }

  talk(p, answer) {
    const l = this.sim.game.in_car || !p.aboard ? p.line : null; this.$('talk').hidden = !l; if (!l || this.spoken === l.id) return; this.spoken = l.id;
    this.text('who', p.name); this.text('words', l.text); this.$('answers').replaceChildren(...(l.answers ?? []).map(([t], i) => { const b = document.createElement('button'), k = document.createElement('kbd'); k.textContent = i + 1; b.append(k, t); b.onclick = () => answer(i); return b; })); return l.text;
  }

  say(text, sub = '', seconds = 4) { this.$('say').textContent = text; this.$('saysub').textContent = sub; this.$('toast').classList.add('on'); this.said = seconds; }

  text(id, value) { const e = this.$(id); if (e.textContent !== value) e.textContent = value; }

  update(dt, yaw, station, song) {
    const g = this.sim.game, goal = this.target();
    if (this.said > 0 && (this.said -= dt) <= 0) this.$('toast').classList.remove('on');
    this.text('money', `K${Math.round(g.money).toLocaleString('en')}`); this.$('health').style.width = `${g.hp}%`;
    const car = g.in_car ? this.sim.car(g.car, 6) : 0; this.$('carbar').hidden = !g.in_car; this.$('carhp').style.width = `${car}%`;
    this.$('speedo').hidden = !g.in_car; this.text('speed', String(Math.round(Math.abs(g.speed) * 3.6))); this.text('radio', g.in_car ? station : ''); this.text('song', g.in_car ? song : '');
    this.text('street', this.street(g.x, g.z) || 'Ndola'); const stars = Math.floor(g.wanted); if (this.stars !== stars) { this.stars = stars; [...this.$('stars').children].forEach((s, i) => s.classList.toggle('on', i < stars)); }
    this.$('stars').classList.toggle('fade', stars > 0 && g.unseen > 1.5);
    const role = ROLES[g.role];
    if (goal) { const d = far(Math.hypot(goal.rx * M - g.x, goal.rz * M - g.z)); const right = g.in_car && role.fits(this.sim.car(g.car, 7)), away = right ? '' : ` · get back in your ${role.vehicle}`; this.text('job', (g.job === 1 ? role.pick : g.job === 3 ? role.next : role.drop).replace('{to}', goal.n)); this.text('jobinfo', g.job === 1 ? `${d}${away}` : g.job === 3 ? `${d} · ${g.aboard} on board · ${g.job_t > 0 ? `${Math.ceil(g.job_t)} s to be on time` : 'running late'}${away}` : `${d} · ${Math.max(0, Math.ceil(g.job_t))} s · pays K${Math.round(g.job_pay)}${away}`); this.$('jobinfo').classList.toggle('late', g.job === 2 && g.job_t < 15); }
    this.guide(dt); this.hint(dt); this.draw(this.$('mini'), yaw, false);
  }

  draw(c, yaw, big) {
    const g = c.getContext('2d'), game = this.sim.game, dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr); if (!w) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const zoom = big ? this.scale(c) * dpr : w / 300, turn = big ? 0 : yaw + Math.PI, cx = big ? this.view.x : game.x, cz = big ? this.view.z : game.z;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#33412f'; g.fillRect(0, 0, w, h); g.translate(w / 2, h / 2); g.rotate(turn); g.scale(zoom, zoom); g.translate(-cx, -cz);
    g.imageSmoothingQuality = 'high'; const half = w / zoom / 2, high = h / zoom / 2;
    if (!big) { if (Math.hypot(cx - this.near.x, cz - this.near.z) > NEARBY - 230) this.paintNear(cx, cz); g.drawImage(this.near.c, this.near.x - NEARBY, this.near.z - NEARBY, NEARBY * 2, NEARBY * 2); } else if (zoom > COARSE * 1.6) this.paint(g, cx - half, cz - high, cx + half, cz + high, zoom); else g.drawImage(this.sheet, -this.hw, -this.hh, this.hw * 2, this.hh * 2);
    const px = 1 / zoom * dpr, r = this.route; if (r.goal) { g.lineCap = g.lineJoin = 'round'; for (const [width, color] of [[7.5, '#062a45'], [4.5, '#3db2ff']]) { g.beginPath(); const p = r.spot(r.s); g.moveTo(p.x, p.z); for (const q of r.points) if (q.s > r.s) g.lineTo(q.x, q.z); g.lineWidth = width * px; g.strokeStyle = color; g.stroke(); } }
    const dot = (x, z, r, fill) => { g.beginPath(); g.arc(x, z, r * px, 0, 7); g.fillStyle = fill; g.fill(); g.lineWidth = 1.5 * px; g.strokeStyle = '#111'; g.stroke(); };
    for (let i = 0; i < 46; i++) if (this.sim.car(i, 9) === 3) dot(this.sim.car(i, 0), this.sim.car(i, 1), 4.5, Math.floor(performance.now() / 180) % 2 ? '#ff4b3a' : '#4b86ff');
    if (big) for (const s of this.sim.stops) { const q = zoom / dpr > 0.3 ? 6 : 3; g.fillStyle = '#1f6fc4'; g.strokeStyle = '#fff'; g.lineWidth = 1.2 * px; g.beginPath(); g.roundRect(s.x - q * px, s.z - q * px, q * 2 * px, q * 2 * px, 1.5 * px); g.fill(); g.stroke(); }
    if (big && zoom / dpr > 0.3) for (const l of this.sim.plan.lights) dot(l.x, l.z, 2.6, '#e2443a');
    if (big) { g.textAlign = 'center'; if (zoom / dpr > 0.9) this.names(g, px, w / zoom / 2, h / zoom / 2); g.font = `600 ${11 * px}px "Archivo", sans-serif`; const taken = [], chosen = this.picked?.name;
      for (const m of this.map.marks) dot(m.x * M, m.z * M, 3, '#e9e4d6');
      // Far out, the names of the compounds and suburbs come before the single places.
      if (zoom / dpr < 0.5) { g.font = `700 ${13 * px}px "Archivo", sans-serif`; for (const a of this.map.areas) { const x = a.x * M, z = a.z * M, half = g.measureText(a.n).width / 2 + 3 * px; taken.push([x - half, z - 8 * px, x + half, z + 8 * px]); g.lineWidth = 3.5 * px; g.strokeStyle = '#1b211a'; g.fillStyle = '#ffd98a'; g.textBaseline = 'middle'; g.strokeText(a.n, x, z); g.fillText(a.n, x, z); } g.textBaseline = 'alphabetic'; g.font = `600 ${11 * px}px "Archivo", sans-serif`; }
      for (const m of [...this.map.marks].sort((a, b) => (b.n === chosen) - (a.n === chosen))) { const x = m.x * M, z = m.z * M, half = g.measureText(m.n).width / 2 + 3 * px, box = [x - half, z - 18 * px, x + half, z - 4 * px]; if (taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue; taken.push(box); g.lineWidth = 3 * px; g.strokeStyle = '#1b211a'; g.fillStyle = '#fff'; g.strokeText(m.n, x, z - 7 * px); g.fillText(m.n, x, z - 7 * px); } }
    if (game.own && !(game.in_car && game.car === game.own - 1)) dot(this.sim.car(game.own - 1, 0), this.sim.car(game.own - 1, 1), 5, '#7be08a');
    const pin = (p, fill) => { let { x, z } = p; if (!big) { const d = Math.hypot(x - cx, z - cz), max = 134; if (d > max) { x = cx + (x - cx) / d * max; z = cz + (z - cz) / d * max; } } dot(x, z, big ? 7 : 6, fill); };
    const job = this.target(); if (job) pin({ x: job.rx * M, z: job.rz * M }, '#ff9d2e'); if (this.picked) pin(this.picked, '#3db2ff');
    g.save(); g.translate(game.x, game.z); g.rotate(-game.h + Math.PI); g.scale(px, px); g.beginPath(); g.moveTo(0, -9); g.lineTo(6.5, 7); g.lineTo(0, 3.5); g.lineTo(-6.5, 7); g.closePath(); g.fillStyle = '#fff'; g.strokeStyle = '#111'; g.lineWidth = 1.5; g.fill(); g.stroke(); g.restore();
  }
}
