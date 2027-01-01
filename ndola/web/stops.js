// Passenger stops: one on the kerb beside each landmark's pick-up point, facing the road.
import { Squares } from './map.js';

const M = 0.1, DEEP = 2.7; // metres from the edge of the road to the middle of the shelter

const gap = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - t * dx, z - az - t * dz); };

/** [{ x, z, h, name, waitX, waitZ }], in the order of `map.marks`. `h` faces the road. */
export function placeStops(map) {
  const at = (i) => [map.nodes[i * 2] * M, map.nodes[i * 2 + 1] * M];
  const squares = new Squares(200); for (const [a, b, half] of map.links) { const l = [...at(a), ...at(b), half * M]; squares.cover(l[0], l[1], l[2], l[3], l); }
  return map.marks.map((m) => {
    const x = m.rx * M, z = m.rz * M, links = [...new Set(squares.near(x, z, 90))], near = links.map((l) => [gap(x, z, l[0], l[1], l[2], l[3]), l]).sort((a, b) => a[0] - b[0])[0][1];
    const roads = links.filter((l) => gap(x, z, l[0], l[1], l[2], l[3]) < 60);
    const sides = []; for (const b of map.buildingsNear(x, z, 90)) for (let i = 2; i < b.length; i += 2) { const j = i + 2 < b.length ? i + 2 : 2; if (Math.hypot(b[i] * M - x, b[i + 1] * M - z) < 80) sides.push([b[i] * M, b[i + 1] * M, b[j] * M, b[j + 1] * M]); }
    const along = Math.atan2(near[2] - near[0], near[3] - near[1]), choices = [];
    // Slide along the road and try both kerbs; stay clear of walls and of every other road.
    for (let move = -6; move <= 6; move += 1) for (const s of [1, -1]) {
      const px = x + Math.sin(along) * move, pz = z + Math.cos(along) * move, off = near[4] + DEEP, sx = px + Math.cos(along) * s * off, sz = pz - Math.sin(along) * s * off;
      const road = Math.min(...roads.map((l) => gap(sx, sz, l[0], l[1], l[2], l[3]) - l[4])), wall = Math.min(20, ...sides.map((w) => gap(sx, sz, ...w)));
      const h = Math.atan2(px - sx, pz - sz);
      choices.push({ score: Math.min(road, DEEP) * 10 + Math.min(wall, 3.5) * 6 - Math.abs(move) * 0.3 + (s > 0 ? 0.5 : 0), stop: { x: sx, z: sz, h, name: m.n, waitX: sx + Math.sin(h) * 1.25, waitZ: sz + Math.cos(h) * 1.25 }, road, wall });
    }
    const best = choices.sort((a, b) => b.score - a.score)[0]; return { ...best.stop, road: best.road, wall: best.wall };
  });
}
