// The parts of the city that never move: ground, roads, buildings, trees and lamps.
import * as THREE from 'three';
import * as T from './textures.js';
import { Squares } from './map.js';
import { placeStops } from './stops.js';
import { Furniture } from './furniture.js';
import { mergeGeometries } from './vendor/jsm/utils/BufferGeometryUtils.js';

const M = 0.1; // map units are decimetres

/** Collects triangles per material for one square of the city. */
class Mesher {
  constructor() { this.parts = new Map(); }
  part(material) { let p = this.parts.get(material); if (!p) this.parts.set(material, p = { material, pos: [], uv: [], col: [], nor: [], idx: [] }); return p; }
  build(materials, group, { shadow = true, order = {} } = {}) {
    for (const p of this.parts.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(p.col, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3));
      g.setIndex(p.idx);
      const m = new THREE.Mesh(g, materials[p.material]);
      m.castShadow = shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = order[p.material] ?? 0; group.add(m);
    }
  }
}

function quad(p, a, b, c, d, uv, colours, n) {
  const i = p.pos.length / 3;
  p.pos.push(...a, ...b, ...c, ...d);
  p.uv.push(...uv);
  for (const t of colours) p.col.push(...t);
  for (let k = 0; k < 4; k++) p.nor.push(...n);
  p.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

function triangle(p, a, b, c, scale, colour) {
  const i = p.pos.length / 3, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...n) || 1; n = n.map((k) => k / l);
  if (n[1] < 0) return triangle(p, a, c, b, scale, colour);
  // Sheets run down the slope.
  const s = Math.hypot(n[0], n[2]) > 0.05 ? [n[2], -n[0]] : [1, 0], sl = Math.hypot(...s), ax = s[0] / sl, az = s[1] / sl;
  for (const q of [a, b, c]) { p.pos.push(...q); p.nor.push(...n); p.col.push(...colour); p.uv.push((q[0] * ax + q[2] * az) * scale, (-q[0] * az + q[2] * ax) * scale); }
  p.idx.push(i, i + 1, i + 2);
}

const rgb = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const shade = (c, k) => c.map((v) => v * k);
const HOUSE = ['#f3e6cf', '#e9d3ad', '#f1efe8', '#d9b48a', '#e4c9b8', '#cfd8c4', '#e8dfc2', '#c98f6a'].map(rgb);
const TOWN = ['#e8e2d6', '#d8cbb4', '#c9d0d4', '#e6d2b8', '#bfae98', '#dde0dc', '#d9a884'].map(rgb);
const SHED = ['#c9ced2', '#9fb3c2', '#c7b8a0', '#a9b8a4'].map(rgb);
const ROOF = ['#8c3b2b', '#a4452f', '#7a8288', '#9aa2a6', '#3f6b52', '#36557a', '#6e3a2c', '#b0764a'].map(rgb);

