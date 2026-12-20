# Dolomiti 3D Ski Map

A phone-friendly web map of the Dolomiti Superski area: 3D terrain in a painted winter style (or satellite), runs colored green/blue/black (North American convention) with red lifts, tap-for-details (length, vertical, slope, elevation profile, ski tours), live "you are here" location with an "On: <trail>" indicator, on-mountain huts and restaurants, directions, and search.

**Huts and food:** about 360 on-mountain restaurants, huts, cafés and bars from OpenStreetMap appear as small icons. Tapping one shows its description (when there is one), cuisine, hours, phone and website.

**Directions:** tap ➜ Route, or "Directions here" on any run, lift or hut. The route starts from your location (or a point you tap) and follows runs downhill and lifts uphill, with short walks between them. An "Avoid black runs" switch skips difficult runs and freeride routes. Times are estimates, and the route doesn't know about closures or ski buses.

Search finds trails, lifts and ski tours such as the Sella Ronda offline, from the bundled data, and villages, hotels and huts online through [Photon](https://photon.komoot.io) (OpenStreetMap geocoder).

Live at https://ncalex28.github.io/dolomiti-3d/

**Offline app:** the "Get offline app" bubble explains how to add the map to the home screen (an install button on Android/Chrome, Share → Add to Home Screen on iPhone). It can also save the whole ski area on the device (about 80 MB: 3D terrain, base map, trails, huts). After that, the map, details, directions and GPS location work with no signal. Place search and satellite still need internet. On iPhone, save the map from the home-screen app, because Safari and home-screen apps keep separate storage.

## Run locally

```
python -m http.server 8765 --bind 127.0.0.1
```

Open http://127.0.0.1:8765. Location works on localhost; on a phone the site must be served over HTTPS.

## Files

- `index.html`, `css/app.css`, `js/app.js`: the app
- `sw.js`, `manifest.webmanifest`, `icons/`: offline support and home-screen install (`tools/make_icons.py` draws the icons)
- `vendor/maplibre-gl-5.24.2/`: MapLibre GL JS (BSD-3-Clause, license included), bundled so the app works offline
- `data/runs.geojson`, `data/lifts.geojson`: Superski-area runs and lifts (~1.8 MB)
- `data/food.geojson`: on-mountain huts, restaurants, cafés and bars (~0.1 MB)
- `tools/extract_superski.py`: rebuilds the run and lift files from OpenSkiMap exports
- `tools/extract_food.py`: rebuilds the food file from an Overpass export (the queries are in the script)

## Refreshing trail data

```
curl -H "Accept-Encoding: gzip" -o runs.geojson.gz https://tiles.openskimap.org/geojson/runs.geojson
curl -H "Accept-Encoding: gzip" -o lifts.geojson.gz https://tiles.openskimap.org/geojson/lifts.geojson
python tools/extract_superski.py runs.geojson.gz lifts.geojson.gz
python tools/extract_food.py food.json towns.json
```

Run the food step after the trail step, because it keeps only places near runs and lifts.

## Data sources

- Runs and lifts: OpenSkiMap, © OpenStreetMap contributors (ODbL)
- Terrain: Mapterhorn
- Satellite imagery: Esri World Imagery
- Labels, roads, water, forests: OpenFreeMap / OpenStreetMap
- Huts, restaurants, cafés, bars: © OpenStreetMap contributors (ODbL), via the Overpass API
- Place search: Photon by komoot

## Testing without GPS

In the browser console: `skimapSimulate(11.7338, 46.5478)` puts you on a Val Gardena run.
`skimapRoute([11.7585, 46.5535], [11.8740, 46.4970], true)` lists a route from Selva to Arabba that avoids black runs.
