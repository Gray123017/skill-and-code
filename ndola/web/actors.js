// Everything that moves: cars with turning wheels and working lights, and people who walk.
import * as THREE from 'three';
import { mergeGeometries } from './vendor/jsm/utils/BufferGeometryUtils.js';
import * as T from './textures.js';
import { bodies, rider } from './bodywork.js';
import { humpHeight } from './junctions.js';
import { KIND, CAR, PED, MODE, N_CARS, N_PEDS } from './sim.js';

const PAINT = [0xb3202a, 0xe9e9e6, 0x1d2a44, 0x9aa1a6, 0x17181a, 0x2f6d4d, 0xc79a3b, 0x3d74a8];

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
const join = (list) => mergeGeometries(list.map((g) => { const c = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(c.attributes)) if (!['position', 'normal'].includes(k)) c.deleteAttribute(k); return c; }));

/** One mesh each of body, glass, trim, head lamps, tail lamps and chrome for every kind of car. */
const models = () => bodies().map((b) => ({ ...b, ...Object.fromEntries(['body', 'glass', 'trim', 'head', 'tail', 'chrome'].map((k) => [k, join(b[k])])) }));

export class Cars {
  constructor(scene, glow) {
    this.o = new THREE.Object3D(); this.pose = {}; this.colour = new THREE.Color();
    const make = (g, m, n = N_CARS, shadow = true) => { const mesh = new THREE.InstancedMesh(g, m, n); mesh.frustumCulled = false; mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.count = 0; scene.add(mesh); return mesh; };
    const paint = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04, side: THREE.DoubleSide });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.16, metalness: 1 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x0c1216, roughness: 0.05, metalness: 0.2, clearcoat: 1 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.6 });
    this.head = new THREE.MeshStandardMaterial({ color: 0xf3f1ea, emissive: 0xfff0d0, emissiveIntensity: 0.1, roughness: 0.15 });
    this.tail = new THREE.MeshStandardMaterial({ color: 0xc01812, emissive: 0xff0a04, emissiveIntensity: 0.3, roughness: 0.25 });
    this.kinds = models().map((m) => ({ m, parts: [make(m.body, paint), make(m.glass, glass), make(m.trim, trim), make(m.head, this.head, N_CARS, false), make(m.tail, this.tail, N_CARS, false), make(m.chrome, chrome, N_CARS, false)] }));
    const tyre = new THREE.TorusGeometry(0.24, 0.1, 10, 24).rotateY(Math.PI / 2).scale(1.15, 1, 1);
    // Indicators: amber lamps at the corners. Left is +x in a car's own space.
    const pods = (m, s) => join(m.lamps.map(([x, y, z], i) => new THREE.SphereGeometry(0.5, 12, 8).scale(i ? 0.1 : 0.16, 0.09, 0.14).translate(x * s, y, z + (i ? -0.05 : 0.05))));
    for (const k of this.kinds) k.blink = [1, -1].map((s) => make(pods(k.m, s), new THREE.MeshBasicMaterial({ color: 0xffffff }), N_CARS, false));
    const man = rider(), wear = (list, m) => make(join(list), m, N_CARS);
    this.rider = [wear(man.cloth, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 })), wear(man.dark, new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.9 })), wear(man.helmet, new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.25, clearcoat: 1 })), wear(man.visor, new THREE.MeshStandardMaterial({ color: 0x08090a, roughness: 0.1 }))];
    const name = document.createElement('canvas'); name.width = 256; name.height = 64; const pen = name.getContext('2d'); pen.fillStyle = '#ffd21f'; pen.fillRect(0, 0, 256, 64); pen.fillStyle = '#111'; pen.font = '900 52px Archivo, sans-serif'; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.fillText('TAXI', 128, 35);
    this.taxiSign = new THREE.MeshStandardMaterial({ map: T.texture(name, true, false), emissive: 0xffffff, emissiveMap: T.texture(name, true, false), emissiveIntensity: 0.1, roughness: 0.4 }); this.signs = make(new THREE.BoxGeometry(0.62, 0.17, 0.2).translate(0, 1.56, -0.35), this.taxiSign, N_CARS, false);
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
    const count = this.kinds.map(() => 0), { o, pose } = this; let wheels = 0, shades = 0, beams = 0, police = 0, riders = 0, taxis = 0; const { humps } = sim.plan;
    for (let i = 0; i < N_CARS; i++) {
      const mode = sim.car(i, CAR.mode); if (mode === MODE.OFF) continue;
      const kind = Math.min(6, sim.car(i, CAR.kind)), bike = kind === KIND.BIKE, { m, parts } = this.kinds[kind], speed = sim.car(i, CAR.speed), steer = sim.car(i, CAR.steer), n = count[kind]++;
      sim.pose('cars', i, t, pose);
      const k = 1 - Math.exp(-7 * dt), pull = dt > 0 ? (speed - this.last[i]) / dt : 0; this.last[i] = speed;
      this.pitch[i] += (THREE.MathUtils.clamp(-pull * 0.0035, -0.05, 0.05) - this.pitch[i]) * k;
      this.roll[i] += ((bike ? THREE.MathUtils.clamp(steer * speed * 0.045, -0.55, 0.55) : THREE.MathUtils.clamp(-steer * speed * 0.0035, -0.07, 0.07)) - this.roll[i]) * k;
      // Ride over the humps, front wheels first.
      const sn = Math.sin(pose.h), cs = Math.cos(pose.h), front = humpHeight(humps, pose.x + sn * m.wheels[1], pose.z + cs * m.wheels[1]), rear = humpHeight(humps, pose.x + sn * m.wheels[0], pose.z + cs * m.wheels[0]), climb = Math.atan2(rear - front, m.wheels[1] - m.wheels[0]);
      this.spin[i] = (this.spin[i] + speed * dt / 0.34) % (Math.PI * 2);
      o.rotation.set(this.pitch[i] + climb, pose.h, this.roll[i] - (bike && mode === MODE.PARKED ? 0.16 : 0), 'YXZ'); o.position.set(pose.x, (front + rear) / 2 + Math.sin(time * 9 + i) * Math.min(0.006, Math.abs(speed) * 0.0006), pose.z); o.scale.setScalar(1); o.updateMatrix();
      for (const p of parts) p.setMatrixAt(n, o.matrix);
      // A wanted player has other worries, but everybody else shows where they are going.
      const signal = i === sim.game.car && sim.game.in_car ? sim.game.signal : sim.car(i, CAR.signal), lit = Math.floor(time * 2.9 + i * 0.37) % 2 === 0;
      this.kinds[kind].blink.forEach((b, q) => { b.setMatrixAt(n, o.matrix); b.setColorAt(n, this.colour.set(0xff8a00).multiplyScalar(mode !== MODE.PARKED && lit && signal === q + 1 ? 7 : 0.45)); });
      if (bike && (mode === MODE.TRAFFIC || mode === MODE.PLAYER)) { for (const r of this.rider) r.setMatrixAt(riders, o.matrix); this.rider[0].setColorAt(riders, this.colour.set(CLOTH[sim.car(i, CAR.paint)])); this.rider[2].setColorAt(riders++, this.colour.set(PAINT[(sim.car(i, CAR.paint) + 2) % 8])); }
      if (kind === KIND.TAXI) this.signs.setMatrixAt(taxis++, o.matrix);
      this.shades.setMatrixAt(shades++, o.matrix);
      this.plates.setMatrixAt(shades - 1, o.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, m.plate[0] - 0.6, m.plate[1])));
      const hurt = THREE.MathUtils.clamp(sim.car(i, CAR.hp) / 100, 0, 1);
      this.colour.set(kind === 3 ? 0xf2f3f4 : kind === 1 ? 0x2c62b0 : kind === KIND.TAXI ? 0xf4f2ea : PAINT[sim.car(i, CAR.paint) % 8]).multiplyScalar(0.35 + 0.65 * hurt);
      parts[0].setColorAt(n, this.colour);
      parts[4].setColorAt(n, this.colour.setScalar(pull < -3 || (mode === MODE.PLAYER && speed < 0.3) ? 1 : 0.5));
      if (kind === 3 && police < 8) {
        this.band.setMatrixAt(police, o.matrix); const on = mode === MODE.POLICE, beat = Math.floor(time * 7 + i) % 2;
        this.bars.forEach((b, q) => { b.setMatrixAt(police, o.matrix); b.setColorAt(police, this.colour.set(q ? 0xff1a1a : 0x1a4dff).multiplyScalar(on && beat === q ? 7 : 0.35)); });
        const s = this.sprites[police]; if (s) { s.visible = on; s.position.set(pose.x, 1.6, pose.z); s.material.color.set(beat ? 0xff2020 : 0x2050ff); s.material.opacity = 0.25 + dark * 0.55; }
        police++;
      }
      if (dark > 0.05 && mode !== MODE.PARKED) this.beams.setMatrixAt(beams++, o.matrix);
      const body = o.matrix.clone(), w = m.half - 0.1;
      for (const [sx, sz] of bike ? [[0, 1], [0, -1]] : [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        o.position.set(sx * w, 0.34, m.wheels[sz > 0 ? 1 : 0]); o.rotation.set(0, sz > 0 ? -steer * 0.5 : 0, 0); o.updateMatrix();
        const mat = body.clone().multiply(o.matrix).multiply(new THREE.Matrix4().makeRotationX(this.spin[i]));
        this.tyres.setMatrixAt(wheels, mat); this.rims.setMatrixAt(wheels++, mat);
      }
    }
    this.kinds.forEach((k, i) => [...k.parts, ...k.blink].forEach((p) => done(p, count[i]))); for (const r of this.rider) done(r, riders); done(this.signs, taxis); this.taxiSign.emissiveIntensity = 0.1 + dark * 1.4;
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
    const n = N_PEDS + 2, make = (g, m, k = 1) => { const mesh = new THREE.InstancedMesh(g, m, n * k); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.count = 0; scene.add(mesh); return mesh; };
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
    this.m = Array.from({ length: 8 }, () => new THREE.Matrix4()); this.e = new THREE.Euler(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.one = new THREE.Vector3(1, 1, 1); this.c = new THREE.Color(); this.pose = {}; this.walk = 0; this.fall = new Float32Array(N_PEDS + 2);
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
      this.place(n++, pose.x, pose.z, pose.h, sim.ped(i, PED.phase), mode === 2 ? 4.6 : mode === 3 ? 0 : mode === 4 ? 1.9 : 1.35, sim.ped(i, PED.looks), this.fall[i + 1], false);
    }
    // The next passenger waits at the stop, and looks round for the car.
    const stop = g.job === 1 && sim.stops[g.job_from]; if (stop) this.place(n++, stop.waitX, stop.waitZ, stop.h + Math.sin(time * 0.5) * 0.5, time * 1.4, 0, 11 + g.job_from * 37 + g.jobs_done * 53, 0, false);
    for (const k in this.p) done(this.p[k], ['thigh', 'shin', 'shoe', 'arm', 'hand'].includes(k) ? n * 2 : n);
    done(this.eyes, n);
  }
}
