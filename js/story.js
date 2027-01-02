// The cards and the stories. The map fills the page, cards float over it at the side and the page scrolls; the map
// follows each card.
//   city      the main page: lakes and search, rain, rooftop harvest, how it works (elevation, drains), built-up
//             inside a lake (an example picked at random), inside all lakes, in a catchment (another example, seen
//             at a tilt), in all catchments.
//   lake      one lake's story, in its own dark-framed view: the lake, its FTL sheet, catchment, elevation, drains,
//             built-up, lake area, rain, downstream, outlet, download. "Start again" goes back to the main page.
// The cards move up one after another as the page scrolls; the card that has crossed a line on the screen is the
// current one and the map shows what it is about.
// A switch at the bottom picks what scrolling does. "Story": scrolling anywhere, over the map too, moves the cards;
// the map can still be dragged, zoomed with its + and - buttons, and a tap on a lake opens it. "Map": the cards step
// aside and scrolling zooms the map. Going back to Story puts the map back on the current card. A one-line guide
// above the switch says this.

import { HMDA_EXTENT, WEATHER_RAIN_URL } from '../config.js';
import { setBase, chosenBase, addStoryLayers, setReliefRange, showRelief, showBuilt, showTrees, lakeLook, markLake, BUILT_STEPS, BUILT_REDS } from './map.js';
import { lakeName, nameSource } from './network.js';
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
const TREE_KEY = '<ul class="key"><li><i class="sq tree"></i>Trees 1 m or taller</li></ul>';
const BUILT_NOTE = 'Built-up is read from satellite images: in 30 m squares up to 2015 and 10 m squares from 2016.';
const GROUND_NOTE = 'Ground height from FABDEM (University of Bristol), a 30 m model with buildings and trees taken out.';
const EDGE_NOTE = 'Counted from satellite data in 10 m squares (30 m before 2016), so a square on the edge can be counted by mistake. This is not a survey of buildings.';
// the request form opens with these layers ticked (ids from the data site's layers.json; the form takes 5 at most)
// the house arrow (site/src/components/ui/Arrow.jsx): drawn, never the typed character, which each font draws differently
const ARROW = '<svg class="arw" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 9 L9 3 M4.5 3 H9 V7.5"/></svg>';
// the lake factsheet (the story on one PDF page) is asked for in the same form; the emailed link opens the lake with #pdf=<the link's token>, and
// only then does the story carry the Download button (for that lake only). The address loses the token at once, so it is
// not shared on. With the token the page asks our server whose link it is, for the small line at the foot of the PDF.
const PDF_FORM = 'https://hyderabad.urbanobservatory.in/data/request/?lake=';
const PDF_TOKEN = location.hash.match(/^#pdf=([A-Za-z0-9_-]{20,64})$/)?.[1] || '';
const PDF_FOR = PDF_TOKEN ? new URLSearchParams(location.search).get('lake') : null;
if (PDF_TOKEN) history.replaceState(null, '', location.pathname + location.search);
// local preview: ?api=local talks to the server running on this computer
const PDF_API = `${/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /[?&]api=local\b/.test(location.search) ? 'http://127.0.0.1:8091' : 'https://api.urbanobservatory.in'}/contribute/data/get/`;
const DATA_FORM = 'https://hyderabad.urbanobservatory.in/data/request/?layer=lakes_tanks,natural_drainage,catchments_small,catchments_fine,elevation_terrain';
const DISCLAIMER ='This page is made by the Hyderabad Urban Observatory from public data and is for information only. It is not an official or legal record and must not be used to decide ownership, boundaries or encroachment. The lake extent, the catchment and the flow paths are worked out from published maps and elevation models and can be wrong. Built-up land is read from satellite data in 10 m and 30 m squares and can be wrong, most of all at the edges. For the official lake map, see HMDA (lakes.hmda.gov.in).';
const pick = (a) => a[Math.floor(Math.random() * a.length)];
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
  let kind = 'city', steps = [], cur = -1, n = null, F = null, first = true, shownStep = -2, builtOpacity = 0.92;
  // the examples on the main page: lakes whose lake area, and catchments whose land, show as mostly built-up
  const L = S?.lakes || {};
  const EX_LAKES = Object.keys(L).filter((id) => L[id].la >= 1 && !L[id].li && L[id].bb && sum(L[id].l) / L[id].la >= 0.5);
  const EX_CATCH = Object.keys(L).filter((id) => L[id].ca >= 20 && !L[id].o && ctx.catchBox(id) && sum(L[id].b) / L[id].ca >= 0.6);
  const ex = { lake: null, catch: null };
  const weatherLink = `<div class="acts"><a class="btn" href="${WEATHER_RAIN_URL}" target="_blank" rel="noopener">See more rain patterns${ARROW}</a></div>`;
  const rainNote = `<p class="note">Rain from TGDPS automatic weather stations, counted per rain day from 08:30 to 08:30 IST${ctx.asOf ? `; newest reading ${esc(fmtTime(ctx.asOf))}` : ''}.</p>`;

  // ---------------- the cards ----------------
  const exLake = () => { const id = ex.lake, f = L[id], tot = sum(f.l), v = f.f?.v;
    return `<p class="eyebrow">Built-up inside a lake</p><h2>${esc(lakeName(id))}</h2>
      ${big(pct(tot, f.la), 'of its lake area shows as built-up')}
      <p class="cap">${area(tot)} of the ${area(f.la)}, by July 2026${v ? ` · ${esc(v)}` : ''}</p>
      ${BUILT_KEY}
      <div class="acts"><button type="button" class="btn ink" data-lake="${esc(id)}">Open this lake</button><button type="button" class="btn" data-act="again">Another lake</button></div>
      <p class="note">One of ${n0(EX_LAKES.length)} lakes where half or more of the lake area shows as built-up, picked at random. ${EDGE_NOTE}</p>`; };
  const exCatch = () => { const id = ex.catch, f = L[id], tot = sum(f.b);
    return `<p class="eyebrow">Built-up in a catchment</p><h2>${esc(lakeName(id))}</h2>
      ${big(pct(tot, f.ca), 'of its catchment is built-up')}
      <p class="cap">${area(tot)} of the ${area(f.ca)} catchment, by July 2026</p>
      <ul class="key"><li><i class="catch"></i>Catchment</li></ul>
      <div class="acts"><button type="button" class="btn ink" data-lake="${esc(id)}">Open this lake</button><button type="button" class="btn" data-act="again">Another lake</button></div>
      <p class="note">One of ${n0(EX_CATCH.length)} lakes whose catchment is 60% or more built-up, picked at random. ${BUILT_NOTE}</p>`; };
  function citySteps(spot) {
    const C = S?.city, out = [], rv = ctx.rivers;
    ex.lake = EX_LAKES.length ? pick(EX_LAKES) : null; ex.catch = EX_CATCH.length ? pick(EX_CATCH) : null;
    if (spot) out.push({ key: 'c-spot', html: `<p class="eyebrow">${esc(spot.eyebrow)}</p><h2>${esc(spot.title)}</h2><p>${spot.text}</p>` });
    out.push({ key: 'c-lakes', html: `<p class="eyebrow">Search</p><div id="search-slot"></div>
      <div class="acts"><button type="button" class="btn" data-act="locate">Use my location</button></div>
      <p class="note" id="loc-msg" hidden></p>
      <p class="note">Search, or tap a lake on the map, to open that lake.</p>
      <hr><p class="eyebrow">Lakes</p>${big(n0(ctx.lakeCount), 'lakes in HMDA')}
      ${C ? `<ul class="rows">${row('With an FTL boundary from HMDA', n0(C.ftl))}
        ${C.la ? row('Lake area, all lakes together', `${area(C.la)} · ${pct(C.la, C.area)} of HMDA`) : ''}</ul>` : ''}` });
    out.push({ key: 'c-rain', html: `<div id="s-rain"></div>${weatherLink}${rainNote}` });
    out.push({ key: 'c-harvest', html: '<div id="s-harvest"></div>' });
    out.push({ key: 'c-elev', html: `<p class="eyebrow">How it works · Elevation</p><h2>Rain runs downhill</h2><p class="cap">From the brown ground to the green</p>
      <div class="ramp"></div><div class="ramp-l"><span>lower</span><span>higher</span></div>
      <p class="note">${GROUND_NOTE}</p>` });
    if (rv.length) out.push({ key: 'c-drains', html: `<p class="eyebrow">How it works · Drains</p><h2>It gathers in drains, fills a lake, and spills to the next</h2>
      <p class="cap">The paths join lake to lake and end in a river</p>
      <ul class="rows">${rv.slice(0, 5).map(([r, k]) => row(r, `${n0(k)} lakes`)).join('')}</ul>
      <p class="note">${FLOW_NOTE}</p>` });
    if (C && ex.lake) out.push({ key: 'c-xlake', html: exLake() });
    if (C?.lb) out.push({ key: 'c-inlakes', html: `<p class="eyebrow">Built-up inside lakes · HMDA</p>${big(pct(sum(C.lb), C.la), 'of the lake area in HMDA shows as built-up')}
      <p class="cap">${area(sum(C.lb))} of the ${area(C.la)} of lake area, by July 2026</p>
      ${chart(C.lb, 'Built-up inside lake areas')}${BUILT_KEY}
      <p class="note">Keep scrolling: the map adds the built-up land five years at a time. ${EDGE_NOTE}</p>` });
    if (C && ex.catch) out.push({ key: 'c-xcatch', html: exCatch() });
    if (C) { const tot = sum(C.b);
      out.push({ key: 'c-built', html: `<p class="eyebrow">Built-up in catchments · HMDA</p>${C.cb ? big(pct(sum(C.cb), C.ca), 'of the catchment area is built-up') : big(pct(tot, C.area), 'of HMDA is built-up')}
        ${C.cb ? `<p class="cap">${area(sum(C.cb))} of the ${area(C.ca)} of catchments, by July 2026</p>` : ''}
        ${chart(C.cb || C.b, 'Built-up in catchments')}${BUILT_KEY}
        <ul class="rows">${row('All of HMDA', `${area(tot)} · ${pct(tot, C.area)} of HMDA is built-up`)}</ul>
        <p class="note">Keep scrolling: the map adds the built-up land five years at a time, newer land in darker red. A catchment is the land whose rain flows into a lake. ${BUILT_NOTE}</p>` }); }
    out.push({ key: 'c-end', html: `<p class="eyebrow">Search</p><h2>Find your lake</h2>
      <div class="acts"><button type="button" class="btn ink" data-act="top">Search a place</button></div>` });
    return out;
  }

  // The built-up data and the building roofs stop at the HMDA line. For a catchment that crosses it (F.ci: hectares
  // inside HMDA) the figures are worked out over the part inside, and the story and the PDF say so at the top.
  const builtOn = () => F.ci ?? F.ca;
  function partNote() {
    if (F?.ci == null) return '';
    const p = 100 * F.ci / F.ca;
    return F.ci < 1 ? 'This lake\'s catchment is outside the HMDA area, where we have no built-up or building data. Those figures are left out.'
      : `Only ${p < 1 ? 'less than 1' : Math.min(98, Math.round(p))}% of this lake's catchment is inside the HMDA area. The built-up, building and rooftop figures cover only that part.`.replace('Only less', 'Less');
  }

  function lakeSteps(spot) {
    const id = n.id, name = esc(lakeName(id)), f = F?.f, out = [];
    const src = id.startsWith('ftl_') ? 'ftl' : id.startsWith('oc_') ? 'oc' : 'atlas';
    const isFtl = src === 'ftl', ext = `<span class="no-print">${isFtl ? 'FTL boundary' : 'lake outline'}</span><span class="print-only">lake extent</span>`;
    const lakeHa = n.area / 1e4, catchHa = n.catchment / 1e4;
    const roof = ctx.roof.lake_catchment?.[id] || {}, part = partNote();
    const next = n.chain[0];
    const where = f ? [f.v && `${f.v} village`, f.m && `${f.m} mandal`, f.d && `${f.d} district`].filter(Boolean).join(', ') : '';
    const sheetBtn = f?.pdf ? `<a class="btn" href="${esc(f.pdf)}" target="_blank" rel="noopener">Open the HMDA sheet (PDF)${ARROW}</a>` : '';

    if (PDF_FOR === id) out.push({ key: 'pdf', noPrint: true, html: `<p class="eyebrow">Your lake factsheet</p><h2>${name}</h2>
      <p>The page is made on your device, with the latest rain. It can take up to 20 seconds. Your email address is printed in small letters at the bottom.</p>
      <div class="acts"><button type="button" class="btn ink" data-act="pdf">Download the PDF</button></div>
      <p class="note">Scroll on for the lake's story.</p>` });

    out.push({ key: 'lake', html: `<p class="eyebrow">${spot ? 'Rain falling here flows into' : 'Lake'}</p><h2>${name}</h2>
      ${part ? `<p class="part">${part}</p>` : ''}
      <p>${where ? `In ${esc(where)}. ` : ''}${lakeHa ? `<span class="no-print">${isFtl ? 'At full tank level its water covers' : 'Its outline on the map covers'}</span><span class="print-only">The lake extent covers</span> <b>${area(lakeHa)}</b>.` : ''}</p>
      <p class="print-only">The outline on the map is the lake extent.</p>
      <p class="no-print">${isFtl ? 'The outline on the map is its Full Tank Level (FTL) boundary, traced from the survey sheet that HMDA publishes. The bund, the built bank that holds the water, is drawn as a separate line.'
        : src === 'oc' ? 'There is no HMDA FTL sheet for this lake in our set. The outline on the map is from the Government of Telangana water bodies list published on OpenCity. It is not an FTL boundary.'
          : 'There is no HMDA FTL sheet for this lake in our set. The outline on the map is the one the earlier Lake Atlas used. It is not an FTL boundary.'}</p>
      <ul class="key no-print"><li><i></i>${isFtl ? 'FTL boundary (HMDA sheet)' : src === 'oc' ? 'Lake outline (OpenCity)' : 'Lake outline'}</li>${isFtl ? '<li><i class="bund"></i>Bund</li>' : ''}</ul>` });

    // The level is shown as the sheet prints it. Some sheets measure it from their own mark and not from sea level,
    // and a few were read wrongly: it leads the card only when it is within 30 m of the ground height here, and a
    // level above 1,000 m (higher than any ground in the area) is left out.
    const lv = f?.lv && f.lv < 1000 ? f.lv : 0, ground = F?.e?.[0];
    const lvNear = lv && ground != null && Math.abs(lv - ground) <= 30;
    if (f) out.push({ key: 'sheet', noPrint: true, html: `<p class="eyebrow">FTL sheet</p>${lvNear ? big(lv.toFixed(2), 'm, full tank level') : ''}
      <ul class="rows">${row('HMDA lake ID', f.id)}${row('Surveyed on', dmy(f.sd))}${row('Full tank level printed on the sheet', lv ? `${lv.toFixed(2)} m` : '')}
        ${row('Area printed on the sheet', f.ash ? `${f.ash.toFixed(1)} acres` : '')}${row('Area of the outline on this map', f.a ? `${f.a.toFixed(1)} acres` : '')}
        ${row('Bund length printed on the sheet', f.bs ? `${n0(f.bs)} m` : '')}
        ${row('Preliminary notification', dmy(f.pn) || 'None listed')}${row('Final notification', dmy(f.fn) || 'None listed')}</ul>
      ${sheetBtn ? `<div class="acts">${sheetBtn}</div>` : ''}
      ${lv && !lvNear && ground != null ? `<p class="note">The level printed on the sheet is far from the ground height here (${Math.round(ground)} m above sea level), so it may be measured from the sheet's own mark and not from sea level.</p>` : ''}
      <p class="note">Sheet and notification dates from lakes.hmda.gov.in, read on 27 December 2026. The outline was traced from the sheet by us and was not checked by a person for every lake. For any official use, see the HMDA sheet.</p>` });

    if (catchHa) { const [cv, cu] = areaW(catchHa);
      out.push({ key: 'land', html: `<p class="eyebrow">Catchment</p>${big(cv, `${cu}, catchment area`)}
        <p class="cap">The catchment is the land that feeds the lake: rain that falls inside the dashed outline flows into it</p>
        <ul class="key"><li><i class="catch"></i>Catchment</li></ul>` }); }

    if (F?.e && F.e[0] != null && F.e[1] != null) { const drop = Math.round(F.e[1] - F.e[0]);
      out.push({ key: 'elev', html: `<p class="eyebrow">Elevation</p>${drop >= 1 ? big(drop, 'm, elevation drop to the lake') : ''}
        <p class="cap">Rain runs downhill, from the brown to the green</p>
        <div class="ramp"></div><div class="ramp-l"><span>lower · ${Math.round(F.e[0])} m</span><span>higher · ${Math.round(Math.max(F.e[1], F.e[0]))} m</span></div>
        <p class="note">Heights above sea level. ${GROUND_NOTE}</p>` }); }

    out.push({ key: 'drains', html: `<p class="eyebrow">Natural drainage</p>${n.up.length ? big(n.up.length, `upstream ${n.up.length === 1 ? 'lake drains' : 'lakes drain'} into it`) : ''}
      <p class="cap">Each blue line is a path where the ground gathers rain from at least 1 hectare of land. Thicker lines gather more.</p>
      <ul class="key"><li><i class="drain"></i>Natural drainage</li></ul>
      <p class="note">${FLOW_NOTE}</p>` });

    if (F && F.ca && !(builtOn() < 1)) { const tot = sum(F.b);
      const tiles = [roof.n_buildings ? tile(n0(roof.n_buildings), 'buildings (Overture Maps)') : '',
        !F.o ? tile(`${n0(F.rk)} km`, 'of roads (OpenStreetMap)') : ''].join('');
      out.push({ key: 'onland', html: `<p class="eyebrow">Built-up</p>
        ${big(pct(tot, builtOn()), F.ci != null ? 'of the catchment inside HMDA is built-up' : 'of the catchment is built-up')}
        <p class="cap">${area(tot)} of the ${area(builtOn())} ${F.ci != null ? 'of the catchment inside HMDA' : 'catchment'}, by July 2026</p>
        ${chart(F.b, 'Built-up in the catchment')}${BUILT_KEY}
        <p class="note">Keep scrolling: the map adds the built-up land five years at a time, newer land in darker red.</p>
        ${tiles ? `<ul class="tiles">${tiles}</ul>` : ''}
        <p class="note">${BUILT_NOTE}${F.ba ? ` ${area(F.ba)} of it has an assumed year, not a measured one.` : ''}</p>` }); }

    // trees get their own card after built-up, and the map shows only the trees
    if (F && F.ca && !F.o && F.t != null) out.push({ key: 'trees', html: `<p class="eyebrow">Trees</p>${big(`${F.t.toFixed(0)}%`, 'of the catchment is under trees')}
        <p class="cap">Tree cover, trees 1 m or taller</p>
        ${F.tl != null ? `<ul class="rows"><li><span>Inside the ${ext}</span><b>${F.tl.toFixed(0)}% under trees</b></li></ul>` : ''}
        ${TREE_KEY}
        <p class="note">Green squares on the map are about 10 m across and are shown where a fifth or more of the square is under trees. From the Meta and WRI canopy height map, counted by Hyderabad Urban Observatory.</p>` });

    if (F && F.la && !(F.li < 0.1)) { const tot = sum(F.l), la = F.li ?? F.la;
      out.push({ key: 'inside', html: `<p class="eyebrow">Lake area</p>${big(pct(tot, la), F.li != null ? 'of the lake area inside HMDA shows as built-up' : 'of the lake area shows as built-up')}
        <p class="cap">${area(tot)} of the ${area(la)} inside the ${ext}${F.li != null ? ' and inside HMDA' : ''}, by July 2026</p>
        ${tot ? chart(F.l, 'Built-up inside the lake area') : ''}${tot ? BUILT_KEY : ''}
        ${F.tl != null && (F.o || F.t == null) ? `<ul class="tiles"><li><b>${F.tl.toFixed(0)}%</b><span>of the area inside the ${ext} is under trees 1 m or taller</span></li></ul>` : ''}
        <p class="note">${EDGE_NOTE}${isFtl ? '' : '<span class="no-print"> The outline is not an FTL boundary.</span>'}</p>` }); }

    out.push({ key: 'rain', html: `<div id="s-rain"></div>${weatherLink}<hr><div id="s-harvest"></div>${rainNote}` });

    out.push({ key: 'goes', html: `<p class="eyebrow">Downstream</p>${!next ? '<p>The data does not show where its water goes next.</p>'
      : `${next.river ? big(dist(next.metres), `to the ${next.river}`) : big(n.down.length, `downstream ${n.down.length === 1 ? 'lake takes' : 'lakes take'} its water`)}
      <ul class="flow"><li class="here">${name}</li>${n.chain.map((c) => (c.river ? `<li class="river">${esc(c.river)}<span>${dist(c.metres)}</span></li>`
        : `<li><button type="button" data-lake="${esc(c.id)}">${esc(lakeName(c.id))}</button><span>${dist(c.metres)}</span></li>`)).join('')}</ul>
      <ul class="key"><li><i class="path"></i>Flow path</li></ul>
      <p class="note">Distances are along the flow path, from this lake. Tap a lake in the list to open its story.</p>`}` });

    if (n.outlet) out.push({ key: 'river', html: `<p class="eyebrow">Outlet</p>${big(dist(n.metres), `to the ${n.outlet.river}`)}
      <p class="cap">The orange dot is where the water from ${name} meets the river</p>
      <ul class="key"><li><i class="dot"></i>River confluence</li></ul>` });

    out.push({ key: 'end', html: `<p class="eyebrow">Download</p>
      <div class="acts">${PDF_FOR === id ? '<button type="button" class="btn ink" data-act="pdf">Download the PDF</button>'
        : `<a class="btn ink" href="${PDF_FORM}${encodeURIComponent(id)}" target="_blank" rel="noopener">Get the lake factsheet (PDF)${ARROW}</a>`}${sheetBtn}
        <button type="button" class="btn" data-act="back">Start again</button></div>
      <div class="no-print getdata"><p class="eyebrow">Get the data</p>
        <div class="acts"><a class="btn" href="${DATA_FORM}" target="_blank" rel="noopener">Ask for the map layers${ARROW}</a></div>
        <p class="note">Lakes and tanks, natural drainage, catchments and elevation, for the whole Hyderabad area and not cut to this lake. The form opens with these chosen, you can change them there, and the links come by email. The lake outlines traced from HMDA's sheets are not offered yet.</p></div>
      <p class="note"><b>Sources.</b> ${isFtl ? '<span class="no-print">Lake outline and bund: HMDA FTL sheet.</span><span class="print-only">Lake extent: HMDA.</span>' : src === 'oc' ? 'Lake outline: Government of Telangana water bodies list (OpenCity).' : 'Lake outline: the earlier Lake Atlas.'}${nameSource(id) === 'osm' ? ' Name: OpenStreetMap.' : ''} Catchment and flow path: Google GEM-15 elevation, worked out by Hyderabad Urban Observatory. Ground height: FABDEM, University of Bristol. Built-up: World Settlement Footprint (DLR, MindEarth). Buildings: Overture Maps. Roads: © OpenStreetMap contributors. Trees: Meta and WRI canopy height map. Rain: TGDPS, Government of Telangana.</p>
      <p class="note print-only"><b>Disclaimer.</b> ${DISCLAIMER}</p>` });
    return out;
  }

  // ---------------- the map follows the story ----------------
  const pad = () => (phone() ? { top: 90, bottom: Math.round(innerHeight * 0.42), left: 24, right: 24 } : { top: 50, bottom: 50, left: 500, right: 50 });
  // every move also sets the tilt: flat, unless the card asks for a tilt or the person turned on 3D
  const fit = (bb, maxZoom = 16, dur = 1600, pitch = 0) => { if (!bb) return;
    const cam = map.cameraForBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: pad(), maxZoom });
    if (cam) map.easeTo({ ...cam, ...(ctx.is3D() ? {} : { pitch, bearing: 0 }), duration: first ? 0 : dur }); };
  const lakeBox = () => F?.bb || n.bbox, catchBox = () => n.bbox || F?.bb;
  const wayDown = () => { const c = F?.c, b = catchBox(); const pts = [c || [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], ...(n.outlet ? [[n.outlet.lon, n.outlet.lat]] : [])];
    return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))]; };
  function view(k) {
    if (k === 'c-xlake' && ex.lake) return fit(L[ex.lake].bb, 15.5);
    if (k === 'c-xcatch' && ex.catch) return fit(ctx.catchBox(ex.catch), 14.5, 1600, 50);
    if (k.startsWith('c-') || !n) return fit(HMDA_EXTENT);
    if (k === 'pdf' || k === 'lake' || k === 'sheet' || k === 'inside') return fit(lakeBox());
    if (k === 'goes') return fit(wayDown(), 14);
    if (k === 'river' && n.outlet) return map.flyTo({ center: [n.outlet.lon, n.outlet.lat], zoom: 14, padding: pad(), duration: first ? 0 : 1600 });
    return fit(catchBox(), 15);
  }
  const BUILT_ON = ['onland', 'inside', 'c-inlakes', 'c-built'], BUILT_FULL = ['c-xlake', 'c-xcatch'];
  // Built-up is put on the map only once the map has stopped moving and its pieces for this view are in: drawn from
  // the coarse pieces of a wider view it shows as rings, not squares.
  let builtWait = null;
  function paintStep(i) {                       // built-up land on the map up to five-year step i (-1: none)
    if (i === shownStep) return; shownStep = i;
    if (i >= 0) $('yr-n').textContent = BUILT_STEPS[i];
    document.querySelectorAll('.fig .bar').forEach((g) => g.classList.toggle('off', +g.dataset.i > i && i >= 0));
    clearInterval(builtWait);
    const ready = () => !map.isMoving() && map.isSourceLoaded('built');
    if (i < 0 || ready()) return showBuilt(map, i, builtOpacity);
    showBuilt(map, -1);
    builtWait = setInterval(() => { if (ready()) { clearInterval(builtWait); showBuilt(map, shownStep, builtOpacity); } }, 150);
  }
  function look(k) {                            // what the map shows for one card: only what that card is about
    setBase(map, chosenBase(), false);
    const inLake = ['inside', 'c-xlake', 'c-inlakes'].includes(k);
    lakeLook(map, {
      lakeFill: inLake ? 0.12 : 0.9,             // built-up inside a lake must show through the lake's blue
      catchFill: k === 'land' || k === 'end' ? 0.3 : k === 'elev' || k === 'drains' || k === 'trees' ? 0 : 0.1,
      drains: !['pdf', 'lake', 'sheet', 'land', 'elev', 'trees'].includes(k),
      allDrains: k === 'c-drains' || hooks.allStreams(),
    });
    if (kind === 'city') markLake(map, k === 'c-xlake' ? ex.lake : k === 'c-xcatch' ? ex.catch : null, k === 'c-xcatch');
    showRelief(map, ['elev', 'drains', 'c-elev', 'c-drains'].includes(k), kind === 'lake');
    showTrees(map, k === 'trees');
    const b = BUILT_ON.includes(k), full = BUILT_FULL.includes(k);
    shownStep = -2;
    paintStep(full ? BUILT_STEPS.length - 1 : -1);
    $('yr').hidden = !b;
  }
  function go(i) {
    if (i === cur) return; cur = i;
    document.querySelectorAll('#dots i').forEach((el, k) => el.classList.toggle('on', k <= i));
    look(steps[i].key); view(steps[i].key);
  }
  const mapMode = () => document.body.classList.contains('mapmode');
  // where a held card stops: near the top on a computer (a tall card shows its foot once it moves on); on a phone
  // low on the screen, so the map shows above it
  function stick() {
    document.querySelectorAll('#steps .hold > .step').forEach((el) => {
      el.style.top = `${Math.round(phone() ? innerHeight * 0.52 : 84)}px`; });
  }
  function onScroll() {
    if (!steps.length || mapMode()) return;
    const line = innerHeight * (phone() ? 0.8 : 0.4), els = document.querySelectorAll('#steps .step');
    let i = 0;
    els.forEach((el, k) => { if (el.getBoundingClientRect().top < line) i = k; });
    go(i);
    if (BUILT_ON.includes(steps[i].key)) {       // the year follows the scroll through this card
      const r = els[i].getBoundingClientRect(), hr = els[i].parentElement.getBoundingClientRect();
      const run = Math.max(1, hr.height - r.height);                 // the scroll the card is held for
      const pr = Math.min(1, Math.max(0, (parseFloat(els[i].style.top) - hr.top) / (run * 0.85)));
      paintStep(Math.round(pr * (BUILT_STEPS.length - 1)));
    }
    $('more').hidden = i >= steps.length - 1 || innerHeight + scrollY > document.documentElement.scrollHeight - innerHeight * 0.5;
  }
  // Story or Map: what scrolling does
  const touch = () => matchMedia('(pointer: coarse)').matches;
  let keepY = 0;
  let guideTimer = null;
  function gestures() {                          // what the map takes in each mode
    const on = mapMode();
    map.scrollZoom[on ? 'enable' : 'disable']();                 // Story: the wheel moves the cards (see the wheel listener)
    map.dragPan[on || !touch() ? 'enable' : 'disable']();        // Story on a phone: one finger scrolls the cards
    $('guide').classList.add('show'); clearTimeout(guideTimer); guideTimer = setTimeout(() => $('guide').classList.remove('show'), 7000);   // the guide shows for a few seconds
    $('guide').textContent = on ? (touch() ? 'Drag · pinch to zoom · tap a lake' : 'Scroll to zoom · drag · tap a lake')
      : (touch() ? 'Scroll for the story · tap a lake to open it' : 'Scroll for the story · drag the map · tap a lake');
  }
  function setMode(m) {
    const on = m === 'map';
    if (on === mapMode()) return;
    if (on) keepY = scrollY;                     // the page does not scroll in Map mode: remember the place
    document.body.classList.toggle('mapmode', on);
    document.querySelectorAll('#mode button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.mode === 'map') === on)));
    gestures();
    if (on) { $('more').hidden = true; $('yr').hidden = true; } else { scrollTo(0, keepY); cur = -1; onScroll(); }
  }

  // ---------------- drawing a view ----------------
  function draw(k, list, { eyebrow, title } = {}) {
    $('search-home').append($('search-box'));                 // the search box outlives the cards
    kind = k; steps = list; cur = -1; shownStep = -2;
    document.body.classList.toggle('story', kind === 'lake');
    // a built-up card sits in a taller box and stays put while the page scrolls through that box: the map steps
    // through the years, and the next card comes up only after the last year
    $('steps').innerHTML = steps.map((s, i) => { const card = `<section class="step${s.noPrint ? ' no-print' : ''}" data-i="${i}" data-k="${s.key}">${s.html}</section>`;
      return BUILT_ON.includes(s.key) ? `<div class="hold">${card}</div>` : card; }).join('');
    stick();
    document.body.classList.remove('mapmode');
    document.querySelectorAll('#mode button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === 'story')));
    gestures();
    $('dots').innerHTML = steps.map(() => '<i></i>').join('');
    (kind === 'lake' ? $('sb-menu') : document.querySelector('#topbar .topact')).append(document.querySelector('.obs-appmenu'));
    $('bar-name').innerHTML = kind === 'lake' ? `<small>${esc(eyebrow)}</small>${esc(title)}` : '';
    $('pr-title').textContent = title || '';
    $('search-slot')?.append($('search-box'));
    map.resize();
    addStoryLayers(map); showBuilt(map, -1);
    scrollTo(0, 0);
    onScroll();
    first = false;
    veil();
  }
  // The page opens as soon as the lakes are drawn (8 seconds at most). The heavy layers (ground colours, built-up)
  // go on loading behind while the first cards are read; the small "Loading the map" note covers them.
  let veilTimer = null;
  function veil() {
    const v = $('veil'), t0 = Date.now(); let ok = 0;
    clearInterval(veilTimer);
    v.hidden = false;
    veilTimer = setInterval(() => {
      ok = map.getSource('lk') && map.isSourceLoaded('lk') && !map.isMoving() ? ok + 1 : 0;
      if ((ok >= 2 && Date.now() - t0 > 500) || Date.now() - t0 > 8000) { clearInterval(veilTimer); v.hidden = true; }
    }, 200);
  }
  function rain(series, roofM2, buildings, scope, part = false) {
    const h = $('s-harvest');
    rainSection($('s-rain'), series, h && roofM2 ? harvestSection(h, roofM2, buildings, scope, part) : () => {}, scope === 'lake' ? 'lake' : 'area');
  }

  function city(spot) {
    n = null; F = null;
    if (S?.city?.e) { addStoryLayers(map); setReliefRange(map, S.city.q || S.city.e); }
    draw('city', citySteps(spot), { title: 'Hyderabad\u2019s lakes' });
    rain(ctx.hmdaSeries(), ctx.totals?.roof_m2, ctx.totals?.buildings, 'hmda');
  }
  function lake(net, series, spot) {
    n = net; F = S?.lakes?.[n.id] || null;
    if (F?.e && F.e[0] != null) { addStoryLayers(map); setReliefRange(map, F.e); }
    draw('lake', lakeSteps(spot), { eyebrow: 'Lake', title: lakeName(n.id) });
    const roof = ctx.roof.lake_catchment?.[n.id] || {};
    rain(series, F?.ci < 1 ? 0 : roof.total_roof_m2 || 0, roof.n_buildings || 0, 'lake', F?.ci != null);
  }

  // ---------------- PDF: one designed A4 page, made here on the device (js/pdf.js) ----------------
  // what the page says: the same figures as the cards, in the PDF's wording ("lake extent", no full tank level)
  function pdfData() {
    const id = n.id, f = F?.f, isFtl = id.startsWith('ftl_'), src = isFtl ? 'ftl' : id.startsWith('oc_') ? 'oc' : 'atlas';
    const lakeHa = n.area / 1e4, catchHa = n.catchment / 1e4, roof = ctx.roof.lake_catchment?.[id] || {};
    const txt = (sel) => document.querySelector(sel)?.textContent.trim() || '';
    const li = (sel, starts) => { const el = [...document.querySelectorAll(`${sel} li`)].find((x) => x.textContent.trim().startsWith(starts)); return el?.querySelector('b')?.textContent.trim() || ''; };
    const nums = [];
    if (lakeHa) { const [v, u] = areaW(lakeHa); nums.push([v, u, `Lake area${f?.a ? ` (${f.a.toFixed(1)} acres)` : ''}`]); }
    if (catchHa) { const [v, u] = areaW(catchHa); nums.push([v, u, 'Catchment area']); }
    if (F?.ca && !(builtOn() < 1)) nums.push([pct(sum(F.b), builtOn()).replace('%', ''), '%', F.ci != null ? 'of the catchment inside HMDA is built-up, by July 2026' : 'of the catchment is built-up, by July 2026']);
    const mm = parseFloat(txt('#s-rain [data-o=total]')), when = txt('#s-rain [data-o=cap]').split(', ').slice(1).join(', ').replace(/\s*\(.*$/, '');
    if (!isNaN(mm)) nums.push([mm.toFixed(1), 'mm', `Rainfall on the catchment, ${when}`]);
    const drop = F?.e && F.e[0] != null && F.e[1] != null ? Math.round(F.e[1] - F.e[0]) : 0;
    const left = [
      f ? { h: 'HMDA sheet', rows: [['HMDA lake ID', f.id], ['Surveyed on', dmy(f.sd)], ['Bund length printed on the sheet', f.bs ? `${n0(f.bs)} m` : ''],
        ['Preliminary notification', dmy(f.pn) || 'None listed'], ['Final notification', dmy(f.fn) || 'None listed']],
        note: 'Sheet and notification dates from lakes.hmda.gov.in, read on 27 December 2026. For any official use, see the HMDA sheet.' }
        : { h: 'Lake outline', note: src === 'oc' ? 'There is no HMDA sheet for this lake in our set. The outline is from the Government of Telangana water bodies list published on OpenCity.'
          : 'There is no HMDA sheet for this lake in our set. The outline is the one the earlier Lake Atlas used.' },
      { h: 'Natural drainage',
        rows: [['Upstream lakes', n.up.length ? n0(n.up.length) : ''], ['Elevation drop to the lake', drop >= 1 ? `${drop} m` : '']],
        flow: n.chain.length ? [[lakeName(id), '', 'here'], ...n.chain.slice(0, 6).map((c) => (c.river ? [c.river, dist(c.metres), 'river'] : [lakeName(c.id), dist(c.metres), 'lake']))] : null,
        note: `The catchment is the land that feeds the lake. ${n.chain.length ? 'Distances are along the flow path, from this lake.' : 'The data does not show where its water goes next.'}` }];
    const right = [];
    if (F?.ca && !(builtOn() < 1)) { const cum = F.b.map((_, i) => sum(F.b.slice(0, i + 1))), sq = cum[cum.length - 1] >= 100;
      right.push({ h: `Built-up area in the catchment${F.ci != null ? ', inside HMDA' : ''} · ${sq ? 'sq km' : 'hectares'}`, bars: [BUILT_STEPS.map(String), cum.map((v) => (sq ? v / 100 : v))],
        rows: [['Buildings (Overture Maps)', roof.n_buildings ? n0(roof.n_buildings) : ''], ['Roads (OpenStreetMap)', !F.o ? `${n0(F.rk)} km` : ''],
          ['Built-up inside the lake area', F.la ? `${area(sum(F.l))} (${pct(sum(F.l), F.li ?? F.la)})` : ''],
          ['Tree cover (1 m or taller)', !F.o && F.t != null ? `${F.t.toFixed(0)}% of the catchment` : '']] }); }
    const rainRows = [['Rainy days (2.5 mm or more)', li('#s-rain [data-o=rows]', 'Rainy days')], ['Wettest day', li('#s-rain [data-o=rows]', 'Wettest day')],
      ['Rooftop rainwater harvesting potential', li('#s-harvest .rows', 'Water')]];
    if (rainRows.some((r) => r[1])) right.push({ h: 'Rainfall and rooftop rainwater harvesting', rows: rainRows });
    return { title: lakeName(id), part: partNote(), where: f ? [f.v && `${f.v} village`, f.m && `${f.m} mandal`, f.d && `${f.d} district`].filter(Boolean).join(', ') : '',
      time: new Date().toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }),
      made: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
      key: [['lake', isFtl ? 'Lake extent (HMDA)' : 'Lake outline'], ['catch', 'Catchment'], ['path', 'Flow path']],
      nums, left, right,
      sources: `${isFtl ? 'Lake extent: HMDA.' : src === 'oc' ? 'Lake outline: Government of Telangana water bodies list (OpenCity).' : 'Lake outline: the earlier Lake Atlas.'}${nameSource(id) === 'osm' ? ' Name: OpenStreetMap.' : ''} Catchment and flow path: Google GEM-15 elevation, worked out by Hyderabad Urban Observatory. Ground height: FABDEM, University of Bristol. Built-up: World Settlement Footprint (DLR, MindEarth). Buildings: Overture Maps. Roads: © OpenStreetMap contributors. Trees: Meta and WRI canopy height map. Rain: TGDPS, Government of Telangana. Base map: OpenFreeMap, © OpenMapTiles, © OpenStreetMap contributors.`,
      disclaimer: DISCLAIMER, url: `https://hyderabad.urbanobservatory.in/lakes/?lake=${encodeURIComponent(id)}`, sheetUrl: f?.pdf || '' };
  }
  const mapReady = new Promise((res) => { if (map.loaded()) res(); else { map.once('idle', res); setTimeout(res, 10000); } });
  let making = false;
  async function pdf(btn) {
    if (kind !== 'lake' || making) return;
    making = true;
    const label = btn?.textContent; if (btn) { btn.textContent = 'Making the PDF…'; btn.disabled = true; }
    let sorry = 'The PDF could not be made. Please try again.';
    document.querySelectorAll('#steps .pdf-sorry').forEach((x) => x.remove());
    try {
      const r = await fetch(`${PDF_API}${PDF_TOKEN}/for`, { credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (r.status === 404) sorry = `This link has expired. <a href="${PDF_FORM}${encodeURIComponent(n.id)}">Ask for the factsheet again</a>.`;
      const who = r.ok ? await r.json() : null;
      if (!who || who.lake !== n.id) throw new Error(`whose link: ${r.status}`);
      const { drawPage, pagePdf } = await import('./pdf.js');
      const d = pdfData(); d.forWhom = who.email;
      // browsers stop drawing a page whose tab is not in front: wait until the person is back
      if (document.hidden) await new Promise((res) => document.addEventListener('visibilitychange', function f() { if (!document.hidden) { document.removeEventListener('visibilitychange', f); res(); } }));
      await mapReady;                            // pressed while the page is still opening: the map would be caught half way
      map.stop();
      // the map: the lake and the land that feeds it, framed so that it fits the picture on the page (180 mm wide, 46 to 84 mm high)
      look('end');
      const el = map.getContainer(), cw = el.clientWidth, ch = el.clientHeight, fr = 180 / 62;        // framed for the shortest picture the page may use
      const px = Math.max(0, (cw - ch * fr) / 2) + 30, py = Math.max(0, (ch - cw / fr) / 2) + 30;
      const bb = catchBox();
      map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: { top: py, bottom: py, left: px, right: px }, maxZoom: 15, duration: 0, pitch: 0, bearing: 0 });
      d.map = await new Promise((res) => { let done = false;
        const snap = () => { if (done) return; done = true;
          const grab = () => { try { const c = document.createElement('canvas'), m = map.getCanvas(); c.width = m.width; c.height = m.height; c.getContext('2d').drawImage(m, 0, 0); res(c); } catch { res(null); } };
          map.once('render', grab); map.triggerRepaint(); setTimeout(() => { if (!d.map) res(null); }, 4000); };
        map.once('idle', snap); setTimeout(snap, 7000); });          // slow pieces: take what is there
      if (!d.map) throw new Error('the map picture was not drawn');       // never a page with an empty map
      const { canvas, links } = await drawPage(d, BUILT_REDS);
      const blob = await pagePdf(canvas, links, `${d.title} · Lake factsheet`);
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = `${d.title.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'lake'}-lake-factsheet.pdf`;
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    } catch (e) { console.error(e); if (btn) btn.insertAdjacentHTML('afterend', `<span class="note pdf-sorry" role="status"> ${sorry}</span>`); }
    if (btn) { btn.textContent = label; btn.disabled = false; }
    making = false; cur = -1; onScroll();
  }

  // ---------------- wiring ----------------
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', () => { stick(); onScroll(); });
  // Story mode: the wheel over the map moves the page, whatever the browser would have done with it
  map.getContainer().addEventListener('wheel', (e) => {
    if (mapMode() || e.ctrlKey) return;
    e.preventDefault();
    scrollBy(0, e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1));
  }, { passive: false });
  $('mode').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setMode(b.dataset.mode); });
  map.once('load', () => { if (steps.length) { first = true; cur = -1; onScroll(); first = false; } });
  $('back').addEventListener('click', () => hooks.back());
  $('more-btn').addEventListener('click', () => {
    const el = document.querySelectorAll('#steps .step')[Math.min(cur + 1, steps.length - 1)];
    if (el) scrollTo({ top: el.getBoundingClientRect().top + scrollY - innerHeight * (phone() ? 0.5 : 0.25), behavior: 'smooth' });
  });
  $('steps').addEventListener('click', (e) => {
    const t = e.target.closest('[data-act], [data-lake]'); if (!t) return;
    if (t.dataset.lake) return hooks.openLake(t.dataset.lake);
    const a = t.dataset.act;
    if (a === 'pdf') pdf(t); else if (a === 'back') hooks.back(); else if (a === 'locate') hooks.locate();
    else if (a === 'again') {                    // another example, in the same card
      const k = steps[cur].key, lk = k === 'c-xlake';
      const pool = (lk ? EX_LAKES : EX_CATCH).filter((id) => id !== (lk ? ex.lake : ex.catch));
      if (pool.length) { if (lk) ex.lake = pick(pool); else ex.catch = pick(pool); }
      document.querySelector(`#steps .step[data-k="${k}"]`).innerHTML = lk ? exLake() : exCatch();
      look(k); view(k);
    }
    else if (a === 'top') { scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(() => $('ps-input')?.focus({ preventScroll: true }), 600); }
  });
  // say so while pieces of the map are still loading (after a short wait, so quick loads show nothing)
  { const busy = $('busy'); let tm = null;
    const check = () => { if (map.areTilesLoaded()) { clearTimeout(tm); tm = null; busy.hidden = true; }
      else if (!tm && busy.hidden) tm = setTimeout(() => { tm = null; busy.hidden = map.areTilesLoaded(); }, 350); };
    map.on('dataloading', check); map.on('sourcedata', check);
    map.on('idle', () => { clearTimeout(tm); tm = null; busy.hidden = true; }); }

  return { city, lake, isLake: () => kind === 'lake' };
}
