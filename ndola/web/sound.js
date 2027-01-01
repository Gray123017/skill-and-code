// Engine, tyres, crashes, sirens, birds and crickets are made in code. The radio plays songs: see radio.js.
import { CAR, MODE, N_CARS, EV } from './sim.js';
import { Radio } from './radio.js';

const note = (n) => 440 * 2 ** ((n - 69) / 12);

export class Sound {
  constructor() { this.ready = false; this.volume = 0.8; this.music = 0.6; this.radio = new Radio(); }

  /** Browsers allow sound only after a click or key press, so this runs from one. */
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const c = this.ctx = new AudioContext();
    this.out = c.createGain(); this.out.gain.value = this.volume;
    const press = c.createDynamicsCompressor(), loud = c.createGain(); press.threshold.value = -16; press.ratio.value = 6; press.attack.value = 0.004; loud.gain.value = 2.6;
    // Rounds off the loudest peaks, so that a crash never crackles.
    const limit = c.createWaveShaper(), curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = (i / 512 - 1) * 3; curve[i] = Math.tanh(x) * 0.95; }
    limit.curve = curve; limit.oversample = '2x'; const fit = c.createGain(); fit.gain.value = 1 / 3;
    this.meter = c.createAnalyser(); this.meter.fftSize = 8192;
    this.out.connect(loud).connect(press).connect(fit).connect(limit).connect(this.meter).connect(c.destination);
    this.fx = c.createGain(); this.fx.connect(this.out);
    // Open-air echo.
    this.echo = c.createConvolver(); const len = c.sampleRate * 1.6, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.5; }
    this.echo.buffer = ir; const wet = c.createGain(); wet.gain.value = 0.22; this.echo.connect(wet).connect(this.out); this.fx.connect(this.echo);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const nd = this.noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.engine = this.makeEngine(); this.others = Array.from({ length: 4 }, () => this.makeEngine(true));
    this.tyre = this.hiss('bandpass', 1500, 3); this.tyre2 = this.hiss('bandpass', 2300, 9); this.wind = this.hiss('lowpass', 500, 0.5); this.city = this.hiss('lowpass', 220, 0.4); this.hornGain = this.makeHorn(); this.siren = this.makeSiren();
    this.speaker = c.createGain(); this.speaker.gain.value = 0; this.speaker.connect(this.out); this.radio.attach = (player) => c.createMediaElementSource(player).connect(this.speaker);
    this.bird = 0; this.ready = true;
  }

  setVolume(v) { this.volume = v; if (this.ctx) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }

  hiss(type, freq, q) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(this.fx); s.start(0, Math.random()); return { f, g };
  }

  makeEngine(far) {
    const c = this.ctx, mix = c.createGain(), drive = c.createWaveShaper(), tone = c.createBiquadFilter(), g = c.createGain(), pan = c.createStereoPanner(), curve = new Float32Array(257);
    for (let i = 0; i < 257; i++) curve[i] = Math.tanh((i / 128 - 1) * 2.6);
    drive.curve = curve; tone.type = 'lowpass'; tone.Q.value = 1.2; g.gain.value = 0;
    const osc = [['sawtooth', 1, 0.42], ['square', 0.5, 0.36], ['sawtooth', 1.507, 0.16], ['triangle', 0.25, 0.4]].map(([type, ratio, vol]) => { const o = c.createOscillator(), v = c.createGain(); o.type = type; o.frequency.value = 40 * ratio; v.gain.value = vol; o.connect(v).connect(mix); o.start(); return [o, ratio]; });
    // Uneven firing gives the idle its lump.
    const lump = c.createOscillator(), depth = c.createGain(); lump.frequency.value = 9; depth.gain.value = 0.18; lump.connect(depth).connect(mix.gain); lump.start();
    mix.connect(drive).connect(tone).connect(g).connect(pan).connect(far ? this.fx : this.out);
    return { osc, tone, g, pan, lump, depth };
  }

  makeHorn() { const c = this.ctx, g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600; g.gain.value = 0; for (const hz of [415, 523]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.connect(f); o.start(); } f.connect(g).connect(this.fx); return g; }

  makeSiren() { const c = this.ctx, o = c.createOscillator(), lfo = c.createOscillator(), depth = c.createGain(), f = c.createBiquadFilter(), g = c.createGain(), pan = c.createStereoPanner(); o.type = 'square'; o.frequency.value = 940; lfo.frequency.value = 0.42; lfo.type = 'triangle'; depth.gain.value = 380; lfo.connect(depth).connect(o.frequency); f.type = 'bandpass'; f.frequency.value = 1200; f.Q.value = 0.8; g.gain.value = 0; o.connect(f).connect(g).connect(pan).connect(this.fx); o.start(); lfo.start(); return { g, pan }; }

  tone(type, hz, at, len, vol, to = this.fx, slide = 0) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(hz, at); if (slide) o.frequency.exponentialRampToValueAtTime(slide, at + len);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, at + len); o.connect(g).connect(to); o.start(at); o.stop(at + len + 0.05);
  }

  /** A passenger's voice: one short sung sound per syllable, at a pitch of their own. */
  talk(words, name) {
    if (!this.ready) return; const base = 120 + [...name].reduce((n, c) => n + c.charCodeAt(0), 0) % 110; let t = this.ctx.currentTime + 0.05;
    for (const word of words.split(' ')) { for (const v of word.toLowerCase().match(/[aeiouy]+/g) ?? ['a']) { const hz = base * (0.9 + Math.random() * 0.25), vowel = { a: 800, e: 560, i: 340, o: 500, u: 360 }[v[0]] ?? 400; this.tone('triangle', hz, t, 0.11, 0.3, this.fx, hz * 0.93); this.tone('sine', Math.round(vowel / hz) * hz, t, 0.09, 0.12); t += 0.115; } t += /[.,!?]$/.test(word) ? 0.2 : 0.035; }
  }
  burst(type, hz, q, at, len, vol, to = this.fx) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = type; f.frequency.value = hz; f.Q.value = q; g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + len); s.connect(f).connect(g).connect(to); s.start(at, Math.random()); s.stop(at + len + 0.02);
  }

  events(bits, game) {
    if (!this.ready) return; const t = this.ctx.currentTime;
    if (bits & EV.CRASH && t - (this.lastCrash ?? -1) > 0.12) {
      this.lastCrash = t; const v = Math.min(1, game.hit / 22);
      this.burst('lowpass', 900 + v * 2600, 0.7, t, 0.18 + v * 0.5, 0.25 + v * 0.7); this.tone('sine', 95, t, 0.25, 0.3 + v * 0.6, this.fx, 34);
      for (const hz of [523, 811, 1340, 2210]) this.tone('triangle', hz * (0.9 + Math.random() * 0.2), t, 0.12 + v * 0.35, 0.05 + v * 0.07);
      if (v > 0.45) for (let i = 0; i < 12; i++) this.tone('sine', 2600 + Math.random() * 4200, t + 0.05 + Math.random() * 0.5, 0.09, 0.035);
    }
    if (bits & EV.PED) { this.burst('lowpass', 420, 1, t, 0.2, 0.7); this.tone('sine', 120, t, 0.2, 0.5, this.fx, 50); }
    if (bits & (EV.ENTER | EV.EXIT)) { this.burst('lowpass', 700, 1, t, 0.12, 0.5); this.tone('sine', 105, t + 0.02, 0.13, 0.5, this.fx, 60); if (bits & EV.ENTER) for (let i = 0; i < 5; i++) this.burst('bandpass', 420, 4, t + 0.35 + i * 0.09, 0.07, 0.4); }
    if (bits & EV.PICKUP) [72, 76, 79].forEach((n, i) => this.tone('triangle', note(n), t + i * 0.09, 0.3, 0.2));
    if (bits & EV.PAID) [72, 76, 79, 84, 88].forEach((n, i) => { this.tone('triangle', note(n), t + i * 0.075, 0.45, 0.22); this.tone('sine', note(n + 12), t + i * 0.075, 0.3, 0.08); });
    if (bits & EV.HUMP) { this.tone('sine', 95, t, 0.16, 0.5, this.fx, 42); this.tone('sine', 80, t + 0.13, 0.14, 0.35, this.fx, 38); }
    if (bits & EV.STOP) { this.tone('square', 660, t, 0.08, 0.06); if (game.paid) [72, 76, 79].forEach((n, i) => this.tone('triangle', note(n), t + 0.1 + i * 0.07, 0.35, 0.2)); }
    if (bits & EV.LATE) [67, 63, 58].forEach((n, i) => this.tone('sawtooth', note(n), t + i * 0.17, 0.3, 0.1));
    if (bits & EV.STAR) { this.tone('square', 880, t, 0.1, 0.1); this.tone('square', 1175, t + 0.11, 0.2, 0.1); }
    if (bits & (EV.KO | EV.ARREST)) { [45, 48, 52].forEach((n) => this.tone('sawtooth', note(n), t, 2.4, 0.11, this.fx, note(n - 5))); this.tone('sine', 60, t, 1.6, 0.6, this.fx, 28); }
  }

  update(sim, dt, { dark, throttle, horn, paused, camera }) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime, g = sim.game, set = (p, v, k = 0.06) => p.setTargetAtTime(v, t, k);
    if (paused) { for (const e of [this.engine, ...this.others, this.siren, this.tyre, this.tyre2, this.wind, this.city]) set(e.g.gain, 0); set(this.hornGain.gain, 0); set(this.speaker.gain, 0); this.radio.update(false); return; }
    const pace = Math.abs(g.speed);
    // Five gears: the note climbs, then drops at each change.
    if (g.in_car) {
      const gears = [0, 8, 15, 23, 32, 60]; let gear = 0; while (gear < 4 && pace > gears[gear + 1]) gear++;
      const rev = 0.24 + 0.76 * (pace - gears[gear] * 0.55) / (gears[gear + 1] - gears[gear] * 0.55), i = g.car, slip = Math.abs(sim.car(i, CAR.vx) * Math.cos(g.h) - sim.car(i, CAR.vz) * Math.sin(g.h));
      this.rev = (this.rev ?? 0.2) + (rev - (this.rev ?? 0.2)) * Math.min(1, dt * 9); this.voice(this.engine, 24 + this.rev * 118, 260 + this.rev * 1500 + Math.abs(throttle) * 900, 0.11 + Math.abs(throttle) * 0.09, 0);
      const skid = Math.max(0, Math.min(1, (slip - 2.2) / 7)); set(this.tyre.g.gain, skid * 0.3, 0.04); set(this.tyre2.g.gain, skid * 0.26, 0.04); set(this.tyre2.f.frequency, 1700 + skid * 900 + Math.random() * 120);
    } else { set(this.engine.g.gain, 0); set(this.tyre.g.gain, 0); set(this.tyre2.g.gain, 0); this.step(g, t); }
    set(this.wind.g.gain, Math.min(0.22, pace * pace * 0.00016)); set(this.wind.f.frequency, 300 + pace * 28); set(this.city.g.gain, 0.12); set(this.hornGain.gain, horn && g.in_car ? 0.13 : 0, 0.012);

    // The nearest cars, heard from the side they are on.
    const near = []; let siren = null;
    for (let i = 0; i < N_CARS; i++) { const m = sim.car(i, CAR.mode); if (m !== MODE.TRAFFIC && m !== MODE.POLICE) continue; const x = sim.car(i, CAR.x) - g.x, z = sim.car(i, CAR.z) - g.z, e = [Math.hypot(x, z), i, Math.max(-1, Math.min(1, (x * camera.rx + z * camera.rz) / 25))]; near.push(e); if (m === MODE.POLICE && (!siren || e[0] < siren[0])) siren = e; }
    near.sort((a, b) => a[0] - b[0]);
    this.others.forEach((e, k) => { const n = near[k]; if (!n || n[0] > 70) { set(e.g.gain, 0); return; } const s = sim.car(n[1], CAR.speed); this.voice(e, 30 + s * 4.4, 300 + s * 40, 0.13 / (1 + (n[0] / 7) ** 2), n[2]); });
    set(this.siren.g.gain, siren ? 0.3 / (1 + (siren[0] / 28) ** 2) : 0, 0.1); if (siren) set(this.siren.pan.pan, siren[2]);

    // Birds by day, crickets by night.
    if ((this.bird -= dt) < 0) {
      this.bird = 0.5 + Math.random() * 2.6;
      if (dark < 0.4) { const hz = 2300 + Math.random() * 2200, n = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) this.tone('sine', hz * (1 + Math.random() * 0.2), t + i * 0.13, 0.1, 0.018, this.fx, hz * (0.8 + Math.random() * 0.5)); } else for (let i = 0; i < 9; i++) this.tone('sine', 4300 + Math.random() * 60, t + i * 0.055, 0.035, 0.014);
    }
    set(this.speaker.gain, this.music * 2.4, 0.25); this.radio.update(!!g.in_car && this.music > 0);
  }

  voice(e, hz, cut, vol, pan) { const t = this.ctx.currentTime; for (const [o, r] of e.osc) o.frequency.setTargetAtTime(hz * r, t, 0.04); e.tone.frequency.setTargetAtTime(cut, t, 0.05); e.g.gain.setTargetAtTime(vol, t, 0.05); e.pan.pan.setTargetAtTime(pan, t, 0.05); e.lump.frequency.setTargetAtTime(hz / 4, t, 0.05); }

  step(g, t) { this.stride = (this.stride ?? 0) + g.speed / 60; if (this.stride > (g.speed > 5 ? 1.5 : 0.95)) { this.stride = 0; this.burst('bandpass', 260 + Math.random() * 120, 1.2, t, 0.07, 0.24); this.burst('highpass', 3200, 0.7, t, 0.03, 0.035); } }
}
