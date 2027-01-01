#!/usr/bin/env python3
"""Turn open map data of Ndola into web/map.json (roads and places) and web/city.json (buildings and trees).

usage: build_map.py DIR OUT_DIR      (needs pyarrow; made from Overture release 2026-12-16.0)

DIR holds segment.parquet, building.parquet and land_use.parquet of Overture Maps, cut to the box below.
Roads come from OpenStreetMap; buildings from OpenStreetMap, Google Open Buildings and Microsoft ML
Buildings. All are open data (ODbL). Nothing here comes from Google Maps itself, whose terms forbid it.

Units are decimetres, x points east and z south, from the same origin as the first version of the game.
city.json is read by ../web/map.js, which describes it.
"""
import base64
import collections
import math
import os
import random
import struct
import sys

LAT0, LON0 = -12.9705, 28.641
KX, KZ = 111320 * math.cos(math.radians(LAT0)), 110620
HW, HH = 8400, 7800  # half the size of the city, in metres
TILE = 2560
HALF_WIDTH = {"trunk": 5.5, "primary": 5.5, "secondary": 4.8, "tertiary": 4.2, "unclassified": 3.6, "residential": 3.4, "living_street": 3.0}
CLASS = {"trunk": 0, "primary": 0, "secondary": 1, "tertiary": 2, "unclassified": 3, "residential": 4, "living_street": 4}
CENTRE = (28.6455, -12.9730)  # the business district, around Buteko and President Avenue
OLD = (28.627, -12.981, 28.655, -12.960)  # the centre, where streets are tarred

# Places that jobs can start or end at: name, kind, lat, lon. The first 17 are the game's first stops.
LANDMARKS = [
    ("Ndola Central Hospital", "hospital", -12.9709397, 28.6348913),
    ("Cathedral", "church", -12.9691317, 28.6397107),
    ("Civic Centre", "civic", -12.9737634, 28.6421080),
    ("Public Library", "civic", -12.9704013, 28.6472733),
    ("Fire Station", "civic", -12.9752968, 28.6358390),
    ("Baptist Church", "church", -12.9680743, 28.6418071),
    ("St Andrew's Church", "church", -12.9725358, 28.6458472),
    ("Ministry of Lands", "civic", -12.9735320, 28.6446606),
    ("Dominican Convent School", "school", -12.9706575, 28.6383533),
    ("Ndola Primary School", "school", -12.9761695, 28.6426013),
    ("Kansenshi Secondary School", "school", -12.9666480, 28.6333645),
    ("Cricket Club", "sport", -12.9784208, 28.6359275),
    ("Bowling Club", "sport", -12.9749874, 28.6403093),
    ("Kanini Sports Club", "sport", -12.9776240, 28.6277897),
    ("Hindu Hall", "civic", -12.9781675, 28.6337068),
    ("Z-Mart Mall", "shop", -12.9744674, 28.6484275),
    ("Kansenshi Shops", "shop", -12.9605189, 28.6323672),
    ("Ndola Bus Station", "bus", -12.9686, 28.64954),
    ("Masala Bus Station", "bus", -12.99739, 28.64295),
    ("Masala Market", "shop", -12.9973, 28.6402),
    ("Chifubu Market", "shop", -12.9354, 28.6119),
    ("Chifubu Secondary School", "school", -12.9409, 28.6220),
    ("Pamodzi Primary School", "school", -12.9317, 28.6277),
    ("Arthur Davison Children's Hospital", "hospital", -12.9478, 28.6472),
    ("Military Hospital", "hospital", -12.9911, 28.6544),
    ("Levy Mwanawasa Stadium", "sport", -12.9751, 28.6114),
    ("Jacaranda Mall", "shop", -13.0045, 28.6497),
    ("Kafubu Mall", "shop", -12.9808, 28.6402),
    ("Trade Fair Grounds", "civic", -13.0220, 28.6572),
    ("Northrise University", "school", -12.9827, 28.5815),
]
# Compounds and suburbs. Each gets a stop at its main junction.
COMPOUNDS = [
    ("Masala", -12.9974, 28.6394), ("Chifubu", -12.9340, 28.6111), ("Twapia", -12.9926, 28.5896), ("Hill Crest", -12.9805, 28.6158),
    ("Kantolomba", -13.0233, 28.6257), ("Kansenshi", -12.9564, 28.6233), ("Pamodzi", -12.9317, 28.6229), ("Kawama", -12.9129, 28.6136),
    ("Kawama East", -12.9281, 28.6303), ("Chipulukusu", -12.9323, 28.6558), ("Itawa", -12.9866, 28.6610), ("Ndeke", -13.0066, 28.6640),
    ("Nkwazi", -12.9388, 28.6444), ("Northrise", -12.9500, 28.6400), ("Chichele", -13.0067, 28.5712),
]


