// What the rules of the road look like: robots, stop and give-way lines, roundabout islands and humps.
// Everything here is placed by junctions.js, which also tells the traffic what to do.
import * as THREE from 'three';
import * as T from './textures.js';
import { mergeGeometries } from './vendor/jsm/utils/BufferGeometryUtils.js';
import { HUMP } from './junctions.js';
import { Squares } from './map.js';

const join = (list) => mergeGeometries(list.map((g) => { const c = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(c.attributes)) if (!['position', 'normal', 'uv'].includes(k)) c.deleteAttribute(k); return c; }));
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), tube = (r, h, x, y, z) => new THREE.CylinderGeometry(r, r, h, 12).translate(x, y, z);

/** Instances of one shape, each at [x, y, z, heading]. */
function many(group, geometry, material, places, shadow = true) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, places.length)), o = new THREE.Object3D();
  places.forEach(([x, y, z, h], i) => { o.position.set(x, y, z); o.rotation.y = h; o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); });
  mesh.count = places.length; mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.frustumCulled = false; group.add(mesh); return mesh;
}

/** Instances of one shape all over the city, of which only those near the player are drawn. Each place may also have a width and a depth. */
class Near {
  constructor(group, geometry, material, places, { shadow = true, order = 0 } = {}) {
    this.squares = new Squares(NEAR); for (const p of places) this.squares.put(p[0], p[2], p);
    let most = 1; for (const k of this.squares.all.keys()) { const i = Math.floor(k / 8192) - 4096, j = k % 8192 - 4096; let n = 0; for (let a = -2; a < 3; a++) for (let b = -2; b < 3; b++) n += this.squares.at(i + a, j + b)?.length ?? 0; most = Math.max(most, n); }
    const m = this.mesh = new THREE.InstancedMesh(geometry, material, most); m.count = 0; m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; m.renderOrder = order; group.add(m);
  }
  show(i, j) {
    let n = 0; for (let a = -2; a < 3; a++) for (let b = -2; b < 3; b++) for (const [x, y, z, h, w = 1, d = 1] of this.squares.at(i + a, j + b) ?? []) { O.position.set(x, y, z); O.rotation.set(0, h, 0); O.scale.set(w, 1, d); O.updateMatrix(); this.mesh.setMatrixAt(n++, O.matrix); }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const NEAR = 160, O = new THREE.Object3D();

/** A round or three-cornered sign, drawn on a canvas. */
function sign(draw) { const c = document.createElement('canvas'); c.width = c.height = 128; draw(c.getContext('2d')); return new THREE.MeshStandardMaterial({ map: T.texture(c, true, false), alphaTest: 0.5, roughness: 0.5, side: THREE.DoubleSide }); }

const LIT = [0xff2a1a, 0xffa81a, 0x2dff6a].map((c) => new THREE.Color(c).multiplyScalar(4)), DARK = [0x2a0806, 0x2a1c06, 0x062a10].map((c) => new THREE.Color(c));

export class Furniture {
  constructor(plan, group) {
    this.plan = plan; this.near = []; const near = (...a) => this.near.push(new Near(group, ...a));
    // Paint lies flat on the road like the road itself: see city.js.
    const flat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, depthWrite: false, depthFunc: THREE.AlwaysDepth });
    const strips = { stop: [], yield: [], zebra: [] };
    for (const l of plan.lines) {
      // Traffic keeps left, so the line covers the left half, or all of a one-way street.
      const width = l.oneway ? l.half * 2 - 0.5 : l.half - 0.35, mid = l.oneway ? 0 : l.half / 2, left = [Math.cos(l.h), -Math.sin(l.h)], on = [Math.sin(l.h), Math.cos(l.h)];
      const put = (list, along, across, w, d) => list.push([l.x + on[0] * along + left[0] * across, l.z + on[1] * along + left[1] * across, l.h, w, d]);
      if (l.kind === 'stop') { put(strips.stop, 0, mid, width, 0.4); for (let x = -l.half + 0.5; x <= l.half - 0.3; x += 1) put(strips.zebra, 1.9, x, 0.5, 2.2); } else for (let x = mid - width / 2 + 0.35; x < mid + width / 2; x += 0.9) put(strips.yield, 0, x, 0.55, 0.3);
    }
    const unit = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), white = flat(0xe9e6da);
    near(unit, white, [...strips.stop, ...strips.yield, ...strips.zebra].map(([x, z, h, w, d]) => [x, 0.015, z, h, w, d]), { shadow: false, order: -9.5 });

