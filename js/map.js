// The map: OpenFreeMap Positron as the base, our layers from lakes.pmtiles slotted under its labels, hillshade,
// the outside-HMDA mask, and the highlight layers a lake click drives (all filters on the same tiles, no fetching).
import { DATA_URL, BASEMAP_STYLE, LABEL_FONT, BASES, TERRAIN, EXAGGERATION, MIN_ZOOM, MAX_ZOOM, MAX_BOUNDS, GROUND, BUILT } from '../config.js';

const ml = window.maplibregl;
const protocol = new window.pmtiles.Protocol();
ml.addProtocol('pmtiles', protocol.tile);

const C = { w2: '#B7CDE4', w3: '#7FA6CE', w4: '#3F76B0', w5: '#123F70', ink: '#111827', outlet: '#D9772B', grey: '#6B7280', bund: '#8F3212' };
const NONE = ['==', ['get', 'lake_id'], '__none__'];
const NONE_L = ['==', ['get', 'lake'], '__none__'];

let vectorIds = [], rasterIds = [], labelAnchor, font = LABEL_FONT, base = 'light', userBase = 'light';
let is3D = false;
// the tapped lake's flow path: light dashes that slide downstream; people who ask for less motion get still arrows
const STILL = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const DASH = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0],
              [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5]];
let flowTimer = null, flowStep = 0;
function flow(map, on) {
  if (STILL) return;
  clearInterval(flowTimer); flowTimer = null;
  if (on) flowTimer = setInterval(() => {
    if (document.hidden || !map.getLayer('path-flow')) return;
    flowStep = (flowStep + 1) % DASH.length;
    map.setPaintProperty('path-flow', 'line-dasharray', DASH[flowStep]);
  }, 90);
}

const tryLS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };

