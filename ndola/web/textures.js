// Surfaces painted in code, so that the game ships no image files.
import * as THREE from 'three';

export function random(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

function paint(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d', { willReadFrequently: true }), w, h);
  return c;
}

export function texture(canvas, colour = true, repeat = true) {
  const t = new THREE.CanvasTexture(canvas);
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Speckle over the whole canvas. */
function grain(g, w, h, rnd, amount, tones, size = 2) {
  for (let i = 0; i < amount; i++) {
    g.fillStyle = tones[Math.floor(rnd() * tones.length)];
    const r = size * (0.4 + rnd());
    g.fillRect(rnd() * w, rnd() * h, r, r);
  }
}

/** Soft blotches that wrap at the edges. */
function blotches(g, w, h, rnd, n, tone, size) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, r = size * (0.4 + rnd());
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      const f = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      f.addColorStop(0, tone); f.addColorStop(1, 'transparent');
      g.fillStyle = f; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
}

/** A normal map from the brightness of a canvas. */
export function bumps(canvas, strength) {
  const { width: w, height: h } = canvas, src = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const at = (x, y) => { const i = (((y + h) % h) * w + ((x + w) % w)) * 4; return (src[i] + src[i + 1] + src[i + 2]) / 765; };
  return texture(paint(w, h, (g) => {
    const out = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
      out.data[i] = (dx / l * 0.5 + 0.5) * 255; out.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; out.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[i + 3] = 255;
    }
    g.putImageData(out, 0, 0);
  }), false);
}

export function grass() {
  const rnd = random(5);
  return paint(1024, 1024, (g, w, h) => {
    g.fillStyle = '#807f41'; g.fillRect(0, 0, w, h);
    blotches(g, w, h, rnd, 60, 'rgba(150,140,70,.35)', 130);
    blotches(g, w, h, rnd, 50, 'rgba(60,85,35,.4)', 110);
    g.lineWidth = 1.6;
    for (let i = 0; i < 42000; i++) {
      const x = rnd() * w, y = rnd() * h, a = -Math.PI / 2 + (rnd() - 0.5) * 1.6, l = 5 + rnd() * 9;
      g.strokeStyle = ['#9c9a50', '#6d7434', '#b8a662', '#59652c', '#8c8f44'][i % 5];
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  });
}

/** The red earth of the Copperbelt. */
export function soil() {
  const rnd = random(9);
  return paint(1024, 1024, (g, w, h) => {
    g.fillStyle = '#a4633d'; g.fillRect(0, 0, w, h);
    blotches(g, w, h, rnd, 60, 'rgba(190,125,80,.4)', 140);
    blotches(g, w, h, rnd, 50, 'rgba(110,60,35,.35)', 100);
    grain(g, w, h, rnd, 26000, ['#8b4f2f', '#b97a50', '#c79468', '#74412a'], 2.4);
    grain(g, w, h, rnd, 900, ['#d0b090', '#5c3422'], 6);
  });
}

/** Asphalt with painted lines. One repeat is the full road width by 12 m. */
export function asphalt(lines) {
  const rnd = random(21);
  return paint(1024, 1024, (g, w, h) => {
    g.fillStyle = '#4b4b4d'; g.fillRect(0, 0, w, h);
    blotches(g, w, h, rnd, 40, 'rgba(30,30,32,.35)', 160);
    blotches(g, w, h, rnd, 30, 'rgba(120,112,104,.25)', 140);
    grain(g, w, h, rnd, 60000, ['#3a3a3c', '#5b5b5d', '#6b6a68', '#2f2f31'], 2.2);
    g.fillStyle = 'rgba(28,28,30,.28)';
    for (const x of [0.17, 0.36, 0.64, 0.83]) g.fillRect((x - 0.035) * w, 0, 0.07 * w, h);
    g.strokeStyle = 'rgba(25,25,27,.7)'; g.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      let x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 12; k++) { x += (rnd() - 0.5) * 60; y += rnd() * 34; g.lineTo(x, y); } g.stroke();
    }
    // Red dust that gathers at the edges.
    for (const [a, b] of [[0, 0.09], [1, 0.91]]) {
      const f = g.createLinearGradient(a * w, 0, b * w, 0);
      f.addColorStop(0, 'rgba(164,99,61,.95)'); f.addColorStop(1, 'rgba(164,99,61,0)'); g.fillStyle = f; g.fillRect(0, 0, w, h);
    }
    if (lines) {
      g.fillStyle = 'rgba(236,232,218,.86)';
      if (lines === 'two-way') g.fillRect(w * 0.489, 0, w * 0.022, h * 0.36);
      g.fillRect(w * 0.07, 0, w * 0.014, h); g.fillRect(w * 0.916, 0, w * 0.014, h);
      if (lines === 'one-way') g.fillRect(w * 0.489, 0, w * 0.018, h * 0.3);
      g.globalCompositeOperation = 'source-over';
      grain(g, w, h, rnd, 9000, ['rgba(75,75,77,.8)'], 3);
    }
  });
}

