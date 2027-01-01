// Ndola Drive: puts the simulation, picture, sound and controls together.
import * as THREE from 'three';
import { EffectComposer } from './vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/jsm/postprocessing/OutputPass.js';
import { openMap } from './map.js';
import { Sim, STEP, EV, CAR, MODE, ROLE, KIND, turn } from './sim.js';
import { ROLES } from './roles.js';
import { buildCity } from './city.js';
import { Cars, People } from './actors.js';
import { Heaven } from './sky.js';
import { Sound } from './sound.js';
import { credits, shelf } from './radio.js';
import { CHANNELS } from './songs.js';
import { Hud } from './hud.js';
import { Passenger } from './passenger.js';
import { drawGuide } from './guide.js';

const $ = (id) => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;
const BTN = { ENTER: 1, BRAKE: 2, RUN: 4 };
// ratio: screen sharpness, shadow: shadow map size, reach: how far trees are drawn, far: how far the city is.
const QUALITY = [
  { name: 'Low', ratio: 0.75, shadow: 1024, span: 60, reach: 160, bloom: false, samples: 0, far: 600 },
  { name: 'Medium', ratio: 1, shadow: 2048, span: 75, reach: 260, bloom: true, samples: 2, far: 900 },
  { name: 'High', ratio: 1.5, shadow: 4096, span: 95, reach: 420, bloom: true, samples: 4, far: 1300 },
  { name: 'Ultra', ratio: 2, shadow: 4096, span: 110, reach: 620, bloom: true, samples: 4, far: 1700 },
];

const store = { get() { try { return JSON.parse(localStorage.getItem('ndola-drive')) ?? {}; } catch { return {}; } }, set(v) { try { localStorage.setItem('ndola-drive', JSON.stringify(v)); } catch { /* Playing without a save still works. */ } } };
const progress = (part, text) => { $('bar').style.width = `${part * 100}%`; $('loading').textContent = text; return new Promise((r) => setTimeout(r, 0)); };

async function fetchBytes(url) { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); }