function building(mesh, b, rnd) {
  const [style, floors] = b, pts = [];
  for (let i = 2; i < b.length; i += 2) pts.push([b[i] * M, b[i + 1] * M]);
  const n = pts.length, cx = pts.reduce((s, p) => s + p[0], 0) / n, cz = pts.reduce((s, p) => s + p[1], 0) / n;
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const colour = pick([HOUSE, TOWN, SHED][style]), floor = style === 2 ? 4 : 3.2, height = floors * floor;
  const wall = (material, a, c, y0, y1, bays, offset, v0, v1, foot) => {
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, nx = -(c[1] - a[1]) / len, nz = (c[0] - a[0]) / len;
    const u0 = bays ? offset / 4 : 0.01, u1 = bays ? (offset + bays) / 4 : 0.03, low = shade(colour, foot ? 0.62 : 1);
    quad(mesh.part(material), [a[0], y0, a[1]], [a[0], y1, a[1]], [c[0], y1, c[1]], [c[0], y0, c[1]],
      [u1, v0, u1, v1, u0, v1, u0, v0], [low, colour, colour, low], [-nx, 0, -nz]);
  };
  for (let i = 0; i < n; i++) {
    const a = pts[i], c = pts[(i + 1) % n], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const bays = len < 2 ? 0 : Math.max(1, Math.round(len / 3.4)), offset = Math.floor(rnd() * 4), row = Math.floor(rnd() * 4) / 4;
    if (style === 1) {
      wall('shop', a, c, 0, floor, bays, offset, row, row + 0.25, true);
      if (floors > 1) wall('office', a, c, floor, height, bays, offset, row, row + (floors - 1) / 4, false);
      wall('concrete', a, c, height, height + 0.7, 0, 0, 0, 0.2, false);
    } else wall(style ? 'shed' : 'house', a, c, 0, height, bays, offset, 0, floors / 4, true);
  }
  const contour = pts.map((p) => new THREE.Vector2(p[0], p[1]));
  const cap = (material, ring, y, scale, tint) => {
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(ring.map((p) => new THREE.Vector2(p[0], p[1])), [])) {
      triangle(mesh.part(material), [ring[i][0], y, ring[i][1]], [ring[j][0], y, ring[j][1]], [ring[k][0], y, ring[k][1]], scale, tint);
    }
  };
  if (style === 1) { cap('concrete', pts, height + 0.05, 0.25, [0.62, 0.6, 0.57]); return; }
  const tint = pick(ROOF), p = mesh.part('iron'), area = Math.abs(THREE.ShapeUtils.area(contour)), sign = THREE.ShapeUtils.area(contour) > 0 ? 1 : -1;
  // Move each corner along its two walls' normals: outward for the eaves, inward for the ridge.
  const offset = (d) => pts.map((q, i) => {
    const a = pts[(i + n - 1) % n], c = pts[(i + 1) % n], l1 = Math.hypot(q[0] - a[0], q[1] - a[1]) || 1, l2 = Math.hypot(c[0] - q[0], c[1] - q[1]) || 1;
    const n1 = [(q[1] - a[1]) / l1 * sign, -(q[0] - a[0]) / l1 * sign], n2 = [(c[1] - q[1]) / l2 * sign, -(c[0] - q[0]) / l2 * sign];
    const k = d / Math.max(0.45, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [q[0] + (n1[0] + n2[0]) * k, q[1] + (n1[1] + n2[1]) * k];
  });
  const eaves = offset(0.55);
  if (n === 4 && area < 900) {
    const e = eaves.map((q) => [q[0], height, q[1]]), l0 = Math.hypot(e[1][0] - e[0][0], e[1][2] - e[0][2]), l1 = Math.hypot(e[2][0] - e[1][0], e[2][2] - e[1][2]);
    const r = l0 >= l1 ? e : [e[1], e[2], e[3], e[0]], long = Math.max(l0, l1), short = Math.min(l0, l1), top = height + Math.min(3, short * 0.26);
    const mid = (a, c) => [(a[0] + c[0]) / 2, 0, (a[2] + c[2]) / 2], m1 = mid(r[3], r[0]), m2 = mid(r[1], r[2]), inset = Math.min(0.5, short / 2 / long);
    const g1 = [m1[0] + (m2[0] - m1[0]) * inset, top, m1[2] + (m2[2] - m1[2]) * inset], g2 = [m2[0] + (m1[0] - m2[0]) * inset, top, m2[2] + (m1[2] - m2[2]) * inset];
    triangle(p, r[0], r[1], g2, 0.5, tint); triangle(p, r[0], g2, g1, 0.5, tint);
    triangle(p, r[2], r[3], g1, 0.5, tint); triangle(p, r[2], g1, g2, 0.5, tint);
    triangle(p, r[3], r[0], g1, 0.5, tint); triangle(p, r[1], r[2], g2, 0.5, tint);
  } else {
    const inner = offset(-Math.min(1.4, Math.sqrt(area) * 0.12)), top = height + 0.75;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = [eaves[i][0], height, eaves[i][1]], c = [eaves[j][0], height, eaves[j][1]], d = [inner[j][0], top, inner[j][1]], f = [inner[i][0], top, inner[i][1]];
      triangle(p, a, c, d, 0.5, tint); triangle(p, a, d, f, 0.5, tint);
    }
    cap('iron', inner, top, 0.5, tint);
  }
}

/** A flat strip along a polyline, with mitred corners: only the pieces that `list` names. */
function ribbon(mesh, material, pts, half, y, vscale, list) {
  const n = pts.length, white = [1, 1, 1]; let sofar = 0, done = 0;
  const edge = (i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(n - 1, i + 1)];
    const d1 = i ? [b[0] - a[0], b[1] - a[1]] : [c[0] - b[0], c[1] - b[1]], d2 = i < n - 1 ? [c[0] - b[0], c[1] - b[1]] : d1;
    const l1 = Math.hypot(...d1) || 1, l2 = Math.hypot(...d2) || 1, n1 = [d1[1] / l1, -d1[0] / l1], n2 = [d2[1] / l2, -d2[0] / l2];
    const k = half / Math.max(0.6, 1 + n1[0] * n2[0] + n1[1] * n2[1]), ox = (n1[0] + n2[0]) * k, oz = (n1[1] + n2[1]) * k;
    return [[b[0] + ox, y, b[1] + oz], [b[0] - ox, y, b[1] - oz]];
  };
  const p = mesh.part(material);
  for (const i of list ?? pts.keys()) {
    if (i >= n - 1) continue; while (done < i) { sofar += Math.hypot(pts[done + 1][0] - pts[done][0], pts[done + 1][1] - pts[done][1]); done++; }
    const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]), v0 = sofar * vscale, v1 = (sofar + len) * vscale, [l0, r0] = edge(i), [l1, r1] = edge(i + 1);
    quad(p, l0, r0, r1, l1, [0, v0, 1, v0, 1, v1, 0, v1], [white, white, white, white], [0, 1, 0]);
  }
}

