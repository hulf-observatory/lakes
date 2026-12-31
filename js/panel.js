// The side panel: HMDA overview, a lake, or a spot. Rain as a calendar (IMD's categories in the blue ramp),
// a date range shared by the rain figures and the rooftop harvest.
import { RUNOFF } from '../config.js';
import { lakeName } from './network.js';
import { stats } from './rain.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const n0 = (v) => (v == null ? '—' : Math.round(v).toLocaleString('en-IN'));
const d1 = (v) => (v == null ? '—' : v.toFixed(1));
const area = (m2) => (!m2 ? '—' : m2 >= 1e6 ? `${(m2 / 1e6).toFixed(2)} km²` : m2 >= 1e4 ? `${(m2 / 1e4).toFixed(1)} ha` : `${n0(m2)} m²`);
const dist = (m) => (m == null ? '—' : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${n0(m)} m`);
const litres = (L) => (!L ? null : L >= 1e9 ? [(L / 1e9).toFixed(2), 'billion litres'] : L >= 1e6 ? [(L / 1e6).toFixed(1), 'million litres']
  : L >= 1e3 ? [(L / 1e3).toFixed(0), 'thousand litres'] : [n0(L), 'litres']);
const fmt = (d, o = { day: 'numeric', month: 'short', year: 'numeric' }) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', o) : '—');
const short = (d) => fmt(d, { day: 'numeric', month: 'short' });
const row = (k, v) => `<li><span>${esc(k)}</span><b>${esc(v)}</b></li>`;
// dates as day numbers, in UTC so the browser's time zone never shifts a day
const DAY = 86400000;
const dn = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / DAY;
const iso = (d) => new Date(d * DAY).toISOString().slice(0, 10);
const weekday = (d) => new Date(d * DAY).getUTCDay();

export function head(eyebrow, title, sub) {
  $('p-eyebrow').textContent = eyebrow;
  $('p-title').textContent = title;
  $('p-sub').textContent = sub || '';
  $('p-sub').hidden = !sub;
  $('sheet-label').textContent = title;
}

// ---- rain calendar: weeks across, days down; IMD categories (mm per day) ----
// The blue ramp has five steps, so IMD's "extremely heavy" (204.5 mm and more) shares the darkest with "very heavy".
const CATS = [[0.1, '#E4EDF6', 'very light'], [2.5, '#B7CDE4', 'light'], [15.6, '#7FA6CE', 'moderate'],
              [64.5, '#3F76B0', 'heavy'], [115.6, '#123F70', 'very heavy or more']];
const colour = (mm) => { let c = '#F3F4F6'; for (const [lo, col] of CATS) if (mm >= lo) c = col; return c; };

function calendar(series) {
  if (!series.length) return '<p class="note">No rain readings for these dates.</p>';
  const S = 11, G = 2, MAXW = 26;
  // each day sits at its own date (a day with no readings stays an empty gap); columns are weeks from Sunday
  const end = dn(series[series.length - 1].date);
  const start = Math.max(dn(series[0].date) - weekday(dn(series[0].date)), end - weekday(end) - (MAXW - 1) * 7);
  const data = series.filter((r) => dn(r.date) >= start);
  const cells = [], months = [];
  let lastM = -1, lastCol = -9, col = 0;
  for (const r of data) {
    const k = dn(r.date) - start, rowi = k % 7;
    col = Math.floor(k / 7);
    const m = +r.date.slice(5, 7);
    if (m !== lastM && r.date.slice(8) <= '07') {           // label a month at the week it starts, if there is room
      if (col - lastCol >= 3) { months.push([col, fmt(r.date, { month: 'short' })]); lastCol = col; }
      lastM = m;
    }
    cells.push(`<rect x="${col * (S + G)}" y="${16 + rowi * (S + G)}" width="${S}" height="${S}" rx="2" fill="${colour(r.mm)}" data-t="${short(r.date)} · ${d1(r.mm)} mm"/>`);
  }
  const w = (col + 1) * (S + G), h = 16 + 7 * (S + G);
  const labels = months.map(([c, t]) => `<text x="${c * (S + G)}" y="10">${t}</text>`).join('');
  const cut = data.length < series.length ? `<p class="note">The last ${MAXW} weeks of the range.</p>` : '';
  const key = `<div class="key"><span><i style="background:#F3F4F6"></i>none</span>${CATS.map(([, c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div>`;
  return `<div class="cal"><svg width="${w}" height="${h}" role="img" aria-label="Rain each day">${labels}${cells.join('')}</svg><div class="cal-tip" hidden></div></div>${key}${cut}`;
}

function wireTips(root) {
  const cal = root.querySelector('.cal'); if (!cal) return;
  const tip = cal.querySelector('.cal-tip');
  cal.addEventListener('pointermove', (e) => {
    const t = e.target.getAttribute && e.target.getAttribute('data-t');
    if (!t) { tip.hidden = true; return; }
    const b = cal.getBoundingClientRect();
    tip.textContent = t; tip.hidden = false;
    tip.style.left = `${e.clientX - b.left}px`; tip.style.top = `${e.clientY - b.top}px`;
  });
  cal.addEventListener('pointerleave', () => { tip.hidden = true; });
}

// ---- the rain section with its date range; onRange(series) lets the harvest follow ----
const RANGES = [['30', '30 days'], ['90', '90 days'], ['monsoon', 'Monsoon'], ['all', 'All']];
function rainSection(host, series, onRange, scope) {
  if (!series.length) { host.innerHTML = `<p class="eyebrow">Rain</p><p class="note">No rain readings for this ${scope}.</p>`; onRange([]); return; }
  const first = series[0].date, last = series[series.length - 1].date;
  host.innerHTML = `<p class="eyebrow">Rain</p>
    <div class="seg" role="radiogroup" aria-label="Dates">${RANGES.map(([k, t]) => `<button type="button" role="radio" data-r="${k}" aria-checked="${k === 'all'}">${t}</button>`).join('')}</div>
    <div class="dates"><label>From<input type="date" data-d="from" min="${first}" max="${last}" value="${first}"></label>
      <label>To<input type="date" data-d="to" min="${first}" max="${last}" value="${last}"></label></div>
    <div class="big" data-o="total"></div><p class="cap" data-o="cap"></p>
    <div data-o="cal"></div>
    <ul class="rows" data-o="rows"></ul>`;
  const from = host.querySelector('[data-d=from]'), to = host.querySelector('[data-d=to]');
  const draw = () => {
    let a = from.value, b = to.value;
    if (a > b) [a, b] = [b, a];
    const s = series.filter((r) => r.date >= a && r.date <= b);
    const st = stats(s);
    host.querySelector('[data-o=total]').innerHTML = `${d1(st.total)}<small>mm</small>`;
    host.querySelector('[data-o=cap]').textContent = `Rain ${scope === 'lake' ? 'on the land that feeds the lake' : 'across the Hyderabad region (HMDA), station average'}, ${short(a)} to ${fmt(b)} (${st.days} days)`;
    host.querySelector('[data-o=cal]').innerHTML = calendar(s);
    wireTips(host);
    host.querySelector('[data-o=rows]').innerHTML =
      (st.last ? row('Last rainy day', `${short(st.last.date)} · ${d1(st.last.mm)} mm`) : '') +
      (st.peak ? row('Wettest day', `${short(st.peak.date)} · ${d1(st.peak.mm)} mm`) : '') +
      row('Rainy days (2.5 mm or more)', st.rainy) +
      (st.dry.n ? row('Longest dry spell', `${st.dry.n} days from ${short(st.dry.from)}`) : '') +
      (st.wet.n > 1 ? row('Longest rainy spell', `${st.wet.n} days from ${short(st.wet.from)}`) : '');
    onRange(s, a, b);
  };
  host.querySelector('.seg').addEventListener('click', (e) => {
    const k = e.target.dataset?.r; if (!k) return;
    host.querySelectorAll('.seg button').forEach((x) => x.setAttribute('aria-checked', String(x === e.target)));
    let start = first;
    if (k === '30' || k === '90') start = iso(dn(last) - (+k - 1));
    if (k === 'monsoon') {                    // IMD's southwest monsoon season, 1 June to 30 September, of the latest one begun
      const y = +last.slice(0, 4) - (last < `${last.slice(0, 4)}-06-01` ? 1 : 0);
      start = `${y}-06-01`; to.value = last < `${y}-09-30` ? last : `${y}-09-30`;
    } else to.value = last;
    from.value = start < first ? first : start;
    draw();
  });
  for (const el of [from, to]) el.addEventListener('change', () => {
    host.querySelectorAll('.seg button').forEach((x) => x.setAttribute('aria-checked', 'false'));
    draw();
  });
  draw();
}

function harvestSection(host, roofM2, buildings, scope) {
  return (series, a, b) => {
    const mm = series.reduce((s, r) => s + r.mm, 0);
    const L = litres(roofM2 * mm * RUNOFF);
    host.innerHTML = `<p class="eyebrow">Rooftop harvest</p>
      <div class="big">${L ? `${L[0]}<small>${L[1]}</small>` : '—'}</div>
      <p class="cap">${L ? `Could be collected from the roofs ${scope === 'lake' ? 'on the land that feeds the lake' : 'across the Hyderabad region (HMDA)'} from ${d1(mm)} mm of rain, ${short(a)} to ${fmt(b)}` : 'No rain in these dates'}</p>
      <ul class="rows">${row('Rooftop area', area(roofM2))}${row('Buildings', n0(buildings))}${row('Share collected', RUNOFF)}</ul>
      <p class="note">Rooftop area × rain × ${RUNOFF}. Buildings from Overture Maps.</p>`;
  };
}

// area in everyday words: [number, unit]
const areaW = (m2) => (!m2 ? ['—', ''] : m2 >= 1e6 ? [(m2 / 1e6).toFixed(1), 'sq km'] : m2 >= 1e4 ? [(m2 / 1e4).toFixed(1), 'hectares'] : [n0(m2), 'sq m']);
const tile = (v, t) => `<li><b>${esc(v)}</b><span>${esc(t)}</span></li>`;
const fold = (title, id, open) => `<details class="sec fold"${open ? ' open' : ''}><summary>${esc(title)}</summary><div id="${id}"></div></details>`;

// ---- first screen ----
export function renderOverview(ctx) {
  head('', 'Hyderabad\u2019s lakes', 'See which lake the rain around you flows into, and where that water goes next.');
  const body = $('panel-body');
  const t = ctx.totals;
  body.innerHTML = `<div class="sec start">
      <ol class="steps">
        <li><b>Find your area.</b> Type a lake, colony or landmark in the box above.</li>
        <li><b>Tap a lake</b> on the map. Lakes are the blue shapes.</li>
        <li><b>Read its story:</b> the land that feeds it, and where its water goes.</li>
      </ol>
      <button type="button" class="btn-big" id="btn-locate">Use my location</button>
      <p class="note" id="loc-msg" hidden></p>
    </div>
    ${fold('Rain', 's-rain')}
    ${fold('Rooftop harvest', 's-harvest')}
    <details class="sec fold"><summary>Download</summary><p class="note">Publicly available lake shapes are on <a href="https://data.opencity.in/dataset/hyderabad-and-telangana-water-bodies" target="_blank" rel="noopener">OpenCity</a>. These are not FTL boundaries and may differ from the boundaries shown on this map.</p></details>
    <details class="sec fold"><summary>Rivers</summary><ul class="rows">${row('Lakes on this map', n0(ctx.lakeCount))}
      ${ctx.rivers.slice(0, 5).map(([r, k]) => row(r, `${n0(k)} lakes`)).join('')}</ul>
    <p class="note">The map covers the Hyderabad metropolitan area (HMDA). Rain is from TGDPS automatic weather stations, counted per rain day from 08:30 to 08:30 IST${ctx.asOf ? `; newest reading ${fmtTime(ctx.asOf)}` : ''}.</p></details>`;
  $('btn-locate').addEventListener('click', () => ctx.locate());
  rainSection($('s-rain'), ctx.series, t ? harvestSection($('s-harvest'), t.roof_m2, t.buildings, 'hmda') : () => {}, 'area');
}

// ---- one lake ----
export function renderLake(n, ctx, spot) {
  const name = lakeName(n.id);
  head(spot ? 'Rain falling here flows into' : 'Lake', name, '');
  const roof = ctx.roof.lake_catchment?.[n.id] || {};
  const [cv, cu] = areaW(n.catchment), [lv, lu] = areaW(n.area);
  const next = n.chain[0];
  const story = `Rain that falls on <b>${cv} ${cu}</b> of land around it flows into this lake.`
    + (n.up.length ? ` Water from <b>${n.up.length}</b> ${n.up.length === 1 ? 'lake' : 'lakes'} further up passes through it.` : '')
    + (!next ? ' The data does not show where its water goes next.'
      : next.river ? ` From here the water flows ${dist(next.metres)} to the <b>${esc(next.river)}</b>.`
      : ` From here the water flows on to <b>${esc(lakeName(next.id))}</b>${n.river && n.outlet ? `, and reaches the <b>${esc(n.river)}</b> after ${dist(n.metres)}` : ''}.`);
  const mm = ctx.series.reduce((s, r) => s + r.mm, 0);
  const chain = [`<li class="here">${esc(name)}</li>`,
    ...n.chain.map((c) => c.river ? `<li class="river">${esc(c.river)}<span>${dist(c.metres)}</span></li>`
      : `<li><button type="button" data-lake="${c.id}">${esc(lakeName(c.id))}</button><span>${dist(c.metres)}</span></li>`)];
  const body = $('panel-body');
  body.innerHTML = `
    <div class="sec">
      <p class="story">${story}</p>
      <ul class="tiles">${tile(lv, `${lu} of water`)}${tile(cv, `${cu} of land feeds it`)}
        ${ctx.series.length ? tile(n0(mm), `mm of rain on that land since ${short(ctx.series[0].date)}`) : ''}</ul>
    </div>
    <div class="sec">
      <p class="eyebrow">Downstream</p>
      <ul class="flow">${chain.join('')}</ul>
      <p class="note">Distances are along the path the water takes. Tap a lake in the list to open it.</p>
    </div>
    ${fold('Rain', 's-rain')}
    ${fold('Rooftop harvest', 's-harvest')}
    <p class="note">The land that feeds a lake is called its catchment. It is the dashed outline on the map.</p>`;
  body.querySelectorAll('[data-lake]').forEach((b) => b.addEventListener('click', () => ctx.open(b.dataset.lake)));
  rainSection($('s-rain'), ctx.series, harvestSection($('s-harvest'), roof.total_roof_m2 || 0, roof.n_buildings || 0, 'lake'), 'lake');
  body.scrollTop = 0;
}

// ---- a spot that reaches a river without passing a lake, or outside the area ----
export function renderSpot(spot, cell) {
  const body = $('panel-body');
  if (!cell) {
    head('This spot', 'Outside the map', '');
    body.innerHTML = '<div class="sec"><p class="story">This map covers only the Hyderabad metropolitan area (HMDA).</p></div>';
    return;
  }
  head('Rain falling here flows to', cell.river ? `the ${cell.river}` : 'no lake or river found', '');
  body.innerHTML = `<div class="sec"><p class="story">${cell.river
    ? `It reaches the <b>${esc(cell.river)}</b>${cell.toRiver ? ` after ${dist(cell.toRiver)}` : ''} without passing through a lake.`
    : 'No lake or river was found downhill of this spot.'}</p></div>`;
}

function fmtTime(s) {
  const d = new Date(s);
  return isNaN(d) ? s : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
