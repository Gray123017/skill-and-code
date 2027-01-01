// Car bodies as curved shells. A shell is a row of cross-sections from tail to nose; each section runs
// from the left sill, over the top, to the right sill. Glass, pillars and roof are parts of one cabin
// shell, so they always meet. z points forward, y up, metres.
import * as THREE from 'three';

/** Smooth curve through [[z, value], ...] with no overshoot. */
function curve(points) {
  const n = points.length, d = [], m = [];
  for (let i = 0; i + 1 < n; i++) d.push((points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]));
  return (z) => {
    if (z <= points[0][0]) return points[0][1]; if (z >= points[n - 1][0]) return points[n - 1][1];
    let i = 0; while (z > points[i + 1][0]) i++; const [a, p] = points[i], [b, q] = points[i + 1], h = b - a, t = (z - a) / h;
    return p * (1 + 2 * t) * (1 - t) ** 2 + h * m[i] * t * (1 - t) ** 2 + q * t * t * (3 - 2 * t) + h * m[i + 1] * t * t * (t - 1);
  };
}

/** A sheet from f(u, v) => [x, y, z] with shared, smooth normals. */
function sheet(f, us, vs, flip = false) {
  const pos = [], idx = [], w = vs.length;
  for (const u of us) for (const v of vs) pos.push(...f(u, v));
  for (let i = 0; i + 1 < us.length; i++) for (let j = 0; j + 1 < w; j++) { const a = i * w + j, b = a + 1, c = a + w, d = c + 1; idx.push(...(flip ? [a, b, c, b, d, c] : [a, c, b, b, c, d])); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
const box = (w, h, d, x, y, z, rx = 0, ry = 0) => new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).translate(x, y, z);
const pod = (w, h, d, x, y, z, ry = 0) => new THREE.SphereGeometry(0.5, 18, 12).scale(w, h, d).rotateY(ry).translate(x, y, z);
const both = (f) => [f(1), f(-1)];

/**
 * spec: z0, z1 (tail, nose), half (half width), belt and roof as curves [[z, y], ...], cabin [z0, z1],
 * pillars (z of the posts between doors), wheels [rear, front].
 */
export function carBody(spec) {
  const { z0, z1, half, wheels, cabin, sill = 0.27 } = spec, belt = curve(spec.belt), roof = curve(spec.roof), R = 0.42;
  // Seen from above, both ends are rounded.
  const wide = (z) => { const e = z > 0 ? (z - (z1 - 0.85)) / 0.85 : ((z0 + 0.7) - z) / 0.7; return half * (1 - (z > 0 ? 0.2 : 0.13) * Math.max(0, e) ** 2.4); };
  const low = (z) => { let y = sill; for (const w of wheels) { const d = Math.abs(z - w); if (d < R) y = Math.max(y, 0.33 + Math.sqrt(R * R - d * d) * 0.98); } return y; };
  // v from -1 to 1: up the side to the shoulder at |v| = 0.5, then over the top to the middle.
  const hull = (z, v) => {
    const a = Math.abs(v), s = Math.sign(v) || 1, w = wide(z), top = belt(z), bottom = Math.min(low(z), top - 0.12); let x, y;
    if (a >= 0.5) { const t = (1 - a) / 0.5, k = (bottom - sill) / (top - sill) * (1 - t) + t; y = bottom + (top - 0.075 - bottom) * t; x = w * (0.955 + 0.06 * Math.sin(Math.min(1, k * 1.15) * Math.PI) ** 0.9 - 0.035 * k * k) + (k > 0.66 && k < 0.8 ? 0.008 : 0); } else { const t = a / 0.5, r = Math.sin(t * Math.PI / 2); x = (w * 0.92) * (t < 0.86 ? t / 0.86 * 0.935 : 0.935 + 0.065 * Math.sin((t - 0.86) / 0.14 * Math.PI / 2)); y = top + 0.022 * (1 - r) - (t > 0.86 ? 0.075 * (1 - Math.cos((t - 0.86) / 0.14 * Math.PI / 2)) : 0); }
    return [x * s, y, z];
  };
  const zs = [...new Set([...steps(z0, z1, 64), ...wheels.flatMap((w) => steps(w - R, w + R, 20)), ...wheels.flatMap((w) => [w - R - 0.004, w + R + 0.004])])].filter((z) => z >= z0 && z <= z1).sort((a, b) => a - b);
  const vs = [...steps(-1, -0.5, 9), ...steps(-0.49, -0.42, 4), ...steps(-0.3, 0.3, 6), ...steps(0.42, 0.49, 4), ...steps(0.5, 1, 9)];
  // Rounded end caps close the shell below the bonnet and the boot.
  const cap = (z, out) => sheet((t, v) => { const p = hull(z, v), y = Math.max(0, 1 - t); return [p[0] * (0.1 + 0.9 * Math.sqrt(1 - (1 - y) ** 2 * 0.999)), sill + 0.05 + (p[1] - sill - 0.05) * (0.06 + 0.94 * y), z + out * 0.09 * Math.sin(t * Math.PI / 2)]; }, steps(0, 1, 8), vs, out < 0);
  const body = [sheet(hull, zs, vs), cap(z1, 1), cap(z0, -1)];

  // Cabin: |v| from 1 (sill of the window) to 0.42 (edge of the roof) to 0 (middle of the roof).
  const EDGE = 0.42, shell = (lift) => (z, v) => {
    const a = Math.abs(v), s = Math.sign(v) || 1, base = belt(z) - 0.03, top = Math.max(base + 0.002, roof(z)), rise = top - base, full = Math.min(1, rise / 0.42), w = wide(z) * 0.9; let x, y;
    const edge = w - 0.28 * rise * (spec.upright ?? 1);
    if (a > EDGE) { const t = (1 - a) / (1 - EDGE), b = Math.sin(t * Math.PI) * 0.018 * full; x = w + (edge - w) * t + b; y = base + (rise - 0.045 * full) * t; } else { const t = a / EDGE; x = edge * (t < 0.85 ? t / 0.85 * 0.95 : 0.95 + 0.05 * Math.sin((t - 0.85) / 0.15 * Math.PI / 2)); y = top + 0.03 * full * (1 - t * t) - (t > 0.85 ? 0.045 * full * (1 - Math.cos((t - 0.85) / 0.15 * Math.PI / 2)) : 0); }
    return [(x + lift * 0.8) * s, y + lift * (a > EDGE ? 0.5 : 1), z + (z > (cabin[0] + cabin[1]) / 2 ? lift * 0.6 : -lift * 0.6)];
  };
  const [c0, c1] = cabin, cz = steps(c0, c1, 56), cv = [...steps(-1, -EDGE, 8), ...steps(-0.405, -0.357, 3), ...steps(-0.24, 0.24, 6), ...steps(0.357, 0.405, 3), ...steps(EDGE, 1, 8)];
  const glass = [sheet(shell(0), cz, cv)], skin = shell(0.014), [r0, r1] = spec.top;
  body.push(sheet(skin, steps(r0, r1, 24), [...steps(-0.5, -EDGE, 2), ...cv.filter((v) => Math.abs(v) < EDGE), ...steps(EDGE, 0.5, 2)]));
  // Posts: along both edges of the windscreen and back window, and between the doors.
  for (const s of [1, -1]) {
    const rail = (a, b) => body.push(sheet((z, v) => skin(z, v * s), steps(a, b, 18), steps(0.35, 0.52, 5), s < 0)); rail(r1 - 0.02, c1); rail(c0, r0 + 0.02);
    for (const [z, w] of spec.pillars) body.push(sheet((q, v) => skin(q, v * s), steps(z - w, z + w, 2), steps(EDGE, 1, 8), s < 0));
  }

  const sides = (y, z, out = 0) => { let v = 0.5; for (let q = 0.5; q <= 1; q += 0.01) if (hull(z, q)[1] >= y) v = q; return hull(z, v)[0] + out; };
  const trim = [], chrome = [], head = [], tail = [], nose = z1 + 0.07, rear = z0 - 0.07, hood = belt(z1 - 0.1), boot = belt(z0 + 0.06), bar = (z, y, h, k) => sheet((v, t) => { const x = v * wide(z > 0 ? z1 : z0) * 0.99; return [x, y + h * (Math.cos(t * Math.PI) / 2), z + k * (Math.sin(t * Math.PI) * 0.1 - Math.abs(v) ** 3 * 0.16)]; }, steps(-1, 1, 20), steps(0, 1, 6), k < 0);
  // Bumpers, grille, lamps.
  trim.push(bar(z1 + 0.02, 0.4, 0.2, 1), bar(z0 - 0.02, 0.42, 0.2, -1), box(half * 1.05, hood > 0.95 ? 0.17 : 0.11, 0.06, 0, hood - 0.2, nose), box(half * 0.9, 0.1, 0.05, 0, 0.44, z1 + 0.12));
  for (let i = -1; i <= 1; i++) chrome.push(box(half * 1.02, 0.012, 0.02, 0, hood - 0.2 + i * 0.042, nose + 0.035)); chrome.push(pod(0.09, 0.09, 0.03, 0, hood - 0.2, nose + 0.05));
  head.push(...both((s) => pod(0.4, 0.13, 0.17, s * half * 0.68, hood - 0.2, z1 + 0.005, s * 0.42)), ...both((s) => pod(0.1, 0.07, 0.05, s * half * 0.66, 0.42, z1 + 0.085)));
  tail.push(...both((s) => pod(spec.tall ? 0.16 : 0.36, spec.tall ? 0.36 : 0.14, 0.14, s * half * 0.76, boot - 0.2, z0 - 0.01, -s * 0.36)));
  // Arch rims and dark wheel wells, mirrors, handles, door gaps, sills, wipers.
  for (const w of wheels) for (const s of [1, -1]) { trim.push(new THREE.CylinderGeometry(R - 0.015, R - 0.015, 0.34, 20, 1).rotateZ(Math.PI / 2).translate(s * (half - 0.25), 0.34, w)); trim.push(new THREE.TorusGeometry(R + 0.005, 0.018, 6, 22, Math.PI * 0.96).rotateY(Math.PI / 2).translate(s * (sides(0.7, w + R * 0.2) - 0.004), 0.35, w)); }
  const mz = c1 - (spec.mirror ?? 0.62); for (const s of [1, -1]) { trim.push(pod(0.2, 0.14, 0.12, s * (half + 0.1), belt(mz) + 0.09, mz), box(0.12, 0.03, 0.05, s * (half - 0.0), belt(mz) + 0.03, mz)); chrome.push(box(0.14, 0.09, 0.006, s * (half + 0.1), belt(mz) + 0.09, mz - 0.061)); }
  const gaps = [...spec.pillars.map(([z]) => z), ...(spec.doors ?? [])];
  for (const s of [1, -1]) { for (const z of gaps) trim.push(sheet((q, y) => [s * (sides(y, z) + 0.004), y, q], [z - 0.007, z + 0.007], steps(Math.max(low(z), sill) + 0.04, belt(z) - 0.09, 10), s < 0)); for (const z of spec.handles) chrome.push(pod(0.035, 0.035, 0.2, s * (sides(belt(z) - 0.16, z) + 0.012), belt(z) - 0.16, z)); trim.push(box(0.05, 0.1, wheels[1] - wheels[0] - R * 2.1, s * (half * 0.95), sill + 0.02, (wheels[0] + wheels[1]) / 2)); }
  for (const x of [0.28, -0.36]) trim.push(box(0.5, 0.012, 0.02, x, belt(c1 - 0.06) + 0.035, c1 - 0.1, 0, 0.08));
  trim.push(box(half * 1.7, 0.1, z1 - z0 - 0.7, 0, sill + 0.03, 0)); chrome.push(new THREE.CylinderGeometry(0.035, 0.035, 0.2, 10).rotateX(Math.PI / 2).translate(-half * 0.55, 0.26, rear));
  return { body, glass, trim, chrome, head, tail, lamps: [[half * 0.8, hood - 0.2, z1 - 0.1], [half * 0.86, boot - (spec.tall ? 0.42 : 0.2), z0 + 0.02]], z0, z1, half, top: roof((r0 + r1) / 2), wheels, plate: [0.47, z0 - 0.125], box };
}

/** Hatchback, minibus, pickup, police, saloon, taxi and motorbike, in the order of `kind` in ../physics.blood. */
export function bodies() {
  const saloon = { z0: -2.2, z1: 2.15, half: 0.87, wheels: [-1.33, 1.32], cabin: [-1.78, 1.12], top: [-0.92, 0.2], belt: [[-2.2, 0.9], [-2.05, 0.99], [-1.4, 1.0], [0.9, 0.95], [1.4, 0.92], [1.95, 0.8], [2.15, 0.68]], roof: [[-1.78, 0.95], [-1.3, 1.26], [-0.9, 1.4], [-0.35, 1.45], [0.15, 1.42], [0.6, 1.2], [1.12, 0.9]], pillars: [[-0.3, 0.045], [-1.12, 0.03]], doors: [0.72], handles: [-0.1, -0.98] };
  const hatch = { ...saloon, z0: -1.95, z1: 1.95, half: 0.85, wheels: [-1.22, 1.22], cabin: [-1.86, 1.12], top: [-1.5, 0.22], belt: [[-1.95, 0.84], [-1.85, 0.98], [-1.0, 0.99], [0.9, 0.95], [1.3, 0.93], [1.78, 0.8], [1.95, 0.68]], roof: [[-1.86, 0.97], [-1.68, 1.28], [-1.45, 1.45], [-0.5, 1.52], [0.15, 1.48], [0.62, 1.23], [1.12, 0.91]], pillars: [[-0.34, 0.045], [-1.18, 0.05]], handles: [-0.14, -1.0], tall: true };
  const bus = { ...saloon, z0: -2.4, z1: 2.3, half: 0.93, wheels: [-1.5, 1.45], cabin: [-2.36, 2.06], top: [-2.16, 1.3], upright: 0.5, belt: [[-2.4, 1.0], [-2.3, 1.12], [1.5, 1.1], [1.9, 1.05], [2.18, 0.93], [2.3, 0.78]], roof: [[-2.36, 1.1], [-2.26, 1.75], [-2.05, 1.95], [0, 2.02], [1.15, 1.98], [1.42, 1.88], [1.74, 1.5], [2.06, 0.98]], pillars: [[-1.55, 0.05], [-0.65, 0.05], [0.3, 0.06]], doors: [1.22], handles: [0.42, -0.5], tall: true, mirror: 0.62 };
  const pickup = { ...saloon, z0: -2.45, z1: 2.3, half: 0.92, wheels: [-1.5, 1.48], cabin: [-0.72, 1.34], top: [-0.5, 0.42], belt: [[-2.45, 0.98], [-2.35, 1.04], [0.9, 1.06], [1.5, 1.04], [2.1, 0.94], [2.3, 0.78]], roof: [[-0.72, 1.0], [-0.62, 1.45], [-0.45, 1.66], [0, 1.72], [0.38, 1.68], [0.8, 1.42], [1.34, 1.0]], pillars: [[-0.38, 0.04]], doors: [0.86], handles: [-0.14], tall: true, sill: 0.34 };
  const list = [hatch, bus, pickup, saloon, saloon, saloon].map(carBody);
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), tray = list[2];
  tray.trim.push(box(1.5, 0.03, 1.55, 0, 1.075, -1.55)); tray.body.push(box(0.1, 0.1, 1.7, 0.8, 1.1, -1.56), box(0.1, 0.1, 1.7, -0.8, 1.1, -1.56), box(1.66, 0.1, 0.08, 0, 1.1, -2.38));
  tray.chrome.push(...[0.72, -0.72].map((x) => new THREE.CylinderGeometry(0.03, 0.03, 0.5, 10).translate(x, 1.34, -0.86)), new THREE.CylinderGeometry(0.03, 0.03, 1.46, 10).rotateZ(Math.PI / 2).translate(0, 1.59, -0.86));
  return [...list, motorbike()];
}