function disc(mesh, material, x, z, r, y) {
  const p = mesh.part(material), i = p.pos.length / 3, N = 20;
  for (let k = 0; k <= N; k++) {
    const a = k / N * Math.PI * 2, px = k ? Math.cos(a) * r : 0, pz = k ? Math.sin(a) * r : 0;
    p.pos.push(x + px, y, z + pz); p.nor.push(0, 1, 0); p.col.push(1, 1, 1); p.uv.push(0.3 + px * 0.02, pz / 12);
    if (k) p.idx.push(i, i + (k % N) + 1, i + k);
  }
}

const pairs = (list) => { const out = []; for (let i = 0; i < list.length; i += 2) out.push([list[i] * M, list[i + 1] * M]); return out; };

/** What lies in each square: pieces of road and rail, junctions, pitches. */
function sortByTile(map) {
  const S = map.side, tiles = new Squares(S), get = (x, z) => { const i = Math.floor(x / S), j = Math.floor(z / S); let t = tiles.at(i, j); if (!t) { tiles.add(i, j, { roads: new Map(), rails: new Map(), discs: [], pitches: [] }); t = tiles.at(i, j); } return t[0]; };
  const pieces = (kind, k, p) => { for (let i = 0; i + 3 < p.length; i += 2) { const into = get(p[i] * M, p[i + 1] * M)[kind], l = into.get(k); if (l) l.push(i / 2); else into.set(k, [i / 2]); } };
  map.roads.forEach((r, k) => pieces('roads', k, r.p)); map.rails.forEach((r, k) => pieces('rails', k, r));
  const degree = new Uint8Array(map.nodes.length / 2), widest = new Float32Array(degree.length), gravel = new Uint8Array(degree.length).fill(1);
  for (const [a, b, half, , road] of map.links) for (const i of [a, b]) { degree[i]++; widest[i] = Math.max(widest[i], half * M); if (!map.roads[road].d) gravel[i] = 0; }
  degree.forEach((d, i) => { if (d > 2) { const x = map.nodes[i * 2] * M, z = map.nodes[i * 2 + 1] * M; get(x, z).discs.push([x, z, widest[i] * 1.12, gravel[i]]); } });
  for (const p of map.pitches) get(p[0] * M, p[1] * M).pitches.push(p);
  return tiles;
}

