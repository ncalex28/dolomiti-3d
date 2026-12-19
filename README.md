# Dolomiti 3D Ski Map

A phone-friendly web map of the Dolomiti Superski area: 3D terrain, color-coded runs and lifts with names, tap-for-details (length, vertical, slope, elevation profile), and live "you are here" location with an "On: <trail>" indicator.

## Run locally

```
python -m http.server 8765 --bind 127.0.0.1
```

Open http://127.0.0.1:8765. Location works on localhost; on a phone the site must be served over HTTPS.

## Files

- `index.html`, `css/app.css`, `js/app.js`: the app (MapLibre GL JS, loaded from unpkg)
- `data/runs.geojson`, `data/lifts.geojson`: Superski-area runs and lifts (~1.8 MB)
- `tools/extract_superski.py`: rebuilds the data files from OpenSkiMap exports

## Refreshing trail data

```
curl -H "Accept-Encoding: gzip" -o runs.geojson.gz https://tiles.openskimap.org/geojson/runs.geojson
curl -H "Accept-Encoding: gzip" -o lifts.geojson.gz https://tiles.openskimap.org/geojson/lifts.geojson
python tools/extract_superski.py runs.geojson.gz lifts.geojson.gz
```

## Data sources

- Runs and lifts: OpenSkiMap, © OpenStreetMap contributors (ODbL)
- Terrain: Mapterhorn
- Satellite imagery: Esri World Imagery
- Labels, roads, water: OpenFreeMap / OpenStreetMap

## Testing without GPS

In the browser console: `skimapSimulate(11.7338, 46.5478)` puts you on a Val Gardena run.