def xz(lon, lat):
    return (lon - LON0) * KX, (LAT0 - lat) * KZ


def wkb(b):
    """Lines and outer rings of a WKB geometry, in metres."""
    def read(at):
        e = "<" if b[at] else ">"
        kind, = struct.unpack_from(e + "I", b, at + 1)
        at += 5
        kind %= 1000

        def points(at):
            n, = struct.unpack_from(e + "I", b, at)
            v = struct.unpack_from(f"{e}{n * 2}d", b, at + 4)
            return [xz(v[i], v[i + 1]) for i in range(0, n * 2, 2)], at + 4 + n * 16
        if kind == 1:
            return [], at + 16
        if kind == 2:
            p, at = points(at)
            return [p], at
        n, = struct.unpack_from(e + "I", b, at)
        at += 4
        out = []
        for i in range(n):
            if kind == 3:
                p, at = points(at)
                if i == 0:
                    out.append(p)
            else:
                p, at = read(at)
                out += p
        return out, at
    return read(0)[0]


def clip(points):
    """Split a polyline into the runs that lie inside the city."""
    runs, run = [], []
    for p in points + [None]:
        if p and abs(p[0]) <= HW and abs(p[1]) <= HH:
            run.append(p)
        else:
            if len(run) > 1:
                runs.append(run)
            run = []
    return runs


def seg_dist(px, pz, ax, az, bx, bz):
    dx, dz = bx - ax, bz - az
    d = dx * dx + dz * dz
    t = 0 if d == 0 else max(0, min(1, ((px - ax) * dx + (pz - az) * dz) / d))
    return math.hypot(px - ax - t * dx, pz - az - t * dz), ax + t * dx, az + t * dz


def area(p):
    return sum(p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1] for i in range(len(p))) / 2


def rectangle(g):
    """(fill, cx, cz, width, depth, angle) of the smallest rectangle that has a side of `g` in it."""
    best = None
    for a, b in zip(g, g[1:] + g[:1]):
        l = math.dist(a, b)
        if l < 1:
            continue
        ux, uz = (b[0] - a[0]) / l, (b[1] - a[1]) / l
        u, v = [p[0] * ux + p[1] * uz for p in g], [-p[0] * uz + p[1] * ux for p in g]
        w, d = max(u) - min(u), max(v) - min(v)
        if not best or w * d < best[3] * best[4]:
            mu, mv = (max(u) + min(u)) / 2, (max(v) + min(v)) / 2
            best = (0, mu * ux - mv * uz, mu * uz + mv * ux, w, d, math.atan2(uz, ux))
    return best and (abs(area(g)) / (best[3] * best[4] or 1), *best[1:])


def dm(points):
    return [round(v * 10) for p in points for v in p]


def join_rings(lines, key):
    """The data cuts a roundabout into pieces. Put each back together as one closed one-way road."""
    length = lambda p: sum(math.dist(a, b) for a, b in zip(p, p[1:]))
    ends = collections.defaultdict(list)
    for i, (cls, _, oneway, _, p) in enumerate(lines):
        if (CLASS[cls] <= 3 or oneway) and length(p) < 130 and key(p[0]) != key(p[-1]):
            ends[key(p[0])].append((i, p))
            ends[key(p[-1])].append((i, p[::-1]))
    used, rings = set(), []

    def round_ring(p):
        cx, cz = sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p)
        r = [math.dist(q, (cx, cz)) for q in p]
        return len(p) >= 8 and 5 < min(r) and max(r) < min(60, min(r) * 1.16 + 1)

    def walk(home, at, path, ids, left):
        for i, p in ends[at]:
            l = length(p)
            if i in ids or i in used or l > left:
                continue
            whole = path + p[1:]
            if key(p[-1]) == home:
                if round_ring(whole[1:]):
                    return whole, ids + [i]
            elif len(ids) < 14 and math.dist(p[-1], whole[0]) < 125:
                # A roundabout bends the same gentle way all along.
                a, b, c = whole[-len(p) - 1] if len(whole) > len(p) else None, p[0], p[1]
                if a and math.cos(math.atan2(b[0] - a[0], b[1] - a[1]) - math.atan2(c[0] - b[0], c[1] - b[1])) < 0.2:
                    continue
                hit = walk(home, key(p[-1]), whole, ids + [i], left - l)
                if hit:
                    return hit
        return None
    for start in list(ends):
        for i, p in ends[start]:
            if i in used or key(p[-1]) == start:
                continue
            hit = walk(start, key(p[-1]), p, [i], 330 - length(p))
            if hit:
                ring, ids = hit
                used.update(ids)
                # Traffic keeps left, so it goes round clockwise.
                rings.append([min((lines[k][0] for k in ids), key=CLASS.get), "", True, "paved", ring if area(ring[:-1]) > 0 else ring[::-1]])
                break
    print(len(rings), "roundabouts:", [(round(sum(q[0] for q in r[4]) / len(r[4])), round(sum(q[1] for q in r[4]) / len(r[4]))) for r in rings])
    return [l for i, l in enumerate(lines) if i not in used] + rings