async function boot() {
  const began = performance.now(), times = {};
  const lap = (name) => { times[name] = Math.round(performance.now() - began); };
  const saved = store.get();
  await progress(0.1, 'Loading the map');
  const [mapBytes, cityBytes, wasm] = await Promise.all(['map.json', 'city.json', 'sim.wasm'].map(fetchBytes));
  const json = (b) => JSON.parse(new TextDecoder().decode(b)), map = openMap(json(mapBytes), json(cityBytes));
  const sim = await Sim.load(map, wasm), g = sim.game;
  lap('sim');
  await progress(0.35, 'Laying roads and raising buildings');

  const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.25, 7000), heaven = new Heaven(scene, renderer), city = buildCity(map, scene, sim.plan);
  await progress(0.7, 'Filling the streets');
  lap('city');
  const cars = new Cars(scene, city.glow), people = new People(scene), sound = new Sound(), hud = new Hud(map, sim), rider = new Passenger(CHANNELS.map((c) => c.name)), radio = sound.radio;
  lap('actors');
  const lamp = new THREE.SpotLight(0xfff0d2, 0, 75, 0.52, 0.8, 0.8); scene.add(lamp, lamp.target);
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 16, 40, 1, true).translate(0, 8, 0), new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, c: { value: new THREE.Color(1, 0.52, 0.12) } }, vertexShader: 'varying float y; void main(){ y = position.y / 16.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float t; uniform vec3 c; varying float y; void main(){ float a = pow(1.0 - y, 2.2) * (0.55 + 0.25 * sin(y * 26.0 - t * 4.0)); gl_FragColor = vec4(c * a, a); }' })); beacon.renderOrder = 5; scene.add(beacon);
  const beacon2 = new THREE.Mesh(beacon.geometry, beacon.material.clone()); beacon2.material.uniforms.c.value.setRGB(0.1, 0.5, 1); beacon2.renderOrder = 5; scene.add(beacon2);
  // Arrows on the road that show the way. They lie on the ground like the road: see city.js.
  const arrowShape = new THREE.Shape([[0, 3.2], [1.3, 0.2], [1.3, -2.2], [0, 0.8], [-1.3, -2.2], [-1.3, 0.2]].map(([x, y]) => new THREE.Vector2(x, y)));
  const arrows = new THREE.InstancedMesh(new THREE.ShapeGeometry(arrowShape).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x35b0ff, side: THREE.DoubleSide, depthWrite: false, depthFunc: THREE.AlwaysDepth }), 16); arrows.frustumCulled = false; arrows.renderOrder = -9; arrows.count = 0; scene.add(arrows); const place = new THREE.Object3D();
  const showWay = () => { const list = hud.route.goal ? hud.route.arrows(130, 11) : []; arrows.count = Math.min(16, list.length); for (let i = 0; i < arrows.count; i++) { place.position.set(list[i].x, 0.02, list[i].z); place.rotation.y = list[i].h; place.updateMatrix(); arrows.setMatrixAt(i, place.matrix); } arrows.instanceMatrix.needsUpdate = true; };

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
    heaven.span(q.span, q.shadow); scene.fog.near = q.far * 0.12; scene.fog.far = q.far; $('quality').value = auto ? 'auto' : String(level);
  }
  addEventListener('resize', resize);
  const setQuality = (l, isAuto) => { level = clamp(l, 0, 3); auto = isAuto; resize(); };
  $('quality').onchange = (e) => { const v = e.target.value; v === 'auto' ? setQuality(2, true) : setQuality(Number(v), false); save(); };
  let urls = []; // the player's own songs, as addresses that an audio player can open
  const myMusic = (files) => { urls.forEach((u) => URL.revokeObjectURL(u)); urls = files.map((f) => URL.createObjectURL(f)); radio.mine(files.map((f, i) => ({ name: f.name, url: urls[i] }))); $('songcount').textContent = files.length ? `${files.length} of your songs on the station “My music”` : ''; $('songclear').hidden = !files.length; };
  const keep = (files) => shelf.set(files).catch(() => {}); // without storage they last until the game closes
  $('songs').onclick = () => $('songfile').click(); $('songfile').onchange = (e) => { const files = [...e.target.files].filter((f) => f.type.startsWith('audio/') || /\.(mp3|m4a|aac|ogg|opus|wav|flac)$/i.test(f.name)); e.target.value = ''; if (files.length) { myMusic(files); keep(files); save(); } else $('songcount').textContent = 'Those files are not songs.'; };
  $('songclear').onclick = () => { myMusic([]); keep([]); save(); }; credits($('songlist'));
  const save = () => { const s = { money: g.money, jobs: g.jobs_done, role: g.role, volume: sound.volume, music: sound.music, channel: radio.name() }; if (!auto) s.quality = level; store.set(s); };
  sound.volume = saved.volume ?? 0.8; sound.music = saved.music ?? 0.6; radio.tune(radio.find(saved.channel)); shelf.get().then((files) => { if (files.length && !radio.channels[radio.MINE].songs.length) { const k = radio.station; myMusic(files); radio.tune(saved.channel === radio.channels[radio.MINE].name ? radio.MINE : k); } }, () => {});
  $('volume').value = sound.volume; $('music').value = sound.music; $('volume').oninput = (e) => { sound.setVolume(Number(e.target.value)); save(); }; $('music').oninput = (e) => { sound.music = Number(e.target.value); save(); };

  // A new game starts outside the Civic Centre, in the vehicle that goes with the job.
  const start = map.marks[2]; let near = null, nearest = 1e9;
  for (const [a, b, half] of map.links) { const ax = map.nodes[a * 2] / 10, az = map.nodes[a * 2 + 1] / 10, bx = map.nodes[b * 2] / 10, bz = map.nodes[b * 2 + 1] / 10, len = Math.hypot(bx - ax, bz - az), x = (ax + bx) / 2, z = (az + bz) / 2, d = Math.hypot(x - start.x / 10, z - start.z / 10); if (len > 25 && d < nearest) { nearest = d; near = { x, z, h: Math.atan2(bx - ax, bz - az), half: half / 10, len }; } }
  const side = near.half + 1.3, lx = Math.cos(near.h), lz = -Math.sin(near.h);
  Object.assign(g, { x: near.x + lx * (side + 3), z: near.z + lz * (side + 3), h: near.h, hp: 100, money: saved.money ?? 0, jobs_done: saved.jobs ?? 0, role: [0, 1, 2].includes(saved.role) ? saved.role : 0, seed: (Date.now() & 0x7fffffff) || 1 });
  const OWN = 45 - 13; // a slot of the parked cars, which the simulation never clears while `own` names it
  /** Puts the player at the wheel of the vehicle for a job, where they are or at the kerb of the nearest road. */
  const startJob = (role) => {
    if (g.in_car) sim.setCar(g.car, { mode: MODE.PARKED, vx: 0, vz: 0, speed: 0 });
    const p = hud.route.link(g.x, g.z, g.h).l, q = hud.route.snap(g.x, g.z), out = p.half + 1.15, h = p.h, x = q.x + Math.cos(h) * out, z = q.z - Math.sin(h) * out;
    for (let i = 0; i < 46; i++) if (i !== OWN && sim.car(i, CAR.mode) && Math.hypot(sim.car(i, CAR.x) - x, sim.car(i, CAR.z) - z) < 8) sim.setCar(i, { mode: MODE.OFF });
    sim.setCar(OWN, { x, z, h, vx: 0, vz: 0, speed: 0, steer: 0, stun: 0, stuck: 0, hp: 100, kind: ROLES[role].kind, paint: ROLES[role].paint, mode: MODE.PLAYER, signal: 0, go: 0, passing: 0 });
    Object.assign(g, { role, own: OWN + 1, in_car: 1, car: OWN, x, z, h, speed: 0, job: 0, aboard: 0 }); rider.leave(); yaw = h; settle = true;
  };
  sim.setCar(OWN, { x: near.x + lx * side, z: near.z + lz * side, h: near.h, hp: 100, kind: KIND.TAXI, paint: 0, mode: MODE.PARKED });

  // Controls: keyboard, mouse, touch and gamepad.
  const keys = new Set(), touch = { x: 0, y: 0, gas: 0, brake: 0, hand: 0, run: 0 }; let enter = false, playing = false, started = false, paused = false, guiding = false, crash = 0, yaw = near.h, pitch = 0.2, looked = 0, horn = false, hour = 16.4, throttle = 0;
  const pad = { x: 0, y: 0, gas: 0, brake: 0, hand: 0, run: 0, last: [] };
  const station = () => { radio.tune(); if (g.in_car) hud.say(radio.name(), '', 2); save(); }, song = () => { if (g.in_car) radio.skip(); };
  const songLine = () => { const s = radio.now(); return s ? `${s.title}${s.by ? ` · ${s.by}` : ''}` : ''; };
  const free = () => { keys.clear(); horn = false; document.exitPointerLock?.(); };
  let choosing = false; const view0 = () => (playing ? $('resume') : $('play'));
  const choose = (on) => { choosing = on; $('roles').hidden = !on; free(); if (on) $('rolelist').children[g.role].focus(); else view0().focus(); };
  const pause = (on) => { if (!playing) return; if (on && hud.big) bigmap(); paused = on; $('pause').hidden = !on; document.body.classList.toggle('paused', on); free(); if (on) { save(); $('resume').focus(); } else view.focus(); };
  const guide = (on) => { guiding = on; $('guide').hidden = !on; free(); if (on) $('guideclose').focus(); else (playing ? (paused ? $('resume') : view) : $('play')).focus(); };
  // The city waits while the map is open, so there is time to choose.
  let seen = false; // the map opens on the player's part of town the first time, and where it was left after that
  const bigmap = () => { if (!playing) return; hud.big = !hud.big; $('mapview').hidden = !hud.big; free(); if (hud.big) { if (!seen) { seen = true; findMe(); } showMap(); $('mapclose').focus(); } else view.focus(); };
  const showMap = () => { hud.route.clear(); const goal = hud.goal(); if (goal) hud.route.update(g.x, g.z, g.h, goal); hud.draw($('bigmap'), 0, true); $('mapsay').textContent = hud.picked ? `Directions to ${hud.picked.name}, ${hud.route.length < 1000 ? `${Math.round(hud.route.length / 10) * 10} m` : `${(hud.route.length / 1000).toFixed(1)} km`} by road` : 'Click anywhere on the map, or choose a place.'; $('mapclear').hidden = !hud.picked; [...$('places').children].forEach((b) => b.classList.toggle('on', b.textContent === hud.picked?.name)); };
  const mainMenu = (text) => { pause(false); save(); free(); playing = false; document.body.classList.remove('playing'); $('title').hidden = false; $('play').textContent = 'Continue'; $('lead').textContent = text ?? 'Your game is waiting where you left it.'; $('play').focus(); };
  let leaving = false; // the window closes after the last picture, so no more are drawn
  const exit = () => { save(); if (location.protocol === 'ndola:') { leaving = true; sound.ctx?.suspend?.(); window.close(); } else mainMenu('Your money is saved. You can close this tab now.'); if (parent !== self) parent.postMessage('ndola-drive:exit', '*'); }; // a site that holds the game closes it
  const reply = (i) => { if (rider.aboard && g.in_car) rider.answer(i); };
  const action = { KeyF: () => { enter = true; }, Enter: () => { enter = true; }, KeyR: station, KeyB: song, KeyY: bigmap, KeyN: () => { hour = (hour + 2) % 24; }, KeyT: () => pause(!paused), Escape: () => (hud.big ? bigmap() : pause(!paused)), KeyP: () => pause(!paused), KeyK: () => guide(true), Digit1: () => reply(0), Digit2: () => reply(1) };
  const MENU_KEYS = ['Escape', 'KeyP', 'KeyT', 'KeyK'];
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (choosing) { const k = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code); if (k >= 0) take(k); else if (e.code === 'Escape') choose(false); return; }
    if (guiding) { if (['Escape', 'KeyK'].includes(e.code)) guide(false); return; }
    if (!playing) { if (e.code === 'KeyK' && document.body.classList.contains('ready')) guide(true); return; }
    if (/^(INPUT|SELECT)$/.test(e.target.tagName) && e.code !== 'Escape') return; if (paused && !MENU_KEYS.includes(e.code)) return; if (hud.big && ['Equal', 'NumpadAdd', 'Minus', 'NumpadSubtract'].includes(e.code)) { zoomMap(/Equal|Add/.test(e.code) ? 1.6 : 1 / 1.6); return; } if (hud.big && !MENU_KEYS.includes(e.code) && e.code !== 'KeyY') return;
    if (/^(Arrow|Space|Tab|Enter)/.test(e.code)) e.preventDefault(); if (!e.repeat) action[e.code]?.(); keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); if (playing && !paused && !guiding) pause(true); }); addEventListener('pagehide', save);
  const look = (dx, dy) => { yaw = turn(0, yaw - dx * 0.0032); pitch = clamp(pitch + dy * 0.0024, -0.12, 1.1); looked = 2.2; };
  const view = $('view'); let drag = null;
  view.addEventListener('pointerdown', (e) => { if (!playing || paused) return; if (e.pointerType === 'mouse') { try { view.requestPointerLock?.()?.catch?.(() => {}); } catch { /* Dragging still works. */ } } drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; view.setPointerCapture(e.pointerId); });
  view.addEventListener('pointermove', (e) => { if (document.pointerLockElement === view) look(e.movementX, e.movementY); else if (drag?.id === e.pointerId) { look((e.clientX - drag.x) * 1.5, (e.clientY - drag.y) * 1.5); drag.x = e.clientX; drag.y = e.clientY; } });
  for (const n of ['pointerup', 'pointercancel']) view.addEventListener(n, () => { drag = null; });
  const stick = $('stick'), knob = $('knob'); let held = null;
  const moveStick = (e) => { const r = stick.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2), l = Math.max(1, Math.hypot(x, y)); touch.x = x / l; touch.y = -y / l; knob.style.transform = `translate(${touch.x * 42}px, ${-touch.y * 42}px)`; };
  stick.addEventListener('pointerdown', (e) => { held = e.pointerId; stick.setPointerCapture(held); moveStick(e); }); stick.addEventListener('pointermove', (e) => { if (e.pointerId === held) moveStick(e); }); for (const n of ['pointerup', 'pointercancel']) stick.addEventListener(n, () => { held = null; touch.x = touch.y = 0; knob.style.transform = ''; });
  const hold = (id, on, off = () => {}) => { const b = $(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); on(); }); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, off); };
  hold('tgas', () => { touch.gas = touch.run = 1; }, () => { touch.gas = touch.run = 0; }); hold('tbrake', () => { touch.brake = 1; }, () => { touch.brake = 0; }); hold('thand', () => { touch.hand = 1; }, () => { touch.hand = 0; }); hold('tdoor', () => { enter = true; }); hold('thorn', () => { horn = true; }, () => { horn = false; }); hold('tradio', station); hold('tmap', bigmap); hold('tpause', () => pause(true));
  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
  $('mapclose').onclick = bigmap; $('mapclear').onclick = () => { hud.picked = null; showMap(); }; 
  // The big map: the wheel or two fingers zoom, dragging moves it, and a click without a drag picks a place.
  const zoomMap = (by, e) => { hud.zoom(by, e); showMap(); }, fingers = new Map(); let dragged = false, spread = 0;
  const findMe = () => { hud.view.scale = Math.max(8, hud.view.scale); hud.pan(g.x - hud.view.x, g.z - hud.view.z); showMap(); };
  $('zoomin').onclick = () => zoomMap(1.6); $('zoomout').onclick = () => zoomMap(1 / 1.6); $('findme').onclick = findMe;
  { const m = $('bigmap'), lift = (e) => { fingers.delete(e.pointerId); spread = 0; };
    m.addEventListener('wheel', (e) => { e.preventDefault(); zoomMap(Math.exp(-Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 30 : 1))) * 0.0028), e); }, { passive: false });
    m.onpointerdown = (e) => { if (!fingers.size) dragged = false; fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY }); m.setPointerCapture(e.pointerId); };
    m.onpointermove = (e) => {
      const f = fingers.get(e.pointerId); if (!f) return; const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
      if (fingers.size > 1) { const [a, b] = [...fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y); dragged = true; if (spread) zoomMap(d / spread, { clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }); spread = d; return; }
      if (Math.hypot(e.clientX - f.sx, e.clientY - f.sy) > 6) dragged = true; if (dragged) { const s = hud.scale(); hud.pan(-dx / s, -dy / s); showMap(); }
    };
    m.onpointercancel = lift; m.onpointerup = lift; m.onclick = (e) => { if (dragged) return; const p = hud.spot(e); hud.pick(p.x, p.z, 16 * p.px); showMap(); }; }
  $('places').append(...[...map.marks].sort((a, b) => a.n.localeCompare(b.n)).map((m) => { const b = document.createElement('button'); b.textContent = m.n; b.onclick = () => { hud.picked = { x: m.rx / 10, z: m.rz / 10, name: m.n }; showMap(); }; return b; })); addEventListener('resize', () => { if (hud.big) showMap(); });
  drawGuide($('guidelist')); $('guideclose').onclick = () => guide(false); for (const id of ['keys', 'titlekeys']) $(id).onclick = () => guide(true); $('tomenu').onclick = () => mainMenu(); $('newjob').onclick = () => choose(true); $('roleback').onclick = () => choose(false); $('fetch').onclick = () => { pause(false); startJob(g.role); hud.say('Here it is', `Your ${ROLES[g.role].vehicle} is ready`); };
  $('rolelist').append(...ROLES.map((r, i) => { const b = document.createElement('button'), t = document.createElement('b'), d = document.createElement('span'), k = document.createElement('kbd'); k.textContent = i + 1; t.textContent = r.title; d.textContent = r.text; b.append(k, t, d); b.onclick = () => take(i); return b; })); for (const id of ['exit', 'titleexit']) $(id).onclick = exit;
  $('resume').onclick = () => pause(false); $('full').onclick = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {}); };
  $('reset').onclick = () => { g.money = 0; g.jobs_done = 0; save(); pause(false); hud.say('New start', 'Your money is back to K0'); };

  function readPad(dt) {
    const p = navigator.getGamepads?.().find((q) => q?.connected); if (!p) { Object.assign(pad, { x: 0, y: 0, gas: 0, brake: 0, hand: 0, run: 0 }); return; }
    const dead = (v) => (Math.abs(v) < 0.14 ? 0 : v), b = (i) => p.buttons[i]?.value ?? 0, hit = (i) => b(i) > 0.5 && !pad.last[i];
    Object.assign(pad, { x: dead(p.axes[0] ?? 0), y: -dead(p.axes[1] ?? 0), gas: b(7), brake: b(6), hand: b(0), run: b(0) }); const rx = dead(p.axes[2] ?? 0), ry = dead(p.axes[3] ?? 0); if (rx || ry) look(rx * dt * 900, ry * dt * 700);
    if (hit(3)) enter = true; if (hit(12)) reply(0); if (hit(13)) reply(1); if (hit(9)) guiding ? guide(false) : pause(!paused); if (hit(8)) bigmap(); if (hit(15)) station(); if (hit(14)) song(); pad.last = p.buttons.map((q) => q.value > 0.5);
  }

  // The player's indicators come on by themselves: for the next turn on the route, or when the wheel is over.
  let held2 = 0; const signal = () => {
    if (!g.in_car) { g.signal = 0; return; } const pace = Math.abs(g.speed), n = hud.route.goal ? hud.route.next() : null, steer = sim.car(g.car, CAR.steer);
    const want = n && n.at >= 0 && n.distance < 38 && (n.kind === 'left' || n.kind === 'right') ? (n.kind === 'left' ? 1 : 2) : pace > 1.5 && pace < 13 && Math.abs(steer) > 0.55 ? (steer < 0 ? 1 : 2) : 0;
    if (want) { g.signal = want; held2 = clock + 0.9; } else if (clock > held2) g.signal = 0;
  };

  const key = (...k) => (k.some((c) => keys.has(c)) ? 1 : 0);
  function input() {
    let buttons = 0; const x = clamp(key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft') + touch.x + pad.x, -1, 1);
    if (enter) { buttons |= BTN.ENTER; enter = false; } if (key('Space') || touch.hand || pad.hand > 0.5) buttons |= BTN.BRAKE; if (key('ShiftLeft', 'ShiftRight') || touch.run || pad.run > 0.5) buttons |= BTN.RUN;
    if (g.in_car) { throttle = clamp(key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown') + touch.gas - touch.brake + pad.gas - pad.brake, -1, 1); return [x, throttle, buttons]; }
    throttle = 0; const y = clamp(key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown') + touch.y + pad.y, -1, 1); return [Math.sin(yaw) * y - Math.cos(yaw) * x, Math.cos(yaw) * y + Math.sin(yaw) * x, buttons];
  }

  function onEvents(e) {
    sound.events(e, g);
    if (e & EV.CRASH) crash = Math.max(crash, g.hit); if (e & EV.CRASH) shake = Math.min(1, shake + g.hit * 0.03);
    if (e & EV.ENTER) hud.say(radio.name(), 'R changes the station, B the song', 3);
    if (e & EV.PICKUP) { const bike = g.role === ROLE.BIKE; hud.say(bike ? 'Parcel on board' : 'Passenger on board', `Get to ${map.marks[g.job_to].n} before the time runs out`); if (!bike) rider.board(map.marks[g.job_to].n, radio.station); }
    if (e & EV.STOP) { const off = g.got_off, on = g.got_on; hud.say(off ? `+K${Math.round(g.paid)}` : 'All aboard', `${off ? `${off} got off, ` : ''}${on} got on. Next stop: ${map.marks[g.job_to].n}`); save(); }
    if (e & EV.HUMP) { shake = Math.min(1, shake + 0.25); }
    if (e & EV.PAID) { const extra = rider.aboard ? rider.arrive(g.paid) : 0; g.money += extra; hud.say(`+K${Math.round(g.paid) + extra}`, extra ? `${rider.name} enjoyed the ride and added K${extra}` : g.role === ROLE.BIKE ? 'Parcel delivered' : 'Fare and tip paid'); save(); }
    if (e & (EV.LATE | EV.KO | EV.ARREST)) rider.leave();
    if (e & EV.LATE) hud.say('Too slow', g.role === ROLE.BIKE ? 'The customer sent the parcel back' : 'Your passenger got out without paying');
    if (e & EV.STAR) hud.say('Police are after you', 'Get out of sight to lose them', 3);
    if (e & EV.KO) hud.say('Knocked out', 'You are going to Ndola Central Hospital');
    if (e & EV.ARREST) { hud.say('Arrested', `The fine is K${Math.round(g.paid)}`); save(); }
    if (e & EV.RESPAWN) { yaw = g.h; settle = true; }
  }

  const pose = {}, eye = new THREE.Vector3(), aim = new THREE.Vector3(), want = new THREE.Vector3(); let shake = 0, settle = true, fov = 62, reachNow = 6;
  function cameraMove(dt, t) {
    sim.playerPose(t, pose); const pace = Math.abs(g.speed), car = g.in_car; looked -= dt;
    if (!playing) { looked = 0; yaw += dt * 0.05; pitch = 0.32; } else if (car && looked < 0 && pace > 1.5) { const back = g.speed < -2 && key('KeyS', 'ArrowDown') ? pose.h : pose.h; yaw += turn(yaw, back) * (1 - Math.exp(-3.4 * dt)); pitch += (0.17 - pitch) * (1 - Math.exp(-2 * dt)); }
    const far = playing ? (car ? 6.4 + pace * 0.06 : 3.7) : 16, high = car ? 1.35 : 1.45, sy = Math.sin(yaw), cy = Math.cos(yaw), cp = Math.cos(pitch);
    aim.set(pose.x, high, pose.z); want.set(aim.x - sy * cp * far, high + Math.sin(pitch) * far + (car ? 0.55 : 0.2), aim.z - cy * cp * far);
    // Come closer when a wall is in the way: fast inward, slowly back out.
    const free = Math.max(0.16, sim.sight(aim.x, aim.y, aim.z, want.x, want.y, want.z) - 0.06), goal = far * Math.min(1, free); reachNow += (goal - reachNow) * (goal < reachNow ? 1 - Math.exp(-22 * dt) : 1 - Math.exp(-3 * dt)); if (settle) { reachNow = goal; settle = false; }
    eye.copy(aim).lerp(want, reachNow / far); eye.y = Math.max(0.35, eye.y); shake *= Math.exp(-5 * dt); if (shake > 0.01) { eye.x += (Math.random() - 0.5) * shake * 0.35; eye.y += (Math.random() - 0.5) * shake * 0.35; }
    camera.position.copy(eye); camera.lookAt(aim.x + sy * 3, high + (car ? 0.1 : 0.15), aim.z + cy * 3); const f = 62 + (car ? Math.min(16, pace * 0.42) : 0); fov += (f - fov) * Math.min(1, dt * 4); if (Math.abs(camera.fov - fov) > 0.02) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  let last = performance.now(), left = 0, slow = 0, frames = 0, watched = 0, clock = 0, dark = 0;
  function frame(now) {
    if (leaving) return; requestAnimationFrame(frame); const real = (now - last) / 1000, dt = Math.min(0.1, real); last = now; readPad(dt);
    const still = paused || guiding || choosing || hud.big;
    if (!still) {
      left += dt; clock += dt; if (started && !playing) left = 0; while (left >= STEP) { const [ix, iz, b] = playing ? input() : [0, 0, 0]; const e = sim.step(ix, iz, b); if (e && playing) onEvents(e); left -= STEP; }
      const t = left / STEP; hour = (hour + dt / 60) % 24; cameraMove(dt, t); dark = heaven.update(hour, pose.x + Math.sin(yaw) * 25, pose.z + Math.cos(yaw) * 25, camera);
      renderer.toneMappingExposure = 0.8 + dark * 0.3 - 0.2 * heaven.noon; city.update(pose.x, pose.z, dark, clock, QUALITY[level].reach, QUALITY[level].far, (phase, side) => sim.light(phase, side)); signal(); cars.update(sim, t, dt, dark, clock); people.update(sim, t, dt, clock);
      const goal = playing ? hud.target() : null; // The glow is a mark to see from afar. Close up the stop itself shows the place, and the glow would hide it.
      beacon.visible = !!goal && Math.hypot(goal.rx / 10 - pose.x, goal.rz / 10 - pose.z) > 22; if (goal) { beacon.position.set(goal.rx / 10, 0, goal.rz / 10); beacon.material.uniforms.t.value = clock; }
      lamp.intensity = g.in_car ? dark * 48 : 0; lamp.position.set(pose.x + Math.sin(pose.h) * 2.1, 0.95, pose.z + Math.cos(pose.h) * 2.1); lamp.target.position.set(pose.x + Math.sin(pose.h) * 22, 0.1, pose.z + Math.cos(pose.h) * 22);
      beacon2.visible = playing && !!hud.picked; if (beacon2.visible) { beacon2.position.set(hud.picked.x, 0, hud.picked.z); beacon2.material.uniforms.t.value = clock; }
      if (pipe.bloom) pipe.bloom.strength = 0.12 + dark * 0.42; if (playing) { hud.update(dt, yaw, radio.name(), songLine()); rider.update(dt, { kmh: Math.abs(g.speed) * 3.6, crash, station: radio.station, left: g.job === 2 ? g.job_t : 1e9 }); crash = 0; const words = hud.talk(rider, reply); if (words) sound.talk(words, rider.name); } showWay();
      renderer.info.reset(); pipe.composer.render(dt);
    }
    sound.update(sim, dt, { dark, throttle, horn: horn || key('KeyH'), paused: still || !playing, camera: { rx: -Math.cos(yaw), rz: Math.sin(yaw) } });
    // Three slow seconds lower the quality by one step; the picture stays smooth on weak machines.
    if (auto && playing && !still && real < 0.5) { frames++; watched += real; if (watched > 3) { slow = watched / frames; if (slow > 0.0225 && level > 0) setQuality(level - 1, true); frames = watched = 0; } }
  }

  $('stars').innerHTML = '<i></i>'.repeat(5); resize(); await progress(0.85, 'Building your part of town');
  // The streets round the start stand before the game opens; the rest of the view follows square by square.
  for (let n = 1; n && performance.now() - began < 60000;) { const t = performance.now(); do n = city.stream(g.x, g.z, 420); while (n && performance.now() - t < 60); await progress(0.85 + 0.1 / (1 + n * 0.2), 'Building your part of town'); }
  lap('streets');
  for (let i = 0; i < 90; i++) sim.step(0, 0, 0);
  lap('ready');
  requestAnimationFrame(frame); await progress(1, ''); document.body.classList.add('ready'); $('play').disabled = false; $('play').focus();
  const begin = () => { sound.start(); playing = true; yaw = g.h; pitch = 0.2; settle = true; document.body.classList.add('playing'); $('title').hidden = true; view.focus(); };
  /** The player has chosen a job: the game starts, or goes on, with it. */
  function take(role) { const first = !started; if (first || role !== g.role) startJob(role); started = true; choosing = false; $('roles').hidden = true; if (paused) pause(false); begin(); hud.say(ROLES[role].title, ROLES[role].hello, 6); save(); }
  $('play').onclick = () => { if (started) begin(); else choose(true); };
  // For tests and tinkering from the console.
  globalThis.ndola = { times, take, startJob, sim, map, hud, rider, scene, camera, renderer, sound, setQuality, setHour: (h) => { hour = h; }, look: (y, p) => { yaw = y; pitch = p; looked = 1e9; }, get level() { return level; }, get playing() { return playing; } };
}

boot().catch((e) => { console.error(e); $('loading').textContent = /WebGL/i.test(e.message) ? 'This game needs WebGL 2. Turn on hardware acceleration in your browser settings, then reload.' : `The game could not start: ${e.message}`; });