/** Paints where the ground of one square is grass and where it is bare red earth: worn beside roads and houses. */
const MASK = 128, EDGE = 8; // pixels, and how many of them lie outside the square so that neighbours meet
function groundMask(map, i, j, near, crowd) {
  const S = map.side, c = document.createElement('canvas'), g = c.getContext('2d'), k = (MASK - EDGE * 2) / S; c.width = c.height = MASK;
  // Crowded compounds are trodden earth, suburbs are lawns: blended from corner to corner.
  const base = document.createElement('canvas'); base.width = base.height = 2; const b = base.getContext('2d');
  for (const [p, q] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { let n = 0; for (const [u, v] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) n += crowd(i + p + u, j + q + v); b.fillStyle = `rgba(255,255,255,${Math.min(0.62, n / 4 / 190)})`; b.fillRect(p, q, 1, 1); }
  g.fillStyle = '#000'; g.fillRect(0, 0, MASK, MASK); g.imageSmoothingEnabled = true; g.drawImage(base, 0, 0, MASK, MASK);
  g.setTransform(k, 0, 0, k, EDGE - i * S * k, EDGE - j * S * k); g.lineCap = g.lineJoin = 'round';
  const path = (p, from = 0) => { g.beginPath(); for (let n = from; n < p.length; n += 2) g[n === from ? 'moveTo' : 'lineTo'](p[n] * M, p[n + 1] * M); };
  g.strokeStyle = 'rgba(255,255,255,.75)'; for (const t of near.sorted) for (const [r, list] of t.roads) { const q = map.roads[r]; g.lineWidth = q.w * M * 2 + 6; g.beginPath(); for (const n of list) { g.moveTo(q.p[n * 2] * M, q.p[n * 2 + 1] * M); g.lineTo(q.p[n * 2 + 2] * M, q.p[n * 2 + 3] * M); } g.stroke(); }
  g.fillStyle = 'rgba(255,255,255,.55)'; g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 7; for (const h of near.buildings) { path(h, 2); g.closePath(); g.fill(); g.stroke(); }
  g.fillStyle = '#000'; for (const t of near.sorted) for (const p of t.pitches) { path(p); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
}

/**
 * The city in squares: those near the player are built, one each frame, and far ones are taken away.
 * `plan` is what junctions.js found out about the roads.
 */
export function buildCity(map, scene, plan) {
  const group = new THREE.Group(), glow = T.glow(), night = [], S = map.side;
  scene.add(group);

  // Ground: grass and soil blended by a painted mask, at two scales so that no tiling shows.
  const grassMap = T.texture(T.grass()), soilMap = T.texture(T.soil()), groundBumps = T.bumps(T.soil(), 1.4);
  const ground = (mask, extra) => {
    const m = new THREE.MeshStandardMaterial({ map: grassMap, normalMap: groundBumps, roughness: 1, ...extra });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { soilMap: { value: soilMap }, maskMap: { value: mask?.t ?? null }, corner: { value: new THREE.Vector3(mask?.x ?? 0, mask?.z ?? 0, mask ? 1 : 0) } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround; uniform sampler2D soilMap, maskMap; uniform vec3 corner;')
        .replace('#include <map_fragment>', `
          vec3 far = texture2D(map, vGround / 61.0).rgb, farSoil = texture2D(soilMap, vGround / 47.0).rgb;
          vec3 g = texture2D(map, vGround / 5.0).rgb * (far * 1.5 + 0.55), e = texture2D(soilMap, vGround / 6.0).rgb * (farSoil * 1.3 + 0.55);
          float m = corner.z > 0.5 ? texture2D(maskMap, (vGround - corner.xy) * ${((MASK - EDGE * 2) / S / MASK).toFixed(8)} + ${(EDGE / MASK).toFixed(8)}).r : 0.1;
          m = smoothstep(0.28, 0.62, m + (texture2D(soilMap, vGround / 9.0).r - 0.55) * 0.5 + (texture2D(soilMap, vGround / 233.0).r - 0.5) * 0.9);
          diffuseColor.rgb *= mix(g, e, m);`);
    };
    return m;
  };
  const floor = (size, cuts, repeat) => { const g = new THREE.PlaneGeometry(size, size, cuts, cuts).rotateX(-Math.PI / 2); g.attributes.uv.array.forEach((_, i, a) => { a[i] *= repeat; }); return g; };
  // Far away, one wide sheet that goes along with the player; near, a square with its own mask on top.
  const plane = new THREE.Mesh(floor(7168, 70, 1400), ground(null)); plane.receiveShadow = true; plane.renderOrder = -20; plane.position.y = -0.02; group.add(plane);
  const square = floor(S, 6, S / 5.12).translate(S / 2, 0, S / 2);

  // Roads are layers on the ground: small ones first, then main roads, then junctions. They are drawn
  // straight after the ground and before all else, so they need no depth test, which could not tell
  // surfaces this close apart.
  const onTop = { depthWrite: false, depthFunc: THREE.AlwaysDepth };
  const flat = (canvas, extra) => new THREE.MeshStandardMaterial({ map: T.texture(canvas), normalMap: T.bumps(canvas, 1.1), roughness: 0.86, vertexColors: true, ...onTop, ...extra });
  const plain = T.asphalt(null), two = T.asphalt('two-way'), one = T.asphalt('one-way'), soil = T.soil();
  const roadMats = { path: flat(soil, { color: 0xd8b79a, roughness: 1 }), plain: flat(plain), two: flat(two), one: flat(one), main: flat(two), junction: flat(plain), kerb: flat(T.concrete()), ballast: flat(T.concrete(), { color: 0x9a8f86 }), pitch: flat(T.grass(), { color: 0xa9c890 }) };
  const order = { pitch: -16, ballast: -15, kerb: -14, path: -13.5, plain: -13, two: -12, one: -12, main: -11, junction: -10 };

  const mats = {};
  for (const style of ['house', 'office', 'shop', 'shed']) {
    const t = T.facade(style);
    mats[style] = new THREE.MeshStandardMaterial({ map: t.map, roughnessMap: t.roughnessMap, metalnessMap: t.metalnessMap, metalness: 1, roughness: 1, emissiveMap: t.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, side: THREE.DoubleSide });
    night.push([mats[style], style === 'shop' ? 1.5 : 1]);
  }
  const ironCanvas = T.iron();
  mats.iron = new THREE.MeshStandardMaterial({ map: T.texture(ironCanvas), normalMap: T.bumps(ironCanvas, 2.2), roughness: 0.55, metalness: 0.35, vertexColors: true, side: THREE.DoubleSide });
  mats.concrete = new THREE.MeshStandardMaterial({ map: T.texture(T.concrete()), roughness: 0.95, vertexColors: true, side: THREE.DoubleSide });
  mats.steel = new THREE.MeshStandardMaterial({ color: 0x8d8a86, roughness: 0.35, metalness: 0.9, vertexColors: true });

  const sorted = sortByTile(map), none = { roads: new Map(), rails: new Map(), discs: [], pitches: [] }, lists = new Map(), key = (i, j) => `${i},${j}`;
  /** The buildings and trees of a square, kept while it is near. */
  const contents = (i, j) => { const k = key(i, j); let t = lists.get(k); if (!t) lists.set(k, t = map.tile(i, j)); return t; };

  const raise = (i, j) => {
    const g = new THREE.Group(), here = sorted.at(i, j)?.[0] ?? none, rnd = T.random((i + 500) * 1009 + j), roads = new Mesher(), mesh = new Mesher(), around = { sorted: [], buildings: [] };
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const t = sorted.at(i + a, j + b)?.[0]; if (t) around.sorted.push(t); const own = !a && !b, x0 = (i * S - 12) / M, x1 = (i * S + S + 12) / M, z0 = (j * S - 12) / M, z1 = (j * S + S + 12) / M; for (const h of contents(i + a, j + b).buildings) if (own || (h[2] > x0 && h[2] < x1 && h[3] > z0 && h[3] < z1)) around.buildings.push(h); }
    const mask = groundMask(map, i, j, around, (a, b) => contents(a, b).buildings.length), sheet = new THREE.Mesh(square, ground({ t: mask, x: i * S, z: j * S }, onTop));
    sheet.position.set(i * S, -0.015, j * S); sheet.receiveShadow = true; sheet.renderOrder = -19; g.add(sheet);
    for (const [k, list] of here.roads) {
      const r = map.roads[k], pts = pairs(r.p), half = r.w * M;
      if (r.c < 3 && !r.d) ribbon(roads, 'kerb', pts, half + 2, 0.005, 0.25, list);
      ribbon(roads, r.d ? 'path' : r.c === 4 ? 'plain' : r.o ? 'one' : r.c < 2 ? 'main' : 'two', pts, half, 0.01, 1 / 12, list);
    }
    for (const [x, z, r, gravel] of here.discs) disc(roads, gravel ? 'path' : 'junction', x, z, r, 0.012);
    for (const p of here.pitches) { const ring = pairs(p); for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(ring.map((q) => new THREE.Vector2(...q)), [])) triangle(roads.part('pitch'), [ring[a][0], 0.005, ring[a][1]], [ring[b][0], 0.005, ring[b][1]], [ring[c][0], 0.005, ring[c][1]], 0.15, [1, 1, 1]); }
    for (const [k, list] of here.rails) {
      const line = pairs(map.rails[k]); ribbon(roads, 'ballast', line, 1.7, 0.006, 0.3, list);
      for (const side of [-0.55, 0.55]) ribbon(mesh, 'steel', line.map((p, n, all) => { const a = all[Math.max(0, n - 1)], c = all[Math.min(all.length - 1, n + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [p[0] + (c[1] - a[1]) / l * side, p[1] - (c[0] - a[0]) / l * side]; }), 0.05, 0.14, 1, list);
    }
    roads.build(roadMats, g, { shadow: false, order });
    for (const b of contents(i, j).buildings) building(mesh, b, rnd);
    mesh.build(mats, g); group.add(g); return { g, mask, sheet, i, j };
  };
  const clear = (t) => { group.remove(t.g); t.mask.dispose(); t.sheet.material.dispose(); for (const m of t.g.children) if (m.geometry !== square) m.geometry.dispose(); };

  const standing = new Map(); let wait = [], from = '', spread = 0;
  /** Builds what is missing near (x, z), nearest first: all that the player stands among, and then one square a frame. */
  const stream = (x, z, range, all) => {
    const ci = Math.floor(x / S), cj = Math.floor(z / S), at = `${ci},${cj}`;
    const gap = (i, j) => Math.hypot(Math.max(0, i * S - x, x - i * S - S), Math.max(0, j * S - z, z - j * S - S));
    if (at !== from || range !== spread) {
      from = at; spread = range; wait = []; const n = Math.ceil(range / S) + 1;
      for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) if (gap(i, j) < range && !standing.has(key(i, j))) wait.push([gap(i, j), i, j]);
      wait.sort((a, b) => a[0] - b[0]);
      for (const [k, t] of standing) if (gap(t.i, t.j) > range + S) { clear(t); standing.delete(k); }
      for (const k of lists.keys()) { const [i, j] = k.split(',').map(Number); if (gap(i, j) > range + S * 3) lists.delete(k); }
      plane.position.x = Math.round(x / 102.4) * 102.4; plane.position.z = Math.round(z / 102.4) * 102.4;
    }
    let built = 0; while (wait.length && (all || !built || wait[0][0] < 90)) { const [, i, j] = wait.shift(); standing.set(key(i, j), raise(i, j)); built++; }
    return wait.length;
  };

  shelters(placeStops(map), group, night);
  const furniture = new Furniture(plan, group), trees = new Trees(map, group, plan, contents), lamps = new Lamps(map, group, glow);
  return {
    stream, glow, standing,
    update(x, z, dark, time, reach, range, light) { stream(x, z, range); furniture.update(x, z, light); trees.update(x, z, time, reach); lamps.update(x, z, dark, reach); for (const [m, k] of night) m.emissiveIntensity = dark * k; },
  };
}

/** A shelter with a bench and a sign at every passenger stop. In a shelter's own space z faces the road. */
function shelters(stops, group, night) {
  const box = (w, h, d, x, y, z, rx = 0) => new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), tube = (r, h, x, y, z) => new THREE.CylinderGeometry(r, r, h, 12).translate(x, y, z);
  const sign = document.createElement('canvas'); sign.width = 512; sign.height = 96; const c = sign.getContext('2d'); c.fillStyle = '#0b4a78'; c.fillRect(0, 0, 512, 96); c.fillStyle = '#fff'; c.font = '800 58px Archivo, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('PASSENGER STOP', 256, 52, 480);
  const steel = new THREE.MeshStandardMaterial({ color: 0x3e4a50, roughness: 0.4, metalness: 0.7 }), roof = new THREE.MeshStandardMaterial({ color: 0x0f6a3e, roughness: 0.45, metalness: 0.2 }), wood = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.8 }), slab = new THREE.MeshStandardMaterial({ color: 0xa7a298, roughness: 0.95 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xa8c8d2, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }), board = new THREE.MeshStandardMaterial({ map: T.texture(sign, false), emissive: 0xffffff, emissiveMap: T.texture(sign, false), emissiveIntensity: 0, roughness: 0.5 }); night.push([board, 0.9]);
  const parts = [
    [slab, [box(4.4, 0.14, 2.5, 0, 0.07, 0)]],
    [steel, [...[-1.9, 1.9].flatMap((x) => [tube(0.045, 2.5, x, 1.35, -0.75), tube(0.045, 2.34, x, 1.27, 0.55)]), box(3.8, 0.05, 0.05, 0, 0.5, -0.75), box(3.8, 0.05, 0.05, 0, 2.1, -0.75), ...[-1.2, 0, 1.2].map((x) => box(0.05, 0.42, 0.3, x, 0.35, -0.42)), tube(0.04, 3.1, 2.55, 1.55, 0.8)]],
    [roof, [box(4.3, 0.09, 1.95, 0, 2.58, -0.05, 0.1), box(4.3, 0.2, 0.05, 0, 2.47, 0.92)]],
    [wood, [-0.54, -0.41, -0.28].map((z) => box(3.1, 0.045, 0.11, 0, 0.58, z))],
    [glass, [box(3.7, 1.5, 0.015, 0, 1.3, -0.75), box(0.015, 1.5, 1.0, -1.9, 1.3, -0.15)]],
    [board, [new THREE.PlaneGeometry(1.9, 0.36).translate(0, 2.47, 0.95), new THREE.PlaneGeometry(1.0, 0.19).translate(2.55, 2.9, 0.85), new THREE.PlaneGeometry(1.0, 0.19).rotateY(Math.PI).translate(2.55, 2.9, 0.75)]],
  ];
  const o = new THREE.Object3D();
  for (const [material, list] of parts) { const mesh = new THREE.InstancedMesh(mergeGeometries(list), material, stops.length); stops.forEach((s, i) => { o.position.set(s.x, 0, s.z); o.rotation.y = s.h; o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); }); mesh.castShadow = material !== glass && material !== board; mesh.receiveShadow = true; mesh.frustumCulled = false; group.add(mesh); }
}

