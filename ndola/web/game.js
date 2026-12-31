// Ndola Drive: puts the simulation, picture, sound and controls together.
import * as THREE from 'three';
import { EffectComposer } from './vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/jsm/postprocessing/OutputPass.js';
import { Sim, STEP, EV, CAR, MODE, turn } from './sim.js';
import { buildCity } from './city.js';
import { Cars, People } from './actors.js';
import { Heaven } from './sky.js';
import { Sound, STATIONS } from './sound.js';
import { Hud } from './hud.js';

const $ = (id) => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;
const BTN = { ENTER: 1, BRAKE: 2, RUN: 4 };
// ratio: screen sharpness, shadow: shadow map size, reach: how far trees are drawn.
const QUALITY = [
  { name: 'Low', ratio: 0.75, shadow: 1024, span: 60, reach: 160, bloom: false, samples: 0, far: 900 },
  { name: 'Medium', ratio: 1, shadow: 2048, span: 75, reach: 260, bloom: true, samples: 2, far: 1500 },
  { name: 'High', ratio: 1.5, shadow: 4096, span: 95, reach: 420, bloom: true, samples: 4, far: 2400 },
  { name: 'Ultra', ratio: 2, shadow: 4096, span: 110, reach: 620, bloom: true, samples: 4, far: 3200 },
];

const store = { get() { try { return JSON.parse(localStorage.getItem('ndola-drive')) ?? {}; } catch { return {}; } }, set(v) { try { localStorage.setItem('ndola-drive', JSON.stringify(v)); } catch { /* Playing without a save still works. */ } } };
const progress = (part, text) => { $('bar').style.width = `${part * 100}%`; $('loading').textContent = text; return new Promise((r) => setTimeout(r, 0)); };

async function fetchBytes(url) { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); }

