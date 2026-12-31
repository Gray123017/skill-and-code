#!/usr/bin/env python3
"""Turn OpenStreetMap extracts of central Ndola into web/map.json.

usage: build_map.py ROADS.json BUILDINGS.json OUT.json

Both inputs are Overpass API JSON (`out tags geom`) for the box
-12.981,28.627,-12.960,28.655 (south, west, north, east):
  ROADS:     way[highway~trunk|primary|secondary|tertiary|residential|unclassified],
             way[railway=rail], way[leisure]
  BUILDINGS: way[building]

Output units are decimetres. x points east, z points south. Data (c) OpenStreetMap
contributors, ODbL.
"""
import json
import math
import random
import sys

S, W, N, E = -12.981, 28.627, -12.960, 28.655
LAT0, LON0 = (S + N) / 2, (W + E) / 2
KX, KZ = 111320 * math.cos(math.radians(LAT0)), 110620
HALF_WIDTH = {"trunk": 5.5, "primary": 5.5, "secondary": 4.8, "tertiary": 4.2, "unclassified": 3.6, "residential": 3.4}
CLASS = {"trunk": 0, "primary": 0, "secondary": 1, "tertiary": 2, "unclassified": 3, "residential": 4}
CENTRE = (28.6455, -12.9730)  # the business district, around Buteko and President Avenue

# Public places that jobs can start or end at: name, kind, lat, lon (positions from OpenStreetMap).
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
]


def xz(lon, lat):
    return (lon - LON0) * KX, (LAT0 - lat) * KZ


def clip(points):
    """Split a polyline into the runs that lie inside the map box."""
    runs, run = [], []
    for p in points:
        if W <= p["lon"] <= E and S <= p["lat"] <= N:
            run.append(xz(p["lon"], p["lat"]))
        else:
            if len(run) > 1:
                runs.append(run)
            run = []
    if len(run) > 1:
        runs.append(run)
    return runs


def seg_dist(px, pz, ax, az, bx, bz):
    dx, dz = bx - ax, bz - az
    d = dx * dx + dz * dz
    t = 0 if d == 0 else max(0, min(1, ((px - ax) * dx + (pz - az) * dz) / d))
    return math.hypot(px - ax - t * dx, pz - az - t * dz), ax + t * dx, az + t * dz


def area(p):
    return sum(p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1] for i in range(len(p))) / 2


def dm(points):
    return [round(v * 10) for p in points for v in p]


