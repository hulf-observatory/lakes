// Lake Atlas: loads the data, builds the map, and wires clicks, the cards (js/story.js), the controls and the address.
import { DATA_URL, HMDA_EXTENT } from '../config.js';
import { createMap, highlight, clearHighlight, setPoint, setHover, baseChoices, setBase, setVisible, set3D, get3D, setExaggeration } from './map.js';
import { initNetwork, walk, lake, isHmdaLake, lakeCount, lakeName, hmdaLakes } from './network.js';
import { initRain, lakeRain, hmdaRain, rainAsOf } from './rain.js';
import { initGrid, lookup } from './grid.js';
import { createStory } from './story.js';
import { createPlaceSearch, clearPlaceMarker } from './place-search.js';

const $ = (id) => document.getElementById(id);
const phone = () => matchMedia('(max-width: 767px)').matches;
const loader = (t, pct) => { $('loader-text').textContent = t; $('loader-bar').firstElementChild.style.width = `${pct}%`; };
const json = (p, fallback) => fetch(`${DATA_URL}/${p}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${p}: ${r.status}`))))
  .catch((e) => { if (fallback !== undefined) { console.warn(e.message); return fallback; } throw e; });

let map, ctx, story;

async function main() {
  loader('Loading the network', 15);
  const [graph, boundary, weights, rain, roof, totals, ovList, figures] = await Promise.all([
    json('graph.json'), json('boundary.json'), json('station_weights.json'),
    json('rain.json', { dates: [], st: {}, open: 0 }), json('roof_area_by_catchment.json', { lake_catchment: {} }),
    json('hmda_totals.json', null), json('overlays/manifest.json', []), json('story.json', null),
  ]);
  initNetwork(graph);
  initRain(rain, weights);
  const overlays = (await Promise.all(ovList.map((o) => json(`overlays/${o.filename}`, null).then((data) => data && { ...o, data })))).filter(Boolean);

  // rivers the HMDA lakes end in, by number of lakes
  const rc = {};
  for (const rec of Object.values(graph.lakes)) if (rec.h && rec.tr) rc[rec.tr] = (rc[rec.tr] || 0) + 1;
  ctx = { roof, totals, lakeCount: lakeCount(), rivers: Object.entries(rc).sort((a, b) => b[1] - a[1]), asOf: rainAsOf(), hmdaSeries: hmdaRain };

  loader('Drawing the map', 45);
  const sharedView = location.hash.includes('map=');      // a shared link with its own map position: keep it
  map = await createMap('map', boundary, overlays);
  loader('Almost there', 85);
  await initGrid().catch((e) => console.warn('grid:', e.message));

  story = createStory({ map, S: figures, ctx, hooks: { back: () => overview({ fit: true, push: true }), openLake: (id) => openLake(id), openCity: () => openCity(),
    locate, allStreams: () => $('chk-streams').checked } });
  wireMap();
  wireControls(overlays);
  wireBar();
  wireSearch();

  route(!sharedView);
  addEventListener('popstate', () => route(true));

  $('loader').classList.add('done');
}

// ---------------- states: the city page, the city's story, a lake's story, a spot ----------------
function route(fit) {
  const q = new URLSearchParams(location.search);
  const id = q.get('lake'), pt = (q.get('pt') || '').split(',').map(Number);
  if (id && lake(id)) openLake(id, { push: false });
  else if (q.get('story') === 'city') openCity(false);
  else if (pt.length === 2 && pt.every(Number.isFinite)) openSpot({ lng: pt[0], lat: pt[1] }, false);
  else overview({ fit });
}

function locate() {
  const msg = $('loc-msg');
  const say = (t) => { if (msg) { msg.textContent = t; msg.hidden = false; } };
  if (!navigator.geolocation) { say('This browser cannot find your location. Type your area in the box above instead.'); return; }
  say('Finding where you are…');
  navigator.geolocation.getCurrentPosition((p) => {
    const spot = { lng: p.coords.longitude, lat: p.coords.latitude };
    map.jumpTo({ center: [spot.lng, spot.lat], zoom: 14 });
    openSpot(spot);
  }, () => say('Could not find your location. Type your area in the box above instead.'), { timeout: 10000 });
}