/** Walls. Each canvas holds four bays by four floors, plus matching gloss and night-light maps. */
export function facade(style) {
  const rnd = random(style.length * 77 + 3), N = 4, S = 256;
  const lit = paint(N * S, N * S, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); });
  const gloss = paint(N * S, N * S, (g, w, h) => { g.fillStyle = '#00e000'; g.fillRect(0, 0, w, h); });
  const L = lit.getContext('2d'), G = gloss.getContext('2d');
  const map = paint(N * S, N * S, (g, w, h) => {
    g.fillStyle = '#efece6'; g.fillRect(0, 0, w, h);
    blotches(g, w, h, rnd, 26, 'rgba(120,95,75,.10)', 120);
    grain(g, w, h, rnd, 24000, ['rgba(0,0,0,.05)', 'rgba(255,255,255,.12)'], 2.4);
    const pane = (x, y, pw, ph, chance) => {
      const f = g.createLinearGradient(x, y, x + pw * 0.4, y + ph);
      f.addColorStop(0, '#51677a'); f.addColorStop(0.5, '#26323c'); f.addColorStop(1, '#141b21');
      g.fillStyle = f; g.fillRect(x, y, pw, ph);
      G.fillStyle = '#001a60'; G.fillRect(x, y, pw, ph);
      if (rnd() < chance) { L.fillStyle = ['#ffcf87', '#ffe2ad', '#ffd9a0', '#dfeaff'][Math.floor(rnd() * 4)]; L.globalAlpha = 0.5 + rnd() * 0.5; L.fillRect(x, y, pw, ph); L.globalAlpha = 1; }
    };
    for (let by = 0; by < N; by++) for (let bx = 0; bx < N; bx++) {
      const x = bx * S, y = by * S;
      if (style === 'house') {
        const door = bx === 1;
        if (door) { g.fillStyle = '#5b3a26'; g.fillRect(x + 88, y + 74, 80, 182); g.fillStyle = '#3f2819'; g.fillRect(x + 98, y + 88, 60, 68); g.fillRect(x + 98, y + 168, 60, 74); g.fillStyle = '#c9b26a'; g.fillRect(x + 154, y + 162, 7, 7); continue; }
        g.fillStyle = '#d8d2c6'; g.fillRect(x + 46, y + 76, 164, 112); g.fillStyle = '#b8b0a2'; g.fillRect(x + 40, y + 186, 176, 9);
        pane(x + 54, y + 84, 148, 96, 0.65);
        g.fillStyle = '#e9e6df'; g.fillRect(x + 126, y + 84, 5, 96);
        g.strokeStyle = 'rgba(235,235,230,.75)'; g.lineWidth = 2.5;
        for (let k = 1; k < 8; k++) { g.beginPath(); g.moveTo(x + 54 + k * 18.5, y + 84); g.lineTo(x + 54 + k * 18.5, y + 180); g.stroke(); }
      } else if (style === 'office') {
        g.fillStyle = '#cfc9be'; g.fillRect(x, y + 226, S, 30); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x, y + 222, S, 5);
        g.fillStyle = '#ded9cf'; g.fillRect(x, y, 22, S); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x + 22, y, 5, S);
        pane(x + 40, y + 52, 92, 148, 0.42); pane(x + 142, y + 52, 92, 148, 0.42);
        g.fillStyle = '#8d9499'; g.fillRect(x + 40, y + 120, 194, 5);
        if (rnd() < 0.3) { g.fillStyle = '#c4c6c6'; g.fillRect(x + 160, y + 178, 50, 34); g.fillStyle = '#6d7070'; g.fillRect(x + 166, y + 184, 28, 22); }
        if (rnd() < 0.5) { g.fillStyle = 'rgba(70,55,40,.13)'; g.fillRect(x + 40 + rnd() * 150, y + 200, 12, 56); }
      } else if (style === 'shop') {
        const tone = ['#b5482f', '#1f6f4a', '#d59a2b', '#2d5d8c', '#7a3f73', '#e8e2d2', '#c4622d', '#2f7f86'][(by * 3 + bx) % 8];
        g.fillStyle = tone; g.fillRect(x, y + 8, S, 58);
        g.fillStyle = 'rgba(255,255,255,.9)'; g.font = '700 32px sans-serif'; g.textAlign = 'center';
        g.fillText(['Chicken & chips', 'Pharmacy', 'Hardware', 'Salon', 'Phone repairs', 'Groceries', 'Chitenge', 'Tailor', 'Stationery', 'Bakery', 'Car spares', 'Nshima here', 'Print shop', 'Butchery', 'Furniture', 'Barber'][by * 4 + bx], x + 128, y + 48, 236);
        L.fillStyle = tone; L.globalAlpha = 0.45; L.fillRect(x, y + 8, S, 58); L.globalAlpha = 1;
        pane(x + 14, y + 82, 138, 148, 0.8); g.fillStyle = '#d6d2c8'; g.fillRect(x + 80, y + 82, 5, 148);
        for (let k = 0; k < 12; k++) { g.fillStyle = ['#c9893c', '#a34434', '#4b7c59', '#d8c27a'][k % 4]; g.globalAlpha = 0.6; g.fillRect(x + 20 + (k % 6) * 21, y + 172 + Math.floor(k / 6) * 26, 15, 20); g.globalAlpha = 1; }
        g.fillStyle = '#34383b'; g.fillRect(x + 168, y + 82, 74, 174); pane(x + 176, y + 90, 58, 156, 0.8);
        g.fillStyle = '#8b8478'; g.fillRect(x, y + 246, 160, 10);
      } else {
        for (let k = 0; k < 16; k++) { const f = g.createLinearGradient(x + k * 16, 0, x + k * 16 + 16, 0); f.addColorStop(0, 'rgba(0,0,0,.20)'); f.addColorStop(0.5, 'rgba(255,255,255,.16)'); f.addColorStop(1, 'rgba(0,0,0,.20)'); g.fillStyle = f; g.fillRect(x + k * 16, y, 16, S); }
        if (bx === 2) { g.fillStyle = '#58646b'; g.fillRect(x + 24, y + 70, 208, 186); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3; for (let k = 0; k < 9; k++) { g.beginPath(); g.moveTo(x + 24, y + 80 + k * 20); g.lineTo(x + 232, y + 80 + k * 20); g.stroke(); } } else if (by % 2 === 0) pane(x + 40, y + 34, 176, 40, 0.3);
      }
    }
  });
  const t = { map: texture(map), roughnessMap: texture(gloss, false), metalnessMap: null, emissiveMap: texture(lit) };
  t.metalnessMap = t.roughnessMap;
  return t;
}

