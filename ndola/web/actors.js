// Everything that moves: cars with turning wheels and working lights, and people who walk.
import * as THREE from 'three';
import { mergeGeometries } from './vendor/jsm/utils/BufferGeometryUtils.js';
import * as T from './textures.js';
import { CAR, PED, MODE, N_CARS, N_PEDS } from './sim.js';

const PAINT = [0xb3202a, 0xe9e9e6, 0x1d2a44, 0x9aa1a6, 0x17181a, 0x2f6d4d, 0xc79a3b, 0x3d74a8];

/** Rounds a side view, given as [z, y] points, out to a width. */
function solid(points, width, bevel = 0.09) {
  const s = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 6 });
  g.translate(0, 0, -(width - bevel * 2) / 2).rotateY(-Math.PI / 2);
  // Real cars narrow toward the roof and at both ends.
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - Math.max(0, p.getY(i) - 0.92) * 0.24) * (1 - 0.1 * Math.min(1, Math.abs(p.getZ(i)) / 2.3) ** 5));
  g.computeVertexNormals();
  return smooth(g);
}

/** Shares normals across shallow edges, so that panels look pressed and not folded. */
function smooth(g) {
  const p = g.attributes.position, n = g.attributes.normal, groups = new Map();
  for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; (groups.get(k) ?? groups.set(k, []).get(k)).push(i); }
  const old = n.array.slice();
  for (const list of groups.values()) for (const i of list) {
    let x = 0, y = 0, z = 0;
    for (const j of list) if (old[i * 3] * old[j * 3] + old[i * 3 + 1] * old[j * 3 + 1] + old[i * 3 + 2] * old[j * 3 + 2] > 0.55) { x += old[j * 3]; y += old[j * 3 + 1]; z += old[j * 3 + 2]; }
    const l = Math.hypot(x, y, z) || 1; n.setXYZ(i, x / l, y / l, z / l);
  }
  return g;
}

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
const join = (list) => mergeGeometries(list.map((g) => { const c = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(c.attributes)) if (!['position', 'normal'].includes(k)) c.deleteAttribute(k); return c; }));

/** Body, glass, trim, head lamps and tail lamps for each kind of car. z points forward. */
function models() {
  const lower = (z0, z1, hood, boot, a = 0) => [[z0, 0.36], [z0 - 0.03, 0.66], [z0 + 0.06, boot], [z0 + 0.7 + a, boot + 0.04], [z1 - 1.25, hood + 0.03], [z1 - 0.25, hood - 0.1], [z1, hood - 0.24], [z1 + 0.02, 0.4], [z1 - 0.1, 0.32],
    // Wheel arches.
    [z1 - 0.42, 0.32], [z1 - 0.5, 0.56], [z1 - 0.72, 0.7], [z1 - 0.94, 0.7], [z1 - 1.14, 0.56], [z1 - 1.22, 0.3], [z0 + 1.22, 0.3], [z0 + 1.14, 0.56], [z0 + 0.94, 0.7], [z0 + 0.72, 0.7], [z0 + 0.5, 0.56], [z0 + 0.42, 0.32]];
  const lamps = (z0, z1, y0, y1, w) => [join([box(0.42, 0.17, 0.1, w, y1, z1 + 0.09), box(0.42, 0.17, 0.1, -w, y1, z1 + 0.09)]), join([box(0.38, 0.17, 0.1, w, y0, z0 - 0.08), box(0.38, 0.17, 0.1, -w, y0, z0 - 0.08)])];
  const trim = (z0, z1, w, extra = []) => join([box(w * 2 + 0.02, 0.17, 0.12, 0, 0.42, z1 + 0.07), box(w * 2 + 0.02, 0.17, 0.12, 0, 0.42, z0 - 0.09), box(w * 2 - 0.7, 0.14, 0.08, 0, 0.62, z1 + 0.07), box(0.2, 0.13, 0.12, w + 0.06, 1.02, 0.72), box(0.2, 0.13, 0.12, -w - 0.06, 1.02, 0.72), ...[1, -1].flatMap((s) => [box(0.03, 0.035, 0.18, s * (w + 0.05), 0.86, -0.12), box(0.03, 0.035, 0.18, s * (w + 0.05), 0.86, -1.02), box(0.012, 0.5, 0.012, s * (w + 0.052), 0.66, 0.06), box(0.012, 0.44, 0.012, s * (w + 0.052), 0.7, -0.88), box(0.012, 0.44, 0.012, s * (w + 0.052), 0.7, 0.92)]), box(w * 2 - 0.3, 0.2, z1 - z0 - 2.4, 0, 0.32, 0), ...extra]);
  const car = (z0, z1, hood, boot, glass, roof, width, extra, a) => { const [head, tail] = lamps(z0 - 0.0, z1 - 0.02, boot - 0.16, hood - 0.27, width / 2 - 0.27); return { body: join([solid(lower(z0, z1, hood, boot, a), width), solid(roof, width - 0.3, 0.05)]), glass: solid(glass, width - 0.2, 0.07), trim: trim(z0, z1, width / 2 - 0.05, extra), head, tail, z0, z1, top: Math.max(...roof.map((p) => p[1])) }; };
  const saloon = [[-1.72, 0.92], [-1.12, 1.34], [0.18, 1.38], [1.0, 0.94]], hatch = [[-2.0, 0.95], [-1.72, 1.42], [0.1, 1.44], [0.98, 0.94]];
  const sedan = car(-2.2, 2.2, 0.98, 1.0, saloon, [[-1.14, 1.36], [-1.02, 1.42], [0.06, 1.44], [0.2, 1.38]], 1.76, []);
  const hatchback = car(-2.05, 2.05, 0.98, 1.0, hatch, [[-1.78, 1.42], [-1.6, 1.49], [0, 1.5], [0.12, 1.44]], 1.72, []);
  const bus = car(-2.35, 2.3, 1.12, 1.12, [[-2.2, 1.06], [-2.16, 1.82], [1.2, 1.84], [1.86, 1.08]], [[-2.22, 1.8], [-2.12, 1.98], [0.9, 2.0], [1.24, 1.82]], 1.84, [box(1.86, 0.1, 4.3, 0, 0.86, -0.05)]);
  const pickup = car(-2.3, 2.3, 1.08, 1.0, [[-0.55, 1.0], [-0.42, 1.58], [0.5, 1.6], [1.12, 1.04]], [[-0.46, 1.55], [-0.36, 1.66], [0.4, 1.68], [0.54, 1.58]], 1.84, [box(1.5, 0.03, 1.5, 0, 1.07, -1.42), box(1.7, 0.05, 0.05, 0, 1.5, -0.66), box(0.05, 0.45, 0.05, 0.8, 1.26, -0.66), box(0.05, 0.45, 0.05, -0.8, 1.26, -0.66)]);
  return [hatchback, bus, pickup, sedan, sedan];
}

