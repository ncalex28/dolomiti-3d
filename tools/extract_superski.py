"""Extract Dolomiti Superski runs and lifts from the OpenSkiMap GeoJSON exports.

Usage:
    python tools/extract_superski.py <runs.geojson.gz> <lifts.geojson.gz>

Download the inputs (gzip-encoded) from:
    https://tiles.openskimap.org/geojson/runs.geojson
    https://tiles.openskimap.org/geojson/lifts.geojson

Writes compact files to data/runs.geojson and data/lifts.geojson.
OpenSkiMap data is (c) OpenStreetMap contributors, ODbL.
"""

import gzip
import json
import math
import sys
from pathlib import Path

# Bounding box covering all 12 Dolomiti Superski areas (lon/lat).
WEST, SOUTH, EAST, NORTH = 11.30, 46.15, 12.50, 46.88

SKIP_STATUS = {"abandoned", "disused", "proposed", "planned"}
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data"


def iter_features(path):
    """OpenSkiMap writes one feature per line, so we can stream instead of loading ~1 GB."""
    opener = gzip.open if path.endswith(".gz") else open
    with opener(path, "rt", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip().rstrip(",")
            if not line.startswith('{"geometry"') and not line.startswith('{"type":"Feature"'):
                continue
            try:
                yield json.loads(line)
            except json.JSONDecodeError:
                continue


def lines_of(geom):
    t = geom["type"]
    if t == "LineString":
        return [geom["coordinates"]]
    if t == "MultiLineString":
        return geom["coordinates"]
    return []


def in_bbox(coords):
    return any(WEST <= c[0] <= EAST and SOUTH <= c[1] <= NORTH for c in coords)


def haversine(a, b):
    r = 6371000.0
    la1, la2 = math.radians(a[1]), math.radians(b[1])
    dla = la2 - la1
    dlo = math.radians(b[0] - a[0])
    h = math.sin(dla / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin(dlo / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def line_length(lines):
    return sum(haversine(l[i], l[i + 1]) for l in lines for i in range(len(l) - 1))


def round_coords(lines):
    return [[[round(c[0], 5), round(c[1], 5)] for c in l] for l in lines]


def ski_area_names(props):
    names = []
    for sa in props.get("skiAreas") or []:
        n = (sa.get("properties") or {}).get("name")
        if n and n not in names:
            names.append(n)
    return names


def area_props(props):
    """Most specific ski area name, plus whether the feature belongs to Dolomiti Superski."""
    names = ski_area_names(props)
    local = [n for n in names if n != "Dolomiti Superski"]
    out = {"superski": "Dolomiti Superski" in names}
    if local:
        out["area"] = local[0]
    return out


def place_name(props):
    for p in props.get("places") or []:
        loc = ((p.get("localized") or {}).get("en") or {}).get("locality")
        if loc:
            return loc
    return None


def elevation_stats(lines, props):
    zs = [c[2] for l in lines for c in l if len(c) > 2 and c[2] is not None]
    stats = {}
    if zs:
        stats["top"] = round(max(zs))
        stats["bottom"] = round(min(zs))
    prof = props.get("elevationProfile") or {}
    heights = prof.get("heights") or []
    res = prof.get("resolution")
    if len(heights) >= 2 and res:
        # Max gradient over the profile, smoothed over ~3 samples (~75 m) to avoid DEM noise.
        step = 3 if len(heights) > 6 else 1
        mx = 0.0
        for i in range(len(heights) - step):
            g = abs(heights[i] - heights[i + step]) / (res * step)
            mx = max(mx, g)
        stats["maxGrad"] = round(mx * 100)
        # Downsample the profile to <= 40 points for the popup chart.
        n = len(heights)
        k = max(1, math.ceil(n / 40))
        stats["profile"] = [round(h) for h in heights[::k]]
        if (n - 1) % k:
            stats["profile"].append(round(heights[-1]))
    return stats


# Ski tours (route relations) whose names OpenSkiMap merges into each run's name.
# Several language variants map to one readable tag.
ROUTE_TAGS = {
    "sellaronda verde": "Sella Ronda green (counterclockwise)",
    "sellaronda grün": "Sella Ronda green (counterclockwise)",
    "sellaronda arancione": "Sella Ronda orange (clockwise)",
    "sellaronda orange": "Sella Ronda orange (clockwise)",
    "sellaronda arancione alternativa": "Sella Ronda orange (clockwise), alternative",
    "sellaronda orange alternative": "Sella Ronda orange (clockwise), alternative",
    "sellaronda verde alternativa": "Sella Ronda green (counterclockwise), alternative",
    "sellaronda grün alternative": "Sella Ronda green (counterclockwise), alternative",
}
ROUTE_PREFIXES = {
    "gebirgsjäger - grande guerra ccw": "Great War ski tour (counterclockwise)",
    "gebirgsjäger-skitour entgegen": "Great War ski tour (counterclockwise)",
    "first world war ski tour counterclockwise": "Great War ski tour (counterclockwise)",
    "grande guerra in senso antiorario": "Great War ski tour (counterclockwise)",
    "gebirgsjäger - grande guerra cw": "Great War ski tour (clockwise)",
    "gebirgsjäger-skitour im uhrzeigersinn": "Great War ski tour (clockwise)",
    "first world war ski tour clockwise": "Great War ski tour (clockwise)",
    "grande guerra in senso orario": "Great War ski tour (clockwise)",
}
# A name part shared by at least this many runs is treated as a tour, not the run's own name.
ROUTE_MIN_RUNS = 8


def split_names(runs):
    """Separate each run's own name from the tour names merged into it."""
    from collections import Counter

    parts_of = [[x.strip() for x in (r["properties"].get("name") or "").split(", ") if x.strip()] for r in runs]
    freq = Counter(x for parts in parts_of for x in set(parts))
    for r, parts in zip(runs, parts_of):
        if len(parts) < 2:
            continue
        own, routes = [], []
        for x in parts:
            key = x.lower()
            tag = ROUTE_TAGS.get(key) or next((v for k, v in ROUTE_PREFIXES.items() if key.startswith(k)), None)
            if tag:
                routes.append(tag)
            elif freq[x] >= ROUTE_MIN_RUNS:
                routes.append(x)
            else:
                own.append(x)
        props = r["properties"]
        if own:
            props["name"] = own[0]
        elif routes:
            # A pure tour connector: name it after its first tour.
            props["name"] = routes[0]
        if routes:
            props["routes"] = list(dict.fromkeys(routes))


def extract_runs(path):
    feats = []
    for f in iter_features(path):
        p = f.get("properties") or {}
        if "downhill" not in (p.get("uses") or []):
            continue
        if p.get("status") in SKIP_STATUS:
            continue
        lines = lines_of(f.get("geometry") or {})
        if not lines or not any(in_bbox(l) for l in lines):
            continue
        length = line_length(lines)
        if length < 30:
            continue
        el = elevation_stats(lines, p)
        props = {
            "id": p.get("id"),
            "name": p.get("name"),
            "ref": p.get("ref"),
            "difficulty": p.get("difficulty") or "unknown",
            "grooming": p.get("grooming"),
            **area_props(p),
            "place": place_name(p),
            "length": round(length),
            "lit": p.get("lit"),
            "snowmaking": p.get("snowmaking"),
            "status": p.get("status"),
        }
        if "top" in el:
            props["top"] = el["top"]
            props["bottom"] = el["bottom"]
            props["vert"] = el["top"] - el["bottom"]
            if length > 0:
                props["avgGrad"] = round(100 * props["vert"] / length)
        if "maxGrad" in el:
            props["maxGrad"] = el["maxGrad"]
            props["profile"] = el["profile"]
        props = {k: v for k, v in props.items() if v is not None}
        geom = (
            {"type": "LineString", "coordinates": round_coords(lines)[0]}
            if len(lines) == 1
            else {"type": "MultiLineString", "coordinates": round_coords(lines)}
        )
        feats.append({"type": "Feature", "geometry": geom, "properties": props})
    split_names(feats)
    return feats


def extract_lifts(path):
    feats = []
    for f in iter_features(path):
        p = f.get("properties") or {}
        if p.get("status") in SKIP_STATUS:
            continue
        lines = lines_of(f.get("geometry") or {})
        if not lines or not any(in_bbox(l) for l in lines):
            continue
        zs = [c[2] for l in lines for c in l if len(c) > 2 and c[2] is not None]
        props = {
            "id": p.get("id"),
            "name": p.get("name"),
            "ref": p.get("ref"),
            "liftType": p.get("liftType"),
            **area_props(p),
            "place": place_name(p),
            "length": round(line_length(lines)),
            "capacity": p.get("capacity"),
            "occupancy": p.get("occupancy"),
            "duration": p.get("duration"),
            "heating": p.get("heating"),
            "bubble": p.get("bubble"),
            "status": p.get("status"),
        }
        if zs:
            props["bottom"] = round(zs[0])
            props["top"] = round(zs[-1])
        props = {k: v for k, v in props.items() if v is not None}
        geom = (
            {"type": "LineString", "coordinates": round_coords(lines)[0]}
            if len(lines) == 1
            else {"type": "MultiLineString", "coordinates": round_coords(lines)}
        )
        feats.append({"type": "Feature", "geometry": geom, "properties": props})
    return feats


def write(name, feats):
    OUT.mkdir(exist_ok=True)
    path = OUT / name
    with open(path, "w", encoding="utf-8") as fh:
        json.dump({"type": "FeatureCollection", "features": feats}, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{path}: {len(feats)} features, {path.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    write("runs.geojson", extract_runs(sys.argv[1]))
    write("lifts.geojson", extract_lifts(sys.argv[2]))
