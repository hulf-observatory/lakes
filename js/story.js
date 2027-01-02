// The cards and the stories. Three views share one way of working: the map fills the page, cards float over it at the
// side and the page scrolls.
//   landing   the city page: read the city's story, search for your area, rain, rooftop harvest. The map is free.
//   city      HMDA's story: the lakes, the ground, the drains, built-up growth, rain, harvest.
//   lake      one lake's story: the lake, its FTL sheet, the land that feeds it, the ground, the drains, what is built
//             there, inside the outline, rain, where its water goes, the end point, download.
// A story opens as its own dark-framed view: scrolling anywhere (over the map too) moves it on and the map follows each
// card; "Explore map" gives the map back, "Start again" closes it. Titles are the standard plain names
// (observatory-work/DESIGN-SYSTEM.md section 9a). The figures for the built-up, roads, trees,
// ground and FTL-sheet cards come from story.json (observatory-work/lakes/pipeline/story_stats.py); without that file
// those cards are left out and the rest still works.
import { HMDA_EXTENT, WEATHER_RAIN_URL } from '../config.js';
import { setBase, chosenBase, addStoryLayers, setReliefRange, showRelief, showBuilt, lakeLook, BUILT_STEPS, BUILT_REDS } from './map.js';
import { lakeName } from './network.js';
import { rainSection, harvestSection } from './panel.js';