export class Cars {
  constructor(scene, glow) {
    this.o = new THREE.Object3D(); this.pose = {}; this.colour = new THREE.Color();
    const make = (g, m, n = N_CARS, shadow = true) => { const mesh = new THREE.InstancedMesh(g, m, n); mesh.frustumCulled = false; mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.count = 0; scene.add(mesh); return mesh; };
    const paint = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x0c1216, roughness: 0.05, metalness: 0.2, clearcoat: 1 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.6 });
    this.head = new THREE.MeshStandardMaterial({ color: 0xf3f1ea, emissive: 0xfff0d0, emissiveIntensity: 0.1, roughness: 0.15 });
    this.tail = new THREE.MeshStandardMaterial({ color: 0xc01812, emissive: 0xff0a04, emissiveIntensity: 0.3, roughness: 0.25 });
    this.kinds = models().map((m) => ({ m, parts: [make(m.body, paint), make(m.glass, glass), make(m.trim, trim), make(m.head, this.head, N_CARS, false), make(m.tail, this.tail, N_CARS, false)] }));
    const tyre = new THREE.TorusGeometry(0.24, 0.1, 10, 24).rotateY(Math.PI / 2).scale(1.15, 1, 1);
    this.plates = make(join([box(0.46, 0.12, 0.02, 0, 0.6, 0)]), new THREE.MeshStandardMaterial({ color: 0xe9b92f, roughness: 0.6 }), N_CARS, false);
    this.tyres = make(tyre, new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 }), N_CARS * 4);
    const spokes = [new THREE.CylinderGeometry(0.21, 0.21, 0.13, 20).rotateZ(Math.PI / 2)];
    for (let i = 0; i < 5; i++) spokes.push(new THREE.BoxGeometry(0.17, 0.34, 0.06).translate(0, 0.02, 0).rotateX(i * Math.PI / 5));
    this.rims = make(join(spokes), new THREE.MeshStandardMaterial({ color: 0xb9bec2, roughness: 0.25, metalness: 0.9 }), N_CARS * 4);
    this.beam = new THREE.MeshBasicMaterial({ map: T.beam(), color: 0xffe9c0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16 });
    this.beams = make(new THREE.PlaneGeometry(9, 17).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0.04, 10.4), this.beam, N_CARS, false); this.beams.renderOrder = 3;
    this.shades = make(new THREE.PlaneGeometry(3.1, 6).rotateX(-Math.PI / 2).translate(0, 0.02, 0), new THREE.MeshBasicMaterial({ map: glow, color: 0x000000, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 }), N_CARS, false); this.shades.renderOrder = 1;
    const flash = () => new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.bars = [make(new THREE.BoxGeometry(0.5, 0.13, 0.24).translate(0.32, 1.52, -0.4), flash(), 8, false), make(new THREE.BoxGeometry(0.5, 0.13, 0.24).translate(-0.32, 1.52, -0.4), flash(), 8, false)];
    this.band = make(join([box(0.02, 0.16, 3.0, 0.885, 0.84, 0), box(0.02, 0.16, 3.0, -0.885, 0.84, 0)]), new THREE.MeshStandardMaterial({ color: 0x1c49a8, roughness: 0.4 }), 8, false);
    this.halo = new THREE.SpriteMaterial({ map: glow, color: 0x3060ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.sprites = Array.from({ length: 6 }, () => { const s = new THREE.Sprite(this.halo.clone()); s.scale.setScalar(5); s.visible = false; scene.add(s); return s; });
    this.spin = new Float32Array(N_CARS); this.roll = new Float32Array(N_CARS); this.pitch = new Float32Array(N_CARS); this.last = new Float32Array(N_CARS);
  }

  update(sim, t, dt, dark, time) {
    const count = this.kinds.map(() => 0), { o, pose } = this; let wheels = 0, shades = 0, beams = 0, police = 0;
    for (let i = 0; i < N_CARS; i++) {
      const mode = sim.car(i, CAR.mode); if (mode === MODE.OFF) continue;
      const kind = Math.min(4, sim.car(i, CAR.kind)), { m, parts } = this.kinds[kind], speed = sim.car(i, CAR.speed), steer = sim.car(i, CAR.steer), n = count[kind]++;
      sim.pose('cars', i, t, pose);
      const k = 1 - Math.exp(-7 * dt), pull = dt > 0 ? (speed - this.last[i]) / dt : 0; this.last[i] = speed;
      this.pitch[i] += (THREE.MathUtils.clamp(-pull * 0.0035, -0.05, 0.05) - this.pitch[i]) * k;
      this.roll[i] += (THREE.MathUtils.clamp(-steer * speed * 0.0035, -0.07, 0.07) - this.roll[i]) * k;
      this.spin[i] = (this.spin[i] + speed * dt / 0.34) % (Math.PI * 2);
      o.rotation.set(this.pitch[i], pose.h, this.roll[i], 'YXZ'); o.position.set(pose.x, Math.sin(time * 9 + i) * Math.min(0.006, Math.abs(speed) * 0.0006), pose.z); o.scale.setScalar(1); o.updateMatrix();
      for (const p of parts) p.setMatrixAt(n, o.matrix);
      this.shades.setMatrixAt(shades++, o.matrix);
      this.plates.setMatrixAt(shades - 1, o.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, m.z0 - 0.155)));
      const hurt = THREE.MathUtils.clamp(sim.car(i, CAR.hp) / 100, 0, 1);
      this.colour.set(kind === 3 ? 0xf2f3f4 : kind === 1 ? 0x2c62b0 : PAINT[sim.car(i, CAR.paint) % 8]).multiplyScalar(0.35 + 0.65 * hurt);
      parts[0].setColorAt(n, this.colour);
      parts[4].setColorAt(n, this.colour.setScalar(pull < -3 || (mode === MODE.PLAYER && speed < 0.3) ? 1 : 0.5));
      if (kind === 3 && police < 8) {
        this.band.setMatrixAt(police, o.matrix); const on = mode === MODE.POLICE, beat = Math.floor(time * 7 + i) % 2;
        this.bars.forEach((b, q) => { b.setMatrixAt(police, o.matrix); b.setColorAt(police, this.colour.set(q ? 0xff1a1a : 0x1a4dff).multiplyScalar(on && beat === q ? 7 : 0.35)); });
        const s = this.sprites[police]; if (s) { s.visible = on; s.position.set(pose.x, 1.6, pose.z); s.material.color.set(beat ? 0xff2020 : 0x2050ff); s.material.opacity = 0.25 + dark * 0.55; }
        police++;
      }
      if (dark > 0.05 && mode !== MODE.PARKED) this.beams.setMatrixAt(beams++, o.matrix);
      const body = o.matrix.clone(), w = kind === 1 || kind === 2 ? 0.84 : 0.79;
      for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        o.position.set(sx * w, 0.34, sz > 0 ? m.z1 - 0.83 : m.z0 + 0.83); o.rotation.set(0, sz > 0 ? -steer * 0.5 : 0, 0); o.updateMatrix();
        const mat = body.clone().multiply(o.matrix).multiply(new THREE.Matrix4().makeRotationX(this.spin[i]));
        this.tyres.setMatrixAt(wheels, mat); this.rims.setMatrixAt(wheels++, mat);
      }
    }
    this.kinds.forEach((k, i) => k.parts.forEach((p) => done(p, count[i])));
    done(this.tyres, wheels); done(this.rims, wheels); done(this.beams, beams); done(this.shades, shades); done(this.plates, shades); done(this.band, police); this.bars.forEach((b) => done(b, police));
    for (let i = police; i < 6; i++) this.sprites[i].visible = false;
    this.head.emissiveIntensity = 0.1 + dark * 6; this.tail.emissiveIntensity = 0.3 + dark * 0.75; this.beam.opacity = dark * 0.5;
  }
}