def main(folder, out):
    import json
    import pyarrow.parquet as pq
    rows = lambda name, cols: pq.read_table(os.path.join(folder, name + ".parquet"), columns=cols).to_pylist()
    rnd = random.Random(260)
    title = lambda r: (r["names"] or {}).get("primary") or ""

    # Buildings first: how big and how close they are tells a compound from a suburb.
    houses = []
    for r in rows("building", ["geometry", "class"]):
        for g in wkb(r["geometry"])[:1]:
            if len(g) > 1 and math.dist(g[0], g[-1]) < 0.05:
                g.pop()
            if len(g) < 3 or not all(abs(x) < HW and abs(z) < HH for x, z in g):
                continue
            size = area(g)
            if abs(size) < 9:
                continue
            houses.append((g if size > 0 else g[::-1], abs(size), r["class"] or ""))
    crowd = collections.Counter((int(g[0][0] // 200), int(g[0][1] // 200)) for g, size, _ in houses if size < 130)

    lines, rails = [], []
    for r in rows("segment", ["geometry", "class", "subtype", "names", "access_restrictions", "road_surface", "road_flags"]):
        if r["subtype"] == "rail":
            rails += [dm(p) for g in wkb(r["geometry"]) for p in clip(g)]
            continue
        if r["class"] not in HALF_WIDTH:
            continue
        oneway = any(a["access_type"] == "denied" and (a["when"] or {}).get("heading") == "backward" for a in r["access_restrictions"] or [])
        surface = (r["road_surface"] or [{}])[0].get("value")
        for g in wkb(r["geometry"]):
            for p in clip(g):
                lines.append([r["class"], title(r), oneway, surface, p])

    # Keep only what can be driven to from the centre.
    key = lambda p: (round(p[0] * 10), round(p[1] * 10))
    top = {}

    def find(a):
        while top.setdefault(a, a) != a:
            top[a] = top[top[a]]
            a = top[a]
        return a
    for *_, p in lines:
        for a, b in zip(p, p[1:]):
            top[find(key(a))] = find(key(b))
    main_part = collections.Counter(find(key(p[0])) for *_, p in lines).most_common(1)[0][0]
    cut = [l for l in lines if find(key(l[4][0])) != main_part]
    lines = [l for l in lines if find(key(l[4][0])) == main_part]

    lines = join_rings(lines, key)
    roads, segs, degree, rank = [], [], collections.Counter(), {}
    for cls, name, oneway, surface, p in lines:
        half = min(HALF_WIDTH[cls], 4.0) if oneway else HALF_WIDTH[cls]
        pts = [p[0]]
        for q in p[1:]:
            # Keep links short so that cars and people can appear anywhere along a road.
            a = pts[-1]
            if key(a) == key(q):
                continue
            n = max(1, math.ceil(math.dist(a, q) / 45))
            pts += [(a[0] + (q[0] - a[0]) * k / n, a[1] + (q[1] - a[1]) * k / n) for k in range(1, n + 1)]
        if len(pts) < 2:
            continue
        mid = pts[len(pts) // 2]
        lon, lat = LON0 + mid[0] / KX, LAT0 - mid[1] / KZ
        old = OLD[0] < lon < OLD[2] and OLD[1] < lat < OLD[3]
        # Most streets say nothing about their surface. Small streets among small houses are taken to be gravel.
        dirt = surface in ("unpaved", "dirt", "gravel") or (surface is None and CLASS[cls] == 4 and not old and crowd[int(mid[0] // 200), int(mid[1] // 200)] > 45)
        road = {"n": name, "c": CLASS[cls], "w": round(half * 10), "o": int(oneway), "p": dm(pts)}
        if dirt:
            road["d"] = 1
        roads.append(road)
        for a, b in zip(pts, pts[1:]):
            segs.append((a, b, half))
            for q in (a, b):
                degree[key(q)] += 1
                rank[key(q)] = min(rank.get(key(q), 9), CLASS[cls])

    cells = collections.defaultdict(list)
    for i, (a, b, half) in enumerate(segs):
        for cx in range(int((min(a[0], b[0]) - 14) // 40), int((max(a[0], b[0]) + 14) // 40) + 1):
            for cz in range(int((min(a[1], b[1]) - 14) // 40), int((max(a[1], b[1]) + 14) // 40) + 1):
                cells[cx, cz].append((*a, *b, half))

    def road_gap(x, z):
        return min((seg_dist(x, z, *s[:4])[0] - s[4] for s in cells.get((int(x // 40), int(z // 40)), ())), default=14)

    centre = xz(*CENTRE)
    tiles = collections.defaultdict(lambda: ([], []))
    spot = lambda x, z: (int(x * 10 // TILE), int(z * 10 // TILE))
    boxes = collections.defaultdict(list)
    dropped = count = 0
    for g, size, kind in houses:
        fill, cx, cz, w, d, turn = rectangle(g) or (0, 0, 0, 0, 0, 0)
        if not w:
            continue
        # A footprint that touches the tarmac would block traffic.
        if road_gap(cx, cz) < math.hypot(w, d) / 2 + 1:
            probe = [(a[0] + (b[0] - a[0]) * k / 4, a[1] + (b[1] - a[1]) * k / 4) for a, b in zip(g, g[1:] + g[:1]) for k in range(4)]
            if min(road_gap(*p) for p in probe) < 0.7:
                dropped += 1
                continue
        far = math.dist((cx, cz), centre)
        # The data has almost no heights here, so estimate them from place and size.
        if far < 520 and size > 160:
            floors = rnd.choice([1, 2, 2, 3, 3, 4, 5, 6] if size > 300 else [1, 2, 2, 3])
            if far < 260 and size > 420 and rnd.random() < 0.35:
                floors = rnd.choice([7, 8, 10])
            style = 1
        elif size > 420 or kind in ("retail", "commercial", "warehouse", "industrial", "train_station", "hangar"):
            floors, style = 2 if size > 900 else 1, 2
        elif kind in ("school", "hospital", "university"):
            floors, style = 2, 1
        else:
            floors, style = 1, 0
        t = spot(cx, cz)
        ox, oz = t[0] * TILE, t[1] * TILE
        flag = style | floors << 2
        if fill > 0.84 and w < 51 and d < 51:
            tiles[t][0].append(struct.pack("<BHHBBB", flag, round(cx * 10) - ox, round(cz * 10) - oz, max(1, round(w * 5)), max(1, round(d * 5)), round(turn / math.pi * 256) % 256))
        else:
            g = g[:255]
            tiles[t][0].append(struct.pack("<BB", flag | 64, len(g)) + b"".join(struct.pack("<hh", round(x * 10) - ox, round(z * 10) - oz) for x, z in g))
        count += 1
        r = math.hypot(w, d) / 2 + 1.5
        for bx in range(int((cx - r) // 40), int((cx + r) // 40) + 1):
            for bz in range(int((cz - r) // 40), int((cz + r) // 40) + 1):
                boxes[bx, bz].append((cx, cz, r))

    def mark(name, kind, x, z, at=None):
        d, rx, rz = min(seg_dist(*(at or (x, z)), *a, *b) for a, b, _ in segs)
        return {"n": name, "k": kind, "x": round(x * 10), "z": round(z * 10), "rx": round(rx * 10), "rz": round(rz * 10)}

    marks = [mark(n, k, *xz(lon, lat)) for n, k, lat, lon in LANDMARKS]
    areas = []
    for name, lat, lon in COMPOUNDS:
        x, z = xz(lon, lat)
        areas.append({"n": name, "x": round(x * 10), "z": round(z * 10)})
        # The main junction: where the biggest road near the middle meets another, clear of other stops.
        best = None
        for (kx, kz), deg in degree.items():
            d = math.hypot(kx / 10 - x, kz / 10 - z)
            if deg < 3 or d > 900 or min(math.hypot(kx - m["rx"], kz - m["rz"]) for m in marks) < 1800:
                continue
            score = d / 260 + rank[kx, kz]
            if best is None or score < best[0]:
                best = (score, kx / 10, kz / 10)
        if not best:
            print("no junction for", name)
            continue
        # Stop a little way along the road rather than in the middle of the junction.
        jx, jz = best[1:]
        arms = [(a, b) if key(a) == key((jx, jz)) else (b, a) for a, b, _ in segs if key((jx, jz)) in (key(a), key(b))]
        a, b = max(arms, key=lambda s: math.dist(*s))
        l, k = math.dist(a, b), min(32, math.dist(a, b) * 0.9)
        marks.append(mark(f"{name} Junction", "junction", jx, jz, (a[0] + (b[0] - a[0]) * k / l, a[1] + (b[1] - a[1]) * k / l)))

    pitches = [dm(g) for r in rows("land_use", ["geometry", "class"]) if r["class"] == "pitch" for g in wkb(r["geometry"]) if all(abs(x) < HW and abs(z) < HH for x, z in g)]

    # Trees: verges first, then gardens and bush. Kept off roads, rails and buildings.
    rail_cells = {(int(r[i] // 200), int(r[i + 1] // 200)) for r in rails for i in range(0, len(r), 2)}

    def plant(x, z, gap):
        if abs(x) > HW or abs(z) > HH or road_gap(x, z) < gap or (int(x // 20), int(z // 20)) in rail_cells:
            return
        if any(math.hypot(x - b[0], z - b[1]) < b[2] for b in boxes.get((int(x // 40), int(z // 40)), ())):
            return
        t = spot(x, z)
        tiles[t][1].append(struct.pack("<HH", round(x * 10) - t[0] * TILE, round(z * 10) - t[1] * TILE))

    for a, b, half in segs:
        length = math.dist(a, b)
        for side in (-1, 1):
            if length > 8 and rnd.random() < (0.5 if half > 3.5 else 0.25):
                t, off = rnd.random(), half + 3.6
                nx, nz = (b[1] - a[1]) / length, -(b[0] - a[0]) / length
                plant(a[0] + (b[0] - a[0]) * t + nx * off * side, a[1] + (b[1] - a[1]) * t + nz * off * side, 3.2)
    for _ in range(round(HW * HH * 4 / 1e6 * 520)):
        plant(rnd.uniform(-HW, HW), rnd.uniform(-HH, HH), 5)

    data = {
        "credit": "Map data (c) OpenStreetMap contributors, Overture Maps Foundation; buildings also Google Open Buildings and Microsoft. ODbL",
        "size": [HW * 10, HH * 10], "roads": roads, "rails": rails, "pitches": pitches, "marks": marks, "areas": areas,
    }
    with open(os.path.join(out, "map.json"), "w") as f:
        f.write("{\n" + ",\n".join(f"{json.dumps(k)}:{json.dumps(v, separators=(',', ':'), ensure_ascii=False)}" for k, v in data.items()) + "\n}\n")
    x0, z0, nx, nz = -math.ceil(HW * 10 / TILE), -math.ceil(HH * 10 / TILE), 2 * math.ceil(HW * 10 / TILE), 2 * math.ceil(HH * 10 / TILE)
    blobs = []
    for j in range(nz):
        for i in range(nx):
            b, t = tiles.get((x0 + i, z0 + j), ([], []))
            blobs.append(struct.pack("<HH", len(b), len(t)) + b"".join(b) + b"".join(t))
    starts = [24 + 4 * (len(blobs) + 1)]
    for b in blobs:
        starts.append(starts[-1] + len(b))
    city = struct.pack("<4sIiiII", b"NDL1", TILE, x0, z0, nx, nz) + struct.pack(f"<{len(starts)}I", *starts) + b"".join(blobs)
    # As text, because some hosts serve unknown binary files only as downloads.
    with open(os.path.join(out, "city.json"), "w") as f:
        json.dump(base64.b64encode(city).decode(), f)
    print(f"{len(roads)} roads ({sum('d' in r for r in roads)} gravel, {len(cut)} cut off), {len(segs)} links, {count} buildings ({dropped} dropped on roads), {sum(len(t[1]) for t in tiles.values())} trees, {len(marks)} stops")


if __name__ == "__main__":
    main(*sys.argv[1:])
