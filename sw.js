/* Offline support for the Dolomiti 3D ski map.
 * - The app itself (page, code, trail/hut data, icons) is stored on install.
 * - Map tiles you look at are kept in a small rolling cache.
 * - "Download map" (in the app) stores the whole ski area in its own cache, which is never trimmed.
 */
const VERSION = 'v11';
const APP_CACHE = `app-${VERSION}`;
const AREA_CACHE = 'offline-area'; // filled by the page's "Download map" button
const RECENT_CACHE = 'tiles-recent';
const RECENT_MAX = 1500;

const APP_FILES = [
  './', 'index.html', 'css/app.css', 'js/app.js', 'manifest.webmanifest',
  'data/runs.geojson', 'data/lifts.geojson', 'data/food.geojson',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/icon.svg',
  'vendor/maplibre-gl-5.24.2/maplibre-gl.js', 'vendor/maplibre-gl-5.24.2/maplibre-gl.css',
];

// Tile hosts worth keeping offline. Satellite imagery is too large and is left to the network.
const TILE_HOSTS = ['tiles.openfreemap.org', 'tiles.mapterhorn.com'];

// OpenFreeMap puts a weekly version in tile URLs; store tiles without it so saved tiles keep working.
function cacheKey(url) {
  const u = new URL(url);
  if (u.hostname === 'tiles.openfreemap.org') {
    const m = u.pathname.match(/^\/planet\/[^/]+\/(\d+\/\d+\/\d+\.pbf)$/);
    if (m) return `https://tiles.openfreemap.org/planet/any/${m[1]}`;
  }
  return u.origin + u.pathname;
}

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP_CACHE).then((c) => c.addAll(APP_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) {
      if (k.startsWith('app-') && k !== APP_CACHE) await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

async function fromCaches(key) {
  for (const name of [AREA_CACHE, RECENT_CACHE]) {
    const c = await caches.open(name);
    const hit = await c.match(key);
    if (hit) return hit;
  }
  return null;
}

async function trimRecent() {
  const c = await caches.open(RECENT_CACHE);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - RECENT_MAX; i++) await c.delete(keys[i]);
}

let puts = 0;
async function tile(req) {
  const key = cacheKey(req.url);
  const hit = await fromCaches(key);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    const c = await caches.open(RECENT_CACHE);
    await c.put(key, res.clone());
    if (++puts % 100 === 0) trimRecent();
  }
  return res;
}

// Network first (so updates show up), falling back to the stored copy when offline.
async function networkFirst(req, cacheName, key = req) {
  try {
    const res = await fetch(req);
    if (res.ok) (await caches.open(cacheName)).put(key, res.clone());
    return res;
  } catch (err) {
    const hit = (await caches.match(key)) || (await fromCaches(typeof key === 'string' ? key : key.url));
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate') {
      e.respondWith(networkFirst(req, APP_CACHE, 'index.html'));
    } else {
      // App files: network first, ignoring ?v= version tags when falling back.
      e.respondWith(networkFirst(req, APP_CACHE, url.pathname.replace(/^.*?\/(css|js|data|icons|vendor)\//, '$1/')).catch(() => caches.match(req, { ignoreSearch: true })));
    }
    return;
  }
  if (TILE_HOSTS.includes(url.hostname)) {
    // The tile index (TileJSON) changes weekly: prefer fresh, fall back to stored.
    if (url.hostname === 'tiles.openfreemap.org' && url.pathname === '/planet') {
      e.respondWith(networkFirst(req, APP_CACHE, 'https://tiles.openfreemap.org/planet'));
    } else {
      e.respondWith(tile(req));
    }
  }
});
