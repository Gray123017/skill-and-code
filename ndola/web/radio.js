// The radio: stations that play the songs of songs.js one after another, and a station for the player's own music.
import { CHANNELS, LICENCES } from './songs.js';

const MINE = CHANNELS.length;

export class Radio {
  /** `make` makes an audio player. Each station has its own, so that it goes on where it was left. */
  constructor({ make = () => new Audio(), random = Math.random } = {}) {
    this.make = make; this.random = random; this.station = 0; this.OFF = MINE + 1; this.MINE = MINE;
    this.channels = [...CHANNELS.map((c) => ({ name: c.name, songs: c.songs.map((s) => ({ title: s.title, by: s.by, url: `music/${s.file}` })) })), { name: 'My music', songs: [] }];
  }

  name() { return this.station === this.OFF ? 'Radio off' : this.channels[this.station].name; }

  /** The station of that name, as a number: the first when there is none. */
  find(name) { return name === 'Radio off' ? this.OFF : Math.max(0, this.channels.findIndex((c) => c.name === name)); }

  /** The song that is on: { title, by }. */
  now() { const c = this.channels[this.station]; return c?.queue?.length ? c.queue[0] : null; }

  /** Goes to a station, or to the next one that has songs. */
  tune(to = this.station + 1) {
    let k = to % (this.OFF + 1); if (!(k >= 0)) k = 0; if (k === MINE && !this.channels[MINE].songs.length) k = to > this.station ? this.OFF : 0;
    this.station = k;
  }

  /** Skips to the next song. */
  skip() { const c = this.channels[this.station]; if (c?.player) this.follow(c); }

  /** Takes the player's own songs, [{ name, url }], and turns to them. */
  mine(list) {
    const c = this.channels[MINE]; c.player?.pause(); c.queue = null; c.failed = 0;
    c.songs = list.map(({ name, url }) => ({ title: name.replace(/\.[^.]+$/, ''), by: '', url }));
    if (list.length) this.station = MINE; else if (this.station === MINE) this.station = 0;
  }

  /** A new round of all songs in any order, which does not begin with the song that was just on. */
  round(c) {
    const list = c.songs.map((s) => [this.random(), s]).sort((a, b) => a[0] - b[0]).map(([, s]) => s);
    if (list.length > 1 && list[0] === c.last) list.push(list.shift()); return list;
  }

  load(c) { c.player.src = c.queue[0].url; c.player.currentTime = 0; }

  follow(c) { c.last = c.queue.shift(); if (!c.queue.length) c.queue = this.round(c); this.load(c); c.started = false; }

  ready(c) {
    if (!c.player) {
      const p = c.player = this.make(); this.attach?.(p);
      p.addEventListener('ended', () => { c.failed = 0; this.follow(c); });
      // A broken or missing file: try the others, but not for ever.
      p.addEventListener('error', () => { if (!c.queue) return; c.failed = (c.failed ?? 0) + 1; if (c.failed < c.songs.length) this.follow(c); else { p.pause(); c.queue = []; } });
    }
    if (!c.queue) { c.queue = this.round(c); this.load(c); c.started = false; }
  }

  /** Plays or pauses, to be called again and again. */
  update(on) {
    this.channels.forEach((c, i) => {
      const wanted = on && i === this.station && c.songs.length > 0;
      if (wanted) this.ready(c);
      if (wanted && c.queue.length) { if (!c.started || c.player.paused) { c.started = true; c.player.play()?.catch?.(() => { c.started = false; }); } } else if (c.player && !c.player.paused) c.player.pause();
    });
  }
}

/** Lists the songs, their makers and licences. */
export function credits(into) {
  for (const c of CHANNELS) for (const s of c.songs) {
    const li = into.appendChild(document.createElement('li')), link = (text, href) => { const a = li.appendChild(document.createElement('a')); a.textContent = text; a.href = href; a.target = '_blank'; a.rel = 'noopener'; };
    li.append(`“${s.title}” by `); link(s.by, s.from); li.append(', '); link(s.licence, LICENCES[s.licence]);
  }
}

// The player's own songs are kept in this browser, and never sent anywhere.
const open = () => new Promise((done, fail) => { const r = indexedDB.open('ndola-drive', 1); r.onupgradeneeded = () => r.result.createObjectStore('music'); r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); });
const ask = async (mode, fn) => { const db = await open(); try { return await new Promise((done, fail) => { const t = db.transaction('music', mode), r = fn(t.objectStore('music')); t.oncomplete = () => done(r.result); t.onerror = t.onabort = () => fail(t.error); }); } finally { db.close(); } };
export const shelf = { get: async () => (await ask('readonly', (s) => s.get('songs'))) ?? [], set: (files) => ask('readwrite', (s) => s.put(files, 'songs')) };
