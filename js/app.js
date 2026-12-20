/* Dolomiti 3D ski map: terrain, trails, lifts, huts, details on tap, live location, search, directions. */
(() => {
  'use strict';

  // Trail colors use the North American convention (green / blue / black).
  // Italian piste signs are blue / red / black; the details panel names the official sign color.
  const COLORS = {
    novice: '#3f9a5a',
    easy: '#3f9a5a',
    intermediate: '#3b7fc4',
    advanced: '#222b33',
    expert: '#222b33',
    extreme: '#222b33',
    freeride: '#e08a2c',
    unknown: '#8a8f94',
  };
  const LIFT_COLOR = '#c8462f';
  const SYMBOL = { novice: '●', easy: '●', intermediate: '■', advanced: '◆', expert: '◆◆', extreme: '◆◆', freeride: '▲' };
  const DIFF_LABEL = {
    novice: 'Beginner (blue piste)',
    easy: 'Easy (blue piste)',
    intermediate: 'Intermediate (red piste)',
    advanced: 'Difficult (black piste)',
    expert: 'Expert (black piste)',
    extreme: 'Extreme',
    freeride: 'Freeride / ski route',
    unknown: 'Difficulty unknown',
  };
  const LIFT_LABEL = {
    chair_lift: 'Chairlift', gondola: 'Gondola', cable_car: 'Cable car', funicular: 'Funicular',
    mixed_lift: 'Chair/gondola combo', platter: 'Button lift', 't-bar': 'T-bar', 'j-bar': 'J-bar',
    drag_lift: 'Drag lift', rope_tow: 'Rope tow', magic_carpet: 'Magic carpet',
  };
  const TERRAIN_EXAGGERATION = 1.3;
  // Terrain detail level. z12 (about 13 m per pixel) looks the same in 3D as z13 at a quarter of the download.
  const DEM_MAXZOOM = 12;
  const START = { center: [11.80, 46.53], zoom: 11.3, pitch: 62, bearing: -25 }; // Sella Ronda

  // Painted winter palette for the default "Map" view.
  const PAINT = {
    paper: '#f4f1ea',
    snow: '#f8f8f5',
    shadow: '#7f91a6',
    accent: '#a9b8c8',
    forest: '#7f9e82',
    forestDark: '#5f7f66',
    rock: '#ddd9d1',
    water: '#b4c9d6',
    road: '#d6c6ae',
    town: '#ebe3d6',
    ink: '#2f4a3a',
    peak: '#5b4c3c',
  };

  const diffColor = ['match', ['get', 'difficulty'],
    'novice', COLORS.novice, 'easy', COLORS.easy, 'intermediate', COLORS.intermediate,
    'advanced', COLORS.advanced, 'expert', COLORS.expert, 'extreme', COLORS.extreme,
    'freeride', COLORS.freeride, COLORS.unknown];

  const FONT = ['Noto Sans Bold'];
  const FONT_REG = ['Noto Sans Regular'];

  const style = {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      satellite: {
        type: 'raster', tileSize: 256, maxzoom: 18,
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
      },
      // Two DEM sources on the same tiles: MapLibre recommends separate sources for terrain and hillshade.
      dem: {
        type: 'raster-dem', encoding: 'terrarium', tileSize: 512, maxzoom: DEM_MAXZOOM,
        tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'],
        attribution: '<a href="https://mapterhorn.com/attribution">© Mapterhorn</a>',
      },
      hillshadeDem: {
        type: 'raster-dem', encoding: 'terrarium', tileSize: 512, maxzoom: DEM_MAXZOOM,
        tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'],
      },
      omt: {
        type: 'vector', url: 'https://tiles.openfreemap.org/planet',
        attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      },
      runs: { type: 'geojson', data: 'data/runs.geojson', attribution: 'Trails: <a href="https://openskimap.org">OpenSkiMap</a> (ODbL)' },
      lifts: { type: 'geojson', data: 'data/lifts.geojson' },
      food: { type: 'geojson', data: 'data/food.geojson', attribution: 'Huts: © OpenStreetMap' },
      route: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    terrain: { source: 'dem', exaggeration: TERRAIN_EXAGGERATION },
    // Soft, hazy winter sky that fades into the paper color.
    sky: {
      'sky-color': '#c3d2de', 'horizon-color': PAINT.paper, 'fog-color': PAINT.paper,
      'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.8, 'fog-ground-blend': 0.7, 'atmosphere-blend': 0.4,
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': PAINT.snow } },

      // "Map" view (default): snow-covered terrain, sage forests, blue-gray shading.
      { id: 'map-town', type: 'fill', source: 'omt', 'source-layer': 'landuse',
        filter: ['in', ['get', 'class'], ['literal', ['residential', 'commercial', 'industrial', 'retail']]],
        paint: { 'fill-color': PAINT.town, 'fill-opacity': 0.9 } },
      { id: 'map-rock', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['rock', 'sand']]],
        paint: { 'fill-color': PAINT.rock, 'fill-opacity': 0.75 } },
      { id: 'map-hillshade', type: 'hillshade', source: 'hillshadeDem',
        paint: {
          'hillshade-exaggeration': 0.6, 'hillshade-shadow-color': PAINT.shadow,
          'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': PAINT.accent,
          'hillshade-illumination-direction': 315,
        } },
      // Forests sit above the shading, semi-opaque, so they read as painted sage patches.
      { id: 'map-wood', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wood'],
        paint: { 'fill-color': ['interpolate', ['linear'], ['zoom'], 10, PAINT.forest, 15, PAINT.forestDark], 'fill-opacity': 0.62, 'fill-antialias': false } },
      { id: 'map-water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': PAINT.water } },
      { id: 'map-roads', type: 'line', source: 'omt', 'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor']]],
        paint: {
          'line-color': PAINT.road,
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.5, 14, 2, 17, 4],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 9, 0.6, 14, 1],
        } },
      { id: 'map-buildings', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 14,
        paint: { 'fill-color': '#c9b9a3', 'fill-outline-color': '#a8977f' } },

      // "Satellite" view. Hidden in map view.
      { id: 'sat', type: 'raster', source: 'satellite', layout: { visibility: 'none' },
        paint: { 'raster-saturation': -0.1, 'raster-contrast': 0.08 } },

      // Runs: light casing so dark lines read on rock and forest.
      { id: 'run-casing', type: 'line', source: 'runs', layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#ffffff', 'line-opacity': 0.85, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.2, 13, 4.5, 16, 9] } },
      { id: 'run-line', type: 'line', source: 'runs', layout: { 'line-join': 'round', 'line-cap': 'round' },
        filter: ['!=', ['get', 'difficulty'], 'freeride'],
        paint: { 'line-color': diffColor, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 13, 2.6, 16, 6] } },
      { id: 'run-freeride', type: 'line', source: 'runs', filter: ['==', ['get', 'difficulty'], 'freeride'],
        paint: { 'line-color': COLORS.freeride, 'line-dasharray': [2, 1.5], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 13, 2.6, 16, 6] } },

      // Lifts drawn above runs so the red cables stay visible where they cross.
      { id: 'lift-casing', type: 'line', source: 'lifts',
        paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2, 15, 5], 'line-opacity': 0.85 } },
      { id: 'lift-line', type: 'line', source: 'lifts',
        paint: { 'line-color': LIFT_COLOR, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 15, 2.4] } },

      // Selection highlight (filter updated on tap).
      { id: 'selected-glow', type: 'line', source: 'runs', filter: ['==', ['get', 'id'], ''],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#ffd84d', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 7, 16, 16], 'line-opacity': 0.9, 'line-blur': 1 } },
      { id: 'selected-lift', type: 'line', source: 'lifts', filter: ['==', ['get', 'id'], ''],
        paint: { 'line-color': '#ffd84d', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 6, 16, 12], 'line-opacity': 0.9 } },
      { id: 'selected-line', type: 'line', source: 'runs', filter: ['==', ['get', 'id'], ''],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': diffColor, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 16, 7] } },
      { id: 'selected-lift-line', type: 'line', source: 'lifts', filter: ['==', ['get', 'id'], ''],
        paint: { 'line-color': LIFT_COLOR, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2, 16, 4] } },

      // Directions: the route drawn over everything else.
      { id: 'route-glow', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#ffd84d', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 8, 16, 18], 'line-opacity': 0.95 } },
      { id: 'route-line', type: 'line', source: 'route', filter: ['!=', ['get', 'type'], 'walk'],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 16, 7] } },
      { id: 'route-walk', type: 'line', source: 'route', filter: ['==', ['get', 'type'], 'walk'],
        paint: { 'line-color': PAINT.ink, 'line-dasharray': [1, 1.2], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2, 16, 4] } },

      // Invisible fat lines so trails are easy to tap with a finger.
      { id: 'run-hit', type: 'line', source: 'runs', paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 22 } },
      { id: 'lift-hit', type: 'line', source: 'lifts', paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 22 } },

      // Labels
      { id: 'peaks', type: 'symbol', source: 'omt', 'source-layer': 'mountain_peak', minzoom: 11,
        filter: ['has', 'name'],
        layout: {
          'text-field': ['case', ['has', 'ele'],
            ['format', ['coalesce', ['get', 'name:it'], ['get', 'name']], {}, '\n', {}, ['concat', ['to-string', ['get', 'ele']], ' m'], { 'font-scale': 0.8 }],
            ['coalesce', ['get', 'name:it'], ['get', 'name']]],
          'text-font': FONT_REG, 'text-size': 12, 'text-anchor': 'bottom', 'text-offset': [0, -0.3],
        },
        paint: { 'text-color': PAINT.peak, 'text-halo-color': 'rgba(255,255,255,0.9)', 'text-halo-width': 1.4 } },
      { id: 'places', type: 'symbol', source: 'omt', 'source-layer': 'place',
        // Towns always; villages only once zoomed in, to keep the overview readable.
        filter: ['any',
          ['in', ['get', 'class'], ['literal', ['city', 'town']]],
          ['all', ['==', ['get', 'class'], 'village'], ['>=', ['zoom'], 11.5]]],
        layout: {
          // South Tyrol names are trilingual ("Urtijëi - St. Ulrich - Ortisei"); show one.
          'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name:it'], ['get', 'name']],
          'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 9, 11, 14, 15],
        },
        paint: { 'text-color': PAINT.ink, 'text-halo-color': PAINT.paper, 'text-halo-width': 1.8 } },
      { id: 'lift-label', type: 'symbol', source: 'lifts', minzoom: 13,
        layout: {
          'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'name'], ['get', 'ref'], ''],
          'text-font': FONT_REG, 'text-size': 11, 'text-offset': [0, -0.8], 'symbol-spacing': 400,
        },
        paint: { 'text-color': '#8f2f1f', 'text-halo-color': '#fff', 'text-halo-width': 1.4 } },
      { id: 'run-label', type: 'symbol', source: 'runs', minzoom: 12.5,
        layout: {
          'symbol-placement': 'line',
          'text-field': ['case',
            ['all', ['has', 'ref'], ['has', 'name']], ['concat', ['get', 'ref'], '  ', ['get', 'name']],
            ['coalesce', ['get', 'name'], ['get', 'ref'], '']],
          'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 12.5, 11.5, 15, 14, 17, 17],
          'symbol-spacing': 300, 'text-max-angle': 35,
        },
        paint: {
          'text-color': diffColor,
          'text-halo-color': '#ffffff', 'text-halo-width': 1.8,
        } },
      // Huts, restaurants, cafés and bars on the mountain. Icons are drawn on demand (see makeIcon).
      { id: 'food', type: 'symbol', source: 'food', minzoom: 11.5,
        layout: {
          'icon-image': ['concat', 'food-', ['get', 'kind']],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 11.5, 0.7, 15, 1],
          'icon-padding': 1,
          'text-field': ['step', ['zoom'], '', 14, ['get', 'name']],
          'text-font': FONT_REG, 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 1.1], 'text-optional': true,
        },
        paint: { 'text-color': '#6b4128', 'text-halo-color': '#fff', 'text-halo-width': 1.4 } },
    ],
  };

  const map = new maplibregl.Map({
    container: 'map',
    style,
    ...START,
    maxPitch: 80,
    // Cap pixel ratio: 3x screens cost a lot of GPU (battery) for little visible gain.
    pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
    attributionControl: { compact: true },
  });

  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
  const geolocate = new maplibregl.GeolocateControl({
    positionOptions: { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    trackUserLocation: true,
    showAccuracyCircle: true,
    fitBoundsOptions: { maxZoom: 15 },
  });
  map.addControl(geolocate, 'top-right');
  map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');

  // ---------- Food & drink icons, drawn on a canvas when the map first asks for them ----------
  const FOOD = {
    restaurant: { emoji: '🍴', bg: '#9b6a43', label: 'Restaurant' },
    cafe: { emoji: '☕', bg: '#7a5a8c', label: 'Café' },
    bar: { emoji: '🍺', bg: '#b0772a', label: 'Bar' },
    hut: { emoji: '🏠', bg: '#5f7f66', label: 'Mountain hut' },
  };
  function makeIcon({ emoji, bg }) {
    const px = 2, size = 26 * px;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    g.beginPath();
    g.arc(size / 2, size / 2, size / 2 - 2 * px, 0, Math.PI * 2);
    g.fillStyle = bg;
    g.fill();
    g.lineWidth = 2 * px;
    g.strokeStyle = '#fff';
    g.stroke();
    g.font = `${13 * px}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(emoji, size / 2, size / 2 + px);
    return g.getImageData(0, 0, size, size);
  }
  map.on('styleimagemissing', (e) => {
    const kind = e.id.startsWith('food-') && FOOD[e.id.slice(5)];
    if (kind && !map.hasImage(e.id)) map.addImage(e.id, makeIcon(kind), { pixelRatio: 2 });
  });

  // ---------- Base layer + 2D/3D toggles ----------
  const MAP_LAYERS = ['map-town', 'map-rock', 'map-wood', 'map-hillshade', 'map-water', 'map-roads', 'map-buildings'];
  let satellite = false;
  const btnStyle = document.getElementById('btn-style');
  const btn3d = document.getElementById('btn-3d');

  function applyBase() {
    map.setLayoutProperty('sat', 'visibility', satellite ? 'visible' : 'none');
    for (const id of MAP_LAYERS) map.setLayoutProperty(id, 'visibility', satellite ? 'none' : 'visible');
    btnStyle.textContent = satellite ? 'Map' : 'Satellite';
  }
  btnStyle.addEventListener('click', () => { satellite = !satellite; applyBase(); });

  let is3d = true;
  btn3d.addEventListener('click', () => {
    is3d = !is3d;
    map.setTerrain(is3d ? { source: 'dem', exaggeration: TERRAIN_EXAGGERATION } : null);
    map.easeTo({ pitch: is3d ? 60 : 0, duration: 600 });
    btn3d.textContent = is3d ? '2D' : '3D';
  });

  // ---------- Details sheet ----------
  const sheet = document.getElementById('sheet');
  const sheetBody = document.getElementById('sheet-body');
  document.getElementById('sheet-close').addEventListener('click', closeSheet);

  // Collapse the panel to its title line (tap the handle or title, or swipe), so the map can be explored.
  const sheetHandle = document.getElementById('sheet-handle');
  function setCollapsed(collapsed, reframe = true) {
    if (sheet.classList.contains('collapsed') === collapsed) return;
    sheet.classList.toggle('collapsed', collapsed);
    sheetHandle.setAttribute('aria-expanded', String(!collapsed));
    sheet.scrollTop = 0;
    // Re-frame the route for the larger (or smaller) free part of the screen.
    if (reframe && sheet.classList.contains('routing') && route.result) frameRoute();
  }
  sheetHandle.addEventListener('click', () => setCollapsed(!sheet.classList.contains('collapsed')));
  sheet.addEventListener('click', (e) => {
    if (sheet.classList.contains('collapsed') && e.target.closest('.d-head')) setCollapsed(false);
  });
  let swipeY = null;
  sheet.addEventListener('touchstart', (e) => {
    swipeY = (e.target.closest('.sheet-handle, .d-head') && e.touches.length === 1) ? e.touches[0].clientY : null;
  }, { passive: true });
  sheet.addEventListener('touchend', (e) => {
    if (swipeY == null) return;
    const dy = e.changedTouches[0].clientY - swipeY;
    swipeY = null;
    if (dy > 40) setCollapsed(true);
    else if (dy < -40) setCollapsed(false);
  });

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtLen = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);
  const stat = (v, label) => `<div class="d-stat"><b>${v}</b><span>${label}</span></div>`;

  function profileSvg(heights) {
    if (!heights || heights.length < 2) return '';
    const w = 300, h = 90, pad = 4;
    const lo = Math.min(...heights), hi = Math.max(...heights);
    const span = Math.max(hi - lo, 1);
    const pts = heights.map((z, i) => {
      const x = pad + (i / (heights.length - 1)) * (w - 2 * pad);
      const y = pad + (1 - (z - lo) / span) * (h - 2 * pad);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const area = `M${pad},${h - pad} L${pts.join(' L')} L${w - pad},${h - pad} Z`;
    return `<div class="d-profile">
      <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-label="Elevation profile">
        <path d="${area}" fill="#dde6ee"/>
        <polyline points="${pts.join(' ')}" fill="none" stroke="#2f4a3a" stroke-width="2" vector-effect="non-scaling-stroke"/>
      </svg>
      <div class="cap"><span>Top ${hi} m</span><span>Elevation profile</span><span>Bottom ${lo} m</span></div>
    </div>`;
  }

  function runHtml(p) {
    const color = COLORS[p.difficulty] || COLORS.unknown;
    const title = p.name || (p.ref ? `Run ${p.ref}` : 'Unnamed run');
    const sub = [DIFF_LABEL[p.difficulty] || p.difficulty, p.area, p.place].filter(Boolean).map(esc).join(' · ');
    const stats = [stat(fmtLen(p.length), 'Length')];
    if (p.vert != null) stats.push(stat(`${p.vert} m`, 'Vertical'));
    if (p.top != null) stats.push(stat(`${p.top} m`, 'Top'));
    if (p.bottom != null) stats.push(stat(`${p.bottom} m`, 'Bottom'));
    if (p.avgGrad != null) stats.push(stat(`${p.avgGrad}%`, 'Avg slope'));
    if (p.maxGrad != null) stats.push(stat(`${p.maxGrad}%`, 'Steepest'));
    const tags = [];
    if (p.grooming === 'backcountry') tags.push('Ungroomed');
    else if (p.grooming) tags.push('Groomed');
    if (p.snowmaking) tags.push('Snowmaking');
    if (p.lit) tags.push('Night skiing');
    if (p.superski === false) tags.push('Not on Superski pass');
    for (const r of routesOf(p)) tags.push(r);
    return `
      <div class="d-head">
        <div class="d-badge" style="background:${color}">${p.ref ? esc(p.ref) : (SYMBOL[p.difficulty] || '•')}</div>
        <div><div class="d-title">${esc(title)}</div><div class="d-sub">${sub}</div></div>
      </div>
      <div class="d-grid">${stats.join('')}</div>
      ${profileSvg(p.profile)}
      ${tags.length ? `<div class="d-tags">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
      ${goButton()}
      <div class="d-note">Trail data from OpenSkiMap / OpenStreetMap. Slope % is computed from terrain data and approximate. Check the official Dolomiti Superski app for today's open/closed status.</div>`;
  }

  function liftHtml(p) {
    const title = p.name || (p.ref ? `Lift ${p.ref}` : 'Unnamed lift');
    const type = LIFT_LABEL[p.liftType] || p.liftType || 'Lift';
    const sub = [type, p.area, p.place].filter(Boolean).map(esc).join(' · ');
    const stats = [stat(fmtLen(p.length), 'Length')];
    if (p.top != null && p.bottom != null) {
      stats.push(stat(`${Math.abs(p.top - p.bottom)} m`, 'Rise'));
      stats.push(stat(`${Math.max(p.top, p.bottom)} m`, 'Top'));
    }
    if (p.duration) stats.push(stat(`${Math.round(p.duration / 60)} min`, 'Ride'));
    if (p.occupancy) stats.push(stat(p.occupancy, 'Seats'));
    if (p.capacity) stats.push(stat(p.capacity, 'Per hour'));
    const tags = [];
    if (p.heating) tags.push('Heated seats');
    if (p.bubble) tags.push('Weather bubble');
    if (p.superski === false) tags.push('Not on Superski pass');
    return `
      <div class="d-head">
        <div class="d-badge" style="background:${LIFT_COLOR}">${p.ref ? esc(p.ref) : '🚡'}</div>
        <div><div class="d-title">${esc(title)}</div><div class="d-sub">${sub}</div></div>
      </div>
      <div class="d-grid">${stats.join('')}</div>
      ${tags.length ? `<div class="d-tags">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
      ${goButton()}
      <div class="d-note">Lift data from OpenSkiMap / OpenStreetMap.</div>`;
  }

  const goButton = () => '<button class="d-go" data-act="go">➜ Directions here</button>';

  function foodHtml(p) {
    const k = FOOD[p.kind] || FOOD.restaurant;
    const sub = [p.kind === 'hut' ? (p.hutType || k.label) : k.label, p.ele ? `${p.ele} m` : '', p.cuisine]
      .filter(Boolean).map(esc).join(' · ');
    const rows = [];
    if (p.hours) rows.push(`<div class="f-row"><span>Hours</span><b>${esc(p.hours)}</b></div>`);
    if (p.phone) rows.push(`<div class="f-row"><span>Phone</span><a href="tel:${esc(p.phone.replace(/[^+\d]/g, ''))}">${esc(p.phone)}</a></div>`);
    if (p.website && /^https?:\/\//.test(p.website)) {
      const host = p.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, '');
      rows.push(`<div class="f-row"><span>Website</span><a href="${esc(p.website)}" target="_blank" rel="noopener">${esc(host)}</a></div>`);
    }
    const tags = p.terrace ? '<div class="d-tags"><span>Sun terrace</span></div>' : '';
    return `
      <div class="d-head">
        <div class="d-badge" style="background:${k.bg}">${k.emoji}</div>
        <div><div class="d-title">${esc(p.name)}</div><div class="d-sub">${sub}</div></div>
      </div>
      ${p.description ? `<p class="f-desc">${esc(p.description)}</p>` : ''}
      ${rows.length ? `<div class="f-rows">${rows.join('')}</div>` : ''}
      ${tags}
      ${goButton()}
      <div class="d-note">From OpenStreetMap. Opening hours may be out of date, especially between seasons.</div>`;
  }

  // GeoJSON sources stringify nested arrays in rendered features, so parse them back.
  function props(f) {
    const p = { ...f.properties };
    for (const k of ['profile', 'routes']) {
      if (typeof p[k] === 'string') { try { p[k] = JSON.parse(p[k]); } catch { delete p[k]; } }
    }
    return p;
  }
  const routesOf = (p) => (Array.isArray(p.routes) ? p.routes : []);

  // A whole ski tour (e.g. Sella Ronda orange): highlight every run on it.
  const routeFilter = (name) => ['in', name, ['coalesce', ['get', 'routes'], ['literal', []]]];
  function selectRoute(g) {
    clearRoute();
    current = null;
    map.setFilter('selected-glow', routeFilter(g.name));
    map.setFilter('selected-line', routeFilter(g.name));
    map.setFilter('selected-lift', ['==', ['get', 'id'], '']);
    map.setFilter('selected-lift-line', ['==', ['get', 'id'], '']);
    const counts = {};
    for (const d of g.difficulties) counts[d] = (counts[d] || 0) + 1;
    const mix = ['easy', 'intermediate', 'advanced']
      .map((d) => [d, (counts[d] || 0) + (d === 'easy' ? counts.novice || 0 : 0) + (d === 'advanced' ? (counts.expert || 0) : 0)])
      .filter(([, n]) => n)
      .map(([d, n]) => `<span><i class="mix-dot" style="background:${COLORS[d]}"></i>${n} ${d === 'advanced' ? 'difficult' : d}</span>`)
      .join('');
    sheetBody.innerHTML = `
      <div class="d-head">
        <div class="d-badge" style="background:var(--ink)">⟳</div>
        <div><div class="d-title">${esc(g.name)}</div><div class="d-sub">Ski tour · ${g.count} run segments highlighted</div></div>
      </div>
      <div class="d-grid">${stat(g.count, 'Segments')}${stat(`${g.maxTop} m`, 'Highest')}${stat(`${g.minBottom} m`, 'Lowest')}</div>
      <div class="d-tags">${mix}</div>
      <div class="d-note">Highlighted runs are the downhill parts of the tour; ride the lifts that connect them. Tour membership comes from OpenStreetMap ski route data.</div>`;
    setCollapsed(false);
    sheet.classList.add('open');
    sheet.setAttribute('aria-hidden', 'false');
    sheet.scrollTop = 0;
  }

  let current = null; // what the details sheet shows: { kind, p }
  function select(kind, p) {
    clearRoute();
    current = { kind, p };
    map.setFilter('selected-glow', ['==', ['get', 'id'], kind === 'run' ? p.id : '']);
    map.setFilter('selected-line', ['==', ['get', 'id'], kind === 'run' ? p.id : '']);
    map.setFilter('selected-lift', ['==', ['get', 'id'], kind === 'lift' ? p.id : '']);
    map.setFilter('selected-lift-line', ['==', ['get', 'id'], kind === 'lift' ? p.id : '']);
    sheetBody.innerHTML = kind === 'run' ? runHtml(p) : kind === 'lift' ? liftHtml(p) : foodHtml(p);
    setCollapsed(false);
    sheet.classList.add('open');
    sheet.setAttribute('aria-hidden', 'false');
    sheet.scrollTop = 0;
  }

  function closeSheet() {
    setCollapsed(false);
    clearRoute();
    current = null;
    offlineOpen = false;
    sheet.classList.remove('offline');
    sheet.classList.remove('open');
    sheet.setAttribute('aria-hidden', 'true');
    for (const id of ['selected-glow', 'selected-line', 'selected-lift', 'selected-lift-line']) map.setFilter(id, ['==', ['get', 'id'], '']);
  }

  // What is under a tap: a hut icon first, then the nearest run or lift.
  function hitAt(point) {
    const r = 10; // extra finger tolerance (px) on top of the 22px hit lines
    const box = [[point.x - r, point.y - r], [point.x + r, point.y + r]];
    const food = map.queryRenderedFeatures(box, { layers: ['food'] });
    if (food.length) return { kind: 'food', p: props(food[0]) };
    const hits = map.queryRenderedFeatures(box, { layers: ['run-hit', 'lift-hit'] });
    if (!hits.length) return null;
    // Prefer the feature closest to the tap point.
    let best = hits[0], bestD = Infinity;
    for (const f of hits) {
      const d = distToFeaturePx(f, point);
      if (d < bestD) { bestD = d; best = f; }
    }
    return { kind: best.layer.id === 'run-hit' ? 'run' : 'lift', p: props(best) };
  }

  map.on('click', (e) => {
    const hit = hitAt(e.point);
    if (route.picking) {
      setEnd(route.picking, hit ? endFromThing(hit.kind, hit.p) : { kind: 'point', lngLat: [e.lngLat.lng, e.lngLat.lat], label: 'Point on map' });
      return;
    }
    // While showing directions, a tap on the map just tucks the panel away (close it with ×).
    if (sheet.classList.contains('routing')) { setCollapsed(true, false); return; }
    if (!hit) { closeSheet(); return; }
    select(hit.kind, hit.p);
  });
  map.on('mouseenter', 'food', () => { map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'food', () => { map.getCanvas().style.cursor = ''; });

  map.on('mouseenter', 'run-hit', () => { map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'run-hit', () => { map.getCanvas().style.cursor = ''; });
  map.on('mouseenter', 'lift-hit', () => { map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'lift-hit', () => { map.getCanvas().style.cursor = ''; });

  function distToFeaturePx(f, pt) {
    const g = f.geometry;
    const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    let best = Infinity;
    for (const line of lines) {
      for (let i = 0; i < line.length - 1; i++) {
        const a = map.project(line[i]), b = map.project(line[i + 1]);
        best = Math.min(best, segDist(pt.x, pt.y, a.x, a.y, b.x, b.y));
      }
    }
    return best;
  }

  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + t * dx - px, cy = ay + t * dy - py;
    return Math.sqrt(cx * cx + cy * cy);
  }

  // ---------- "You're on" detection from live location ----------
  const chip = document.getElementById('on-chip');
  let index = null; // [{kind, p, lines, bbox}]
  let foodItems = []; // [{kind: 'food', p, lngLat}]
  const byId = new Map(); // run/lift id -> index item
  let chipTarget = null;
  let lastFix = null; // latest GPS position, used as the default start for directions

  async function buildIndex() {
    const [runs, lifts, food] = await Promise.all([
      fetch('data/runs.geojson').then((r) => r.json()),
      fetch('data/lifts.geojson').then((r) => r.json()),
      fetch('data/food.geojson').then((r) => r.json()),
    ]);
    foodItems = food.features.map((f) => ({ kind: 'food', p: f.properties, lngLat: f.geometry.coordinates }));
    const items = [];
    const add = (kind, f) => {
      const g = f.geometry;
      const lines = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
      let w = 180, s = 90, e = -180, n = -90;
      for (const l of lines) for (const [x, y] of l) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
      items.push({ kind, p: f.properties, lines, bbox: [w, s, e, n] });
    };
    runs.features.forEach((f) => add('run', f));
    lifts.features.forEach((f) => add('lift', f));
    for (const it of items) byId.set(it.p.id, it);
    return items;
  }

  // Distance in metres from a point to a feature, using a local equirectangular projection.
  function metresTo(item, lon, lat) {
    const kx = 111320 * Math.cos((lat * Math.PI) / 180), ky = 110540;
    let best = Infinity;
    for (const l of item.lines) {
      for (let i = 0; i < l.length - 1; i++) {
        const d = segDist(0, 0, (l[i][0] - lon) * kx, (l[i][1] - lat) * ky, (l[i + 1][0] - lon) * kx, (l[i + 1][1] - lat) * ky);
        if (d < best) best = d;
      }
    }
    return best;
  }

  const ON_TRAIL_METRES = 35;
  geolocate.on('geolocate', onPosition);
  function onPosition(pos) {
    const { longitude: lon, latitude: lat, accuracy } = pos.coords;
    lastFix = { lngLat: [lon, lat], time: Date.now() };
    if (!index) return;
    const pad = 0.0006; // ~50 m bbox prefilter
    const limit = Math.max(ON_TRAIL_METRES, Math.min(accuracy || 0, 60));
    let best = null, bestD = Infinity;
    for (const it of index) {
      const [w, s, e, n] = it.bbox;
      if (lon < w - pad || lon > e + pad || lat < s - pad || lat > n + pad) continue;
      const d = metresTo(it, lon, lat);
      if (d < bestD) { bestD = d; best = it; }
    }
    if (best && bestD <= limit) {
      chipTarget = best;
      const p = best.p;
      const name = p.name || p.ref || (best.kind === 'lift' ? 'Lift' : 'Unnamed run');
      const color = best.kind === 'lift' ? LIFT_COLOR : (COLORS[p.difficulty] || COLORS.unknown);
      const prefix = best.kind === 'lift' ? 'On lift' : 'On';
      chip.innerHTML = `<span class="dot" style="background:${color}"></span>${prefix}: ${esc(p.ref && p.name ? `${p.ref} ${p.name}` : name)}`;
      chip.hidden = false;
    } else {
      chipTarget = null;
      chip.hidden = true;
    }
  }
  geolocate.on('trackuserlocationend', () => { /* keep chip; it updates on the next fix */ });
  chip.addEventListener('click', () => { if (chipTarget) select(chipTarget.kind, chipTarget.p); });

  geolocate.on('error', (err) => {
    if (err && err.code === 1) {
      alert('Location permission was denied. Enable location for this site in your browser settings to see yourself on the map.');
    }
  });

  // ---------- Directions over runs and lifts ----------
  // The network: runs go downhill only, lifts go uphill (gondolas and cable cars can also be ridden down),
  // and short walks (up to WALK_LINK_M) join nearby runs and lifts. Times are rough estimates.
  const RUN_SPEED = { novice: 4.5, easy: 5, intermediate: 6, advanced: 6, expert: 5.5, extreme: 5, freeride: 4, unknown: 5 }; // m/s
  const LIFT_SPEED = { gondola: 5, cable_car: 8, funicular: 6, chair_lift: 3.5, mixed_lift: 4, platter: 3, 't-bar': 3, 'j-bar': 3, drag_lift: 3, rope_tow: 2, magic_carpet: 1 };
  const RIDE_DOWN = new Set(['gondola', 'cable_car', 'funicular', 'mixed_lift']);
  const BLACK = new Set(['advanced', 'expert', 'extreme', 'freeride']);
  const WALK_LINK_M = 40;
  const WALK_SPEED = 1.1;
  const WALK_PENALTY = 20; // seconds per change between runs/lifts, so routes don't hop around
  const KX = 111320 * Math.cos((46.5 * Math.PI) / 180), KY = 110540;
  const metres = (a, b) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY);
  const CELL = 0.0006;
  const cellKey = (x, y) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;

  let graph = null;
  function buildGraph() {
    const xy = []; // node coordinates
    const adj = []; // node -> [{to, cost, f, type}]
    const feats = []; // index items, by f
    const grid = new Map(); // cell -> node ids
    const addNode = (c, f) => {
      xy.push(c); adj.push([]);
      const id = xy.length - 1;
      const k = cellKey(c[0], c[1]);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(id);
      nodeF.push(f);
      return id;
    };
    const nodeF = [];
    for (const it of index) {
      const f = feats.length;
      feats.push(it);
      let coords = it.lines[0];
      const p = it.p;
      if (it.kind === 'run') {
        // OSM draws runs downhill; flip the few that are drawn the other way.
        const prof = Array.isArray(p.profile) ? p.profile : (typeof p.profile === 'string' ? JSON.parse(p.profile) : null);
        if (prof && prof.length > 1 && prof[0] < prof[prof.length - 1] - 5) coords = coords.slice().reverse();
        const speed = RUN_SPEED[p.difficulty] || RUN_SPEED.unknown;
        const ids = coords.map((c) => addNode(c, f));
        for (let i = 0; i < ids.length - 1; i++) {
          adj[ids[i]].push({ to: ids[i + 1], cost: metres(coords[i], coords[i + 1]) / speed, f, type: 'run' });
        }
        it.coords = coords;
        it.nodes = ids;
      } else {
        if (p.bottom != null && p.top != null && p.bottom > p.top) coords = coords.slice().reverse();
        const a = addNode(coords[0], f), b = addNode(coords[coords.length - 1], f);
        const ride = p.duration || (p.length || metres(coords[0], coords[coords.length - 1])) / (LIFT_SPEED[p.liftType] || 3.5);
        const wait = /drag|platter|bar|tow|carpet/.test(p.liftType || '') ? 60 : 120;
        adj[a].push({ to: b, cost: ride + wait, f, type: 'lift' });
        if (RIDE_DOWN.has(p.liftType)) adj[b].push({ to: a, cost: ride + wait, f, type: 'liftdown' });
        it.coords = coords;
        it.nodes = [a, b];
      }
    }
    // Short walks between different runs/lifts: keep the closest node of each neighbour.
    for (let n = 0; n < xy.length; n++) {
      const [x, y] = xy[n];
      const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
      const bestByF = new Map();
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          for (const m of grid.get(`${cx + i},${cy + j}`) || []) {
            if (nodeF[m] === nodeF[n]) continue;
            const d = metres(xy[n], xy[m]);
            if (d > WALK_LINK_M) continue;
            const prev = bestByF.get(nodeF[m]);
            if (!prev || d < prev.d) bestByF.set(nodeF[m], { m, d });
          }
        }
      }
      for (const { m, d } of bestByF.values()) adj[n].push({ to: m, cost: WALK_PENALTY + d / WALK_SPEED, f: -1, type: 'walk', d });
    }
    return { xy, adj, feats, grid, nodeF };
  }

  // Nodes near a point: the nearest node of each run/lift within walking distance (widening if nothing is found).
  // Walking time is part of the cost, so a nearby lift wins over a far one.
  function nodesNear(lngLat, radii = [600, 1500]) {
    for (const r of radii) {
      const span = Math.ceil(r / (CELL * KX)) + 1;
      const cx = Math.floor(lngLat[0] / CELL), cy = Math.floor(lngLat[1] / CELL);
      const best = new Map();
      for (let i = -span; i <= span; i++) {
        for (let j = -span; j <= span; j++) {
          for (const n of graph.grid.get(`${cx + i},${cy + j}`) || []) {
            const d = metres(lngLat, graph.xy[n]);
            if (d > r) continue;
            const f = graph.nodeF[n];
            const prev = best.get(f);
            if (!prev || d < prev.d) best.set(f, { n, d });
          }
        }
      }
      if (best.size) return [...best.values()];
    }
    return [];
  }

  // Start/goal as {node: extra seconds} maps.
  function endNodes(end, role) {
    if (end.kind === 'run' || end.kind === 'lift') {
      const it = byId.get(end.p.id);
      if (it && it.nodes) {
        if (role === 'to') return new Map([[it.nodes[0], 0]]); // top of a run, bottom of a lift
        // Starting on a run or lift: anywhere along it (from its start).
        return new Map([[it.nodes[0], 0]]);
      }
    }
    const near = nodesNear(end.lngLat);
    return new Map(near.map(({ n, d }) => [n, WALK_PENALTY + d / WALK_SPEED]));
  }

  // Dijkstra with a small binary heap.
  function shortest(from, to, avoidBlack) {
    const N = graph.xy.length;
    const dist = new Float64Array(N).fill(Infinity);
    const prev = new Int32Array(N).fill(-1);
    const prevEdge = new Array(N);
    const heap = [];
    const push = (d, n) => {
      heap.push([d, n]);
      let i = heap.length - 1;
      while (i > 0) {
        const pa = (i - 1) >> 1;
        if (heap[pa][0] <= heap[i][0]) break;
        [heap[pa], heap[i]] = [heap[i], heap[pa]];
        i = pa;
      }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    for (const [n, c] of from) { if (c < dist[n]) { dist[n] = c; push(c, n); } }
    // If you're standing on a black run, you can still ski down that one.
    let startF = -1, startC = Infinity;
    for (const [n, c] of from) if (c < startC) { startC = c; startF = graph.nodeF[n]; }
    if (startC > WALK_PENALTY + WALK_LINK_M / WALK_SPEED) startF = -1; // not actually on it
    let best = Infinity, bestNode = -1;
    while (heap.length) {
      const [d, u] = pop();
      if (d > dist[u]) continue;
      if (d >= best) break;
      if (to.has(u) && d + to.get(u) < best) { best = d + to.get(u); bestNode = u; }
      for (const e of graph.adj[u]) {
        if (avoidBlack && e.type === 'run' && e.f !== startF && BLACK.has(graph.feats[e.f].p.difficulty)) continue;
        const nd = d + e.cost;
        if (nd < dist[e.to]) { dist[e.to] = nd; prev[e.to] = u; prevEdge[e.to] = e; push(nd, e.to); }
      }
    }
    if (bestNode < 0) return null;
    const edges = [];
    for (let n = bestNode; prev[n] >= 0; n = prev[n]) edges.push({ from: prev[n], ...prevEdge[n] });
    edges.reverse();
    return { time: best, edges, first: edges.length ? edges[0].from : bestNode, last: bestNode };
  }

  // Merge consecutive edges on the same run/lift into steps.
  function toSteps(res) {
    const steps = [];
    for (const e of res.edges) {
      const prev = steps[steps.length - 1];
      const type = e.type === 'liftdown' ? 'lift' : e.type;
      if (prev && prev.f === e.f && prev.type === type && type !== 'walk') {
        prev.coords.push(graph.xy[e.to]);
        prev.time += e.cost;
        prev.m += metres(graph.xy[e.from], graph.xy[e.to]);
      } else {
        steps.push({ type, f: e.f, down: e.type === 'liftdown', coords: [graph.xy[e.from], graph.xy[e.to]], time: e.cost,
          m: metres(graph.xy[e.from], graph.xy[e.to]) });
      }
    }
    // Fold walks into one step between rides.
    const out = [];
    for (const st of steps) {
      const prev = out[out.length - 1];
      if (st.type === 'walk' && prev && prev.type === 'walk') {
        prev.coords.push(st.coords[1]); prev.time += st.time; prev.m += st.m;
      } else out.push(st);
    }
    return out;
  }

  // For the step list: join pieces of the same named run, and hide short connectors (< 120 m)
  // and short walks (< 60 m). Hidden time is added to the next shown step, so the total stays right.
  function listSteps(steps) {
    const nameOf = (st) => (st.type === 'run' ? graph.feats[st.f].p.name || '' : '');
    const merged = [];
    for (const st of steps) {
      const last = merged[merged.length - 1];
      if (last && st.type === 'run' && last.type === 'run' && nameOf(st) && nameOf(st) === nameOf(last)) {
        last.time += st.time; last.m += st.m; last.coords = last.coords.concat(st.coords);
      } else if (last && st.type === 'walk' && st.m < 60) {
        last.time += st.time; // tiny hop between pieces: keep merging across it
      } else merged.push({ ...st });
    }
    const shown = [];
    let carry = 0;
    for (const st of merged) {
      const tiny = (st.type === 'run' && st.m < 120) || (st.type === 'walk' && st.m < 60);
      if (tiny && merged.length > 1) { carry += st.time; continue; }
      st.time += carry;
      carry = 0;
      shown.push(st);
    }
    if (carry && shown.length) shown[shown.length - 1].time += carry;
    return shown;
  }

  const route = { from: null, to: null, picking: null, avoidBlack: false, result: null, msg: '' };
  let fromMarker = null, toMarker = null;
  const pickHint = document.getElementById('pick-hint');

  function thingLabel(kind, p) {
    if (kind === 'food') return p.name;
    if (kind === 'lift') return `${LIFT_LABEL[p.liftType] || 'Lift'} ${p.ref ? `${p.ref} ` : ''}${p.name || ''}`.trim();
    return `${p.ref ? `${p.ref} ` : ''}${p.name || `Unnamed ${p.difficulty || ''} run`}`.trim();
  }
  function endFromThing(kind, p) {
    if (kind === 'food') {
      const it = foodItems.find((f) => f.p.id === p.id);
      return { kind, p, lngLat: it ? it.lngLat : null, label: p.name };
    }
    const it = byId.get(p.id);
    if (!graph && index) graph = buildGraph();
    const c = it && it.coords ? it.coords[0] : (it ? it.lines[0][0] : null);
    return { kind, p: it ? it.p : p, lngLat: c, label: thingLabel(kind, p) };
  }

  function markerEl(cls) {
    // The pin shape is an inner element: MapLibre positions the outer one with a transform.
    const el = document.createElement('div');
    el.className = `rt-marker ${cls}`;
    el.appendChild(document.createElement('i'));
    return el;
  }
  function placeMarkers() {
    if (fromMarker) { fromMarker.remove(); fromMarker = null; }
    if (toMarker) { toMarker.remove(); toMarker = null; }
    if (route.from && route.from.lngLat) fromMarker = new maplibregl.Marker({ element: markerEl('from') }).setLngLat(route.from.lngLat).addTo(map);
    if (route.to && route.to.lngLat) toMarker = new maplibregl.Marker({ element: markerEl('to'), anchor: 'bottom' }).setLngLat(route.to.lngLat).addTo(map);
  }

  function openDirections(to) {
    if (!index) return;
    if (!graph) graph = buildGraph();
    for (const id of ['selected-glow', 'selected-line', 'selected-lift', 'selected-lift-line']) map.setFilter(id, ['==', ['get', 'id'], '']);
    current = null;
    route.to = to || null;
    route.result = null;
    route.msg = '';
    if (!route.from && lastFix && Date.now() - lastFix.time < 5 * 60e3) {
      route.from = { kind: 'gps', lngLat: lastFix.lngLat, label: 'My location' };
    }
    route.picking = !route.to ? 'to' : (!route.from ? 'from' : null);
    setCollapsed(false);
    sheet.classList.add('open', 'routing');
    sheet.setAttribute('aria-hidden', 'false');
    compute();
  }

  function setEnd(role, end) {
    if (!end || !end.lngLat) return;
    route[role] = end;
    route.picking = !route.from ? 'from' : (!route.to ? 'to' : null);
    compute();
  }

  function useMyLocation() {
    if (!navigator.geolocation) { route.msg = 'This device cannot share its location.'; renderDirections(); return; }
    route.msg = 'Finding your location…';
    renderDirections();
    navigator.geolocation.getCurrentPosition((pos) => {
      lastFix = { lngLat: [pos.coords.longitude, pos.coords.latitude], time: Date.now() };
      route.msg = '';
      setEnd('from', { kind: 'gps', lngLat: lastFix.lngLat, label: 'My location' });
    }, (err) => {
      route.msg = err.code === 1 ? 'Location permission was denied. Tap the map to choose a start instead.' : 'Could not get your location. Tap the map to choose a start instead.';
      renderDirections();
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
  }

  function compute() {
    route.result = null;
    if (route.from && route.to) {
      const from = endNodes(route.from, 'from');
      const to = endNodes(route.to, 'to');
      if (!from.size || !to.size) {
        route.msg = !from.size ? 'The start is too far from any run or lift.' : 'The destination is too far from any run or lift.';
      } else {
        let res = shortest(from, to, route.avoidBlack);
        let note = '';
        if (!res && route.avoidBlack) {
          res = shortest(from, to, false);
          if (res) note = 'There is no way there without black runs, so this route uses some.';
        }
        if (res) {
          route.result = { steps: toSteps(res), time: res.time, note };
          route.msg = '';
        } else {
          route.msg = 'No connected route on runs and lifts. These areas may only be linked by ski bus or road.';
        }
      }
    }
    drawRoute();
    placeMarkers();
    renderDirections();
    if (route.result) frameRoute();
  }

  function frameRoute() {
    const pts = route.result.steps.flatMap((s) => s.coords);
    if (route.from && route.from.lngLat) pts.push(route.from.lngLat);
    if (route.to && route.to.lngLat) pts.push(route.to.lngLat);
    frameBbox(bboxOf(pts));
  }

  function bboxOf(pts) {
    let w = 180, s = 90, e = -180, n = -90;
    for (const [x, y] of pts) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
    return [w, s, e, n];
  }

  function stepColor(st) {
    if (st.type === 'lift') return LIFT_COLOR;
    if (st.type === 'walk') return PAINT.ink;
    return COLORS[graph.feats[st.f].p.difficulty] || COLORS.unknown;
  }

  function drawRoute() {
    const features = [];
    if (route.result) {
      for (const st of route.result.steps) {
        features.push({ type: 'Feature', properties: { type: st.type, color: stepColor(st) }, geometry: { type: 'LineString', coordinates: st.coords } });
      }
      // Walk legs from the chosen points to the network.
      const steps = route.result.steps;
      if (steps.length && route.from.lngLat && metres(route.from.lngLat, steps[0].coords[0]) > 15) {
        features.push({ type: 'Feature', properties: { type: 'walk', color: PAINT.ink }, geometry: { type: 'LineString', coordinates: [route.from.lngLat, steps[0].coords[0]] } });
      }
      const end = steps.length ? steps[steps.length - 1].coords.slice(-1)[0] : null;
      if (end && route.to.lngLat && metres(route.to.lngLat, end) > 15) {
        features.push({ type: 'Feature', properties: { type: 'walk', color: PAINT.ink }, geometry: { type: 'LineString', coordinates: [end, route.to.lngLat] } });
      }
    }
    map.getSource('route').setData({ type: 'FeatureCollection', features });
  }

  const fmtTime = (s) => {
    const m = Math.max(1, Math.round(s / 60));
    return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
  };

  function stepHtml(st, i) {
    if (st.type === 'walk') {
      return `<li data-step="${i}"><span class="rt-ico walk">🚶</span><span class="rt-txt"><b>Walk or skate ${Math.round(st.m)} m</b></span><span class="rt-t">${fmtTime(st.time)}</span></li>`;
    }
    const it = graph.feats[st.f];
    const p = it.p;
    if (st.type === 'lift') {
      const what = st.down ? 'Ride down' : 'Ride up';
      return `<li data-step="${i}"><span class="rt-ico" style="background:${LIFT_COLOR}">${p.ref ? esc(p.ref) : '🚡'}</span>
        <span class="rt-txt"><b>${esc(thingLabel('lift', p))}</b><small>${what}${p.top && p.bottom ? ` · ${Math.abs(p.top - p.bottom)} m` : ''}</small></span><span class="rt-t">${fmtTime(st.time)}</span></li>`;
    }
    const color = COLORS[p.difficulty] || COLORS.unknown;
    const diff = (DIFF_LABEL[p.difficulty] || 'Run').replace(/ \(.*\)/, '');
    return `<li data-step="${i}"><span class="rt-ico" style="background:${color}">${p.ref ? esc(p.ref) : (SYMBOL[p.difficulty] || '•')}</span>
      <span class="rt-txt"><b>${esc(p.name || `Unnamed ${diff.toLowerCase()} run`)}</b><small>${esc(diff)} · ${fmtLen(Math.round(st.m / 10) * 10)}</small></span><span class="rt-t">${fmtTime(st.time)}</span></li>`;
  }

  function endRow(role, end) {
    const label = end ? esc(end.label) : (route.picking === role ? '<i>Tap the map, a run, lift or hut</i>' : '<i>Not set</i>');
    const picking = route.picking === role;
    const gps = role === 'from' ? '<button data-act="gps">My location</button>' : '';
    return `<div class="rt-row${picking ? ' picking' : ''}"><span class="rt-dot ${role}"></span>
      <div class="rt-end"><small>${role === 'from' ? 'From' : 'To'}</small><b>${label}</b></div>
      ${gps}<button data-act="pick-${role}">${picking ? 'Tap map' : 'Change'}</button></div>`;
  }

  function renderDirections() {
    const r = route.result;
    let body = '';
    let summary = '';
    if (r) {
      const n = r.steps.filter((st) => st.type === 'lift').length;
      summary = `${fmtTime(r.time)} · ${n} ${n === 1 ? 'lift' : 'lifts'}${route.avoidBlack ? ' · no black runs' : ''}`;
    }
    if (r) {
      const steps = listSteps(r.steps);
      // Walks from the chosen points to the first lift/run and from the last one.
      const first = r.steps.length ? r.steps[0].coords[0] : null;
      const last = r.steps.length ? r.steps[r.steps.length - 1].coords.slice(-1)[0] : null;
      const walk = (a, b) => ({ type: 'walk', m: metres(a, b), time: metres(a, b) / WALK_SPEED, coords: [a, b] });
      if (first && route.from.lngLat && metres(route.from.lngLat, first) >= 60) steps.unshift(walk(route.from.lngLat, first));
      if (last && route.to.lngLat && metres(last, route.to.lngLat) >= 60) steps.push(walk(last, route.to.lngLat));
      r.shown = steps;
      const lifts = r.steps.filter((st) => st.type === 'lift').length;
      const skiM = r.steps.filter((st) => st.type === 'run').reduce((a, st) => a + st.m, 0);
      body = `
        <div class="d-grid">${stat(fmtTime(r.time), 'Est. time')}${stat(lifts, lifts === 1 ? 'Lift' : 'Lifts')}${stat(fmtLen(Math.round(skiM / 100) * 100), 'Skiing')}</div>
        ${r.note ? `<p class="rt-msg">${esc(r.note)}</p>` : ''}
        <ol class="rt-steps">${steps.map((st, i) => stepHtml(st, i)).join('')}</ol>`;
    }
    sheetBody.innerHTML = `
      <div class="d-head">
        <div class="d-badge" style="background:var(--ink)">➜</div>
        <div><div class="d-title">Directions</div><div class="d-sub">${r ? esc(summary) : 'Fastest way on runs and lifts'}</div></div>
      </div>
      <div class="rt-ends">${endRow('from', route.from)}${endRow('to', route.to)}</div>
      <label class="rt-avoid"><input type="checkbox" id="rt-avoid" ${route.avoidBlack ? 'checked' : ''}> Avoid black runs and freeride routes</label>
      ${route.msg ? `<p class="rt-msg">${esc(route.msg)}</p>` : ''}
      ${body}
      <div class="d-note">Times are estimates for a relaxed pace, including lift queues. The route doesn't know about today's closures, ski buses or walks longer than a few metres. Always follow piste signs.</div>`;
    pickHint.hidden = !route.picking;
    pickHint.textContent = route.picking === 'from' ? 'Tap your starting point' : 'Tap your destination';
  }

  function clearRoute() {
    if (!sheet.classList.contains('routing')) return;
    sheet.classList.remove('routing');
    route.to = null;
    route.result = null;
    route.picking = null;
    route.msg = '';
    if (route.from && route.from.kind !== 'gps') route.from = null;
    pickHint.hidden = true;
    if (fromMarker) { fromMarker.remove(); fromMarker = null; }
    if (toMarker) { toMarker.remove(); toMarker = null; }
    if (map.getSource('route')) map.getSource('route').setData({ type: 'FeatureCollection', features: [] });
  }

  sheetBody.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (btn) {
      const act = btn.dataset.act;
      if (act === 'go' && current) openDirections(endFromThing(current.kind, current.p));
      if (act === 'gps') useMyLocation();
      if (act === 'pick-from' || act === 'pick-to') {
        route.picking = act === 'pick-from' ? 'from' : 'to';
        renderDirections();
      }
      return;
    }
    const li = e.target.closest('li[data-step]');
    if (li && route.result) {
      const st = (route.result.shown || [])[Number(li.dataset.step)];
      if (st) frameBbox(bboxOf(st.coords));
    }
  });
  sheetBody.addEventListener('change', (e) => {
    if (e.target.id === 'rt-avoid') { route.avoidBlack = e.target.checked; compute(); }
  });
  document.getElementById('btn-route').addEventListener('click', () => {
    if (sheet.classList.contains('routing')) { closeSheet(); return; }
    clearRoute();
    openDirections(current ? endFromThing(current.kind, current.p) : null);
  });

  // ---------- Search: trails, lifts and huts (offline), places (online via Photon) ----------
  const searchInput = document.getElementById('search');
  const searchClear = document.getElementById('search-clear');
  const resultsEl = document.getElementById('results');
  let searchGroups = []; // one entry per named trail/lift per ski area
  let searchRoutes = []; // ski tours such as the Sella Ronda
  let results = [];
  let placeMarker = null;
  let photonTimer = null;
  let photonAbort = null;
  // Bias place search to the Dolomites region.
  const PHOTON_BBOX = '10.9,45.9,12.9,47.1';

  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function buildSearch(items) {
    const groups = new Map();
    for (const it of items) {
      const p = it.p;
      if (!p.name && !p.ref) continue;
      // Unnamed tour connectors carry the tour's name; the tour result covers them.
      if (!p.ref && routesOf(p).includes(p.name)) continue;
      const key = `${it.kind}|${p.name || ''}|${p.ref || ''}|${p.area || ''}`;
      let g = groups.get(key);
      if (!g) {
        g = { kind: it.kind, p, bbox: [...it.bbox], len: 0, text: norm(`${p.ref || ''} ${p.name || ''}`) };
        groups.set(key, g);
      }
      // Show details of the longest segment; zoom to the whole trail.
      if ((p.length || 0) > g.len) { g.len = p.length || 0; g.p = p; }
      g.bbox = [Math.min(g.bbox[0], it.bbox[0]), Math.min(g.bbox[1], it.bbox[1]), Math.max(g.bbox[2], it.bbox[2]), Math.max(g.bbox[3], it.bbox[3])];
    }
    // Ski tours (Sella Ronda etc.) as their own search results.
    const routes = new Map();
    for (const it of items) {
      if (it.kind !== 'run') continue;
      for (const name of routesOf(it.p)) {
        let r = routes.get(name);
        if (!r) { r = { name, bbox: [...it.bbox], count: 0, maxTop: 0, minBottom: 9999, difficulties: [] }; routes.set(name, r); }
        r.count++;
        r.maxTop = Math.max(r.maxTop, it.p.top || 0);
        if (it.p.bottom) r.minBottom = Math.min(r.minBottom, it.p.bottom);
        r.difficulties.push(it.p.difficulty);
        r.bbox = [Math.min(r.bbox[0], it.bbox[0]), Math.min(r.bbox[1], it.bbox[1]), Math.max(r.bbox[2], it.bbox[2]), Math.max(r.bbox[3], it.bbox[3])];
      }
    }
    searchRoutes = [...routes.values()].map((r) => ({ ...r, text: norm(r.name).replace(/sella ronda/, 'sella ronda sellaronda') }));
    for (const f of foodItems) {
      const [x, y] = f.lngLat;
      groups.set(`food|${f.p.id}`, { kind: 'food', p: f.p, bbox: [x - 0.002, y - 0.0015, x + 0.002, y + 0.0015], len: 0, text: norm(f.p.name) });
    }
    return [...groups.values()];
  }

  function localMatches(q) {
    const nq = norm(q).trim();
    if (!nq) return [];
    const scored = [];
    for (const g of searchGroups) {
      const name = norm(g.p.name);
      const ref = norm(g.p.ref);
      let score = -1;
      if (ref && ref === nq) score = 0;
      else if (name.startsWith(nq)) score = 1;
      else if (name.split(/[\s\-'/]+/).some((w) => w.startsWith(nq))) score = 2;
      else if (g.text.includes(nq)) score = 3;
      if (score >= 0) scored.push({ score, g });
    }
    scored.sort((a, b) => a.score - b.score || b.g.len - a.g.len);
    const tours = searchRoutes.filter((r) => r.text.includes(nq) || nq.split(' ').every((w) => r.text.includes(w)))
      .slice(0, 4).map((r) => ({ type: 'route', g: r }));
    return [...tours, ...scored.slice(0, 8).map(({ g }) => ({ type: g.kind, g }))];
  }

  function resultHtml(r, i) {
    if (r.type === 'route') {
      return `<li role="option" data-i="${i}"><span class="r-icon" style="background:var(--ink)">⟳</span>
        <span class="r-text"><b>${esc(r.g.name)}</b><small>Ski tour · highlight whole route</small></span></li>`;
    }
    if (r.type === 'place') {
      return `<li role="option" data-i="${i}"><span class="r-icon r-place">⌖</span>
        <span class="r-text"><b>${esc(r.name)}</b><small>${esc(r.sub)}</small></span></li>`;
    }
    const p = r.g.p;
    if (r.type === 'food') {
      const k = FOOD[p.kind] || FOOD.restaurant;
      const sub = [p.kind === 'hut' ? (p.hutType || k.label) : k.label, p.ele ? `${p.ele} m` : ''].filter(Boolean).join(' · ');
      return `<li role="option" data-i="${i}"><span class="r-icon" style="background:${k.bg}">${k.emoji}</span>
        <span class="r-text"><b>${esc(p.name)}</b><small>${esc(sub)}</small></span></li>`;
    }
    const isRun = r.type === 'run';
    const color = isRun ? (COLORS[p.difficulty] || COLORS.unknown) : LIFT_COLOR;
    const title = p.name || (isRun ? `Run ${p.ref}` : `Lift ${p.ref}`);
    const kind = isRun ? (DIFF_LABEL[p.difficulty] || 'Run').replace(/ \(.*\)/, ' run') : (LIFT_LABEL[p.liftType] || 'Lift');
    const sub = [kind, p.area].filter(Boolean).join(' · ');
    return `<li role="option" data-i="${i}"><span class="r-icon" style="background:${color}">${p.ref ? esc(p.ref) : ''}</span>
      <span class="r-text"><b>${esc(title)}</b><small>${esc(sub)}</small></span></li>`;
  }

  function renderResults(status) {
    const items = results.map(resultHtml).join('');
    const foot = status ? `<li class="r-status">${esc(status)}</li>` : '';
    resultsEl.innerHTML = items + foot;
    resultsEl.hidden = !items && !foot;
  }

  function placeSub(pr) {
    const kind = pr.osm_value && pr.osm_value !== 'yes' ? pr.osm_value.replace(/_/g, ' ') : pr.osm_key;
    return [kind && kind[0].toUpperCase() + kind.slice(1), pr.city || pr.town || pr.village || pr.county, pr.country]
      .filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' · ');
  }

  async function searchPlaces(q, local) {
    if (photonAbort) photonAbort.abort();
    photonAbort = new AbortController();
    const c = map.getCenter();
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lang=en`
      + `&lat=${c.lat.toFixed(3)}&lon=${c.lng.toFixed(3)}&bbox=${PHOTON_BBOX}`;
    try {
      const res = await fetch(url, { signal: photonAbort.signal });
      const data = await res.json();
      if (searchInput.value.trim() !== q) return;
      const places = (data.features || []).map((f) => ({
        type: 'place',
        name: f.properties.name || f.properties.street || q,
        sub: placeSub(f.properties),
        center: f.geometry.coordinates,
        extent: f.properties.extent, // [west, north, east, south]
      }));
      results = [...local, ...places];
      renderResults(results.length ? '' : 'No matches');
    } catch (err) {
      if (err.name === 'AbortError') return;
      results = local;
      renderResults(local.length ? '' : 'Place search needs an internet connection');
    }
  }

  function onSearchInput() {
    const q = searchInput.value.trim();
    searchClear.hidden = !searchInput.value;
    clearTimeout(photonTimer);
    if (!q) { results = []; renderResults(''); return; }
    const local = localMatches(q);
    results = local;
    const online = navigator.onLine !== false;
    if (q.length >= 3 && online) {
      renderResults(local.length ? '' : 'Searching places…');
      photonTimer = setTimeout(() => searchPlaces(q, local), 300);
    } else {
      renderResults(local.length ? '' : (online ? 'Keep typing…' : 'Offline: only trails and lifts can be searched'));
    }
  }

  function frameBbox([w, s, e, n]) {
    // Frame the area in the part of the screen the details panel leaves free.
    const phone = window.innerWidth < 760;
    const open = sheet.classList.contains('open');
    const sheetH = !open ? 0 : sheet.classList.contains('collapsed') ? sheet.offsetHeight : window.innerHeight * 0.6;
    const pad = phone ? { top: 150, bottom: sheetH + 30, left: 30, right: 30 }
                      : { top: 110, bottom: 60, left: 60, right: open && !sheet.classList.contains('collapsed') ? 440 : 80 };
    const cam = map.cameraForBounds([[w, s], [e, n]], { padding: pad, bearing: map.getBearing(), pitch: 0 });
    const zoom = Math.min(15.5, (cam ? cam.zoom : 14) - 0.3);
    const offset = [(pad.left - pad.right) / 2, (pad.top - pad.bottom) / 2];
    map.flyTo({ center: [(w + e) / 2, (s + n) / 2], zoom, offset, pitch: map.getPitch() || 0, bearing: map.getBearing(), essential: true });
  }

  function chooseResult(r) {
    resultsEl.hidden = true;
    searchInput.blur();
    // Drop any place search still in flight so it cannot reopen the list.
    clearTimeout(photonTimer);
    if (photonAbort) photonAbort.abort();
    if (route.picking && r.type !== 'route') {
      // Choosing a start or destination for directions.
      setEnd(route.picking, r.type === 'place'
        ? { kind: 'point', lngLat: r.center, label: r.name }
        : endFromThing(r.type, r.g.p));
      return;
    }
    if (r.type === 'route') {
      selectRoute(r.g);
      frameBbox(r.g.bbox);
      return;
    }
    if (r.type === 'place') {
      closeSheet();
      if (placeMarker) placeMarker.remove();
      placeMarker = new maplibregl.Marker({ color: LIFT_COLOR }).setLngLat(r.center).addTo(map);
      if (r.extent && r.extent[0] !== r.extent[2]) {
        map.fitBounds([[r.extent[0], r.extent[3]], [r.extent[2], r.extent[1]]], { padding: 60, maxZoom: 15.5, pitch: map.getPitch() });
      } else {
        map.flyTo({ center: r.center, zoom: 15, essential: true });
      }
      return;
    }
    select(r.type, r.g.p);
    frameBbox(r.g.bbox);
  }

  searchInput.addEventListener('input', onSearchInput);
  searchInput.addEventListener('focus', () => { if (searchInput.value.trim()) onSearchInput(); });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && results.length) { e.preventDefault(); chooseResult(results[0]); }
    if (e.key === 'Escape') { resultsEl.hidden = true; searchInput.blur(); }
  });
  resultsEl.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-i]');
    if (li) chooseResult(results[Number(li.dataset.i)]);
  });
  searchClear.addEventListener('click', () => {
    searchInput.value = '';
    searchClear.hidden = true;
    results = [];
    renderResults('');
    if (placeMarker) { placeMarker.remove(); placeMarker = null; }
    searchInput.focus();
  });
  map.on('movestart', (e) => {
    if (!e.originalEvent) return;
    resultsEl.hidden = true;
    // Panning the map with directions open on a phone: get the panel out of the way.
    if (window.innerWidth < 760 && sheet.classList.contains('routing') && !route.picking) setCollapsed(true, false);
  });

  // ---------- Collapsible legend (choice remembered on this device) ----------
  const legend = document.getElementById('legend');
  const legendToggle = document.getElementById('legend-toggle');
  function setLegend(collapsed) {
    legend.classList.toggle('collapsed', collapsed);
    legendToggle.setAttribute('aria-expanded', String(!collapsed));
    try { localStorage.setItem('legendCollapsed', collapsed ? '1' : '0'); } catch { /* private mode */ }
  }
  legendToggle.addEventListener('click', () => setLegend(!legend.classList.contains('collapsed')));
  try { if (localStorage.getItem('legendCollapsed') === '1') setLegend(true); } catch { /* private mode */ }

  // ---------- Offline app: install + download the ski area ----------
  const offlineBtn = document.getElementById('btn-offline');
  const AREA = { w: 11.30, s: 46.15, e: 12.50, n: 46.88 };
  const AREA_CACHE = 'offline-area';
  const FONT_RANGES = ['0-255', '256-511', '512-767', '8192-8447'];
  const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let installPrompt = null;
  let dl = { running: false, done: 0, total: 0, bytes: 0, failed: 0 };
  let offlineOpen = false;

  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Offline support unavailable', err));
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    if (offlineOpen) renderOffline();
  });
  window.addEventListener('appinstalled', () => { installPrompt = null; if (offlineOpen) renderOffline(); });

  const saved = () => { try { return JSON.parse(localStorage.getItem('offlineArea') || 'null'); } catch { return null; } };
  function updateBubble() {
    const ready = standalone() && saved();
    offlineBtn.hidden = !('caches' in window) || !!ready;
    offlineBtn.textContent = standalone() ? '⬇ Save map offline' : '⬇ Get offline app';
  }

  // Same rule as sw.js, so the worker finds the tiles saved here.
  function cacheKey(url) {
    const u = new URL(url);
    const m = u.hostname === 'tiles.openfreemap.org' && u.pathname.match(/^\/planet\/[^/]+\/(\d+\/\d+\/\d+\.pbf)$/);
    return m ? `https://tiles.openfreemap.org/planet/any/${m[1]}` : u.origin + u.pathname;
  }

  const lon2x = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
  const lat2y = (lat, z) => {
    const r = (lat * Math.PI) / 180;
    return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
  };
  function areaTiles(z) {
    const out = [];
    for (let x = lon2x(AREA.w, z); x <= lon2x(AREA.e, z); x++) {
      for (let y = lat2y(AREA.n, z); y <= lat2y(AREA.s, z); y++) out.push([z, x, y]);
    }
    return out;
  }
  // Street-level (z14) map tiles only where there are runs, lifts or huts: the rest of the area at z13.
  function skiTiles(z) {
    const set = new Set();
    const addPt = ([lon, lat]) => set.add(`${lon2x(lon, z)}/${lat2y(lat, z)}`);
    for (const it of index || []) {
      for (const line of it.lines) {
        for (let i = 0; i < line.length; i++) {
          addPt(line[i]);
          if (i && metres(line[i - 1], line[i]) > 500) { // fill long lift spans
            const n = Math.ceil(metres(line[i - 1], line[i]) / 500);
            for (let k = 1; k < n; k++) addPt([line[i - 1][0] + ((line[i][0] - line[i - 1][0]) * k) / n, line[i - 1][1] + ((line[i][1] - line[i - 1][1]) * k) / n]);
          }
        }
      }
    }
    for (const f of foodItems) addPt(f.lngLat);
    return [...set].map((k) => [z, ...k.split('/').map(Number)]);
  }

  async function tileUrls() {
    const tj = await (await fetch('https://tiles.openfreemap.org/planet')).json();
    const vec = tj.tiles[0];
    const urls = [];
    for (let z = 6; z <= 13; z++) for (const [, x, y] of areaTiles(z)) urls.push(vec.replace('{z}', z).replace('{x}', x).replace('{y}', y));
    for (const [, x, y] of skiTiles(14)) urls.push(vec.replace('{z}', 14).replace('{x}', x).replace('{y}', y));
    for (let z = 6; z <= DEM_MAXZOOM; z++) for (const [, x, y] of areaTiles(z)) urls.push(`https://tiles.mapterhorn.com/${z}/${x}/${y}.webp`);
    for (const font of [...FONT, ...FONT_REG]) {
      for (const r of FONT_RANGES) urls.push(`https://tiles.openfreemap.org/fonts/${encodeURIComponent(font)}/${r}.pbf`);
    }
    return urls;
  }

  async function downloadArea() {
    if (dl.running) return;
    if (navigator.onLine === false) { alert('Connect to the internet (Wi-Fi is best) to download the map.'); return; }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    dl = { running: true, done: 0, total: 0, bytes: 0, failed: 0 };
    renderOffline();
    try {
      const urls = await tileUrls();
      dl.total = urls.length;
      const cache = await caches.open(AREA_CACHE);
      let next = 0;
      const worker = async () => {
        while (next < urls.length && dl.running) {
          const url = urls[next++];
          const key = cacheKey(url);
          try {
            const have = await cache.match(key);
            if (have) { dl.bytes += Number(have.headers.get('content-length')) || 0; }
            else {
              const res = await fetch(url, { cache: 'no-store' });
              if (res.ok) {
                const blob = await res.blob();
                dl.bytes += blob.size;
                await cache.put(key, new Response(blob, { headers: { 'content-type': res.headers.get('content-type') || '', 'content-length': String(blob.size) } }));
              } else if (res.status !== 204 && res.status !== 404) dl.failed++;
            }
          } catch { dl.failed++; }
          dl.done++;
          if (dl.done % 25 === 0) renderOffline();
        }
      };
      await Promise.all(Array.from({ length: 6 }, worker));
      if (dl.running) {
        localStorage.setItem('offlineArea', JSON.stringify({ date: Date.now(), bytes: dl.bytes, failed: dl.failed }));
      }
    } catch (err) {
      console.error(err);
      dl.failed = -1;
    }
    dl.running = false;
    renderOffline();
    updateBubble();
  }

  async function removeArea() {
    dl.running = false;
    await caches.delete(AREA_CACHE);
    localStorage.removeItem('offlineArea');
    renderOffline();
    updateBubble();
  }

  const fmtMB = (b) => `${Math.max(1, Math.round(b / 1e6))} MB`;

  function renderOffline() {
    if (!offlineOpen) return;
    const s = saved();
    let install;
    if (standalone()) install = '<p class="o-ok">✓ Installed on this device</p>';
    else if (installPrompt) install = '<button class="d-go" data-act="install">Install app</button>';
    else if (isIOS) {
      install = `<ol class="o-steps"><li>Tap the <b>Share</b> button <span class="o-ico">⬆︎</span> in Safari</li>
        <li>Choose <b>Add to Home Screen</b></li><li>Open <b>Dolomiti Ski</b> from your home screen, then come back here for step 2</li></ol>`;
    } else {
      install = '<p class="o-text">Open your browser menu (⋮) and choose <b>Install app</b> or <b>Add to Home screen</b>. If you don\'t see it, open this page in Chrome.</p>';
    }
    let area;
    if (dl.running) {
      const pct = dl.total ? Math.round((dl.done / dl.total) * 100) : 0;
      area = `<div class="o-bar"><i style="width:${pct}%"></i></div>
        <p class="o-text">${dl.total ? `Saving… ${pct}% · ${fmtMB(dl.bytes)}` : 'Preparing…'} Keep this screen open.</p>
        <button class="o-link" data-act="cancel">Cancel</button>`;
    } else if (s) {
      area = `<p class="o-ok">✓ Map saved ${new Date(s.date).toLocaleDateString()} · ${fmtMB(s.bytes)}</p>
        ${s.failed > 0 ? `<p class="o-text">${s.failed} pieces failed. Tap Update to retry.</p>` : ''}
        <div class="o-row"><button class="o-btn" data-act="download">Update</button><button class="o-btn" data-act="remove">Remove</button></div>`;
    } else {
      area = `${dl.failed === -1 ? '<p class="rt-msg">The download stopped. Check your connection and try again.</p>' : ''}
        <button class="d-go" data-act="download">Download ski area map (about 80 MB)</button>
        <p class="o-text">Wi-Fi recommended. Takes a few minutes.</p>`;
    }
    sheetBody.innerHTML = `
      <div class="d-head">
        <div class="d-badge" style="background:var(--ink)">⬇</div>
        <div><div class="d-title">Offline app</div><div class="d-sub">Use the map with no signal on the mountain</div></div>
      </div>
      <h4 class="o-h">1. Add it to your home screen</h4>
      ${install}
      <h4 class="o-h">2. Save the map on this device</h4>
      ${isIOS && !standalone() ? '<p class="o-text">On iPhone, do this from the home-screen app: Safari and the home-screen app keep separate storage.</p>' : ''}
      ${area}
      <div class="d-note">Works offline: 3D map, trails, lifts, huts, details, directions and your location (GPS works without signal). Needs internet: place search and satellite view.</div>`;
  }

  function openOffline() {
    closeSheet();
    offlineOpen = true;
    setCollapsed(false);
    sheet.classList.add('open', 'offline');
    sheet.setAttribute('aria-hidden', 'false');
    renderOffline();
  }
  offlineBtn.addEventListener('click', openOffline);
  sheetBody.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn || !offlineOpen) return;
    const act = btn.dataset.act;
    if (act === 'install' && installPrompt) {
      installPrompt.prompt();
      await installPrompt.userChoice.catch(() => {});
      installPrompt = null;
      renderOffline();
    }
    if (act === 'download') downloadArea();
    if (act === 'cancel') { dl.running = false; renderOffline(); }
    if (act === 'remove') removeArea();
  });
  updateBubble();

  // ---------- Startup ----------
  map.on('load', () => {
    applyBase();
  });
  map.on('idle', function once() {
    document.getElementById('loading').classList.add('hidden');
    map.off('idle', once);
  });
  buildIndex().then((items) => { index = items; searchGroups = buildSearch(items); }).catch((err) => console.error('Index build failed', err));

  // Expose for debugging in the console.
  window.skimap = map;
  // Test the "you're on" chip without GPS: skimapSimulate(11.7353, 46.5539)
  window.skimapSimulate = (lon, lat, accuracy = 10) => onPosition({ coords: { longitude: lon, latitude: lat, accuracy } });
  // Test directions between two points: skimapRoute([11.7585, 46.5535], [11.8569, 46.4870], true)
  window.skimapRoute = (a, b, avoidBlack = false) => {
    if (!graph) graph = buildGraph();
    const res = shortest(endNodes({ kind: 'point', lngLat: a }, 'from'), endNodes({ kind: 'point', lngLat: b }, 'to'), avoidBlack);
    if (!res) return null;
    const label = (st) => (st.type === 'walk' ? `walk ${Math.round(st.m)} m` : thingLabel(st.type, graph.feats[st.f].p) + (st.type === 'run' ? ` (${graph.feats[st.f].p.difficulty})` : ''));
    return { minutes: Math.round(res.time / 60), steps: listSteps(toSteps(res)).map(label) };
  };
})();
