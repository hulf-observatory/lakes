// The rain and rooftop-harvest sections of a card: rain as a calendar (IMD's categories in the blue ramp), and a date
// range shared by the rain figures and the harvest. The cards themselves are built in story.js.
import { RUNOFF } from '../config.js';
import { stats } from './rain.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const n0 = (v) => (v == null ? '—' : Math.round(v).toLocaleString('en-IN'));
const d1 = (v) => (v == null ? '—' : v.toFixed(1));
const area = (m2) => (!m2 ? '—' : m2 >= 1e6 ? `${(m2 / 1e6).toFixed(2)} km²` : m2 >= 1e4 ? `${(m2 / 1e4).toFixed(1)} ha` : `${n0(m2)} m²`);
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
  const key = `<div class="ckey"><span><i style="background:#F3F4F6"></i>none</span>${CATS.map(([, c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div>`;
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
export function rainSection(host, series, onRange, scope) {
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
    host.querySelector('[data-o=cap]').textContent = `Rain ${scope === 'lake' ? 'on the land that feeds the lake' : 'across HMDA, station average'}, ${short(a)} to ${fmt(b)} (${st.days} days)`;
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

const TANKER_L = 5000;
export function harvestSection(host, roofM2, buildings, scope, part = false) {   // part: only the land inside HMDA is counted
  return (series, a, b) => {
    const mm = series.reduce((s, r) => s + r.mm, 0);
    const lit = roofM2 * mm * RUNOFF, L = litres(lit);           // 1 mm of rain on 1 sq m is 1 litre
    const t = lit / TANKER_L;                                    // loads of a 5,000-litre (5 kL) water tanker
    const T = t >= 1e7 ? `${(t / 1e7).toFixed(2)} crore` : t >= 1e5 ? `${(t / 1e5).toFixed(1)} lakh` : n0(t);
    host.innerHTML = `<p class="eyebrow">Rooftop rainwater harvesting</p>
      <div class="big">${L ? `${T}<small>water tankers of 5,000 litres</small>` : '—'}</div>
      <p class="cap">${L ? `Could be collected from the roofs ${scope === 'lake' ? (part ? 'on the part of the catchment inside HMDA' : 'on the land that feeds the lake') : 'across HMDA'} from ${d1(mm)} mm of rain, ${short(a)} to ${fmt(b)}` : 'No rain in these dates'}</p>
      <ul class="rows">${L ? row('Water', `${L[0]} ${L[1]}`) : ''}${row('Rooftop area', area(roofM2))}${row('Buildings', n0(buildings))}${row('Runoff coefficient', RUNOFF)}</ul>
      <p class="note">Rooftop area × rain × ${RUNOFF}, divided by 5,000 litres (a 5 kL tanker). Buildings from Overture Maps.</p>`;
  };
}
