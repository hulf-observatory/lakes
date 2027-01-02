// A lake's story as one designed A4 page, made on the person's device: the page is drawn on a canvas (so it looks
// the same in every browser) and wrapped as a one-page PDF file with two links. Nothing is sent anywhere.
//   d = { title, where, part (a line of warning, or ''), made, map (canvas or image, or null), key: [[kind, label]], nums: [[value, unit, label]],
//         left: [{ h, rows: [[k, v]], flow: [[name, dist, kind]], note }], right: [...same, or { h, bars: [labels, values] }],
//         spot: [lon, lat] of the lake for the key map, sources, disclaimer, url, sheetUrl, time, forWhom (the email address the PDF was asked with) }

import { HMDA, ORR, MUSI, LAKES } from './key-map-lines.js';

const MM = 8;                                   // canvas dots per millimetre (about 200 dpi)
const W = 210, H = 297, L = 15, R = 195, T = 14;
const INK = '#111827', TEXT2 = '#374151', MUTED = '#6B7280', LINE = '#E5E7EB';
const PT = 0.3528;                              // one point in millimetres
const font = (w, pt) => `${w} ${pt * PT}px Lato, "Helvetica Neue", Arial, sans-serif`;

function wrap(g, text, width) {
  const out = []; let line = '';
  for (const w of String(text).split(/\s+/)) {
    const t = line ? `${line} ${w}` : w;
    if (line && g.measureText(t).width > width) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}
// text in a box: returns the y below it
function para(g, text, x, y, width, { w = 400, pt = 9.5, color = INK, lead = 1.4, align = 'left' } = {}) {
  g.font = font(w, pt); g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic';
  const lh = pt * PT * lead;
  for (const ln of wrap(g, text, width)) { y += lh; g.fillText(ln, align === 'right' ? x + width : x, y - lh * 0.22); }
  return y;
}
const rule = (g, x1, x2, y, color = LINE, lw = 0.2) => { g.strokeStyle = color; g.lineWidth = lw; g.beginPath(); g.moveTo(x1, y); g.lineTo(x2, y); g.stroke(); };
function heading(g, text, x, y, width) {
  g.font = font(900, 8); g.fillStyle = MUTED; g.textAlign = 'left';
  try { g.letterSpacing = '0.3px'; } catch { /* older browsers: no spacing */ }
  g.fillText(String(text).toUpperCase(), x, y + 3, width);
  try { g.letterSpacing = '0px'; } catch { /* */ }
  return y + 5.2;
}
function rows(g, list, x, y, width) {
  for (const [k, v] of list) {
    if (v == null || v === '') continue;
    g.font = font(700, 9.5); const vw = Math.min(g.measureText(v).width, width * 0.6);
    const y2 = para(g, k, x, y + 0.6, width - vw - 3, { pt: 9.5, color: INK });
    g.font = font(700, 9.5); g.fillStyle = INK; g.textAlign = 'right'; g.fillText(v, x + width, y + 0.6 + 9.5 * PT * 1.4 * 0.78, width * 0.6);
    y = y2 + 1.1; rule(g, x, x + width, y); y += 0.4;
  }
  return y;
}
// one way down the page: an arrow into every row that water reaches from the row above
function flow(g, list, x, y, width) {
  const ax = x + 1.4;
  list.forEach(([name, dist, kind], i) => {
    const c = kind === 'river' ? '#EA580C' : '#3F76B0';
    if (i && list[i - 1][2] !== 'none') { g.strokeStyle = c; g.fillStyle = c; g.lineWidth = 0.35; g.beginPath(); g.moveTo(ax, y + 0.5); g.lineTo(ax, y + 3.4); g.stroke();
      g.beginPath(); g.moveTo(ax - 1, y + 3); g.lineTo(ax + 1, y + 3); g.lineTo(ax, y + 4.7); g.closePath(); g.fill(); }
    g.font = font(kind === 'here' ? 700 : 400, 9.5); g.fillStyle = kind === 'up' || kind === 'none' || kind === 'more' ? TEXT2 : INK; g.textAlign = 'left'; g.fillText(name, x + 4.5, y + 4, width - (dist ? 26 : 5));
    if (dist) { g.textAlign = 'right'; g.fillText(dist, x + width, y + 4); }
    y += 5.7; rule(g, x + 4.5, x + width, y); y += 0.4;
  });
  return y;
}
function bars(g, labels, values, colours, x, y, width) {
  const h = 26, n = values.length, bw = width / n, max = Math.max(...values, 1e-9);
  values.forEach((v, i) => {
    const bh = v / max * (h - 5), bx = x + i * bw + 0.7;
    g.fillStyle = colours[i] || '#CB181D'; g.fillRect(bx, y + h - bh, bw - 1.4, Math.max(bh, 0.15));
    g.font = font(400, 7); g.fillStyle = TEXT2; g.textAlign = 'center';
    g.fillText(v >= 10 ? v.toFixed(0) : v.toFixed(1), bx + (bw - 1.4) / 2, y + h - bh - 1);
    g.fillStyle = MUTED; g.fillText(labels[i], bx + (bw - 1.4) / 2, y + h + 3.2);
  });
  rule(g, x, x + width, y + h, '#D1D5DB');
  return y + h + 5.5;
}
function column(g, blocks, x, y, width, colours) {
  for (const b of blocks) {
    if (!b) continue;
    y = heading(g, b.h, x, y, width);
    if (b.bars) y = bars(g, b.bars[0], b.bars[1], colours, x, y, width);
    if (b.rows) y = rows(g, b.rows, x, y, width);
    if (b.flow) y = flow(g, b.flow, x, y + 0.8, width);
    if (b.note) y = para(g, b.note, x, y + 0.6, width, { pt: 7.5, color: MUTED });
    y += 4.2;
  }
  return y;
}

// where the lake is: the HMDA boundary, the Outer Ring Road, the Musi, the two reservoirs, Hussain Sagar and a red dot, in a white box whose top right corner is x, y
function keyMap(g, spot, xr, y) {
  const w = 28, h = 34, foot = 8.5, x = xr - w, kx = Math.cos(17.4 * Math.PI / 180);
  const pts = [...HMDA, spot], x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
  const s = Math.min((w - 3) / ((x1 - x0) * kx), (h - foot - 1.5) / (y1 - y0));
  const at = ([a, b]) => [x + w / 2 + (a - (x0 + x1) / 2) * kx * s, y + 1.5 + (h - foot - 1.5) / 2 - (b - (y0 + y1) / 2) * s];
  const shape = (ring) => { g.beginPath(); ring.forEach((p, i) => { const q = at(p); if (i) g.lineTo(...q); else g.moveTo(...q); }); g.closePath(); };
  g.fillStyle = '#fff'; g.fillRect(x, y, w, h); g.strokeStyle = LINE; g.lineWidth = 0.25; g.strokeRect(x, y, w, h);
  shape(HMDA); g.fillStyle = '#F3F4F6'; g.fill(); g.strokeStyle = INK; g.lineWidth = 0.25; g.stroke();
  shape(ORR); g.strokeStyle = '#9CA3AF'; g.lineWidth = 0.5; g.stroke();
  g.fillStyle = g.strokeStyle = '#3F76B0'; g.lineWidth = 0.3; for (const r of MUSI) { shape(r); g.fill(); g.stroke(); }
  g.lineWidth = 0.1; for (const r of LAKES) { shape(r); g.fill(); g.stroke(); }
  g.beginPath(); g.arc(...at(spot), 1, 0, 7); g.fillStyle = '#CB181D'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 0.3; g.stroke();
  g.font = font(400, 6); g.fillStyle = TEXT2; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  let kxp = x + 1.5, ky = y + h - 4.4;
  for (const [c, lw, t] of [[INK, 0.25, 'HMDA'], ['#9CA3AF', 0.5, 'Ring Road'], ['#3F76B0', 0.6, 'Musi and main lakes']]) {
    if (lw === 0.6) { kxp = x + 1.5; ky += 3; } g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(kxp, ky - 0.7); g.lineTo(kxp + 2.4, ky - 0.7); g.stroke();
    g.fillText(t, kxp + 3.1, ky); kxp += 3.1 + g.measureText(t).width + 1.8; }
}

// the page as a canvas; also returns where the two links sit (in mm from the top left)
export async function drawPage(d, colours = []) {
  await Promise.all(['400', '700', '900'].map((w) => document.fonts.load(`${w} 12px Lato`))).catch(() => {});
  const cv = document.createElement('canvas'); cv.width = W * MM; cv.height = H * MM;
  const g = cv.getContext('2d'); g.scale(MM, MM);
  let links = [];
  // the page is drawn with a tall map first; if the columns then reach the foot it is drawn again with a shorter one
  const render = (mh) => {
  links = [];
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);

  // top line
  g.font = `700 ${11 * PT}px Outfit, Lato, Arial, sans-serif`; g.fillStyle = INK; g.textAlign = 'left'; g.fillText('Lake factsheet', L, T + 3.4);
  g.font = font(400, 8.5); g.fillStyle = MUTED; g.textAlign = 'right'; g.fillText(`Lake Atlas, Hyderabad Urban Observatory · made on ${d.made}`, R, T + 3.4);
  rule(g, L, R, T + 6, INK, 0.6);

  // name and place
  let y = para(g, d.title, L, T + 9, R - L, { w: 900, pt: 26, lead: 1.15 });
  if (d.where) y = para(g, d.where, L, y + 0.5, R - L, { pt: 10.5, color: TEXT2 });
  if (d.part) y = para(g, d.part, L, y + 1, R - L, { w: 700, pt: 9, color: '#8F3212' });
  y += 3;

  // map: the picture is cut to the frame's shape from its middle
  g.fillStyle = '#F3F4F6'; g.fillRect(L, y, R - L, mh);
  if (d.map && d.map.width) {
    const sw = d.map.width, sh = d.map.height, fr = (R - L) / mh;
    const cw = Math.min(sw, sh * fr), ch = cw / fr;
    g.drawImage(d.map, (sw - cw) / 2, (sh - ch) / 2, cw, ch, L, y, R - L, mh);
  }
  g.strokeStyle = LINE; g.lineWidth = 0.25; g.strokeRect(L, y, R - L, mh);
  if (d.spot) keyMap(g, d.spot, R - 1.5, y + 1.5);
  y += mh + 4.4;
  let kx = L;
  for (const [kind, label] of d.key || []) {
    if (kind === 'lake') { g.fillStyle = '#3F76B0'; g.fillRect(kx, y - 2.3, 4.6, 2.4); g.strokeStyle = INK; g.lineWidth = 0.35; g.strokeRect(kx, y - 2.3, 4.6, 2.4); }
    else if (kind === 'catch') { g.fillStyle = '#D5E2F0'; g.fillRect(kx, y - 2.3, 4.6, 2.4); g.strokeStyle = INK; g.lineWidth = 0.3; g.setLineDash([0.8, 0.6]); g.strokeRect(kx, y - 2.3, 4.6, 2.4); g.setLineDash([]); }
    else { g.strokeStyle = kind === 'bund' ? '#8F3212' : '#123F70'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(kx, y - 1.1); g.lineTo(kx + 4.6, y - 1.1); g.stroke(); }
    g.font = font(400, 8); g.fillStyle = TEXT2; g.textAlign = 'left'; g.fillText(label, kx + 6, y);
    kx += 6 + g.measureText(label).width + 6;
  }
  y += 4;

  // the big numbers
  const nums = (d.nums || []).slice(0, 4);
  if (nums.length) {
    const cw = (R - L) / nums.length, top = y;
    rule(g, L, R, top);
    let bottom = top;
    nums.forEach(([v, u, t], i) => {
      const x = L + i * cw + (i ? 3 : 0);
      g.font = font(900, 20); g.fillStyle = INK; g.textAlign = 'left'; g.fillText(v, x, top + 9.6);
      const vw = g.measureText(v).width;
      g.font = font(700, 10); g.fillText(u, x + vw + 1.2, top + 9.6);
      bottom = Math.max(bottom, para(g, t, x, top + 11, cw - 6, { pt: 8, color: MUTED, lead: 1.35 }));
    });
    bottom += 2.6;
    for (let i = 1; i < nums.length; i++) { g.strokeStyle = LINE; g.lineWidth = 0.2; g.beginPath(); g.moveTo(L + i * cw, top); g.lineTo(L + i * cw, bottom); g.stroke(); }
    rule(g, L, R, bottom);
    y = bottom + 5;
  }

  // two columns
  const gap = 10, cw = (R - L - gap) / 2;
  const end = Math.max(column(g, d.left || [], L, y, cw, colours), column(g, d.right || [], L + cw + gap, y, cw, colours));

  // foot, built up from the bottom edge
  g.font = font(400, 7);
  const fw = R - L, lh = 7 * PT * 1.4;
  const src = wrap(g, `${d.sheetUrl ? 'Other sources.' : 'Sources.'} ${d.sources}`, fw), dis = wrap(g, `Disclaimer. ${d.disclaimer}`, fw);
  const whom = d.forWhom ? wrap(g, `Made on ${d.made}, ${d.time}, for ${d.forWhom}`, fw) : [];
  const sheetH = d.sheetUrl ? 8.5 * PT * 1.4 + 1.6 : 0;                 // the lake's own sheet leads the sources, larger and bold
  let fy = H - 11 - (src.length + dis.length + 1 + whom.length) * lh - 2 - sheetH;
  const footTop = fy - 4;
  rule(g, L, R, fy - 2);
  const lines = (list, boldWord) => list.forEach((ln, i) => {
    fy += lh; g.font = font(400, 7); g.fillStyle = MUTED; g.textAlign = 'left';
    if (!i) { g.font = font(700, 7); g.fillStyle = TEXT2; g.fillText(boldWord, L, fy - 0.5); const bw = g.measureText(`${boldWord} `).width;
      g.font = font(400, 7); g.fillStyle = MUTED; g.fillText(ln.slice(boldWord.length + 1), L + bw, fy - 0.5); }
    else g.fillText(ln, L, fy - 0.5);
  });
  const link = (label, text, url, pt = 7, w = 400) => { const h = pt * PT * 1.4; fy += h; g.font = font(w, pt); g.fillStyle = w > 400 ? INK : MUTED; g.textAlign = 'left'; g.fillText(label, L, fy - 0.5);
    const lw = g.measureText(label).width; g.fillStyle = '#123F70';
    if (g.measureText(text).width > fw - lw) { while (g.measureText(`${text}…`).width > fw - lw) text = text.slice(0, -1); text += '…'; }   // the link keeps the whole address
    g.fillText(text, L + lw, fy - 0.5);
    links.push({ url, x: L + lw, y: fy - h, w: g.measureText(text).width, h }); };
  if (d.sheetUrl) { link('Source, HMDA\u2019s sheet for this lake: ', d.sheetUrl.replace(/^https?:\/\//, '').slice(0, 110), d.sheetUrl, 8.5, 700); fy += 1.6; }
  lines(src, d.sheetUrl ? 'Other sources.' : 'Sources.');
  fy += 1; lines(dis, 'Disclaimer.'); fy += 1;
  link('This lake in the Lake Atlas: ', d.url.replace(/^https?:\/\//, ''), d.url);
  for (const ln of whom) { fy += lh; g.font = font(400, 7); g.fillStyle = MUTED; g.textAlign = 'left'; g.fillText(ln, L, fy - 0.5, fw); }
  return end - 4.2 - footTop;                                       // more than 0: the columns ran into the foot
  };
  const over = render(84);
  if (over > 0) render(Math.max(46, 84 - over - 1));
  return { canvas: cv, links };
}

// a one-page PDF around a JPEG of the page, with the links
export async function pagePdf(cv, links = [], title = 'Lake factsheet') {
  const jpg = new Uint8Array(await new Promise((res) => cv.toBlob((b) => b.arrayBuffer().then(res), 'image/jpeg', 0.9)));
  const enc = new TextEncoder(), parts = [], offs = [];
  let len = 0;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body, stream) => { offs[n] = len; put(`${n} 0 obj\n${body}\n`); if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); } put('endobj\n'); };
  const PW = 595.28, PH = 841.89, k = PW / W;                      // points; mm to points
  const safe = (s) => String(s).replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7E]/g, '');
  put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const annots = links.map((_, i) => `${6 + i} 0 R`).join(' ');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /P 4 0 R >> >> /Contents 5 0 R /Annots [${annots}] >>`);
  obj(4, `<< /Type /XObject /Subtype /Image /Width ${cv.width} /Height ${cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>`, jpg);
  const content = `q ${PW} 0 0 ${PH} 0 0 cm /P Do Q`;
  obj(5, `<< /Length ${content.length} >>`, content);
  links.forEach((l, i) => obj(6 + i, `<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${(l.x * k).toFixed(1)} ${(PH - (l.y + l.h) * k).toFixed(1)} ${((l.x + l.w) * k).toFixed(1)} ${(PH - l.y * k).toFixed(1)}] /A << /S /URI /URI (${safe(l.url)}) >> >>`));
  const info = 6 + links.length;
  obj(info, `<< /Title (${safe(title)}) /Creator (Lake Atlas, Hyderabad Urban Observatory) >>`);
  const xref = len;
  put(`xref\n0 ${info + 1}\n0000000000 65535 f \n${offs.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  put(`trailer\n<< /Size ${info + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