const bar = (a, b, r) => { const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), g = new THREE.CylinderGeometry(r, r, d.length(), 10); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); };

function motorbike() {
  const body = [pod(0.3, 0.3, 0.62, 0, 0.86, 0.14), pod(0.24, 0.2, 0.5, 0, 0.78, -0.62), pod(0.17, 0.07, 0.55, 0, 0.7, 0.72), pod(0.26, 0.3, 0.22, 0, 0.98, 0.62)];
  const trim = [pod(0.3, 0.13, 0.8, 0, 0.94, -0.36), pod(0.3, 0.36, 0.42, 0, 0.5, 0.06), box(0.26, 0.22, 0.34, 0, 0.44, -0.1), ...both((s) => pod(0.13, 0.07, 0.07, s * 0.36, 1.12, 0.42)), ...both((s) => box(0.16, 0.03, 0.07, s * 0.2, 0.36, -0.12)), box(0.02, 0.1, 0.2, 0, 0.62, -0.95)];
  // A box for parcels behind the seat.
  trim.push(box(0.46, 0.4, 0.42, 0, 1.18, -0.82));
  const chrome = [...both((s) => bar([s * 0.1, 0.34, 0.74], [s * 0.1, 1.06, 0.46], 0.025)), bar([-0.36, 1.12, 0.42], [0.36, 1.12, 0.42], 0.016), ...both((s) => bar([s * 0.1, 0.34, -0.66], [s * 0.1, 0.8, -0.5], 0.024)), bar([-0.15, 0.36, 0.05], [-0.16, 0.42, -0.95], 0.045), ...both((s) => bar([s * 0.3, 1.13, 0.42], [s * 0.38, 1.34, 0.4], 0.008)), ...both((s) => pod(0.13, 0.09, 0.03, s * 0.39, 1.36, 0.4))];
  return { body, glass: [pod(0.24, 0.24, 0.03, 0, 1.2, 0.62)], trim, chrome, head: [pod(0.19, 0.17, 0.1, 0, 0.98, 0.73)], tail: [pod(0.16, 0.07, 0.06, 0, 0.84, -0.9)], lamps: [[0.24, 0.98, 0.6], [0.2, 0.84, -0.86]], z0: -1.05, z1: 1.05, half: 0.35, top: 1.3, wheels: [-0.66, 0.74], plate: [0.6, -0.98], box };
}

