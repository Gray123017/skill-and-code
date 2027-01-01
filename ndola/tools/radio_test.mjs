// The radio: real songs, one after another, and the player's own: `node --test tools/radio_test.mjs`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { Radio } from '../web/radio.js';
import { CHANNELS, LICENCES } from '../web/songs.js';

const made = [];
class Player extends EventTarget {
  constructor() { super(); this.paused = true; this.currentTime = 0; this.src = ''; made.push(this); }
  play() { if (!this.src) throw new Error('nothing to play'); this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
}
const radio = (random = () => 0) => { made.length = 0; return new Radio({ make: () => new Player(), random }); };
const playing = () => made.filter((p) => !p.paused);

test('every song on the list is a real MP3 with a maker and a licence, and no file is left over', () => {
  const files = CHANNELS.flatMap((c) => c.songs.map((s) => s.file));
  assert.deepEqual([...files].sort(), readdirSync(new URL('../web/music/', import.meta.url)).sort()); assert.equal(new Set(files).size, files.length);
  for (const c of CHANNELS) { assert.ok(c.songs.length >= 3, `${c.name} has ${c.songs.length} songs`); for (const s of c.songs) { assert.ok(s.title && s.by && LICENCES[s.licence] && s.from.startsWith('https://'), s.file); const b = readFileSync(new URL(`../web/music/${s.file}`, import.meta.url)); assert.ok(b.toString('latin1', 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0), `${s.file} is no MP3`); assert.ok(b.length > 1e6, `${s.file} is short`); } }
});

test('one song plays at a time, and only when the radio is on', () => {
  const r = radio(); r.update(false); assert.equal(playing().length, 0);
  r.update(true); assert.equal(playing().length, 1); assert.match(playing()[0].src, /^music\/.+\.mp3$/);
  r.update(false); assert.equal(playing().length, 0);
});

test('a station goes on where it was left', () => {
  const r = radio(); r.update(true); const first = playing()[0]; first.currentTime = 40;
  r.tune(); r.update(true); assert.equal(playing().length, 1); assert.notEqual(playing()[0], first);
  r.tune(0); r.update(true); assert.equal(playing()[0], first); assert.equal(first.currentTime, 40);
});

test('the next song follows by itself, and every song comes round before one returns', () => {
  const r = radio(Math.random), heard = []; r.update(true);
  for (let i = 0; i < CHANNELS[0].songs.length; i++) { heard.push(r.now().title); playing()[0].dispatchEvent(new Event('ended')); r.update(true); }
  assert.deepEqual([...heard].sort(), CHANNELS[0].songs.map((s) => s.title).sort());
});

test('a song that cannot be played is skipped, and a station where none can falls silent', () => {
  const r = radio(); r.update(true); const before = r.now().title; made[0].dispatchEvent(new Event('error')); r.update(true); assert.notEqual(r.now().title, before);
  for (let i = 0; i < 20; i++) { made[0].dispatchEvent(new Event('error')); r.update(true); } assert.equal(playing().length, 0);
});

test('the player’s own songs are a station of their own, which is left out when there are none', () => {
  const r = radio(), names = () => { const out = []; do { out.push(r.name()); r.tune(); } while (r.station !== 0); return out; };
  assert.deepEqual(names(), [...CHANNELS.map((c) => c.name), 'Radio off']);
  r.mine([{ name: 'Yo Maps - My song.mp3', url: 'blob:1' }]); assert.equal(r.name(), 'My music'); r.update(true); assert.equal(playing()[0].src, 'blob:1'); assert.equal(r.now().title, 'Yo Maps - My song');
  r.mine([]); assert.equal(r.station, 0);
  r.tune(r.OFF); r.update(true); assert.equal(playing().length, 0); assert.equal(r.now(), null);
});

test('the first station plays African music, with singing in it', () => {
  assert.equal(CHANNELS[0].name, 'Masala Beats'); assert.ok(CHANNELS[0].songs.length >= 8); assert.ok(CHANNELS[0].songs.some((s) => s.title === 'Tafi Maradi'));
});

test('a saved station is found again by its name, and an unknown one is the first', () => {
  const r = radio(); for (const k of [1, r.MINE, r.OFF]) { r.station = k; assert.equal(r.find(r.name()), k); }
  for (const old of [undefined, 2, 'Gone FM']) assert.equal(r.find(old), 0);
});