function overview({ fit, push, spot } = {}) {
  clearHighlight(map);
  if (!spot) setPoint(map, null);
  $('legend').classList.remove('has-sel');
  story.landing(spot);
  if (!spot) setAddress({}, push);
  if (fit) map.fitBounds([[HMDA_EXTENT[0], HMDA_EXTENT[1]], [HMDA_EXTENT[2], HMDA_EXTENT[3]]], { padding: story.landingPad(), duration: push ? 1600 : 0 });
}

function openCity(push = true) {
  clearHighlight(map); setPoint(map, null); clearPlaceMarker();
  $('legend').classList.remove('has-sel');
  story.city();
  setAddress({ story: 'city' }, push);
}

function openLake(id, { spot, push = true } = {}) {
  const n = walk(id);
  if (!n) return;
  closeMenus(); clearPlaceMarker();
  highlight(map, n);
  $('legend').classList.add('has-sel');
  if (!spot) setPoint(map, null);
  story.lake(n, lakeRain(id), spot);
  setAddress(spot ? { pt: spot } : { lake: id }, push);
}

async function openSpot(spot, push = true) {
  setPoint(map, [spot.lng, spot.lat]);
  const cell = await lookup(spot.lng, spot.lat);
  if (cell?.lake && lake(cell.lake)) { openLake(cell.lake, { spot: { ...spot, elev: cell.elev }, push }); return; }
  const card = !cell ? { eyebrow: 'This spot', title: 'Outside the map', text: 'This map covers only the Hyderabad metropolitan area (HMDA).' }
    : cell.river ? { eyebrow: 'Rain falling here flows to', title: `the ${cell.river}`,
      text: `It reaches the <b>${cell.river}</b>${cell.toRiver ? ` after ${cell.toRiver >= 1000 ? `${(cell.toRiver / 1000).toFixed(1)} km` : `${Math.round(cell.toRiver)} m`}` : ''} without passing through a lake.` }
      : { eyebrow: 'Rain falling here flows to', title: 'no lake or river found', text: 'No lake or river was found downhill of this spot.' };
  overview({ spot: card });
  setAddress({ pt: spot }, push);
}

// the address follows what is open, so it can be shared and the browser's Back button closes a story
function setAddress({ lake: id, pt, story: st }, push) {
  const u = new URL(location.href);
  for (const k of ['lake', 'pt', 'story']) u.searchParams.delete(k);
  if (id) u.searchParams.set('lake', id);
  if (pt) u.searchParams.set('pt', `${pt.lng.toFixed(5)},${pt.lat.toFixed(5)}`);
  if (st) u.searchParams.set('story', st);
  if (push && u.search !== location.search) history.pushState(null, '', u); else history.replaceState(null, '', u);
}

// ---------------- map ----------------
function wireMap() {
  const tip = $('map-tip'), wrap = $('map-wrap');
  const offMap = (e) => e.originalEvent?.target?.closest?.('#tools, #legend');
  const hitLake = (e) => {
    const t = get3D() ? 8 : 3;
    const f = map.queryRenderedFeatures([[e.point.x - t, e.point.y - t], [e.point.x + t, e.point.y + t]], { layers: ['lakes'] });
    return f.find((x) => isHmdaLake(x.properties.lake_id)) || null;
  };
  map.on('click', (e) => {
    if (offMap(e)) return;
    closeMenus();
    const f = hitLake(e);
    if (f) openLake(f.properties.lake_id);
    else openSpot({ lng: e.lngLat.lng, lat: e.lngLat.lat });
  });
  map.on('mousemove', (e) => {
    const f = hitLake(e);
    wrap.classList.toggle('hover', !!f);
    setHover(map, f ? f.properties.lake_id : null);
    if (f) { tip.textContent = lakeName(f.properties.lake_id); tip.style.left = `${e.point.x}px`; tip.style.top = `${e.point.y}px`; tip.hidden = false; }
    else tip.hidden = true;
  });
  map.getCanvas().addEventListener('mouseleave', () => { tip.hidden = true; setHover(map, null); });
}