function done(mesh, n) { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }

const SKIN = [0x5a3a28, 0x6e4630, 0x4a2f20, 0x7d5238, 0x3d2619];
const CLOTH = [0xc2372e, 0xf0ece0, 0x2456a6, 0xe0a52c, 0x2f7d4f, 0x6b3f8f, 0xd9682a, 0x1c1c22, 0xe77fa0, 0x3aa3a0];
const LEGS = [0x23304a, 0x3b3026, 0x1a1a1d, 0x5a5a56, 0x6b5a44];

/** People. Instance 0 of every part is the player. */
export class People {
  constructor(scene) {
    const n = N_PEDS + 1, make = (g, m, k = 1) => { const mesh = new THREE.InstancedMesh(g, m, n * k); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.count = 0; scene.add(mesh); return mesh; };
    const skin = new THREE.MeshStandardMaterial({ roughness: 0.6 }), cloth = new THREE.MeshStandardMaterial({ roughness: 0.9 }), hair = new THREE.MeshStandardMaterial({ color: 0x120e0c, roughness: 1 }), shoe = new THREE.MeshStandardMaterial({ color: 0x211b18, roughness: 0.7 });
    const limb = (r, len) => new THREE.CapsuleGeometry(r, len, 5, 10).translate(0, -len / 2, 0);
    const head = join([new THREE.SphereGeometry(0.115, 20, 16).scale(0.92, 1.12, 1), new THREE.CylinderGeometry(0.05, 0.06, 0.12, 10).translate(0, -0.14, -0.01), new THREE.SphereGeometry(0.022, 8, 6).translate(0, -0.01, 0.115), new THREE.SphereGeometry(0.026, 8, 6).translate(0.108, 0, 0), new THREE.SphereGeometry(0.026, 8, 6).translate(-0.108, 0, 0)]);
    const torso = new THREE.CapsuleGeometry(0.15, 0.3, 6, 16).scale(1.22, 1, 0.78);
    this.p = {
      head: make(head, skin), hair: make(new THREE.SphereGeometry(0.124, 18, 12, 0, 6.3, 0, 1.75).scale(0.95, 1.1, 1.02).rotateX(-0.32), hair), torso: make(torso, cloth), hips: make(new THREE.CapsuleGeometry(0.135, 0.08, 5, 14).scale(1.2, 1, 0.85), cloth),
      skirt: make(new THREE.CylinderGeometry(0.17, 0.25, 0.62, 16, 1, true).translate(0, -0.28, 0), new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide })),
      thigh: make(limb(0.075, 0.36), cloth, 2), shin: make(limb(0.055, 0.36), cloth, 2), shoe: make(new THREE.CapsuleGeometry(0.05, 0.13, 4, 10).rotateX(Math.PI / 2).translate(0, -0.42, 0.05), shoe, 2),
      arm: make(limb(0.05, 0.24), cloth, 2), hand: make(join([limb(0.04, 0.22), new THREE.SphereGeometry(0.045, 8, 8).translate(0, -0.26, 0)]), skin, 2),
    };
    this.eyes = make(join([new THREE.SphereGeometry(0.017, 8, 6).translate(0.042, 0.02, 0.105), new THREE.SphereGeometry(0.017, 8, 6).translate(-0.042, 0.02, 0.105)]), new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.2 }));
    this.m = Array.from({ length: 8 }, () => new THREE.Matrix4()); this.e = new THREE.Euler(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.one = new THREE.Vector3(1, 1, 1); this.c = new THREE.Color(); this.pose = {}; this.walk = 0; this.fall = new Float32Array(N_PEDS + 1);
  }

  at(out, parent, x, y, z, rx = 0, ry = 0, rz = 0) { this.q.setFromEuler(this.e.set(rx, ry, rz)); return out.compose(this.v.set(x, y, z), this.q, this.one).premultiply(parent); }

  place(n, x, z, h, phase, pace, looks, fall, player) {
    const [root, a, b, c] = this.m, { p } = this, swing = Math.sin(phase) * Math.min(0.75, pace * 0.17 + 0.05) * (pace > 0.2 ? 1 : 0), run = pace > 3 ? 1 : 0, bob = Math.abs(Math.cos(phase)) * 0.03 * Math.min(1, pace);
    this.q.setFromEuler(this.e.set(-fall * 1.5, h, 0, 'YXZ')); this.e.order = 'XYZ';
    const size = player ? 1.02 : 0.93 + (looks % 7) * 0.02;
    root.compose(this.v.set(x, fall * 0.14, z), this.q, new THREE.Vector3(size, size, size));
    const woman = !player && looks % 2 === 1, skin = SKIN[(looks >> 1) % 5], top = player ? 0x0f7a3c : CLOTH[(looks >> 3) % 10], leg = player ? 0x1d2430 : LEGS[(looks >> 6) % 5], skirt = woman && (looks >> 2) % 3 > 0;
    const put = (mesh, i, m, colour) => { mesh.setMatrixAt(i, m); if (colour !== undefined) mesh.setColorAt(i, this.c.set(colour)); };
    const lean = run * 0.16;
    put(p.torso, n, this.at(a, root, 0, 1.2 + bob, 0, lean, Math.sin(phase) * 0.08), top);
    put(p.hips, n, this.at(a, root, 0, 0.93 + bob, 0), leg);
    this.at(a, root, 0, 1.63 + bob, lean * 0.45, 0, 0); put(p.head, n, a, player ? SKIN[1] : skin); put(p.hair, n, a); put(this.eyes, n, a);
    if (skirt) put(p.skirt, n, this.at(a, root, 0, 0.98 + bob, 0, swing * 0.12), CLOTH[(looks >> 7) % 10]); else p.skirt.setMatrixAt(n, a.makeScale(0, 0, 0));
    for (const side of [0, 1]) {
      const s = side ? 1 : -1, sw = swing * s, i = n * 2 + side, bend = Math.max(0, Math.cos(phase) * s) * (0.25 + run * 0.9) * Math.min(1, pace);
      put(p.thigh, i, this.at(a, root, s * 0.095, 0.9 + bob, 0, -sw), leg);
      put(p.shin, i, this.at(b, a, 0, -0.4, 0, bend), skirt ? skin : leg); put(p.shoe, i, b);
      put(p.arm, i, this.at(b, root, s * 0.215, 1.4 + bob, lean * 0.3, sw * 0.9, 0, s * 0.09), top);
      put(p.hand, i, this.at(c, b, 0, -0.27, 0, -0.2 - run * 1.1), player ? SKIN[1] : skin);
    }
  }

  update(sim, t, dt, time) {
    const g = sim.game, pose = this.pose; let n = 0;
    if (!g.in_car) { sim.playerPose(t, pose); this.walk += g.speed * dt * 2.7; this.fall[0] += ((g.state === 1 ? 1 : 0) - this.fall[0]) * Math.min(1, dt * 6); this.place(n++, pose.x, pose.z, pose.h, this.walk, g.speed, 0, this.fall[0], true); } else this.fall[0] = 0;
    for (let i = 0; i < N_PEDS; i++) {
      const mode = sim.ped(i, PED.mode); if (!mode) { this.fall[i + 1] = 0; continue; }
      sim.pose('peds', i, t, pose); this.fall[i + 1] += ((mode === 3 ? 1 : 0) - this.fall[i + 1]) * Math.min(1, dt * 7);
      this.place(n++, pose.x, pose.z, pose.h, sim.ped(i, PED.phase), mode === 2 ? 4.6 : mode === 3 ? 0 : 1.35, sim.ped(i, PED.looks), this.fall[i + 1], false);
    }
    for (const k in this.p) done(this.p[k], ['thigh', 'shin', 'shoe', 'arm', 'hand'].includes(k) ? n * 2 : n);
    done(this.eyes, n);
  }
}