/** Trees near the player, as instances of three models. */
class Trees {
  constructor(map, group, plan, contents) {
    this.time = { value: 0 }; this.at = [1e9, 1e9]; this.kinds = []; this.contents = contents; this.side = map.side; this.sorted = new WeakMap();
    const rnd = T.random(808), N = 1500, stops = placeStops(map);
    // Places that must stay clear: stops, robots and roundabouts.
    this.clear = new Squares(50); for (const [list, r] of [[stops, 5.5], [plan.lights, 9], [plan.rings, 1]]) for (const s of list) { const size = r + (s.r ?? 0); this.clear.cover(s.x - size, s.z - size, s.x + size, s.z + size, [s.x, s.z, size]); }
    const bark = new THREE.MeshStandardMaterial({ color: 0x6b5442, roughness: 1 });
    ['mango', 'jacaranda', 'flame'].forEach((name, k) => {
      const [crown, trunk] = treeModel(k, rnd);
      const leaf = new THREE.MeshStandardMaterial({ map: T.texture(T.leaves(name), true, false), alphaTest: 0.45, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.8 });
      const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leaf.map, alphaTest: 0.45 });
      const sway = (s) => {
        s.uniforms.time = this.time;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float time;').replace('#include <begin_vertex>', `#include <begin_vertex>
          float w = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
          transformed += vec3(sin(time * 1.3 + w + position.y), 0.35 * sin(time * 2.1 + w + position.x * 2.0), cos(time * 1.1 + w + position.z)) * 0.012 * position.y;`);
      };
      leaf.onBeforeCompile = (s) => {
        sway(s);
        // Thin leaves let sunlight through, so light the back as well as the front.
        // Leaves between the camera and the player thin out, so that trees never hide the view.
        s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
          .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
            float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
            if (smoothstep(4.0, 8.5, length(vViewPosition)) < grain) discard;`);
      };
      depth.onBeforeCompile = sway;
      const make = (g, m) => { const mesh = new THREE.InstancedMesh(g, m, N); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0; group.add(mesh); return mesh; };
      const c = make(crown, leaf); c.customDepthMaterial = depth;
      this.kinds.push([c, make(trunk, bark), N]);
    });
  }
  update(x, z, time, reach) {
    this.time.value = time;
    if (Math.hypot(x - this.at[0], z - this.at[1]) < 25 && reach === this.reach) return;
    this.at = [x, z]; this.reach = reach;
    const o = new THREE.Object3D(), all = [[], [], []], S = this.side;
    for (let i = Math.floor((x - reach) / S); i <= Math.floor((x + reach) / S); i++) for (let j = Math.floor((z - reach) / S); j <= Math.floor((z + reach) / S); j++) {
      const t = this.contents(i, j); let kinds = this.sorted.get(t);
      if (!kinds) {
        this.sorted.set(t, kinds = [[], [], []]); const rnd = T.random((i + 500) * 733 + j * 7);
        for (let k = 0; k < t.trees.length; k += 2) { const a = t.trees[k] * M, b = t.trees[k + 1] * M, r = rnd(), tree = [a, b, 0.75 + rnd() * 0.65, rnd() * 6.28]; if (![...this.clear.near(a, b, 0)].some((c) => Math.hypot(a - c[0], b - c[1]) < c[2])) kinds[r < 0.62 ? 0 : r < 0.88 ? 1 : 2].push(tree); }
      }
      kinds.forEach((l, k) => { for (const t of l) { const d = Math.hypot(t[0] - x, t[1] - z); if (d < reach) all[k].push([d, t]); } });
    }
    this.kinds.forEach(([crown, trunk, max], k) => {
      let n = 0; const near = all[k].sort((a, b) => a[0] - b[0]);
      for (const [, t] of near) {
        if (n >= max) break;
        o.position.set(t[0], 0, t[1]); o.rotation.y = t[3]; o.scale.setScalar(t[2]); o.updateMatrix();
        crown.setMatrixAt(n, o.matrix); trunk.setMatrixAt(n++, o.matrix);
      }
      for (const m of [crown, trunk]) { m.count = n; m.instanceMatrix.needsUpdate = true; }
    });
  }
}

