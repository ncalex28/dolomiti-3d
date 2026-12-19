/* Dolomiti 3D ski map: terrain, trails, lifts, details on tap, live location. */
(() => {
  'use strict';

  const COLORS = {
    novice: '#2e9e45',
    easy: '#1f6fd1',
    intermediate: '#d7262b',
    advanced: '#111111',
    expert: '#111111',
    extreme: '#111111',
    freeride: '#f08c00',
    unknown: '#888888',
  };
  const DIFF_LABEL = {
    novice: 'Beginner',
    easy: 'Easy (blue)',
    intermediate: 'Intermediate (red)',
    advanced: 'Difficult (black)',
    expert: 'Expert (black)',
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
  const START = { center: [11.80, 46.53], zoom: 11.3, pitch: 62, bearing: -25 }; // Sella Ronda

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
        type: 'raster-dem', encoding: 'terrarium', tileSize: 512, maxzoom: 13,
        tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'],
        attribution: '<a href="https://mapterhorn.com/attribution">© Mapterhorn</a>',
      },
      hillshadeDem: {
        type: 'raster-dem', encoding: 'terrarium', tileSize: 512, maxzoom: 13,
        tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'],
      },
      omt: {
        type: 'vector', url: 'https://tiles.openfreemap.org/planet',
        attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      },
      runs: { type: 'geojson', data: 'data/runs.geojson', attribution: 'Trails: <a href="https://openskimap.org">OpenSkiMap</a> (ODbL)' },
      lifts: { type: 'geojson', data: 'data/lifts.geojson' },
    },
    terrain: { source: 'dem', exaggeration: TERRAIN_EXAGGERATION },
    sky: {
      'sky-color': '#6fa8dc', 'horizon-color': '#dbe9f6', 'fog-color': '#ffffff',
      'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.7, 'fog-ground-blend': 0.8, 'atmosphere-blend': 0.6,
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#f3f5f2' } },

      // "Map" mode base: landcover, water, hillshade, roads.
      { id: 'map-wood', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wood'],
        paint: { 'fill-color': '#cfe3c6', 'fill-opacity': 0.8 } },
      { id: 'map-rock', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['rock', 'ice']]],
        paint: { 'fill-color': '#ebe8e4' } },
      { id: 'map-hillshade', type: 'hillshade', source: 'hillshadeDem',
        paint: { 'hillshade-exaggeration': 0.55, 'hillshade-shadow-color': '#3d4a5c', 'hillshade-highlight-color': '#ffffff' } },
      { id: 'map-water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': '#a9cfee' } },
      { id: 'map-roads', type: 'line', source: 'omt', 'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]],
        paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.8, 14, 3] } },

      // "Satellite" mode base (default). Hidden in map mode.
      { id: 'sat', type: 'raster', source: 'satellite', paint: { 'raster-saturation': -0.1, 'raster-contrast': 0.08 } },

      // Lifts
      { id: 'lift-casing', type: 'line', source: 'lifts',
        paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 15, 4.5], 'line-opacity': 0.8 } },
      { id: 'lift-line', type: 'line', source: 'lifts',
        paint: { 'line-color': '#222', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.8, 15, 2] } },

      // Runs: white casing so black and red read on dark rock.
      { id: 'run-casing', type: 'line', source: 'runs', layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#ffffff', 'line-opacity': 0.85, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.2, 13, 4.5, 16, 9] } },
      { id: 'run-line', type: 'line', source: 'runs', layout: { 'line-join': 'round', 'line-cap': 'round' },
        filter: ['!=', ['get', 'difficulty'], 'freeride'],
        paint: { 'line-color': diffColor, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 13, 2.6, 16, 6] } },
      { id: 'run-freeride', type: 'line', source: 'runs', filter: ['==', ['get', 'difficulty'], 'freeride'],
        paint: { 'line-color': COLORS.freeride, 'line-dasharray': [2, 1.5], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 13, 2.6, 16, 6] } },

      // Selection highlight (filter updated on tap).
      { id: 'selected-glow', type: 'line', source: 'runs', filter: ['==', ['get', 'id'], ''],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#ffe14d', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 7, 16, 16], 'line-opacity': 0.9, 'line-blur': 1 } },
      { id: 'selected-lift', type: 'line', source: 'lifts', filter: ['==', ['get', 'id'], ''],
        paint: { 'line-color': '#ffe14d', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 6, 16, 12], 'line-opacity': 0.9 } },
      { id: 'selected-line', type: 'line', source: 'runs', filter: ['==', ['get', 'id'], ''],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': diffColor, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 16, 7] } },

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
        paint: { 'text-color': '#3b2f20', 'text-halo-color': 'rgba(255,255,255,0.9)', 'text-halo-width': 1.4 } },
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
        paint: { 'text-color': '#0f2a44', 'text-halo-color': '#fff', 'text-halo-width': 1.6 } },
      { id: 'lift-label', type: 'symbol', source: 'lifts', minzoom: 13,
        layout: {
          'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'name'], ['get', 'ref'], ''],
          'text-font': FONT_REG, 'text-size': 11, 'text-offset': [0, -0.8], 'symbol-spacing': 400,
        },
        paint: { 'text-color': '#222', 'text-halo-color': '#fff', 'text-halo-width': 1.4 } },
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
          'text-color': ['match', ['get', 'difficulty'], ['advanced', 'expert', 'extreme'], '#111', diffColor],
          'text-halo-color': '#ffffff', 'text-halo-width': 1.8,
        } },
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

  // ---------- Base layer + 2D/3D toggles ----------
  const MAP_LAYERS = ['map-wood', 'map-rock', 'map-hillshade', 'map-water', 'map-roads'];
  let satellite = true;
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
        <path d="${area}" fill="#cfe0f2"/>
        <polyline points="${pts.join(' ')}" fill="none" stroke="#1f6fd1" stroke-width="2" vector-effect="non-scaling-stroke"/>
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
    return `
      <div class="d-head">
        <div class="d-badge" style="background:${color}">${p.ref ? esc(p.ref) : '⛷'}</div>
        <div><div class="d-title">${esc(title)}</div><div class="d-sub">${sub}</div></div>
      </div>
      <div class="d-grid">${stats.join('')}</div>
      ${profileSvg(p.profile)}
      ${tags.length ? `<div class="d-tags">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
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
        <div class="d-badge" style="background:#222">${p.ref ? esc(p.ref) : '🚡'}</div>
        <div><div class="d-title">${esc(title)}</div><div class="d-sub">${sub}</div></div>
      </div>
      <div class="d-grid">${stats.join('')}</div>
      ${tags.length ? `<div class="d-tags">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
      <div class="d-note">Lift data from OpenSkiMap / OpenStreetMap.</div>`;
  }

  // GeoJSON sources stringify nested arrays in rendered features, so parse the profile back.
  function props(f) {
    const p = { ...f.properties };
    if (typeof p.profile === 'string') { try { p.profile = JSON.parse(p.profile); } catch { delete p.profile; } }
    return p;
  }

  function select(kind, p) {
    map.setFilter('selected-glow', ['==', ['get', 'id'], kind === 'run' ? p.id : '']);
    map.setFilter('selected-line', ['==', ['get', 'id'], kind === 'run' ? p.id : '']);
    map.setFilter('selected-lift', ['==', ['get', 'id'], kind === 'lift' ? p.id : '']);
    sheetBody.innerHTML = kind === 'run' ? runHtml(p) : liftHtml(p);
    sheet.classList.add('open');
    sheet.setAttribute('aria-hidden', 'false');
    sheet.scrollTop = 0;
  }

  function closeSheet() {
    sheet.classList.remove('open');
    sheet.setAttribute('aria-hidden', 'true');
    for (const id of ['selected-glow', 'selected-line', 'selected-lift']) map.setFilter(id, ['==', ['get', 'id'], '']);
  }

  map.on('click', (e) => {
    const r = 10; // extra finger tolerance (px) on top of the 22px hit lines
    const box = [[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]];
    const hits = map.queryRenderedFeatures(box, { layers: ['run-hit', 'lift-hit'] });
    if (!hits.length) { closeSheet(); return; }
    // Prefer the feature closest to the tap point.
    let best = hits[0], bestD = Infinity;
    for (const f of hits) {
      const d = distToFeaturePx(f, e.point);
      if (d < bestD) { bestD = d; best = f; }
    }
    select(best.layer.id === 'run-hit' ? 'run' : 'lift', props(best));
  });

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
  let chipTarget = null;

  async function buildIndex() {
    const [runs, lifts] = await Promise.all([
      fetch('data/runs.geojson').then((r) => r.json()),
      fetch('data/lifts.geojson').then((r) => r.json()),
    ]);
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
    if (!index) return;
    const { longitude: lon, latitude: lat, accuracy } = pos.coords;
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
      const color = best.kind === 'lift' ? '#222' : (COLORS[p.difficulty] || COLORS.unknown);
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

  // ---------- Startup ----------
  map.on('load', () => {
    applyBase();
  });
  map.on('idle', function once() {
    document.getElementById('loading').classList.add('hidden');
    map.off('idle', once);
  });
  buildIndex().then((items) => { index = items; }).catch((err) => console.error('Index build failed', err));

  // Expose for debugging in the console.
  window.skimap = map;
  // Test the "you're on" chip without GPS: skimapSimulate(11.7353, 46.5539)
  window.skimapSimulate = (lon, lat, accuracy = 10) => onPosition({ coords: { longitude: lon, latitude: lat, accuracy } });
})();
