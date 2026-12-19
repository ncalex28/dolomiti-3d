/* Dolomiti 3D ski map: terrain, trails, lifts, details on tap, live location, search. */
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
      <div class="d-note">Lift data from OpenSkiMap / OpenStreetMap.</div>`;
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
    sheet.classList.add('open');
    sheet.setAttribute('aria-hidden', 'false');
    sheet.scrollTop = 0;
  }

  function select(kind, p) {
    map.setFilter('selected-glow', ['==', ['get', 'id'], kind === 'run' ? p.id : '']);
    map.setFilter('selected-line', ['==', ['get', 'id'], kind === 'run' ? p.id : '']);
    map.setFilter('selected-lift', ['==', ['get', 'id'], kind === 'lift' ? p.id : '']);
    map.setFilter('selected-lift-line', ['==', ['get', 'id'], kind === 'lift' ? p.id : '']);
    sheetBody.innerHTML = kind === 'run' ? runHtml(p) : liftHtml(p);
    sheet.classList.add('open');
    sheet.setAttribute('aria-hidden', 'false');
    sheet.scrollTop = 0;
  }

  function closeSheet() {
    sheet.classList.remove('open');
    sheet.setAttribute('aria-hidden', 'true');
    for (const id of ['selected-glow', 'selected-line', 'selected-lift', 'selected-lift-line']) map.setFilter(id, ['==', ['get', 'id'], '']);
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

  // ---------- Search: trails and lifts (offline), places (online via Photon) ----------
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
    const cam = map.cameraForBounds([[w, s], [e, n]], {
      padding: phone ? { top: 130, bottom: window.innerHeight * 0.6 + 20, left: 30, right: 30 }
                     : { top: 110, bottom: 60, left: 60, right: 440 },
      bearing: map.getBearing(), pitch: 0,
    });
    const zoom = Math.min(15.5, (cam ? cam.zoom : 14) - 0.3);
    const offset = phone ? [0, -window.innerHeight * 0.22] : [-190, 0];
    map.flyTo({ center: [(w + e) / 2, (s + n) / 2], zoom, offset, pitch: map.getPitch() || 0, bearing: map.getBearing(), essential: true });
  }

  function chooseResult(r) {
    resultsEl.hidden = true;
    searchInput.blur();
    // Drop any place search still in flight so it cannot reopen the list.
    clearTimeout(photonTimer);
    if (photonAbort) photonAbort.abort();
    if (r.type === 'route') {
      frameBbox(r.g.bbox);
      selectRoute(r.g);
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
    frameBbox(r.g.bbox);
    select(r.type, r.g.p);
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
  map.on('movestart', (e) => { if (e.originalEvent) resultsEl.hidden = true; });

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
})();