function treeModel(kind, rnd) {
  const [height, wide, tall, cards, size] = [[4.4, 2.9, 2.3, 85, 2.1], [5.2, 3.6, 1.7, 80, 2.2], [4.6, 4.0, 1.3, 80, 2.2]][kind];
  const pos = [], nor = [], uv = [], idx = [], q = new THREE.Quaternion(), v = new THREE.Vector3();
  for (let i = 0; i < cards; i++) {
    const a = rnd() * 6.283, u = rnd() * 1.75 - 0.75, r = Math.sqrt(Math.max(0, 1 - u * u)) * (0.62 + rnd() * 0.38);
    const c = [Math.cos(a) * r * wide, height + u * tall, Math.sin(a) * r * wide], base = pos.length / 3;
    q.setFromEuler(new THREE.Euler(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28));
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      v.set(sx, sy, 0).multiplyScalar(size / 2).applyQuaternion(q);
      pos.push(c[0] + v.x, c[1] + v.y, c[2] + v.z); uv.push((sx + 1) / 2, (sy + 1) / 2);
      v.set((c[0] + v.x) / wide, (c[1] + v.y - height + 0.4) / tall, (c[2] + v.z) / wide).normalize(); nor.push(v.x, v.y, v.z);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const crown = new THREE.BufferGeometry();
  crown.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); crown.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); crown.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); crown.setIndex(idx);
  const trunk = new THREE.CylinderGeometry(0.13, 0.3, height, 8, 4).translate(0, height / 2, 0), p = trunk.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.sin(y * 0.9) * 0.14); p.setZ(i, p.getZ(i) + Math.cos(y * 0.7) * 0.1 - 0.1); }
  trunk.computeVertexNormals();
  return [crown, trunk];
}