async function boot() {
  const began = performance.now(), times = {};
  const lap = (name) => { times[name] = Math.round(performance.now() - began); };
  const saved = store.get();
  await progress(0.1, 'Loading the map');
  const [mapBytes, wasm] = await Promise.all([fetchBytes('map.json'), fetchBytes('sim.wasm')]);
  const map = JSON.parse(new TextDecoder().decode(mapBytes));
  const sim = await Sim.load(map, wasm), g = sim.game;
  lap('sim');
  await progress(0.35, 'Laying roads and raising buildings');

  const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.25, 7000), heaven = new Heaven(scene, renderer), city = buildCity(map, scene);
  await progress(0.7, 'Filling the streets');
  lap('city');
  const cars = new Cars(scene, city.glow), people = new People(scene), sound = new Sound(), hud = new Hud(map, sim);
  lap('actors');
  const lamp = new THREE.SpotLight(0xfff0d2, 0, 75, 0.52, 0.8, 0.8); scene.add(lamp, lamp.target);
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 16, 40, 1, true).translate(0, 8, 0), new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 } }, vertexShader: 'varying float y; void main(){ y = position.y / 16.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float t; varying float y; void main(){ float a = pow(1.0 - y, 2.2) * (0.55 + 0.25 * sin(y * 26.0 - t * 4.0)); gl_FragColor = vec4(vec3(1.0, 0.52, 0.12) * a, a); }' })); beacon.renderOrder = 5; scene.add(beacon);

  // Picture quality. Automatic mode follows the frame rate.
  const pipe = {}; let level = saved.quality ?? 2, auto = saved.quality === undefined;
  function resize() {
    const q = QUALITY[level], w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2) >= q.ratio ? q.ratio : Math.max(q.ratio > 1 ? 1 : q.ratio, Math.min(devicePixelRatio || 1, q.ratio))); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    pipe.composer?.dispose(); pipe.target?.dispose(); pipe.bloom?.dispose();
    const size = renderer.getDrawingBufferSize(new THREE.Vector2()), target = pipe.target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: q.samples });
    const composer = pipe.composer = new EffectComposer(renderer, target); composer.setPixelRatio(1); composer.setSize(size.x, size.y);
    composer.addPass(new RenderPass(scene, camera)); pipe.bloom = q.bloom ? new UnrealBloomPass(size.clone().multiplyScalar(0.5), 0.3, 0.6, 1) : null; if (pipe.bloom) composer.addPass(pipe.bloom); composer.addPass(new OutputPass());
    heaven.span(q.span, q.shadow); scene.fog.far = q.far; $('quality').value = auto ? 'auto' : String(level);
  }
  addEventListener('resize', resize);
  const setQuality = (l, isAuto) => { level = clamp(l, 0, 3); auto = isAuto; resize(); };
  $('quality').onchange = (e) => { const v = e.target.value; v === 'auto' ? setQuality(2, true) : setQuality(Number(v), false); save(); };
  const save = () => { const s = { money: g.money, jobs: g.jobs_done, volume: sound.volume, music: sound.music, station: sound.station }; if (!auto) s.quality = level; store.set(s); };
  sound.volume = saved.volume ?? 0.8; sound.music = saved.music ?? 0.6; sound.station = saved.station ?? 0;
  $('volume').value = sound.volume; $('music').value = sound.music; $('volume').oninput = (e) => { sound.setVolume(Number(e.target.value)); save(); }; $('music').oninput = (e) => { sound.music = Number(e.target.value); save(); };

  // A new game starts outside the Civic Centre, beside a parked car.
  const start = map.marks[2], near = map.links.map(([a, b, half]) => { const ax = map.nodes[a * 2] / 10, az = map.nodes[a * 2 + 1] / 10, bx = map.nodes[b * 2] / 10, bz = map.nodes[b * 2 + 1] / 10; return { x: (ax + bx) / 2, z: (az + bz) / 2, h: Math.atan2(bx - ax, bz - az), half: half / 10, len: Math.hypot(bx - ax, bz - az) }; }).filter((l) => l.len > 25).sort((a, b) => Math.hypot(a.x - start.x / 10, a.z - start.z / 10) - Math.hypot(b.x - start.x / 10, b.z - start.z / 10))[0];
  const side = near.half + 1.3, lx = Math.cos(near.h), lz = -Math.sin(near.h);
  Object.assign(g, { x: near.x + lx * (side + 3), z: near.z + lz * (side + 3), h: near.h, hp: 100, money: saved.money ?? 0, jobs_done: saved.jobs ?? 0, seed: (Date.now() & 0x7fffffff) || 1 });
  sim.setCar(45 - 13, { x: near.x + lx * side, z: near.z + lz * side, h: near.h, hp: 100, kind: 4, paint: 0, mode: MODE.PARKED });

  // Controls: keyboard, mouse, touch and gamepad.
  const keys = new Set(), touch = { x: 0, y: 0, gas: 0, brake: 0, hand: 0, run: 0 }; let enter = false, playing = false, paused = false, yaw = near.h, pitch = 0.2, looked = 0, horn = false, hour = 16.4, throttle = 0;
  const pad = { x: 0, y: 0, gas: 0, brake: 0, hand: 0, run: 0, last: [] };
  const radio = () => { sound.station = (sound.station + 1) % 4; if (g.in_car) hud.say(STATIONS[sound.station], '', 2); save(); };
  const pause = (on) => { if (!playing) return; paused = on; $('pause').hidden = !on; document.body.classList.toggle('paused', on); keys.clear(); if (on) { document.exitPointerLock?.(); save(); $('resume').focus(); } };
  const bigmap = () => { hud.big = !hud.big; $('mapview').hidden = !hud.big; };
  const action = { KeyF: () => { enter = true; }, Enter: () => { enter = true; }, KeyR: radio, KeyM: bigmap, KeyT: () => { hour = (hour + 2) % 24; }, Escape: () => (hud.big ? bigmap() : pause(!paused)), KeyP: () => pause(!paused) };
  addEventListener('keydown', (e) => { if (!playing || /^(INPUT|SELECT)$/.test(e.target.tagName) && e.code !== 'Escape') return; if (paused && e.code !== 'Escape' && e.code !== 'KeyP') return; if (/^(Arrow|Space|Tab)/.test(e.code) || (e.code === 'Enter' && !paused)) e.preventDefault(); if (!e.repeat) action[e.code]?.(); keys.add(e.code); });
  addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); if (playing && !paused) pause(true); }); addEventListener('pagehide', save);
  const look = (dx, dy) => { yaw = turn(0, yaw - dx * 0.0032); pitch = clamp(pitch + dy * 0.0024, -0.12, 1.1); looked = 2.2; };
  const view = $('view'); let drag = null;
  view.addEventListener('pointerdown', (e) => { if (!playing || paused) return; if (e.pointerType === 'mouse') { try { view.requestPointerLock?.()?.catch?.(() => {}); } catch { /* Dragging still works. */ } } drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; view.setPointerCapture(e.pointerId); });
  view.addEventListener('pointermove', (e) => { if (document.pointerLockElement === view) look(e.movementX, e.movementY); else if (drag?.id === e.pointerId) { look((e.clientX - drag.x) * 1.5, (e.clientY - drag.y) * 1.5); drag.x = e.clientX; drag.y = e.clientY; } });
  for (const n of ['pointerup', 'pointercancel']) view.addEventListener(n, () => { drag = null; });
  const stick = $('stick'), knob = $('knob'); let held = null;
  const moveStick = (e) => { const r = stick.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2), l = Math.max(1, Math.hypot(x, y)); touch.x = x / l; touch.y = -y / l; knob.style.transform = `translate(${touch.x * 42}px, ${-touch.y * 42}px)`; };
  stick.addEventListener('pointerdown', (e) => { held = e.pointerId; stick.setPointerCapture(held); moveStick(e); }); stick.addEventListener('pointermove', (e) => { if (e.pointerId === held) moveStick(e); }); for (const n of ['pointerup', 'pointercancel']) stick.addEventListener(n, () => { held = null; touch.x = touch.y = 0; knob.style.transform = ''; });
  const hold = (id, on, off = () => {}) => { const b = $(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); on(); }); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, off); };
  hold('tgas', () => { touch.gas = touch.run = 1; }, () => { touch.gas = touch.run = 0; }); hold('tbrake', () => { touch.brake = 1; }, () => { touch.brake = 0; }); hold('thand', () => { touch.hand = 1; }, () => { touch.hand = 0; }); hold('tdoor', () => { enter = true; }); hold('thorn', () => { horn = true; }, () => { horn = false; }); hold('tradio', radio); hold('tmap', bigmap); hold('tpause', () => pause(true));
  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
  $('mapview').onclick = bigmap; $('resume').onclick = () => pause(false); $('full').onclick = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {}); };
  $('reset').onclick = () => { g.money = 0; g.jobs_done = 0; save(); pause(false); hud.say('New start', 'Your money is back to K0'); };

  function readPad(dt) {
    const p = navigator.getGamepads?.().find((q) => q?.connected); if (!p) { Object.assign(pad, { x: 0, y: 0, gas: 0, brake: 0, hand: 0, run: 0 }); return; }
    const dead = (v) => (Math.abs(v) < 0.14 ? 0 : v), b = (i) => p.buttons[i]?.value ?? 0, hit = (i) => b(i) > 0.5 && !pad.last[i];
    Object.assign(pad, { x: dead(p.axes[0] ?? 0), y: -dead(p.axes[1] ?? 0), gas: b(7), brake: b(6), hand: b(0), run: b(0) }); const rx = dead(p.axes[2] ?? 0), ry = dead(p.axes[3] ?? 0); if (rx || ry) look(rx * dt * 900, ry * dt * 700);
    if (hit(3)) enter = true; if (hit(9)) pause(!paused); if (hit(8)) bigmap(); if (hit(15)) radio(); pad.last = p.buttons.map((q) => q.value > 0.5);
  }

  const key = (...k) => (k.some((c) => keys.has(c)) ? 1 : 0);
  function input() {
    let buttons = 0; const x = clamp(key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft') + touch.x + pad.x, -1, 1);
    if (enter) { buttons |= BTN.ENTER; enter = false; } if (key('Space') || touch.hand || pad.hand > 0.5) buttons |= BTN.BRAKE; if (key('ShiftLeft', 'ShiftRight') || touch.run || pad.run > 0.5) buttons |= BTN.RUN;
    if (g.in_car) { throttle = clamp(key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown') + touch.gas - touch.brake + pad.gas - pad.brake, -1, 1); return [x, throttle, buttons]; }
    throttle = 0; const y = clamp(key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown') + touch.y + pad.y, -1, 1); return [Math.sin(yaw) * y - Math.cos(yaw) * x, Math.cos(yaw) * y + Math.sin(yaw) * x, buttons];
  }

  function onEvents(e) {
    sound.events(e, g);
    if (e & EV.CRASH) shake = Math.min(1, shake + g.hit * 0.03);
    if (e & EV.ENTER) hud.say(STATIONS[sound.station], 'R changes the station', 3);
    if (e & EV.PICKUP) hud.say('Passenger on board', `Get to ${map.marks[g.job_to].n} before the time runs out`);
    if (e & EV.PAID) { hud.say(`+K${Math.round(g.paid)}`, 'Fare and tip paid'); save(); }
    if (e & EV.LATE) hud.say('Too slow', 'Your passenger got out without paying');
    if (e & EV.STAR) hud.say('Police are after you', 'Get out of sight to lose them', 3);
    if (e & EV.KO) hud.say('Knocked out', 'You are going to Ndola Central Hospital');
    if (e & EV.ARREST) { hud.say('Arrested', `The fine is K${Math.round(g.paid)}`); save(); }
    if (e & EV.RESPAWN) { yaw = g.h; settle = true; }
  }

  const pose = {}, eye = new THREE.Vector3(), aim = new THREE.Vector3(), want = new THREE.Vector3(); let shake = 0, settle = true, fov = 62, reachNow = 6;
  function cameraMove(dt, t) {
    sim.playerPose(t, pose); const pace = Math.abs(g.speed), car = g.in_car; looked -= dt;
    if (!playing) { yaw += dt * 0.05; pitch = 0.32; } else if (car && looked < 0 && pace > 1.5) { const back = g.speed < -2 && key('KeyS', 'ArrowDown') ? pose.h : pose.h; yaw += turn(yaw, back) * (1 - Math.exp(-3.4 * dt)); pitch += (0.17 - pitch) * (1 - Math.exp(-2 * dt)); }
    const far = playing ? (car ? 6.4 + pace * 0.06 : 3.7) : 16, high = car ? 1.35 : 1.45, sy = Math.sin(yaw), cy = Math.cos(yaw), cp = Math.cos(pitch);
    aim.set(pose.x, high, pose.z); want.set(aim.x - sy * cp * far, high + Math.sin(pitch) * far + (car ? 0.55 : 0.2), aim.z - cy * cp * far);
    // Come closer when a wall is in the way: fast inward, slowly back out.
    const free = Math.max(0.16, sim.sight(aim.x, aim.y, aim.z, want.x, want.y, want.z) - 0.06), goal = far * Math.min(1, free); reachNow += (goal - reachNow) * (goal < reachNow ? 1 - Math.exp(-22 * dt) : 1 - Math.exp(-3 * dt)); if (settle) { reachNow = goal; settle = false; }
    eye.copy(aim).lerp(want, reachNow / far); eye.y = Math.max(0.35, eye.y); shake *= Math.exp(-5 * dt); if (shake > 0.01) { eye.x += (Math.random() - 0.5) * shake * 0.35; eye.y += (Math.random() - 0.5) * shake * 0.35; }
    camera.position.copy(eye); camera.lookAt(aim.x + sy * 3, high + (car ? 0.1 : 0.15), aim.z + cy * 3); const f = 62 + (car ? Math.min(16, pace * 0.42) : 0); fov += (f - fov) * Math.min(1, dt * 4); if (Math.abs(camera.fov - fov) > 0.02) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  let last = performance.now(), left = 0, slow = 0, frames = 0, watched = 0, clock = 0, dark = 0;
  function frame(now) {
    requestAnimationFrame(frame); const real = (now - last) / 1000, dt = Math.min(0.1, real); last = now; readPad(dt);
    if (!paused) {
      left += dt; clock += dt; while (left >= STEP) { const [ix, iz, b] = playing ? input() : [0, 0, 0]; const e = sim.step(ix, iz, b); if (e && playing) onEvents(e); left -= STEP; }
      const t = left / STEP; hour = (hour + dt / 60) % 24; cameraMove(dt, t); dark = heaven.update(hour, pose.x + Math.sin(yaw) * 25, pose.z + Math.cos(yaw) * 25, camera);
      renderer.toneMappingExposure = 0.8 + dark * 0.3 - 0.2 * heaven.noon; city.update(pose.x, pose.z, dark, clock, QUALITY[level].reach); cars.update(sim, t, dt, dark, clock); people.update(sim, t, dt, clock);
      const goal = playing ? hud.target() : null; beacon.visible = !!goal; if (goal) { beacon.position.set(goal.rx / 10, 0, goal.rz / 10); beacon.material.uniforms.t.value = clock; }
      lamp.intensity = g.in_car ? dark * 48 : 0; lamp.position.set(pose.x + Math.sin(pose.h) * 2.1, 0.95, pose.z + Math.cos(pose.h) * 2.1); lamp.target.position.set(pose.x + Math.sin(pose.h) * 22, 0.1, pose.z + Math.cos(pose.h) * 22);
      if (pipe.bloom) pipe.bloom.strength = 0.12 + dark * 0.42; if (playing) hud.update(dt, yaw, STATIONS[sound.station]);
      renderer.info.reset(); pipe.composer.render(dt);
    }
    sound.update(sim, dt, { dark, throttle, horn: horn || key('KeyH'), paused: paused || !playing, camera: { rx: -Math.cos(yaw), rz: Math.sin(yaw) } });
    // Three slow seconds lower the quality by one step; the picture stays smooth on weak machines.
    if (auto && playing && !paused && real < 0.5) { frames++; watched += real; if (watched > 3) { slow = watched / frames; if (slow > 0.0225 && level > 0) setQuality(level - 1, true); frames = watched = 0; } }
  }

  $('stars').innerHTML = '<i></i>'.repeat(5); resize(); await progress(0.9, 'Warming up');
  for (let i = 0; i < 90; i++) sim.step(0, 0, 0);
  lap('ready');
  requestAnimationFrame(frame); await progress(1, ''); document.body.classList.add('ready'); $('play').disabled = false; $('play').focus();
  $('play').onclick = () => { sound.start(); playing = true; yaw = near.h; pitch = 0.2; settle = true; document.body.classList.add('playing'); $('title').hidden = true; view.focus(); hud.say('Welcome to Ndola', 'Press F beside a car to get in', 6); };
  // For tests and tinkering from the console.
  globalThis.ndola = { times, sim, map, scene, camera, renderer, sound, setQuality, setHour: (h) => { hour = h; }, look: (y, p) => { yaw = y; pitch = p; looked = 1e9; }, get level() { return level; }, get playing() { return playing; } };
}

boot().catch((e) => { console.error(e); $('loading').textContent = /WebGL/i.test(e.message) ? 'This game needs WebGL 2. Turn on hardware acceleration in your browser settings, then reload.' : `The game could not start: ${e.message}`; });
