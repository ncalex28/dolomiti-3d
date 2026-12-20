"""Pick on-mountain restaurants, cafés, bars and huts from an Overpass export.

Usage:
  python tools/extract_food.py food.json towns.json

food.json is the result of this Overpass query (out center tags):
  [out:json][timeout:120];
  (nwr["amenity"~"^(restaurant|cafe|bar|pub|fast_food|biergarten)$"](46.15,11.30,46.88,12.50);
   nwr["tourism"~"^(alpine_hut|wilderness_hut)$"](46.15,11.30,46.88,12.50););
  out center tags;

towns.json (optional) holds town outlines, to leave out village restaurants:
  [out:json][timeout:180];
  way["landuse"~"^(residential|commercial|retail)$"](46.15,11.30,46.88,12.50);
  out geom;

A place counts as "on the mountain" when it is close to a ski run or lift
(data/runs.geojson, data/lifts.geojson) and is not in a town.
Writes data/food.geojson.
"""
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NEAR_M = {"hut": 250}  # huts can sit a little off the piste
NEAR_DEFAULT_M = 90
CELL = 0.005  # grid cell (degrees) for the segment index

KIND = {
    "restaurant": "restaurant", "fast_food": "restaurant", "biergarten": "bar",
    "cafe": "cafe", "bar": "bar", "pub": "bar",
    "alpine_hut": "hut", "wilderness_hut": "hut",
}


def lines_of(geom):
    return [geom["coordinates"]] if geom["type"] == "LineString" else geom["coordinates"]


def build_index():
    """Grid of segments: cell -> [(ax, ay, bx, by, low_elevation_m)]."""
    grid = defaultdict(list)
    for name in ("runs", "lifts"):
        data = json.loads((ROOT / "data" / f"{name}.geojson").read_text(encoding="utf-8"))
        for f in data["features"]:
            p = f["properties"]
            low = p.get("bottom")
            for line in lines_of(f["geometry"]):
                for a, b in zip(line, line[1:]):
                    seg = (a[0], a[1], b[0], b[1], low)
                    for cx in range(int(min(a[0], b[0]) / CELL) - 1, int(max(a[0], b[0]) / CELL) + 2):
                        for cy in range(int(min(a[1], b[1]) / CELL) - 1, int(max(a[1], b[1]) / CELL) + 2):
                            grid[(cx, cy)].append(seg)
    return grid


def seg_dist_m(lon, lat, s):
    kx, ky = 111320 * math.cos(math.radians(lat)), 110540
    ax, ay, bx, by = (s[0] - lon) * kx, (s[1] - lat) * ky, (s[2] - lon) * kx, (s[3] - lat) * ky
    dx, dy = bx - ax, by - ay
    l2 = dx * dx + dy * dy
    t = max(0.0, min(1.0, (-ax * dx - ay * dy) / l2)) if l2 else 0.0
    return math.hypot(ax + t * dx, ay + t * dy)


def nearest(grid, lon, lat):
    best, best_seg = math.inf, None
    for s in grid.get((int(lon / CELL), int(lat / CELL)), ()):
        d = seg_dist_m(lon, lat, s)
        if d < best:
            best, best_seg = d, s
    return best, best_seg


TOWN_EDGE_M = 50


def build_towns(path):
    """Grid of town outlines: cell -> [(ring, bbox)]."""
    grid = defaultdict(list)
    for e in json.loads(Path(path).read_text(encoding="utf-8"))["elements"]:
        ring = [(g["lon"], g["lat"]) for g in e.get("geometry", [])]
        if len(ring) < 4:
            continue
        xs, ys = [x for x, _ in ring], [y for _, y in ring]
        box = (min(xs), min(ys), max(xs), max(ys))
        item = (ring, box)
        for cx in range(int(box[0] / CELL) - 1, int(box[2] / CELL) + 2):
            for cy in range(int(box[1] / CELL) - 1, int(box[3] / CELL) + 2):
                grid[(cx, cy)].append(item)
    return grid


def in_town(towns, lon, lat):
    pad = 0.0008  # ~60 m
    for ring, (w, s, e, n) in towns.get((int(lon / CELL), int(lat / CELL)), ()):
        if lon < w - pad or lon > e + pad or lat < s - pad or lat > n + pad:
            continue
        inside = False
        for (ax, ay), (bx, by) in zip(ring, ring[1:]):
            if (ay > lat) != (by > lat) and lon < ax + (lat - ay) * (bx - ax) / (by - ay):
                inside = not inside
            if seg_dist_m(lon, lat, (ax, ay, bx, by)) < TOWN_EDGE_M:
                return True
        if inside:
            return True
    return False


def clean(v, n=400):
    v = " ".join(str(v).split())
    return v[:n] + "…" if len(v) > n else v


def main(path, towns_path=None):
    elements = json.loads(Path(path).read_text(encoding="utf-8"))["elements"]
    grid = build_index()
    towns = build_towns(towns_path) if towns_path else {}
    feats, seen = [], set()
    for e in elements:
        t = e.get("tags", {})
        kind = KIND.get(t.get("amenity")) or KIND.get(t.get("tourism"))
        if not kind or not t.get("name"):
            continue
        lon, lat = (e["lon"], e["lat"]) if "lon" in e else (e["center"]["lon"], e["center"]["lat"])
        d, seg = nearest(grid, lon, lat)
        if d > NEAR_M.get(kind, NEAR_DEFAULT_M):
            continue
        if kind != "hut" and in_town(towns, lon, lat):
            continue
        ele = t.get("ele")
        try:
            ele = round(float(str(ele).replace(",", ".").split()[0])) if ele else None
        except ValueError:
            ele = None
        # Skip town places beside a run's bottom: tagged elevation below the trail's lowest point + 40 m.
        if ele is not None and seg and seg[4] is not None and ele < seg[4] + 40 and kind != "hut":
            continue
        key = (t["name"].lower(), round(lon, 3), round(lat, 3))
        if key in seen:
            continue
        seen.add(key)
        p = {"id": f"{e['type'][0]}{e['id']}", "name": clean(t["name"], 80), "kind": kind}
        desc = t.get("description:en") or t.get("description")
        if desc:
            p["description"] = clean(desc)
        if t.get("cuisine"):
            p["cuisine"] = t["cuisine"].replace("_", " ").replace(";", ", ")
        if t.get("opening_hours"):
            p["hours"] = clean(t["opening_hours"], 160)
        web = t.get("website") or t.get("contact:website") or t.get("url")
        if web and web.startswith(("http://", "https://", "www.")):
            p["website"] = web if web.startswith("http") else "https://" + web
        phone = t.get("phone") or t.get("contact:phone")
        if phone:
            p["phone"] = phone.split(";")[0].strip()
        if ele is not None:
            p["ele"] = ele
        if t.get("outdoor_seating") == "yes":
            p["terrace"] = True
        if t.get("tourism") == "alpine_hut" or t.get("tourism") == "wilderness_hut":
            p["hutType"] = "Mountain hut" if t.get("tourism") == "alpine_hut" else "Unstaffed hut"
        feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(lon, 5), round(lat, 5)]},
                      "properties": p})
    out = ROOT / "data" / "food.geojson"
    out.write_text(json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False, separators=(",", ":")),
                   encoding="utf-8")
    counts = defaultdict(int)
    for f in feats:
        counts[f["properties"]["kind"]] += 1
    print(f"{len(feats)} places -> {out} ({dict(counts)}); with description: "
          f"{sum(1 for f in feats if 'description' in f['properties'])}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
