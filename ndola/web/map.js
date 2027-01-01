// The city: map.json holds roads and places, city.json holds buildings and trees by square.
// Both are made by ../tools/build_map.py.
//
// city.json is one string, the base64 of these bytes: "NDL1", the side of a square in decimetres, the first square (x, z), how many squares (x, z),
// then where each square starts, and one end. A square holds the number of buildings and trees, then
//   a rectangle: flag, x, z (u16), width and depth (in 0.2 m), angle (in 1/256 of half a turn)
//   another shape: flag with 64, number of corners, corners (i16)
//   a tree: x, z (u16)
// all in decimetres from the corner of the square. flag = style + floors * 4.
const M = 0.1;

/** Squares of `size` metres that hold things, to find what is near a place. */
export class Squares {
  constructor(size) { this.size = size; this.all = new Map(); }
  key(i, j) { return (i + 4096) * 8192 + j + 4096; }
  at(i, j) { return this.all.get(this.key(i, j)); }
  put(x, z, thing) { this.add(Math.floor(x / this.size), Math.floor(z / this.size), thing); }
  add(i, j, thing) { const k = this.key(i, j), l = this.all.get(k); if (l) l.push(thing); else this.all.set(k, [thing]); }
  /** Puts a thing in every square that a box touches. */
  cover(x0, z0, x1, z1, thing) { const s = this.size, i1 = Math.floor(Math.max(x0, x1) / s), j1 = Math.floor(Math.max(z0, z1) / s); for (let i = Math.floor(Math.min(x0, x1) / s); i <= i1; i++) for (let j = Math.floor(Math.min(z0, z1) / s); j <= j1; j++) this.add(i, j, thing); }
  /** Everything in the squares within `r` metres of (x, z). A thing may come twice if it was put in with `cover`. */
  * near(x, z, r) { const s = this.size, i1 = Math.floor((x + r) / s), j1 = Math.floor((z + r) / s); for (let i = Math.floor((x - r) / s); i <= i1; i++) for (let j = Math.floor((z - r) / s); j <= j1; j++) { const l = this.at(i, j); if (l) yield* l; } }
}

/** The map as the rest of the game uses it. `data` is map.json, `city` is city.json. */
export function openMap(data, city) {
  const text = atob(city), bytes = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  // Roads meet where they share a point.
  const index = new Map(), nodes = [], links = [];
  const node = (x, z) => { const k = (x + 100000) * 262144 + z + 100000; let i = index.get(k); if (i === undefined) { index.set(k, i = nodes.length / 2); nodes.push(x, z); } return i; };
  data.roads.forEach((r, id) => { let a = node(r.p[0], r.p[1]); for (let i = 2; i < r.p.length; i += 2) { const b = node(r.p[i], r.p[i + 1]); if (a !== b) links.push([a, b, r.w, r.o, id]); a = b; } });

  const v = new DataView(bytes.buffer);
  if (v.getUint32(0, true) !== 0x314c444e) throw new Error('city.json is not a city');
  const side = v.getUint32(4, true), x0 = v.getInt32(8, true), z0 = v.getInt32(12, true), nx = v.getUint32(16, true), nz = v.getUint32(20, true);

  /** One square: { buildings: [[style, floors, x, z, x, z, ...]], trees: [x, z, ...] }, in decimetres. */
  const tile = (i, j) => {
    const out = { buildings: [], trees: [] }; if (i < x0 || j < z0 || i >= x0 + nx || j >= z0 + nz) return out;
    let at = v.getUint32(24 + ((j - z0) * nx + i - x0) * 4, true); const ox = i * side, oz = j * side, houses = v.getUint16(at, true), trees = v.getUint16(at + 2, true); at += 4;
    for (let k = 0; k < houses; k++) {
      const flag = v.getUint8(at), b = [flag & 3, flag >> 2 & 15];
      if (flag & 64) { const n = v.getUint8(at + 1); at += 2; for (let c = 0; c < n; c++, at += 4) b.push(ox + v.getInt16(at, true), oz + v.getInt16(at + 2, true)); } else {
        const x = ox + v.getUint16(at + 1, true), z = oz + v.getUint16(at + 3, true), w = v.getUint8(at + 5), d = v.getUint8(at + 6), a = v.getUint8(at + 7) * Math.PI / 256, c = Math.cos(a), s = Math.sin(a); at += 8;
        for (const [p, q] of [[-w, -d], [w, -d], [w, d], [-w, d]]) b.push(x + p * c - q * s, z + p * s + q * c);
      }
      out.buildings.push(b);
    }
    for (let k = 0; k < trees * 2; k++, at += 2) out.trees.push((k & 1 ? oz : ox) + v.getUint16(at, true));
    return out;
  };

  return {
    ...data, nodes, links, side: side * M, tile,
    /** Calls `each(tile, i, j)` for every square of the city. */
    tiles(each) { for (let j = z0; j < z0 + nz; j++) for (let i = x0; i < x0 + nx; i++) each(tile(i, j), i, j); },
    /** The buildings of the squares within `r` metres of (x, z). */
    buildingsNear(x, z, r) { const s = side * M, out = []; for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++) for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) out.push(...tile(i, j).buildings); return out; },
  };
}