// ---------------- controls ----------------
function wireControls(overlays) {
  const btn = $('btn-layers'), card = $('layers');
  btn.addEventListener('click', (e) => { e.stopPropagation(); const open = card.hidden; closeMenus(); card.hidden = !open; btn.setAttribute('aria-expanded', String(open)); });
  card.addEventListener('click', (e) => e.stopPropagation());

  const seg = $('base-seg');
  const drawSeg = () => { seg.innerHTML = baseChoices().map((b) => `<button type="button" role="radio" data-b="${b.id}" aria-checked="${b.on}">${b.label}</button>`).join(''); };
  drawSeg();
  seg.addEventListener('click', (e) => { const b = e.target.dataset?.b; if (b) { setBase(map, b); drawSeg(); } });

  $('chk-streams').addEventListener('change', (e) => setVisible(map, ['streams-all'], e.target.checked));
  $('chk-catchments').addEventListener('change', (e) => setVisible(map, ['catch-all'], e.target.checked));

  $('overlay-list').innerHTML = overlays.map((o) => `<label class="chk"><input type="checkbox" data-ov="${o.kind}"> ${o.name}</label>`).join('');
  $('overlay-list').addEventListener('change', (e) => {
    const k = e.target.dataset?.ov; if (!k) return;
    // one outline set at a time
    $('overlay-list').querySelectorAll('input').forEach((i) => { if (i !== e.target) i.checked = false; });
    for (const o of overlays) setVisible(map, [`ov-${o.kind}`, `ov-${o.kind}-label`], o.kind === k && e.target.checked);
  });

  const c3 = $('chk-3d'), tc = $('terrain-ctl');
  c3.checked = get3D(); tc.hidden = !get3D();
  c3.addEventListener('change', () => { set3D(map, c3.checked, +$('r-exag').value); tc.hidden = !c3.checked; });
  $('r-exag').addEventListener('input', (e) => { $('v-exag').textContent = e.target.value; setExaggeration(map, +e.target.value); });
  $('r-pitch').addEventListener('input', (e) => { $('v-pitch').textContent = `${e.target.value}°`; map.setPitch(+e.target.value); });
  map.on('pitch', () => { const p = Math.round(map.getPitch()); $('r-pitch').value = p; $('v-pitch').textContent = `${p}°`; });
}

function wireBar() {
  const about = $('about'), ab = $('btn-about');
  const setAbout = (open) => { about.hidden = !open; ab.setAttribute('aria-expanded', String(open)); };
  ab.addEventListener('click', (e) => { e.stopPropagation(); closeMenus(); setAbout(about.hidden); });
  $('about-close').addEventListener('click', () => setAbout(false));
  about.addEventListener('click', (e) => { if (e.target === about) setAbout(false); });
  const reset = () => { closeMenus(); overview({ fit: true, push: true }); };
  $('btn-reset').addEventListener('click', reset);
  $('brand-home').addEventListener('click', reset);

  const mb = $('btn-sitemenu'), menu = $('sitemenu');
  mb.addEventListener('click', (e) => { e.stopPropagation(); const open = menu.hidden; closeMenus(); menu.hidden = !open; mb.setAttribute('aria-expanded', String(open)); });
  document.addEventListener('click', closeMenus);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenus(); setAbout(false); } });

}

function closeMenus() {
  for (const [b, c] of [['btn-sitemenu', 'sitemenu'], ['btn-layers', 'layers']]) { $(c).hidden = true; $(b).setAttribute('aria-expanded', 'false'); }
  $('ps-results').hidden = true;
}

function wireSearch() {
  const input = $('ps-input'), res = $('ps-results');
  // lakes are searchable by name or number ("Durgam Cheruvu", "Lake 928" or "928")
  const lakes = Object.entries(hmdaLakes()).map(([id, bb]) => ({ name: lakeName(id), kind: 'lake', bbox: bb, id }));
  const named = lakes.some((l) => !/^Lake \d+$/.test(l.name));
  const idOf = new Map(lakes.map((l) => [`${l.name}|${l.bbox.join()}`, l.id]));   // names repeat; name and place do not
  createPlaceSearch({
    input, results: res, getMap: () => map,
    local: () => (named || /\d/.test(input.value) ? lakes : []),
    onSelect: (p) => {                       // the module passes its own copy (name, kind, bbox), without the id
      res.hidden = true;
      const id = p?.kind === 'lake' && p.bbox && idOf.get(`${p.name}|${p.bbox.join()}`);
      if (id) openLake(id);
    },
  });
  input.addEventListener('focus', () => { res.hidden = false; });
  input.addEventListener('input', () => { res.hidden = !input.value; });
  input.addEventListener('click', (e) => e.stopPropagation());
  res.addEventListener('click', (e) => e.stopPropagation());
}

main().catch((e) => { console.error(e); $('loader-text').textContent = `Could not load the atlas: ${e.message}`; });