    // Robots stand on the left, just past the stop line, and face the driver.
    const pole = new THREE.MeshStandardMaterial({ color: 0x3b4044, roughness: 0.5, metalness: 0.6 }), black = new THREE.MeshStandardMaterial({ color: 0x0c0e0f, roughness: 0.6 }), yellow = new THREE.MeshStandardMaterial({ color: 0xd9a514, roughness: 0.6 });
    this.robots = plan.lights.map((l) => ({ ...l, at: [l.x + Math.sin(l.h) * 1.2 + Math.cos(l.h) * (l.half + 0.75), 0, l.z + Math.cos(l.h) * 1.2 - Math.sin(l.h) * (l.half + 0.75), l.h + Math.PI] }));
    const spots = this.robots.map((r) => r.at);
    many(group, join([tube(0.07, 3.2, 0, 1.6, 0), tube(0.14, 0.3, 0, 0.15, 0)]), pole, spots);
    many(group, join([box(0.36, 1.05, 0.24, 0, 3.15, 0), ...[3.5, 3.17, 2.84].map((y) => new THREE.CylinderGeometry(0.14, 0.14, 0.16, 16, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, y, 0.2))]), black, spots);
    many(group, join([box(0.56, 1.25, 0.03, 0, 3.15, -0.08)]), yellow, spots);
    this.lamps = [3.5, 3.17, 2.84].map((y) => { const m = many(group, new THREE.CircleGeometry(0.12, 20).translate(0, y, 0.13), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: true }), spots, false); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, spots.length) * 3), 3); return m; });
    this.shown = new Int8Array(spots.length).fill(-1);

    // Give-way signs.
    const giveWay = sign((c) => { c.lineJoin = 'round'; for (const [r, f] of [[58, '#c8201a'], [34, '#fff']]) { c.fillStyle = f; c.beginPath(); for (let i = 0; i < 3; i++) c.lineTo(64 + Math.sin(i * 2.0944) * r * 1.05, 56 + Math.cos(i * 2.0944) * r * 1.05); c.closePath(); c.fill(); } });
    const posts = plan.lines.filter((l) => l.kind === 'yield').map((l) => [l.x + Math.cos(l.h) * (l.half + 0.7), 0, l.z - Math.sin(l.h) * (l.half + 0.7), l.h + Math.PI]);
    near(tube(0.035, 2.2, 0, 1.1, 0), pole, posts); near(new THREE.PlaneGeometry(0.72, 0.72).translate(0, 2.15, 0.045), giveWay, posts);

    // Roundabouts: a raised, planted island with a striped kerb and arrows that point left.
    const grass = new THREE.MeshStandardMaterial({ map: T.texture(T.grass()), color: 0xb9d6a0, roughness: 1 }), stone = new THREE.MeshStandardMaterial({ map: T.texture(stripes(24)), roughness: 0.8 });
    const arrows = new THREE.MeshStandardMaterial({ map: T.texture(chevrons(), true, false), roughness: 0.5, side: THREE.DoubleSide });
    for (const r of plan.rings) {
      const size = Math.max(2, r.r - 0.5), kerb = new THREE.Mesh(new THREE.CylinderGeometry(size, size + 0.06, 0.24, 64, 1, true).translate(0, 0.12, 0), stone), top = new THREE.SphereGeometry(1, 48, 10, 0, 6.2832, 0, Math.PI / 2).scale(size, Math.min(1.1, size * 0.07), size).translate(0, 0.22, 0);
      const uv = top.attributes.uv, pos = top.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 5, pos.getZ(i) / 5);
      const hill = new THREE.Mesh(top, grass); for (const m of [kerb, hill]) { m.position.set(r.x, 0, r.z); m.castShadow = m.receiveShadow = true; group.add(m); }
      const boards = Array.from({ length: 4 }, (_, i) => { const a = i * Math.PI / 2 + 0.5; return [r.x + Math.sin(a) * (size - 0.8), 0.2, r.z + Math.cos(a) * (size - 0.8), a]; });
      many(group, new THREE.PlaneGeometry(1.9, 0.5).translate(0, 0.75, 0.04), arrows, boards); many(group, join([tube(0.04, 1, -0.7, 0.5, 0), tube(0.04, 1, 0.7, 0.5, 0)]), pole, boards);
      const bushes = Array.from({ length: Math.round(size * 1.2) }, (_, i) => { const a = i * 2.4, d = size * 0.55 * Math.sqrt(i / (size * 1.2)); return [r.x + Math.sin(a) * d, 0.3 + Math.min(1.1, size * 0.07) * (1 - (d / size) ** 2), r.z + Math.cos(a) * d, a]; });
      many(group, new THREE.IcosahedronGeometry(0.55, 2).scale(1, 0.75, 1), new THREE.MeshStandardMaterial({ color: 0x3f6b33, roughness: 1 }), bushes); many(group, new THREE.IcosahedronGeometry(0.16, 1).translate(0.2, 0.36, 0.1), new THREE.MeshStandardMaterial({ color: 0xe0592a, roughness: 0.8 }), bushes, false);
    }

    // Humps: a low rise with white arrows and a warning sign on each side.
    const rise = new THREE.PlaneGeometry(1, HUMP.reach * 2, 1, 14).rotateX(-Math.PI / 2), p = rise.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, HUMP.height * (0.5 + 0.5 * Math.cos(p.getZ(i) / HUMP.reach * Math.PI)) + 0.012); rise.computeVertexNormals();
    near(rise, new THREE.MeshStandardMaterial({ map: T.texture(humpPaint(), true, false), roughness: 0.85 }), plan.humps.map((q) => [q.x, 0, q.z, q.h, q.half * 2, 1]), { shadow: false, order: -9 });
    const warn = sign((c) => { c.lineJoin = 'round'; for (const [r, f] of [[60, '#c8201a'], [40, '#fff']]) { c.fillStyle = f; c.beginPath(); for (let i = 0; i < 3; i++) c.lineTo(64 + Math.sin(i * 2.0944 + Math.PI) * r * 1.05, 72 + Math.cos(i * 2.0944 + Math.PI) * r * 1.05); c.closePath(); c.fill(); } c.fillStyle = '#111'; c.beginPath(); c.moveTo(38, 88); c.quadraticCurveTo(64, 52, 90, 88); c.fill(); });
    const ahead = plan.humps.flatMap((q) => [1, -1].map((s) => [q.x - Math.sin(q.h) * 9 * s + Math.cos(q.h) * (q.half + 0.7) * s, 0, q.z - Math.cos(q.h) * 9 * s - Math.sin(q.h) * (q.half + 0.7) * s, q.h + (s > 0 ? Math.PI : 0)]));
    near(tube(0.035, 2.2, 0, 1.1, 0), pole, ahead); near(new THREE.PlaneGeometry(0.74, 0.74).translate(0, 2.15, 0.045), warn, ahead);
  }

  /** `light(phase, side)` gives what each robot shows: 0 red, 1 amber, 2 green. */
  update(x, z, light) {
    const i = Math.floor(x / NEAR), j = Math.floor(z / NEAR); if (i !== this.i || j !== this.j) { this.i = i; this.j = j; for (const n of this.near) n.show(i, j); }
    let changed = false;
    this.robots.forEach((r, i) => { const s = light(r.phase, r.side); if (this.shown[i] === s) return; this.shown[i] = s; changed = true; this.lamps.forEach((m, k) => m.setColorAt(i, s === k ? LIT[k] : DARK[k])); });
    if (changed) for (const m of this.lamps) m.instanceColor.needsUpdate = true;
  }
}

