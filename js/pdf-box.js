// The emailed lake factsheet link (/lakes/?lake=<id>#pdf=<the link's token>) opens this box and not the page: it says
// the PDF is being built, the PDF downloads by itself, and the atlas stays covered. The map
// underneath is still drawn, as the PDF needs its picture. index.html shows the box at once; this file runs it.
// The address loses the token straight away, so it is not shared on.
const $ = (id) => document.getElementById(id);
const FORM = 'https://hyderabad.urbanobservatory.in/data/request/?lake=';
const TOKEN = location.hash.match(/^#pdf=([A-Za-z0-9_-]{20,64})$/)?.[1] || '';
const LAKE = new URLSearchParams(location.search).get('lake');
export const PDF_FOR = TOKEN ? LAKE : null;
if (/^#pdf=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
// local preview: ?api=local talks to the server running on this computer
const API = `${/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /[?&]api=local\b/.test(location.search) ? 'http://127.0.0.1:8091' : 'https://api.urbanobservatory.in'}/contribute/data/get/`;

let state = 'building', url = '', file = '';
function show(next, title, text) {
  state = next;
  $('pdfbox').dataset.state = next;
  $('pdfbox-title').textContent = title;
  $('pdfbox-text').innerHTML = text;
}
export const say = (text) => { if (state === 'building') $('pdfbox-step').textContent = text; };
export const name = (text) => { $('pdfbox-lake').textContent = text; };
export const fail = () => show('failed', 'The PDF could not be made', 'Check your internet connection and try again.');
const expired = () => show('expired', 'This link has expired', `Links work for 24 hours. <a href="${FORM}${encodeURIComponent(LAKE || '')}">Ask for the factsheet again</a>.`);
function save() { const a = document.createElement('a'); a.href = url; a.download = file; document.body.append(a); a.click(); a.remove(); }
export function done(blob, fileName) {
  url = URL.createObjectURL(blob); file = fileName;        // kept while the page is open, for the button
  show('done', 'Your PDF is ready', 'The download starts by itself. If it does not, press the button. After that you can close this page.');
  save();
  $('pdfbox-save').focus({ preventScroll: true });
}

// whose link it is, for the small line at the foot of the PDF → the email address, or null when there is no PDF to make
const asked = !PDF_FOR ? null : fetch(`${API}${TOKEN}/for`, { credentials: 'omit', referrerPolicy: 'no-referrer' }).then(async (r) => {
  if (r.status === 404) { expired(); return null; }
  const who = r.ok ? await r.json() : null;
  if (who?.lake !== LAKE) throw new Error(`whose link: ${r.status}`);
  return who.email;
}).catch((e) => { console.error(e); fail(); return null; });
export const forWhom = () => asked;

if (!$('pdfbox').hidden) {
  document.body.classList.add('pdfboxed');
  if (!PDF_FOR) expired();
  $('pdfbox-save').addEventListener('click', save);
  $('pdfbox-again').addEventListener('click', () => { history.replaceState(null, '', `${location.pathname}?lake=${encodeURIComponent(LAKE)}${/[?&]api=local\b/.test(location.search) ? '&api=local' : ''}#pdf=${TOKEN}`); location.reload(); });
  // never an endless wait: a minute and a half with the page in front, then "try again"
  let s = 0; const t = setInterval(() => { if (state !== 'building') clearInterval(t); else if (!document.hidden && ++s >= 90) fail(); }, 1000);
}