const $ = (id) => document.getElementById(id);
const phone = () => matchMedia('(max-width: 767px)').matches;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const n0 = (v) => Math.round(v).toLocaleString('en-IN');
const sum = (a) => a.reduce((s, v) => s + v, 0);
// area from hectares, in everyday words: [number, unit]
const areaW = (ha) => (ha >= 100000 ? [n0(ha / 100), 'sq km'] : ha >= 100 ? [(ha / 100).toFixed(1), 'sq km'] : ha >= 10 ? [ha.toFixed(0), 'hectares'] : [ha.toFixed(1), 'hectares']);
const area = (ha) => areaW(ha).join(' ');
const dist = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${n0(m)} m`);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dmy = (s) => { const m = /^(\d+)-(\d+)-(\d+)$/.exec(s || ''); return m ? `${+m[1]} ${MON[+m[2] - 1]} ${m[3]}` : ''; };
const pct = (a, b) => { const p = b ? 100 * a / b : 0; return p >= 10 ? `${p.toFixed(0)}%` : `${p.toFixed(1)}%`; };
const row = (k, v) => (v ? `<li><span>${esc(k)}</span><b>${esc(v)}</b></li>` : '');
const tile = (v, t) => `<li><b>${esc(v)}</b><span>${esc(t)}</span></li>`;
const big = (v, t) => `<div class="big">${esc(v)}<small>${esc(t)}</small></div>`;
const fmtTime = (s) => { const d = new Date(s); return isNaN(d) ? s : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
const BUILT_KEY = `<ul class="key"><li><i class="sq" style="background:${BUILT_REDS[0]}"></i>Built earlier</li><li><i class="sq" style="background:${BUILT_REDS[5]}"></i>Built later</li><li><i class="sq" style="background:${BUILT_REDS[8]}"></i>Newest</li></ul>`;
const BUILT_NOTE = 'Built-up is read from satellite images: in 30 m squares up to 2015 and 10 m squares from 2016.';
const GROUND_NOTE = 'Ground height from FABDEM (University of Bristol), a 30 m model with buildings and trees taken out.';
const FLOW_NOTE = 'Worked out from a 15 m ground elevation model (Google GEM-15). It shows where the ground sends water; built drains and pipes are not in it.';

// built-up land by the end of each five-year step (from hectares added in each step): every bar stands on all the
// earlier ones, each step's share in its own red, the same reds as the map
function chart(add, title) {
  const W = 360, H = 150, l = 4, t = 20, bt = 22, bw = (W - 2 * l) / add.length;
  const cum = add.map((_, i) => add.slice(0, i + 1).reduce((s, v) => s + v, 0)), max = cum[cum.length - 1] || 1;
  const sqkm = max >= 100;
  const hh = (v) => v / max * (H - t - bt);
  const lab = (v) => (sqkm ? (v / 100).toFixed(v >= 10000 ? 0 : 1) : v >= 10 ? v.toFixed(0) : v.toFixed(1));
  const span = (i) => (!i ? `to ${BUILT_STEPS[0]}` : `${BUILT_STEPS[i]}`);
  return `<div class="fig"><h3>${esc(title)}</h3><p class="sub">Built-up land by the end of each five years · ${sqkm ? 'sq km' : 'hectares'} · 1985 to July 2026</p>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Built-up land by the end of each five years">
      ${cum.map((c, i) => `<g class="bar" data-i="${i}">${add.slice(0, i + 1).map((v, j) => `<rect x="${l + i * bw + 3}" y="${H - bt - hh(cum[j])}" width="${bw - 6}" height="${hh(v)}" fill="${BUILT_REDS[j]}"/>`).join('')}
        <text class="v" x="${l + (i + .5) * bw}" y="${H - bt - hh(c) - 5}" text-anchor="middle">${lab(c)}</text>
        <text x="${l + (i + .5) * bw}" y="${H - 7}" text-anchor="middle">${span(i)}</text></g>`).join('')}
      <line x1="${l}" x2="${W - l}" y1="${H - bt}" y2="${H - bt}" stroke="#D1D5DB"/>
    </svg>
    <p class="src">Source: World Settlement Footprint, DLR and MindEarth (CC BY 4.0), counted by Hyderabad Urban Observatory</p></div>`;
}

export function createStory({ map, S, ctx, hooks }) {
  let kind = 'landing', steps = [], cur = -1, n = null, F = null, first = true, shownStep = -2, builtOpacity = 0.92;
  const free = () => document.body.classList.contains('free');
  const inStory = () => kind !== 'landing';
  const weatherLink = `<div class="acts"><a class="btn" href="${WEATHER_RAIN_URL}" target="_blank" rel="noopener">See more rain patterns ↗</a></div>`;
  const rainNote = `<p class="note">Rain from TGDPS automatic weather stations, counted per rain day from 08:30 to 08:30 IST${ctx.asOf ? `; newest reading ${esc(fmtTime(ctx.asOf))}` : ''}.</p>`;

  // ---------------- the cards ----------------
  function landingSteps(spot) {
    const out = [];
    if (spot) out.push({ key: 'spot', html: `<p class="eyebrow">${esc(spot.eyebrow)}</p><h2>${esc(spot.title)}</h2><p>${spot.text}</p>` });
    out.push({ key: 'home', html: `<p class="eyebrow">HMDA</p>${big(n0(ctx.lakeCount), 'lakes')}
      <p class="cap">Lakes, elevation, drains and built-up, 1985 to 2026</p>
      <div class="acts"><button type="button" class="btn ink" data-act="city">Open</button></div>` });
    out.push({ key: 'search', html: `<p class="eyebrow">Search</p>
      <div id="search-slot"></div>
      <p style="margin-top:14px">Then <b>tap a lake</b> on the map to read its story: the land that feeds it, what is built there, and where its water goes.</p>
      <div class="acts"><button type="button" class="btn" data-act="locate">Use my location</button></div>
      <p class="note" id="loc-msg" hidden></p>` });
    out.push({ key: 'rain', html: `<div id="s-rain"></div>${weatherLink}${rainNote}` });
    out.push({ key: 'harvest', html: '<div id="s-harvest"></div>' });
    return out;
  }

  function citySteps() {
    const C = S?.city, out = [], rv = ctx.rivers;
    out.push({ key: 'c-lakes', html: `<p class="eyebrow">Lakes</p>${big(n0(ctx.lakeCount), 'lakes in HMDA')}
      ${C ? `<p class="cap">HMDA covers ${area(C.area)}</p>` : ''}
      ${C ? `<ul class="rows">${row('With an FTL boundary from HMDA', n0(C.ftl))}
        ${C.la ? row('Lake area, all lakes together', `${area(C.la)} · ${pct(C.la, C.area)} of HMDA`) : ''}
        ${C.ca ? row('Catchments, all together', `${area(C.ca)} · ${pct(C.ca, C.area)} of HMDA`) : ''}</ul>
        ${C.ca ? '<p class="note">A catchment is the land whose rain flows into a lake. Catchments sit inside each other, so they are merged here, not added up.</p>' : ''}` : ''}` });
    out.push({ key: 'c-elev', html: `<p class="eyebrow">Elevation</p><p class="cap">Rain runs downhill, from the brown to the green</p>
      <div class="ramp"></div><div class="ramp-l"><span>lower</span><span>higher</span></div>
      <p class="note">${GROUND_NOTE}</p>` });
    if (rv.length) out.push({ key: 'c-drains', html: `<p class="eyebrow">Drains</p>${big(n0(rv[0][1]), `lakes drain to the ${rv[0][0]}`)}
      <p class="cap">The paths of the rain join lake to lake and end in a river</p>
      <ul class="rows">${rv.slice(0, 5).map(([r, k]) => row(r, `${n0(k)} lakes`)).join('')}</ul>
      <p class="note">${FLOW_NOTE} Zoom in with Explore map to see the finer paths.</p>` });
    if (C) { const tot = sum(C.b);
      out.push({ key: 'c-built', html: `<p class="eyebrow">Built-up</p>${big(pct(tot, C.area), 'of HMDA is built-up')}
        <p class="cap">${area(tot)} of the ${area(C.area)}, by July 2026</p>
        ${chart(C.b, 'Built-up')}${BUILT_KEY}
        ${C.cb ? `<ul class="rows">${row('Built-up in the catchments', `${area(sum(C.cb))} · ${pct(sum(C.cb), C.ca)} of them`)}
          ${row('Built-up inside the lake areas', `${area(sum(C.lb))} · ${pct(sum(C.lb), C.la)} of them`)}</ul>` : ''}
        <p class="note">Keep scrolling: the map adds the built-up land five years at a time, newer land in darker red. ${BUILT_NOTE} ${area(C.ba)} of it has an assumed year, not a measured one.</p>` }); }
    out.push({ key: 'c-rain', html: `<div id="s-rain"></div>${weatherLink}${rainNote}` });
    out.push({ key: 'c-harvest', html: '<div id="s-harvest"></div>' });
    out.push({ key: 'c-end', html: `<p class="eyebrow">Search</p>
      <div class="acts"><button type="button" class="btn ink" data-act="back">Search a place</button></div>` });
    return out;
  }

  function lakeSteps(spot) {
    const id = n.id, name = esc(lakeName(id)), f = F?.f, out = [];
    const src = id.startsWith('ftl_') ? 'ftl' : id.startsWith('oc_') ? 'oc' : 'atlas';
    const isFtl = src === 'ftl', outline = isFtl ? 'FTL boundary' : 'lake outline';
    const lakeHa = n.area / 1e4, catchHa = n.catchment / 1e4;
    const roof = ctx.roof.lake_catchment?.[id] || {};
    const next = n.chain[0];
    const where = f ? [f.v && `${f.v} village`, f.m && `${f.m} mandal`, f.d && `${f.d} district`].filter(Boolean).join(', ') : '';
    const sheetBtn = f?.pdf ? `<a class="btn" href="${esc(f.pdf)}" target="_blank" rel="noopener">Open the HMDA sheet (PDF) ↗</a>` : '';

    out.push({ key: 'lake', html: `<p class="eyebrow">${spot ? 'Rain falling here flows into' : 'Lake'}</p><h2>${name}</h2>
      <p>${where ? `In ${esc(where)}. ` : ''}${lakeHa ? `${isFtl ? 'At full tank level its water covers' : 'Its outline on the map covers'} <b>${area(lakeHa)}</b>.` : ''}</p>
      <p>${isFtl ? 'The outline on the map is its Full Tank Level (FTL) boundary, traced from the survey sheet that HMDA publishes. The bund, the built bank that holds the water, is drawn as a separate line.'
        : src === 'oc' ? 'There is no HMDA FTL sheet for this lake in our set. The outline on the map is from the Government of Telangana water bodies list published on OpenCity. It is not an FTL boundary.'
          : 'There is no HMDA FTL sheet for this lake in our set. The outline on the map is the one the earlier Lake Atlas used. It is not an FTL boundary.'}</p>
      <ul class="key"><li><i></i>${isFtl ? 'FTL boundary (HMDA sheet)' : src === 'oc' ? 'Lake outline (OpenCity)' : 'Lake outline'}</li>${isFtl ? '<li><i class="bund"></i>Bund</li>' : ''}</ul>` });

    if (f) out.push({ key: 'sheet', html: `<p class="eyebrow">FTL sheet</p>${f.lv ? big(f.lv.toFixed(2), 'm, full tank level') : ''}
      <ul class="rows">${row('HMDA lake ID', f.id)}${row('Surveyed on', dmy(f.sd))}${row('Full tank level', f.lv ? `${f.lv.toFixed(2)} m` : '')}
        ${row('Area printed on the sheet', f.ash ? `${f.ash.toFixed(1)} acres` : '')}${row('Area of the outline on this map', f.a ? `${f.a.toFixed(1)} acres` : '')}
        ${row('Bund length printed on the sheet', f.bs ? `${n0(f.bs)} m` : '')}
        ${row('Preliminary notification', dmy(f.pn) || 'None listed')}${row('Final notification', dmy(f.fn) || 'None listed')}</ul>
      ${sheetBtn ? `<div class="acts">${sheetBtn}</div>` : ''}
      <p class="note">Sheet and notification dates from lakes.hmda.gov.in, read on 27 December 2026. The outline was traced from the sheet by us and was not checked by a person for every lake. For any official use, see the HMDA sheet.</p>` });

    if (catchHa) { const [cv, cu] = areaW(catchHa);
      out.push({ key: 'land', html: `<p class="eyebrow">Catchment</p>${big(cv, `${cu} of land feeds it`)}
        <p class="cap">Rain that falls inside the dashed outline flows into the lake</p>
        <ul class="key"><li><i class="catch"></i>Catchment</li></ul>` }); }

    if (F?.e && F.e[0] != null && F.e[1] != null) { const drop = Math.round(F.e[1] - F.e[0]);
      out.push({ key: 'elev', html: `<p class="eyebrow">Elevation</p>${drop >= 1 ? big(drop, 'm from the high ground down to the lake') : ''}
        <p class="cap">Rain runs downhill, from the brown to the green</p>
        <div class="ramp"></div><div class="ramp-l"><span>lower · ${Math.round(F.e[0])} m</span><span>higher · ${Math.round(Math.max(F.e[1], F.e[0]))} m</span></div>
        <p class="note">Heights above sea level. ${GROUND_NOTE}</p>` }); }

    out.push({ key: 'drains', html: `<p class="eyebrow">Drains</p>${n.up.length ? big(n.up.length, `${n.up.length === 1 ? 'lake' : 'lakes'} further up ${n.up.length === 1 ? 'drains' : 'drain'} into it`) : ''}
      <p class="cap">Each blue line is a path where the ground gathers rain from at least 1 hectare of land. Thicker lines gather more.</p>
      <ul class="key"><li><i class="drain"></i>Path of the rain</li></ul>
      <p class="note">${FLOW_NOTE}</p>` });

    if (F && F.ca) { const tot = sum(F.b);
      const tiles = [roof.n_buildings ? tile(n0(roof.n_buildings), 'buildings (Overture Maps)') : '',
        !F.o ? tile(`${n0(F.rk)} km`, 'of roads (OpenStreetMap)') : '',
        !F.o && F.t != null ? tile(`${F.t.toFixed(0)}%`, 'under trees 1 m or taller (Meta and WRI canopy height)') : ''].join('');
      out.push({ key: 'onland', html: `<p class="eyebrow">Built-up</p>${big(pct(tot, F.ca), 'of that land is built-up')}
        <p class="cap">${area(tot)} of the ${area(F.ca)}, by July 2026</p>
        ${chart(F.b, 'Built-up')}${BUILT_KEY}
        <p class="note">Keep scrolling: the map adds the built-up land five years at a time, newer land in darker red.</p>
        ${tiles ? `<ul class="tiles">${tiles}</ul>` : ''}
        <p class="note">${BUILT_NOTE}${F.ba ? ` ${area(F.ba)} of it has an assumed year, not a measured one.` : ''}</p>` }); }

    if (F && F.la) { const tot = sum(F.l), [tv, tu] = areaW(tot);
      out.push({ key: 'inside', html: `<p class="eyebrow">Lake area</p>${big(tv, tu)}
        <p class="cap">${pct(tot, F.la)} of the ${area(F.la)} inside the ${outline} shows as built-up by July 2026</p>
        ${tot ? chart(F.l, 'Built-up') : ''}
        ${F.tl != null ? `<ul class="tiles">${tile(`${F.tl.toFixed(0)}%`, `of the area inside the ${outline} is under trees 1 m or taller`)}</ul>` : ''}
        <p class="note">Counted from satellite data in 10 m squares (30 m before 2016), so a square on the edge can be counted by mistake. This is not a survey of buildings.${isFtl ? '' : ' The outline is not an FTL boundary.'} The map shows a satellite picture for this step.</p>` }); }

    out.push({ key: 'rain', html: `<div id="s-rain"></div>${weatherLink}<hr><div id="s-harvest"></div>${rainNote}` });

    out.push({ key: 'goes', html: `<p class="eyebrow">Downstream</p>${!next ? '<p>The data does not show where its water goes next.</p>'
      : `${next.river ? big(dist(next.metres), `to the ${next.river}`) : big(n.down.length, `${n.down.length === 1 ? 'lake' : 'lakes'} further down ${n.down.length === 1 ? 'takes' : 'take'} its water`)}
      <ul class="flow"><li class="here">${name}</li>${n.chain.map((c) => (c.river ? `<li class="river">${esc(c.river)}<span>${dist(c.metres)}</span></li>`
        : `<li><button type="button" data-lake="${esc(c.id)}">${esc(lakeName(c.id))}</button><span>${dist(c.metres)}</span></li>`)).join('')}</ul>
      <ul class="key"><li><i class="path"></i>Path of the water</li></ul>
      <p class="note">Distances are along the path the water takes, from this lake. Tap a lake in the list to open its story.</p>`}` });

    if (n.outlet) out.push({ key: 'river', html: `<p class="eyebrow">Outlet</p>${big(dist(n.metres), `to the ${n.outlet.river}`)}
      <p class="cap">The orange dot is where the water from ${name} meets the river</p>
      <ul class="key"><li><i class="dot"></i>Meets the river</li></ul>` });

    out.push({ key: 'end', html: `<p class="eyebrow">Download</p>
      <div class="acts"><button type="button" class="btn ink" data-act="pdf">Download this story as a PDF</button>${sheetBtn}
        <button type="button" class="btn" data-act="back">Start again</button></div>
      <p class="note"><b>Sources.</b> ${isFtl ? 'Lake outline and bund: HMDA FTL sheet.' : src === 'oc' ? 'Lake outline: Government of Telangana water bodies list (OpenCity).' : 'Lake outline: the earlier Lake Atlas.'} Catchment and flow path: Google GEM-15 elevation, worked out by Hyderabad Urban Observatory. Ground height: FABDEM, University of Bristol. Built-up: World Settlement Footprint (DLR, MindEarth). Buildings: Overture Maps. Roads: © OpenStreetMap contributors. Trees: Meta and WRI canopy height map. Rain: TGDPS, Government of Telangana.</p>` });
    return out;
  }

  // ---------------- the map follows the story ----------------
  const pad = () => (free() ? { top: 80, bottom: 50, left: 40, right: 40 }
    : phone() ? { top: inStory() ? 90 : 60, bottom: Math.round(innerHeight * 0.42), left: 24, right: 24 } : { top: 50, bottom: 50, left: 500, right: 50 });
  const fit = (bb, maxZoom = 16, dur = 1600) => { if (bb) map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: pad(), maxZoom, duration: first ? 0 : dur }); };
  const lakeBox = () => F?.bb || n.bbox, catchBox = () => n.bbox || F?.bb;
  const wayDown = () => { const c = F?.c, b = catchBox(); const pts = [c || [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], ...(n.outlet ? [[n.outlet.lon, n.outlet.lat]] : [])];
    return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))]; };
  function view(k) {
    if (k.startsWith('c-')) return fit(HMDA_EXTENT);
    if (k === 'lake' || k === 'sheet' || k === 'inside') return fit(lakeBox());
    if (k === 'goes') return fit(wayDown(), 14);
    if (k === 'river' && n.outlet) return map.flyTo({ center: [n.outlet.lon, n.outlet.lat], zoom: 14, padding: pad(), duration: first ? 0 : 1600 });
    return fit(catchBox(), 15);
  }
  const BUILT_ON = ['onland', 'inside', 'c-built'];
  function paintStep(i) {                       // built-up land on the map up to five-year step i (-1: none)
    if (i === shownStep) return; shownStep = i;
    showBuilt(map, i, inStory(), builtOpacity);
    if (i >= 0) $('yr-n').textContent = BUILT_STEPS[i];
    document.querySelectorAll('.fig .bar').forEach((g) => g.classList.toggle('off', +g.dataset.i > i && i >= 0));
  }
  function look(k) {                            // what the map shows for one card; 'free' = Explore map, 'off' = no story
    const story = k !== 'off' && k !== 'free';
    setBase(map, story ? (k === 'inside' ? 'satellite' : 'light') : chosenBase(), false);
    lakeLook(map, {
      lakeFill: k === 'inside' ? 0.12 : 0.9,
      catchFill: k === 'land' || k === 'end' ? 0.3 : k === 'elev' || k === 'drains' ? 0 : 0.1,
      drains: !['lake', 'sheet', 'land', 'elev'].includes(k),
      allDrains: k === 'c-drains' || hooks.allStreams(),
    });
    showRelief(map, ['elev', 'drains', 'c-elev', 'c-drains'].includes(k));
    const b = BUILT_ON.includes(k);
    builtOpacity = k === 'inside' ? 0.6 : 0.92;          // over the satellite picture the ground must show through
    shownStep = -2;
    if (!b) paintStep(-1);
    $('yr').hidden = !b;
  }
  function go(i) {
    if (i === cur) return; cur = i;
    document.querySelectorAll('#dots i').forEach((el, k) => el.classList.toggle('on', k <= i));
    if (!inStory()) return;                     // on the city page the map is the person's to move
    look(steps[i].key); view(steps[i].key);
  }
  function onScroll() {
    if (free() || !steps.length) return;
    const line = innerHeight * (phone() ? 0.8 : 0.4), els = document.querySelectorAll('#steps .step');
    let i = 0;
    els.forEach((el, k) => { if (el.getBoundingClientRect().top < line) i = k; });
    go(i);
    if (inStory() && BUILT_ON.includes(steps[i].key)) {       // the year follows the scroll through this card
      const r = els[i].getBoundingClientRect();
      const pr = Math.min(1, Math.max(0, (line - r.top) / (r.height * 0.75)));
      paintStep(Math.round(pr * (BUILT_STEPS.length - 1)));
    }
    $('more').hidden = i >= steps.length - 1 || innerHeight + scrollY > document.documentElement.scrollHeight - innerHeight * 0.5;
  }

  // ---------------- drawing a view ----------------
  function draw(k, list, { eyebrow, title } = {}) {
    $('search-home').append($('search-box'));                 // the search box outlives the cards
    kind = k; steps = list; cur = -1; shownStep = -2;
    document.body.classList.remove('free');
    document.body.classList.toggle('story', inStory());
    $('explore').textContent = 'Explore map';
    $('steps').innerHTML = steps.map((s, i) => `<section class="step" data-i="${i}" data-k="${s.key}">${s.html}</section>`).join('');
    $('dots').innerHTML = steps.map(() => '<i></i>').join('');
    $('bar-name').innerHTML = inStory() ? `<small>${esc(eyebrow)}</small>${esc(title)}` : '';
    $('pr-title').textContent = title || '';
    $('search-slot')?.append($('search-box'));
    map.resize();
    if (inStory()) { addStoryLayers(map); showBuilt(map, -1, true); } else look('off');
    scrollTo(0, 0);
    onScroll();
    first = false;
    if (inStory()) veil();
  }
  // a story waits for its map: everything is greyed out under a "Loading the map" note until the pieces for the
  // first view are in (the hidden story layers too), or 15 seconds have passed
  let veilTimer = null;
  function veil() {
    const v = $('veil'), off = () => { clearTimeout(veilTimer); v.hidden = true; map.off('idle', off); };
    clearTimeout(veilTimer); map.off('idle', off);
    v.hidden = false;
    veilTimer = setTimeout(off, 15000);
    setTimeout(() => { if (map.loaded() && !map.isMoving() && map.areTilesLoaded()) off(); else map.on('idle', off); }, 400);
  }
  function rain(series, roofM2, buildings, scope) {
    const h = $('s-harvest');
    rainSection($('s-rain'), series, h && roofM2 ? harvestSection(h, roofM2, buildings, scope) : () => {}, scope === 'lake' ? 'lake' : 'area');
  }

  function landing(spot) {
    n = null; F = null;
    draw('landing', landingSteps(spot));
    rain(ctx.hmdaSeries(), ctx.totals?.roof_m2, ctx.totals?.buildings, 'hmda');
  }
  function city() {
    n = null; F = null;
    if (S?.city?.e) { addStoryLayers(map); setReliefRange(map, S.city.q || S.city.e); }
    draw('city', citySteps(), { eyebrow: 'HMDA', title: 'Hyderabad\u2019s lakes' });
    rain(ctx.hmdaSeries(), ctx.totals?.roof_m2, ctx.totals?.buildings, 'hmda');
  }
  function lake(net, series, spot) {
    n = net; F = S?.lakes?.[n.id] || null;
    if (F?.e && F.e[0] != null) { addStoryLayers(map); setReliefRange(map, F.e); }
    draw('lake', lakeSteps(spot), { eyebrow: 'Lake', title: lakeName(n.id) });
    const roof = ctx.roof.lake_catchment?.[n.id] || {};
    rain(series, roof.total_roof_m2 || 0, roof.n_buildings || 0, 'lake');
  }

  // ---------------- PDF: a picture of the map, then the browser's own Save as PDF ----------------
  function pdf() {
    if (kind !== 'lake') return;
    $('pr-sub').textContent = `Lake Atlas · Hyderabad Urban Observatory · hyderabad.urbanobservatory.in/lakes/ · made on ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    look('end');
    const bb = catchBox();
    map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: 40, maxZoom: 15, duration: 0 });
    const restore = () => { const i = Math.max(cur, 0); cur = -1; go(i); };
    let done = false;
    const snap = () => { if (done) return; done = true;
      map.once('render', () => { try { $('pr-map').src = map.getCanvas().toDataURL('image/png'); } catch { $('pr-map').removeAttribute('src'); }
        setTimeout(() => { window.print(); restore(); }, 250); });
      map.triggerRepaint(); };
    map.once('idle', snap);
    setTimeout(snap, 6000);                     // slow pieces: print what is there
  }

  // ---------------- wiring ----------------
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  map.once('load', () => { if (inStory() && !free()) { first = true; const i = Math.max(cur, 0); cur = -1; go(i); first = false; } });
  $('back').addEventListener('click', () => hooks.back());
  $('explore').addEventListener('click', () => {
    const on = document.body.classList.toggle('free');
    $('explore').textContent = on ? 'Back to the story' : 'Explore map';
    if (on) { look('free'); $('yr').hidden = true; } else { const i = Math.max(cur, 0); cur = -1; go(i); onScroll(); }
  });
  $('more-btn').addEventListener('click', () => {
    const el = document.querySelectorAll('#steps .step')[Math.min(cur + 1, steps.length - 1)];
    if (el) scrollTo({ top: el.getBoundingClientRect().top + scrollY - innerHeight * (phone() ? 0.5 : 0.25), behavior: 'smooth' });
  });
  $('steps').addEventListener('click', (e) => {
    const t = e.target.closest('[data-act], [data-lake]'); if (!t) return;
    if (t.dataset.lake) return hooks.openLake(t.dataset.lake);
    const a = t.dataset.act;
    if (a === 'pdf') pdf(); else if (a === 'back') hooks.back(); else if (a === 'city') hooks.openCity(); else if (a === 'locate') hooks.locate();
  });
  // say so while pieces of the map are still loading (after a short wait, so quick loads show nothing)
  { const busy = $('busy'); let tm = null;
    const check = () => { if (map.areTilesLoaded()) { clearTimeout(tm); tm = null; busy.hidden = true; }
      else if (!tm && busy.hidden) tm = setTimeout(() => { tm = null; busy.hidden = map.areTilesLoaded(); }, 350); };
    map.on('dataloading', check); map.on('sourcedata', check);
    map.on('idle', () => { clearTimeout(tm); tm = null; busy.hidden = true; }); }

  return { landing, city, lake, isStory: inStory, isFree: free, landingPad: pad };
}