/** Somebody who rides the motorbike: clothes, skin and helmet. */
export function rider() {
  const limb = (a, b, r) => [bar(a, b, r), pod(r * 2, r * 2, r * 2, ...a), pod(r * 2, r * 2, r * 2, ...b)];
  return {
    cloth: [pod(0.42, 0.62, 0.28, 0, 1.33, -0.24), ...both((s) => limb([s * 0.2, 1.52, -0.18], [s * 0.34, 1.24, 0.08], 0.055)).flat(), ...both((s) => limb([s * 0.34, 1.24, 0.08], [s * 0.34, 1.14, 0.36], 0.045)).flat()],
    dark: [pod(0.36, 0.26, 0.34, 0, 1.02, -0.3), ...both((s) => limb([s * 0.13, 1.0, -0.24], [s * 0.21, 0.82, 0.16], 0.08)).flat(), ...both((s) => limb([s * 0.21, 0.82, 0.16], [s * 0.19, 0.42, -0.08], 0.062)).flat(), ...both((s) => pod(0.1, 0.1, 0.27, s * 0.19, 0.4, -0.02))],
    helmet: [pod(0.28, 0.31, 0.32, 0, 1.8, -0.14)], visor: [pod(0.22, 0.12, 0.1, 0, 1.79, 0.0)],
  };
}