def main(roads_file, buildings_file, out_file):
    rnd = random.Random(260)
    roads, rails, pitches, segs = [], [], [], []
    index, nodes, links = {}, [], []

    def node(p):
        key = (round(p[0] * 10), round(p[1] * 10))
        if key not in index:
            index[key] = len(nodes)
            nodes.append(p)
        return index[key]

    for way in json.load(open(roads_file))["elements"]:
        tags = way["tags"]
        if "highway" in tags:
            half = HALF_WIDTH[tags["highway"]]
            oneway = tags.get("oneway") == "yes" or tags.get("junction") == "roundabout"
            if oneway:
                half = min(half, 4.0)
            for run in clip(way["geometry"]):
                pts = [run[0]]
                for p in run[1:]:
                    # Keep links short so that cars and people can appear anywhere along a road.
                    a = pts[-1]
                    n = max(1, math.ceil(math.dist(a, p) / 45))
                    pts += [(a[0] + (p[0] - a[0]) * k / n, a[1] + (p[1] - a[1]) * k / n) for k in range(1, n + 1)]
                rid = len(roads)
                roads.append({"n": tags.get("name", ""), "c": CLASS[tags["highway"]], "w": round(half * 10), "o": int(oneway), "p": dm(pts)})
                for a, b in zip(pts, pts[1:]):
                    ia, ib = node(a), node(b)
                    if ia != ib:
                        links.append([ia, ib, round(half * 10), int(oneway), rid])
                        segs.append((a, b, half))
        elif tags.get("railway") == "rail":
            rails += [dm(r) for r in clip(way["geometry"])]
        elif tags.get("leisure") == "pitch":
            pitches += [dm(r) for r in clip(way["geometry"])]

    cells = {}
    for i, (a, b, half) in enumerate(segs):
        for cx in range(int(min(a[0], b[0]) // 50) - 1, int(max(a[0], b[0]) // 50) + 2):
            for cz in range(int(min(a[1], b[1]) // 50) - 1, int(max(a[1], b[1]) // 50) + 2):
                cells.setdefault((cx, cz), []).append(i)

    def road_gap(x, z):
        best = 99.0
        for i in cells.get((int(x // 50), int(z // 50)), []):
            a, b, half = segs[i]
            best = min(best, seg_dist(x, z, *a, *b)[0] - half)
        return best

    centre = xz(*CENTRE)
    buildings, dropped = [], 0
    for way in json.load(open(buildings_file))["elements"]:
        g = [xz(p["lon"], p["lat"]) for p in way["geometry"]]
        if len(g) > 1 and g[0] == g[-1]:
            g.pop()
        if len(g) < 3 or not all(W <= p["lon"] <= E and S <= p["lat"] <= N for p in way["geometry"]):
            continue
        size = area(g)
        if abs(size) < 12:
            continue
        if size < 0:
            g.reverse()
        # A footprint that touches the tarmac would block traffic.
        probe = [(a[0] + (b[0] - a[0]) * k / 4, a[1] + (b[1] - a[1]) * k / 4) for a, b in zip(g, g[1:] + g[:1]) for k in range(4)]
        if min(road_gap(*p) for p in probe) < 0.6:
            dropped += 1
            continue
        cx, cz = sum(p[0] for p in g) / len(g), sum(p[1] for p in g) / len(g)
        far = math.dist((cx, cz), centre)
        size, kind = abs(size), way["tags"]["building"]
        # OpenStreetMap has almost no heights here, so estimate them from place and size.
        if far < 520 and size > 160:
            floors = rnd.choice([1, 2, 2, 3, 3, 4, 5, 6] if size > 300 else [1, 2, 2, 3])
            if far < 260 and size > 420 and rnd.random() < 0.35:
                floors = rnd.choice([7, 8, 10])
            style = 1
        elif size > 420 or kind in ("retail", "commercial", "warehouse", "train_station"):
            floors, style = 2 if size > 900 else 1, 2
        elif kind in ("school", "hospital"):
            floors, style = 2, 1
        else:
            floors, style = 1, 0
        buildings.append([style, floors, *dm(g)])

    marks = []
    for name, kind, lat, lon in LANDMARKS:
        x, z = xz(lon, lat)
        d, rx, rz = min(seg_dist(x, z, *a, *b) for a, b, _ in segs)
        marks.append({"n": name, "k": kind, "x": round(x * 10), "z": round(z * 10), "rx": round(rx * 10), "rz": round(rz * 10)})

    # Trees: verges first, then gardens. Kept off roads, rails and buildings.
    boxes = {}
    for b in buildings:
        xs, zs = b[2::2], b[3::2]
        box = (min(xs) / 10 - 2, min(zs) / 10 - 2, max(xs) / 10 + 2, max(zs) / 10 + 2)
        for cx in range(int(box[0] // 50), int(box[2] // 50) + 1):
            for cz in range(int(box[1] // 50), int(box[3] // 50) + 1):
                boxes.setdefault((cx, cz), []).append(box)
    rail_pts = [(r[i] / 10, r[i + 1] / 10) for r in rails for i in range(0, len(r), 2)]
    hw, hh = (E - W) / 2 * KX, (N - S) / 2 * KZ
    trees = []

    def plant(x, z, gap):
        if abs(x) > hw or abs(z) > hh or road_gap(x, z) < gap:
            return
        if any(b[0] < x < b[2] and b[1] < z < b[3] for b in boxes.get((int(x // 50), int(z // 50)), [])):
            return
        if any(abs(x - p[0]) < 9 and abs(z - p[1]) < 9 for p in rail_pts):
            return
        trees.append((x, z))

    for a, b, half in segs:
        length = math.dist(a, b)
        for side in (-1, 1):
            if length > 8 and rnd.random() < 0.5:
                t, off = rnd.random(), half + 3.4
                nx, nz = (b[1] - a[1]) / length, -(b[0] - a[0]) / length
                plant(a[0] + (b[0] - a[0]) * t + nx * off * side, a[1] + (b[1] - a[1]) * t + nz * off * side, 3.0)
    for _ in range(4200):
        plant(rnd.uniform(-hw, hw), rnd.uniform(-hh, hh), 5)

    out = {
        "credit": "Map data (c) OpenStreetMap contributors, ODbL",
        "size": [round(hw * 10), round(hh * 10)],
        "roads": roads, "nodes": dm(nodes), "links": links, "rails": rails, "pitches": pitches,
        "buildings": buildings, "marks": marks, "trees": dm(trees),
    }
    with open(out_file, "w") as f:
        f.write("{\n" + ",\n".join(f"{json.dumps(k)}:{json.dumps(v, separators=(',', ':'), ensure_ascii=False)}" for k, v in out.items()) + "\n}\n")
    print(f"{len(roads)} roads, {len(nodes)} nodes, {len(links)} links, {len(buildings)} buildings ({dropped} dropped on roads), {len(trees)} trees, half size {hw:.0f} x {hh:.0f} m")


if __name__ == "__main__":
    main(*sys.argv[1:])