/** Street lamps on the main roads, with a pool of light on the ground at night. */
class Lamps {
  constructor(map, group, glow) {
    this.all = []; this.at = [1e9, 1e9];
    for (const r of map.roads) {
      if (r.c > 2) continue;
      const pts = pairs(r.p); let left = 12, side = 1;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [a, b] = [pts[i], pts[i + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        while (left < len) {
          const t = left / len, nx = (b[1] - a[1]) / len * side, nz = -(b[0] - a[0]) / len * side, off = r.w * M + 1.1;
          this.all.push([a[0] + (b[0] - a[0]) * t + nx * off, a[1] + (b[1] - a[1]) * t + nz * off, Math.atan2(-nx, -nz)]);
          left += 32; side = -side;
        }
        left -= len;
      }
    }
    const N = this.max = 420, metal = new THREE.MeshStandardMaterial({ color: 0x6f7576, roughness: 0.5, metalness: 0.6 });
    const pole = new THREE.CylinderGeometry(0.06, 0.11, 7.4, 8).translate(0, 3.7, 0), arm = new THREE.CylinderGeometry(0.04, 0.05, 1.9, 6).rotateX(Math.PI / 2 - 0.12).translate(0, 7.4, 0.9);
    this.head = new THREE.MeshStandardMaterial({ color: 0xd8d4c8, emissive: 0xffc070, emissiveIntensity: 0, roughness: 0.4 });
    this.pool = new THREE.MeshBasicMaterial({ map: glow, color: 0xffa850, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16, fog: false });
    this.meshes = [[pole, metal], [arm, metal], [new THREE.BoxGeometry(0.28, 0.12, 0.62).translate(0, 7.5, 1.9), this.head], [new THREE.PlaneGeometry(19, 19).rotateX(-Math.PI / 2).translate(0, 0.03, 2.4), this.pool]].map(([g, m]) => {
      const mesh = new THREE.InstancedMesh(g, m, N); mesh.frustumCulled = false; mesh.castShadow = m === metal; mesh.count = 0; if (m === this.pool) { mesh.renderOrder = 2; } group.add(mesh); return mesh;
    });
  }
  update(x, z, dark, reach) {
    this.head.emissiveIntensity = dark * 5; this.pool.opacity = dark * 0.55; this.meshes[3].visible = dark > 0.02;
    if (Math.hypot(x - this.at[0], z - this.at[1]) < 20 && reach === this.reach) return;
    this.at = [x, z]; this.reach = reach;
    const o = new THREE.Object3D(); let n = 0;
    for (const [d, l] of this.all.map((l) => [Math.hypot(l[0] - x, l[1] - z), l]).filter((l) => l[0] < reach * 1.2).sort((a, b) => a[0] - b[0])) {
      if (n >= this.max || d < 0) break;
      o.position.set(l[0], 0, l[1]); o.rotation.y = l[2]; o.updateMatrix(); for (const m of this.meshes) m.setMatrixAt(n, o.matrix); n++;
    }
    for (const m of this.meshes) { m.count = n; m.instanceMatrix.needsUpdate = true; }
  }
}