async function fetchStyle() {
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(BASEMAP_STYLE, { signal: ctl.signal }); clearTimeout(t);
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

function buildStyle(vec) {
  const sources = {}, under = [], labels = [], rasters = [];
  if (vec) {
    Object.assign(sources, vec.sources);
    // the base map's own lakes and streams (OpenStreetMap) are another drawing of the same water and show beside
    // ours as a shifted edge: leave them out, keep their name labels
    vec.layers = vec.layers.filter((l) => l.type === 'symbol' || !['water', 'waterway'].includes(l['source-layer']));
    const cut = vec.layers.findIndex((l) => l.type === 'symbol');
    under.push(...(cut < 0 ? vec.layers : vec.layers.slice(0, cut)));
    labels.push(...(cut < 0 ? [] : vec.layers.slice(cut)));
    vectorIds = vec.layers.map((l) => l.id);
    labelAnchor = cut < 0 ? undefined : vec.layers[cut].id;
  } else {
    font = null;
  }
  for (const [id, d] of Object.entries(BASES)) {
    if (d.style) continue;
    rasterIds.push(id);
    sources[id] = { type: 'raster', tiles: d.tiles, tileSize: 256, maxzoom: d.maxzoom, attribution: d.attribution };
    rasters.push({ id, type: 'raster', source: id, layout: { visibility: 'none' } });
  }
  const saved = tryLS('lakes-base');
  base = userBase = saved && BASES[saved] && (!BASES[saved].style || vec) ? saved : vec ? 'light' : 'streets';
  for (const l of [...under, ...labels]) l.layout = { ...(l.layout || {}), visibility: base === 'light' ? 'visible' : 'none' };
  for (const l of rasters) l.layout = { visibility: l.id === base ? 'visible' : 'none' };
  sources.dem = { type: 'raster-dem', tiles: TERRAIN.tiles, encoding: TERRAIN.encoding, tileSize: 256, maxzoom: TERRAIN.maxzoom,
                  attribution: 'Terrain: Mapzen, AWS Open Data' };
  sources.lk = { type: 'vector', url: `pmtiles://${DATA_URL}/lakes.pmtiles`,
                 attribution: 'Lakes: HMDA FTL sheets, Government of Telangana list (OpenCity) · Flow: Google GEM-15 · Hyderabad Urban Observatory' };
  const hillshade = { id: 'hillshade', type: 'hillshade', source: 'dem',
    paint: { 'hillshade-shadow-color': '#4B5563', 'hillshade-highlight-color': '#FFFFFF', 'hillshade-accent-color': '#6B7280', 'hillshade-exaggeration': 0.3 } };
  return {
    version: 8,
    glyphs: vec?.glyphs || 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
    ...(vec?.sprite ? { sprite: vec.sprite } : {}),
    sources, layers: [...under, ...rasters, hillshade, ...labels],
  };
}

export async function createMap(container, boundary, overlays) {
  const vec = await fetchStyle();
  const map = new ml.Map({
    container, style: buildStyle(vec), bounds: [[78.0045, 16.9652], [79.0502, 17.8967]], fitBoundsOptions: { padding: 30 },
    minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM, maxBounds: MAX_BOUNDS, maxPitch: 85, hash: 'map',
    attributionControl: false, dragRotate: true,
    cooperativeGestures: true,      // plain scroll and one finger move the story; Cmd/Ctrl + scroll and two fingers move the map
  });
  window.__lakesMap = map;   // for the headless check (check/check.mjs)
  map.addControl(new ml.AttributionControl({ compact: true }), 'bottom-right');
  map.addControl(new ml.NavigationControl({ visualizePitch: true }), 'top-right');
  map.addControl(new ml.GeolocateControl({ positionOptions: { enableHighAccuracy: true } }), 'top-right');
  map.addControl(new ml.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-right');
  // the style is inline, so layers can go in once it is parsed; 'load' waits for a first frame, which a background tab never draws
  await new Promise((r) => (map.isStyleLoaded() ? r() : map.once('style.load', r)));
  addLayers(map, boundary, overlays);
  // the credits start folded (MapLibre opens them on load); the ⓘ button opens them
  const fold = () => map.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
  fold(); map.once('load', fold); map.once('idle', fold);
  if (tryLS('lakes-3d') === '1') set3D(map, true);
  return map;
}

function arrowImage() {
  const s = 24, c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 4; g.lineJoin = 'round';
  const tri = () => { g.beginPath(); g.moveTo(5, 5); g.lineTo(19, 12); g.lineTo(5, 19); g.closePath(); };
  tri(); g.stroke(); g.fillStyle = '#111827'; tri(); g.fill();
  return g.getImageData(0, 0, s, s);
}

function addLayers(map, boundary, overlays) {
  const add = (l) => map.addLayer(l, labelAnchor);
  const fc = (f) => ({ type: 'FeatureCollection', features: f });
  // outside HMDA greyed: the world with HMDA as a hole
  const holes = boundary.geometry.type === 'Polygon' ? [boundary.geometry.coordinates] : boundary.geometry.coordinates;
  map.addSource('mask', { type: 'geojson', data: fc([{ type: 'Feature', properties: {},
    geometry: { type: 'Polygon', coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], ...holes.map((p) => p[0])] } }]) });
  map.addSource('boundary', { type: 'geojson', data: boundary });
  map.addSource('outlet', { type: 'geojson', data: fc([]) });
  map.addSource('point', { type: 'geojson', data: fc([]) });
  map.addImage('lk-arrow', arrowImage(), { pixelRatio: 2 });

  add({ id: 'mask', type: 'fill', source: 'mask', paint: { 'fill-color': '#FFFFFF', 'fill-opacity': 0.78 } });

  // catchments: all outlines (off by default), upstream catchments, the selected one
  add({ id: 'catch-all', type: 'line', source: 'lk', 'source-layer': 'catchments', layout: { visibility: 'none' },
    paint: { 'line-color': C.grey, 'line-width': 0.6, 'line-opacity': 0.5 } });
  // the catchments of the lakes upstream lie inside the selected one: no fill (stacked fills turn into dark patches),
  // and their outlines only when zoomed in
  add({ id: 'catch-up-fill', type: 'fill', source: 'lk', 'source-layer': 'catchments', filter: NONE,
    paint: { 'fill-color': C.w3, 'fill-opacity': 0 } });
  add({ id: 'catch-up-line', type: 'line', source: 'lk', 'source-layer': 'catchments', filter: NONE, minzoom: 13,
    paint: { 'line-color': C.w3, 'line-width': 0.7, 'line-dasharray': [3, 2] } });
  add({ id: 'catch-sel-fill', type: 'fill', source: 'lk', 'source-layer': 'catchments', filter: NONE,
    paint: { 'fill-color': '#185FA5', 'fill-opacity': 0.10 } });
  add({ id: 'catch-sel-line', type: 'line', source: 'lk', 'source-layer': 'catchments', filter: NONE,
    paint: { 'line-color': C.ink, 'line-width': 1.4, 'line-dasharray': [3, 2] } });

  // streams: all (off by default) and those of the selected network
  const sw = ['interpolate', ['linear'], ['get', 'order'], 1, 0.4, 3, 1, 5, 1.8, 7, 2.6];
  add({ id: 'streams-all', type: 'line', source: 'lk', 'source-layer': 'streams', layout: { visibility: 'none', 'line-cap': 'round' },
    paint: { 'line-color': C.w4, 'line-width': sw, 'line-opacity': 0.6 } });
  add({ id: 'streams-sel', type: 'line', source: 'lk', 'source-layer': 'streams', filter: NONE_L, layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': C.w4, 'line-width': sw, 'line-opacity': 0.75 } });

  // rivers and lakes
  add({ id: 'rivers', type: 'fill', source: 'lk', 'source-layer': 'rivers', paint: { 'fill-color': C.w5, 'fill-opacity': 0.75 } });
  add({ id: 'lakes', type: 'fill', source: 'lk', 'source-layer': 'lakes', paint: { 'fill-color': C.w4, 'fill-opacity': 0.9 } });
  add({ id: 'lakes-line', type: 'line', source: 'lk', 'source-layer': 'lakes', paint: { 'line-color': C.w5, 'line-width': 0.8, 'line-opacity': 0.9 } });
  add({ id: 'lakes-hover', type: 'line', source: 'lk', 'source-layer': 'lakes', filter: NONE, paint: { 'line-color': C.ink, 'line-width': 1.5 } });

  // the network: paths leaving each upstream lake, and the chain down to the river
  const lw = ['interpolate', ['linear'], ['zoom'], 9, 1.6, 13, 3, 16, 4.5];
  add({ id: 'path-up', type: 'line', source: 'lk', 'source-layer': 'paths', filter: NONE_L, layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': C.w3, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.8, 13, 1.6, 16, 3] } });
  add({ id: 'path-down', type: 'line', source: 'lk', 'source-layer': 'paths', filter: NONE_L, layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': C.w5, 'line-width': lw } });
  if (STILL) add({ id: 'path-arrows', type: 'symbol', source: 'lk', 'source-layer': 'paths', filter: NONE_L,
    layout: { 'symbol-placement': 'line', 'symbol-spacing': 90, 'icon-image': 'lk-arrow', 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.7, 15, 1],
              'icon-allow-overlap': true, 'icon-rotation-alignment': 'map' } });
  else add({ id: 'path-flow', type: 'line', source: 'lk', 'source-layer': 'paths', filter: NONE_L, layout: { 'line-join': 'round' },
    paint: { 'line-color': '#FFFFFF', 'line-opacity': 0.9, 'line-dasharray': DASH[0],
             'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.8, 13, 1.4, 16, 2] } });
  add({ id: 'lakes-up', type: 'line', source: 'lk', 'source-layer': 'lakes', filter: NONE, paint: { 'line-color': C.w5, 'line-width': 0.8 } });
  add({ id: 'lakes-down', type: 'line', source: 'lk', 'source-layer': 'lakes', filter: NONE, paint: { 'line-color': C.w5, 'line-width': 2.5 } });
  add({ id: 'lake-sel', type: 'line', source: 'lk', 'source-layer': 'lakes', filter: NONE, paint: { 'line-color': C.ink, 'line-width': 2.5 } });
  // the bund (the built bank that holds the water), for lakes that have an FTL sheet; above the outlines so it shows on a selected lake
  add({ id: 'bunds', type: 'line', source: 'lk', 'source-layer': 'bunds', minzoom: 11.5, layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': C.bund, 'line-width': ['interpolate', ['linear'], ['zoom'], 11.5, 1, 14, 2.5, 17, 4.5] } });

  add({ id: 'boundary', type: 'line', source: 'boundary', paint: { 'line-color': C.ink, 'line-width': 1.2, 'line-dasharray': [4, 2], 'line-opacity': 0.7 } });

  // ward / circle / corporation outlines (one at a time)
  for (const o of overlays) {
    map.addSource(`ov-${o.kind}`, { type: 'geojson', data: o.data });
    add({ id: `ov-${o.kind}`, type: 'line', source: `ov-${o.kind}`, layout: { visibility: 'none' },
      paint: { 'line-color': C.grey, 'line-width': 1, 'line-dasharray': [4, 2], 'line-opacity': 0.8 } });
    const field = { ward: ['concat', 'Ward ', ['to-string', ['get', 'Ward_No']]], circle: ['get', 'Circle'], corporation: ['get', 'Corporation'] }[o.kind];
    if (field && font) add({ id: `ov-${o.kind}-label`, type: 'symbol', source: `ov-${o.kind}`, layout: { visibility: 'none',
      'text-field': field, 'text-font': font, 'text-size': 11, 'text-allow-overlap': false },
      paint: { 'text-color': C.grey, 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
  }

  // markers on top
  add({ id: 'outlet', type: 'circle', source: 'outlet', paint: { 'circle-color': C.outlet, 'circle-radius': 6, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
  add({ id: 'point', type: 'circle', source: 'point', paint: { 'circle-color': C.ink, 'circle-radius': 6, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
  if (font) map.addLayer({ id: 'river-names', type: 'symbol', source: 'lk', 'source-layer': 'rivers', minzoom: 10,
    layout: { 'text-field': ['get', 'name'], 'text-font': font, 'text-size': ['interpolate', ['linear'], ['zoom'], 10, 10, 14, 13] },
    paint: { 'text-color': C.w5, 'text-halo-color': '#fff', 'text-halo-width': 1.6 } });
}

// ---- highlight a lake's network (ids from network.js) ----
const inList = (key, ids) => (ids.length ? ['in', ['get', key], ['literal', ids]] : NONE);
export function highlight(map, n) {
  map.setFilter('lake-sel', ['==', ['get', 'lake_id'], n.id]);
  map.setFilter('catch-sel-fill', ['==', ['get', 'lake_id'], n.id]);
  map.setFilter('catch-sel-line', ['==', ['get', 'lake_id'], n.id]);
  map.setFilter('streams-sel', inList('lake', [n.id, ...n.up]));
  map.setFilter('lakes-down', inList('lake_id', n.down));
  map.setFilter('path-up', n.up.length ? ['in', ['get', 'lake'], ['literal', n.up]] : NONE_L);
  map.setFilter('path-down', ['in', ['get', 'lake'], ['literal', [n.id, ...n.down]]]);
  // arrows or moving dashes only on the way down to the river; lakes outside this network are hidden, and the
  // upstream lakes keep their plain look (no extra outlines, no catchment of their own)
  map.setFilter(STILL ? 'path-arrows' : 'path-flow', ['in', ['get', 'lake'], ['literal', [n.id, ...n.down]]]);
  flow(map, true);
  dim(map, [n.id, ...n.up, ...n.down]);
  map.getSource('outlet').setData({ type: 'FeatureCollection', features: n.outlet ? [{ type: 'Feature', properties: {},
    geometry: { type: 'Point', coordinates: [n.outlet.lon, n.outlet.lat] } }] : [] });
}

// with a lake selected, only the lakes of its network stay on the map (the rest come back when it is closed)
function dim(map, ids) {
  const f = ids ? ['in', ['get', 'lake_id'], ['literal', ids]] : null;
  for (const id of ['lakes', 'lakes-line', 'bunds']) if (map.getLayer(id)) map.setFilter(id, f);
}

export function clearHighlight(map) {
  for (const id of ['lake-sel', 'catch-sel-fill', 'catch-sel-line', 'catch-up-fill', 'catch-up-line', 'lakes-up', 'lakes-down']) map.setFilter(id, NONE);
  for (const id of ['streams-sel', 'path-up', 'path-down', STILL ? 'path-arrows' : 'path-flow']) map.setFilter(id, NONE_L);
  flow(map, false);
  dim(map, null);
  map.getSource('outlet').setData({ type: 'FeatureCollection', features: [] });
}

export function setPoint(map, lngLat) {
  map.getSource('point').setData({ type: 'FeatureCollection', features: lngLat ? [{ type: 'Feature', properties: {},
    geometry: { type: 'Point', coordinates: lngLat } }] : [] });
}

export function setHover(map, id) { map.setFilter('lakes-hover', id ? ['==', ['get', 'lake_id'], id] : NONE); }

// ---- base map, layers, 3D ----
export function baseChoices() {
  return Object.entries(BASES).filter(([, d]) => !d.style || vectorIds.length).map(([id, d]) => ({ id, label: d.label, on: id === base }));
}
// keep = false is a story changing the base for one of its steps: the person's own choice is not overwritten
export function setBase(map, id, keep = true) {
  if (!BASES[id] || (BASES[id].style && !vectorIds.length)) id = vectorIds.length ? 'light' : 'streets';
  if (id !== base) {
    const vis = (l, on) => map.getLayer(l) && map.setLayoutProperty(l, 'visibility', on ? 'visible' : 'none');
    for (const l of vectorIds) vis(l, id === 'light');
    for (const l of rasterIds) vis(l, l === id);
    base = id;
  }
  if (keep) { userBase = id; tryLS('lakes-base', id); }
}
export const chosenBase = () => userBase;
export function setVisible(map, ids, on) {
  for (const id of ids) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
}
export function set3D(map, on, exag = EXAGGERATION) {
  is3D = on;
  map.setTerrain(on ? { source: 'dem', exaggeration: exag } : null);
  map.easeTo({ pitch: on ? 60 : 0, bearing: on ? map.getBearing() : 0, duration: 800 });
  tryLS('lakes-3d', on ? '1' : '0');
}
export const get3D = () => is3D;
export function setExaggeration(map, v) { if (is3D) map.setTerrain({ source: 'dem', exaggeration: v }); }

// ---- the story layers: ground height in colour, and built-up land added five years at a time ----
// Both are read straight from the observatory's files on Source Cooperative (no tile server in between), and are
// added when the first story opens, at opacity 0, so their pieces are already there when their card comes up.
export const BUILT_STEPS = BUILT.steps, BUILT_REDS = BUILT.reds;
const stepOf = (yr) => BUILT.steps.findIndex((e) => yr <= e);
let storyReady = false, builtArchive = null, blank = null, reliefOn = false, builtOn = false;
// while a story's picture layers show, the land outside HMDA is plain white: they are empty outside the boundary
const solidMask = (map) => map.setPaintProperty('mask', 'fill-opacity', reliefOn || builtOn ? 1 : 0.78);
const decoded = new Map();                        // 'z/x/y' -> Promise<ImageData|null>, newest last
function builtTile(z, x, y) {
  const k = `${z}/${x}/${y}`;
  if (decoded.has(k)) { const v = decoded.get(k); decoded.delete(k); decoded.set(k, v); return v; }
  const pr = builtArchive.getZxy(z, x, y).then(async (t) => {
    if (!t?.data) return null;
    const bmp = await createImageBitmap(new Blob([t.data]));
    const cv = Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    return g.getImageData(0, 0, cv.width, cv.height);
  }).catch(() => null);
  decoded.set(k, pr);
  while (decoded.size > 60) decoded.delete(decoded.keys().next().value);
  return pr;
}
const toPng = (cv) => new Promise((res) => cv.toBlob((b) => b.arrayBuffer().then(res), 'image/png'));
// builtstep://<step>/<z>/<x>/<y>: the squares first built in that five-year step, in its red (red channel = year - 1980)
async function builtStepTile(params) {
  const [i, z, x, y] = params.url.replace('builtstep://', '').split('/').map(Number);
  const img = await builtTile(z, x, y);
  if (!img) { blank ||= toPng(Object.assign(document.createElement('canvas'), { width: 1, height: 1 })); return { data: await blank }; }
  const cv = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }), g = cv.getContext('2d');
  const out = g.createImageData(img.width, img.height), d = out.data, s = img.data;
  const h = BUILT.reds[i], c = [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
  for (let p = 0; p < s.length; p += 4) {
    if (!s[p + 3] || s[p] < 5 || stepOf(s[p] + 1980) !== i) continue;
    d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; d[p + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  return { data: await toPng(cv) };
}

export function addStoryLayers(map) {
  if (storyReady) return;
  storyReady = true;
  builtArchive = new window.pmtiles.PMTiles(BUILT.url);
  ml.addProtocol('builtstep', builtStepTile);
  map.addSource('ground', { type: 'raster-dem', encoding: 'terrarium', tileSize: 512, minzoom: GROUND.minzoom, maxzoom: GROUND.maxzoom,
    url: `pmtiles://${GROUND.url}`, attribution: GROUND.attribution });
  map.addLayer({ id: 'relief', type: 'color-relief', source: 'ground',
    paint: { 'color-relief-opacity': 0, 'color-relief-opacity-transition': { duration: 600 }, 'color-relief-color': reliefRamp([400, 650]) } }, 'mask');
  BUILT.steps.forEach((_, i) => {
    map.addSource(`built-${i}`, { type: 'raster', tiles: [`builtstep://${i}/{z}/{x}/{y}`], tileSize: 512, minzoom: BUILT.minzoom, maxzoom: BUILT.maxzoom,
      bounds: BUILT.bounds, attribution: i ? undefined : BUILT.attribution });
    map.addLayer({ id: `built-${i}`, type: 'raster', source: `built-${i}`,
      paint: { 'raster-opacity': 0, 'raster-opacity-transition': { duration: 350 }, 'raster-resampling': 'nearest', 'raster-fade-duration': 0 } }, 'mask');
  });
}
// green (low) to brown (high) between two heights; heights far outside them (the empty edge of the file) get no colour
// `h` is either [low, high] (the colours are spread evenly between them) or five heights, one for each colour
function reliefRamp(h) {
  let s = h.length === 5 ? [...h] : [0, 0.25, 0.5, 0.75, 1].map((f) => h[0] + (Math.max(h[1], h[0] + 2) - h[0]) * f);
  s = s.map((v, i) => (i && v <= s[i - 1] ? (s[i] = s[i - 1] + 0.5) : v));                  // stops must rise
  const lo = s[0], hi = s[4];
  return ['interpolate', ['linear'], ['elevation'], lo - 151, 'rgba(74,148,71,0)', lo - 150, '#4A9447', lo, '#4A9447', s[1], '#BFDDB2',
    s[2], '#FCEBD9', s[3], '#EE9550', hi, '#8F3212', hi + 400, '#8F3212', hi + 401, 'rgba(143,50,18,0)'];
}
export function setReliefRange(map, h) { if (storyReady) map.setPaintProperty('relief', 'color-relief-color', reliefRamp(h)); }
export function showRelief(map, on) {
  if (!storyReady) return;
  map.setPaintProperty('relief', 'color-relief-opacity', on ? 0.85 : 0);
  reliefOn = on; solidMask(map);
}
// built-up land up to and including step `upto` (-1: none). `live` keeps the pieces loading while a story is open.
export function showBuilt(map, upto, live = true, opacity = 0.92) {
  if (!storyReady) return;
  BUILT.steps.forEach((_, i) => {
    map.setLayoutProperty(`built-${i}`, 'visibility', live ? 'visible' : 'none');
    map.setPaintProperty(`built-${i}`, 'raster-opacity', i <= upto ? opacity : 0);
  });
  map.setLayoutProperty('relief', 'visibility', live ? 'visible' : 'none');
  builtOn = upto >= 0; solidMask(map);
}
// how the selected lake and its catchment are filled, and whether its drains show, for one step of a story
export function lakeLook(map, { lakeFill = 0.9, catchFill = 0.10, drains = true, allDrains = null } = {}) {
  map.setPaintProperty('lakes', 'fill-opacity', lakeFill);
  map.setPaintProperty('catch-sel-fill', 'fill-opacity', catchFill);
  map.setLayoutProperty('streams-sel', 'visibility', drains ? 'visible' : 'none');
  if (allDrains !== null) map.setLayoutProperty('streams-all', 'visibility', allDrains ? 'visible' : 'none');
}