/** Corrugated iron for roofs: one repeat is 2 m. */
export function iron() {
  const rnd = random(31);
  return paint(512, 512, (g, w, h) => {
    for (let k = 0; k < 16; k++) { const f = g.createLinearGradient(k * 32, 0, k * 32 + 32, 0); f.addColorStop(0, '#9a9a9a'); f.addColorStop(0.5, '#ffffff'); f.addColorStop(1, '#9a9a9a'); g.fillStyle = f; g.fillRect(k * 32, 0, 32, h); }
    blotches(g, w, h, rnd, 26, 'rgba(110,60,30,.25)', 70);
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 0, w, 5);
  });
}

export function concrete() {
  const rnd = random(41);
  return paint(512, 512, (g, w, h) => {
    g.fillStyle = '#b4aea4'; g.fillRect(0, 0, w, h);
    blotches(g, w, h, rnd, 40, 'rgba(80,72,62,.28)', 80);
    grain(g, w, h, rnd, 20000, ['#a29c92', '#c6c0b6', '#8c867c'], 2.4);
  });
}

/** A spray of leaves on a clear ground. */
export function leaves(kind) {
  const rnd = random(kind.length * 13);
  const tones = { mango: ['#2f4f1e', '#3d6427', '#4f7a30', '#648f3a'], jacaranda: ['#7a62b8', '#8f78cc', '#a48fdc', '#6a54a4', '#5a7a3a'], flame: ['#3f6426', '#55802f', '#c8452a', '#e0632e', '#6b9238'] }[kind];
  return paint(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 620; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * w * 0.43, x = w / 2 + Math.cos(a) * r, y = h / 2 + Math.sin(a) * r;
      g.save(); g.translate(x, y); g.rotate(rnd() * Math.PI * 2);
      g.fillStyle = tones[Math.floor(rnd() * tones.length)];
      g.beginPath(); g.ellipse(0, 0, 17 + rnd() * 10, 5 + rnd() * 4, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.16)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-18, 0); g.lineTo(18, 0); g.stroke();
      g.restore();
    }
  });
}

/** A round pool of light. */
export function glow() {
  return texture(paint(256, 256, (g) => {
    const f = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(0.25, 'rgba(255,255,255,.55)'); f.addColorStop(0.6, 'rgba(255,255,255,.14)'); f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f; g.fillRect(0, 0, 256, 256);
  }), true, false);
}

/** The light that a pair of headlamps throws on the road, brightest at the bottom edge. */
export function beam() {
  return texture(paint(256, 512, (g, w, h) => {
    g.filter = 'blur(14px)';
    for (const x of [0.36, 0.64]) {
      const f = g.createLinearGradient(0, h, 0, 0);
      f.addColorStop(0, 'rgba(255,255,255,.75)'); f.addColorStop(0.35, 'rgba(255,255,255,.4)'); f.addColorStop(0.95, 'rgba(255,255,255,0)');
      g.fillStyle = f; g.beginPath(); g.moveTo(w * x - 10, h - 24); g.lineTo(w * x + 10, h - 24); g.lineTo(w * x + 66, 30); g.lineTo(w * x - 66, 30); g.fill();
    }
  }), true, false);
}