function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); return c; }
const stripes = (n) => canvas(1024, 16, (c) => { for (let i = 0; i < n * 2; i++) { c.fillStyle = i % 2 ? '#16181a' : '#e8e4d6'; c.fillRect(i * 1024 / n / 2, 0, 1024 / n / 2 + 1, 16); } });
const chevrons = () => canvas(256, 64, (c) => { c.fillStyle = '#f4f1e6'; c.fillRect(0, 0, 256, 64); c.strokeStyle = '#c8201a'; c.lineWidth = 16; for (let x = 20; x < 256; x += 48) { c.beginPath(); c.moveTo(x + 22, -4); c.lineTo(x, 32); c.lineTo(x + 22, 68); c.stroke(); } });
const humpPaint = () => canvas(256, 128, (c) => { c.fillStyle = '#3c3d3f'; c.fillRect(0, 0, 256, 128); c.fillStyle = '#e9e6da'; for (const [x, up] of [[40, 1], [104, 1], [152, 0], [216, 0]]) { c.beginPath(); if (up) { c.moveTo(x - 18, 122); c.lineTo(x, 70); c.lineTo(x + 18, 122); } else { c.moveTo(x - 18, 6); c.lineTo(x, 58); c.lineTo(x + 18, 6); } c.fill(); } });
