#!/usr/bin/env node
// Headless check for the Lake Atlas. No npm deps: drives Google Chrome over the DevTools protocol with Node's
// built-in WebSocket (Node 22+), like maps/check/check.mjs.
//
//   node check/check.mjs                         # starts dev-server.py on 8128, local data
//   node check/check.mjs --url http://127.0.0.1:8127/        # an already running server
//   node check/check.mjs --url https://hyderabad.urbanobservatory.in/lakes/   # the live site
//   node check/check.mjs --shots DIR             # also write screenshots to DIR
//
// Fails (exit 1) on console errors, uncaught exceptions, failed or >= 400 requests, the page not reaching its
// ready state, or a step whose cards are not what they should be.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const argv = process.argv.slice(2);
const arg = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const BASE = arg('--url') || 'http://127.0.0.1:8128/';
const SHOTS = arg('--shots');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const procs = [];
process.on('exit', () => procs.forEach((p) => { try { p.kill(); } catch { /* */ } }));

async function waitHttp(url, ms = 15000) {
  const t = Date.now();
  while (Date.now() - t < ms) { try { const r = await fetch(url); if (r.ok) return; } catch { /* */ } await sleep(200); }
  throw new Error('timeout waiting for ' + url);
}

if (!arg('--url')) {
  procs.push(spawn('python3', ['dev-server.py', '--port', '8128'], { cwd: ROOT, stdio: 'ignore' }));
  await waitHttp(BASE + 'index.html');
}
if (!existsSync(CHROME)) { console.error('Chrome not found at', CHROME); process.exit(2); }
const dbg = 9300 + Math.floor(Math.random() * 500);
procs.push(spawn(CHROME, ['--headless=new', `--remote-debugging-port=${dbg}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'lk-chrome-'))}`,
  '--no-first-run', '--no-default-browser-check', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' }));
await waitHttp(`http://127.0.0.1:${dbg}/json/version`);
const targets = await (await fetch(`http://127.0.0.1:${dbg}/json/list`)).json();
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));

let seq = 0; const pending = new Map(); const handlers = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
  else if (m.method) handlers.forEach((h) => h(m));
});
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};

const problems = [];
const reqs = new Map();
handlers.push((m) => {
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console: ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  if (m.method === 'Network.requestWillBeSent') reqs.set(m.params.requestId, m.params.request.url);
  if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) problems.push(`HTTP ${m.params.response.status} ${m.params.response.url}`);
  if (m.method === 'Network.loadingFailed' && !m.params.canceled) problems.push(`failed ${reqs.get(m.params.requestId)}: ${m.params.errorText}`);
});
await send('Runtime.enable'); await send('Network.enable'); await send('Page.enable');

async function viewport(w, h, mobile = false) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
}
async function open(qs = '') {
  await send('Page.navigate', { url: BASE + qs });
  const t = Date.now();
  while (Date.now() - t < 30000) {
    if (await evaluate("document.getElementById('loader')?.classList.contains('done') && !!window.__lakesMap && window.__lakesMap.loaded()").catch(() => false)) break;
    await sleep(300);
  }
  await sleep(1500);
}
async function shot(name) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(SHOTS, name + '.png'), Buffer.from(r.data, 'base64'));
}
const text = (id) => evaluate(`document.getElementById('${id}').innerText`);
const cards = () => evaluate("[...document.querySelectorAll('#steps .step')].map((s) => s.dataset.k).join()");
// textContent, not innerText: only one card shows at a time and innerText of a hidden card is empty
const card = (k) => evaluate(`(document.querySelector('#steps .step[data-k="${k}"]')?.textContent || '').replace(/\\s+/g, ' ')`);
const toCard = async (k, off = 0) => { await evaluate(`(() => { const s = document.querySelector('#steps .step[data-k="${k}"]'); scrollTo(0, s.getBoundingClientRect().top + scrollY - innerHeight * 0.35 + ${off}); })()`); await sleep(2500); };
function expect(step, cond, detail) { if (!cond) problems.push(`${step}: ${detail}`); else console.log('ok  ', step); }

// 1. the main page: HMDA's story, with the search box in its first card
await viewport(1440, 900);
await open('');
expect('main page cards', (await cards()) === 'c-lakes,c-rain,c-harvest,c-elev,c-drains,c-xlake,c-inlakes,c-xcatch,c-built,c-end', await cards());
expect('main page lake count', /4,531\s*lakes/.test(await card('c-lakes')), (await card('c-lakes')).slice(0, 120));
expect('main page rain', /\d+(\.\d)? ?mm/.test(await card('c-rain')), (await card('c-rain')).slice(0, 200));
expect('search box in its card', await evaluate("!!document.querySelector('#search-slot #ps-input')"), 'not there');
expect('main page not in the dark frame', await evaluate("!document.body.classList.contains('story')"), 'story class set');
expect('main page built-up', /of the catchment area is built-up/.test(await card('c-built')), (await card('c-built')).slice(0, 160));
expect('Story mode: scroll is for the cards, map still drags', await evaluate("!window.__lakesMap.scrollZoom.isEnabled() && window.__lakesMap.dragPan.isEnabled() && /Scroll for the story/.test(document.getElementById('guide').textContent)"), 'gestures');
await evaluate("document.querySelector('#mode [data-mode=map]').click()");
await sleep(500);
expect('Map mode: scroll zooms, cards aside', await evaluate("window.__lakesMap.scrollZoom.isEnabled() && getComputedStyle(document.getElementById('steps')).display === 'none'"), 'map not freed');
await evaluate("document.querySelector('#mode [data-mode=story]').click()");
await sleep(500);
expect('back to Story', await evaluate("getComputedStyle(document.getElementById('steps')).display !== 'none'"), 'cards not back');
await shot('1-main');
await toCard('c-elev');
expect('main page ground colours', await evaluate("window.__lakesMap.getPaintProperty('relief', 'color-relief-opacity') > 0"), 'relief hidden');
await toCard('c-built', 300);
expect('main page year badge', await evaluate("!document.getElementById('yr').hidden && +document.getElementById('yr-n').textContent > 1985"), await text('yr-n'));
await shot('2-main-built');
await toCard('c-xlake');
expect('example lake', /of its lake area shows as built-up/.test(await card('c-xlake')) && await evaluate("JSON.stringify(window.__lakesMap.getFilter('lake-sel')).includes('_')"), (await card('c-xlake')).slice(0, 120));
await shot('2b-example-lake');

// 3. a lake with an FTL sheet, lakes upstream and a chain to the river
await open('?lake=ftl_2876');
expect('lake title', /Pedda cheruvu/.test(await text('bar-name')), await text('bar-name'));
expect('lake cards', (await cards()) === 'lake,sheet,land,elev,drains,onland,trees,inside,rain,goes,river,end', await cards());
expect('lake sheet', /561\.85/.test(await card('sheet')) && await evaluate("!document.querySelector('#steps a[href*=\"hmda.gov.in\"]')"), (await card('sheet')).slice(0, 200));
expect('lake upstream', /14\s*upstream lakes drain into it/.test(await card('drains')), (await card('drains')).slice(0, 120));
expect('lake built-up', /31%\s*of the catchment is built-up/.test(await card('onland')), (await card('onland')).slice(0, 120));
expect('lake river', /to the Manjra/.test(await card('river')), (await card('river')).slice(0, 120));
expect('lake highlight', await evaluate("JSON.stringify(window.__lakesMap.getFilter('lake-sel')).includes('ftl_2876')"), 'selection filter');
await toCard('elev');
expect('ground colours on', await evaluate("window.__lakesMap.getPaintProperty('relief', 'color-relief-opacity') > 0"), 'relief hidden');
await toCard('onland', 300);
// built-up goes on the map once its pieces for this view are in: give it up to 12 seconds
for (let i = 0; i < 24 && !(await evaluate("window.__lakesMap.getPaintProperty('built', 'color-relief-opacity') > 0")); i++) await sleep(500);
expect('built-up steps on', await evaluate("window.__lakesMap.getPaintProperty('built', 'color-relief-opacity') > 0 && !document.getElementById('yr').hidden"), 'built-up hidden');
await shot('3-lake');
// the built-up card is held while the page scrolls through its box: the year moves on, the card does not
{ const at = (f) => evaluate(`(() => { const h = document.querySelector('#steps .step[data-k="onland"]').parentElement, c = h.firstElementChild; scrollTo(0, h.getBoundingClientRect().top + scrollY - parseFloat(c.style.top) + (h.offsetHeight - c.offsetHeight) * ${f}); })()`);
  const where = () => evaluate(`Math.round(document.querySelector('#steps .step[data-k="onland"]').getBoundingClientRect().top) + '|' + document.getElementById('yr-n').textContent`);
  await at(0.1); await sleep(600); const a = await where(); await at(0.9); await sleep(600); const b = await where();
  expect('built-up card is held', a.split('|')[0] === b.split('|')[0] && a.split('|')[1] !== '2026' && b.split('|')[1] === '2026', `${a} then ${b}`); }
await toCard('trees');
expect('trees on their own card', await evaluate("window.__lakesMap.getLayoutProperty('trees', 'visibility') === 'visible' && window.__lakesMap.getPaintProperty('built', 'color-relief-opacity') === 0") && /12%\s*of the catchment is under trees/.test(await card('trees')), (await card('trees')).slice(0, 120));
await toCard('inside');
expect('percentage first', /^Lake area\s*[\d.]+%\s*of the lake area shows as built-up/.test(await card('inside')), (await card('inside')).slice(0, 120));
expect('trees off again', await evaluate("window.__lakesMap.getLayoutProperty('trees', 'visibility') === 'none'"), 'trees still showing');
expect('story bar', await evaluate("!!document.querySelector('#storybar #sb-menu #btn-sitemenu') && /All lakes/.test(document.getElementById('back').textContent) && document.getElementById('sb-home').href.endsWith('urbanobservatory.in/')"), 'back, home or menu missing');
expect('get the data', await evaluate("document.querySelector('#steps .getdata a').href.endsWith('/data/request/?layer=lakes_tanks,natural_drainage,catchments_small,catchments_fine,elevation_terrain')"), 'link');
expect('pdf is asked for in the form', await evaluate("!document.querySelector('[data-act=pdf]') && [...document.querySelectorAll('#steps [data-k=end] a')].some((a) => a.href.endsWith('/data/request/?lake=ftl_2876'))"), 'link');
expect('map tools in a lake story', await evaluate("getComputedStyle(document.getElementById('tools')).display !== 'none'"), 'tools hidden');
await evaluate("document.getElementById('btn-layers').click()");
await sleep(300);
expect('layers card', await evaluate("!document.getElementById('layers').hidden"), 'did not open');
await shot('4-layers');
await evaluate("document.getElementById('back').click()");
await sleep(2000);
expect('All lakes', await evaluate("!document.body.classList.contains('story') && location.search === ''"), await evaluate('location.search'));
await evaluate('history.back()');
await sleep(2500);
expect('browser Back reopens the lake', await evaluate("document.body.classList.contains('story') && location.search === '?lake=ftl_2876'"), await evaluate('location.search'));

// 4. a lake without an FTL sheet
await open('?lake=oc_54563_2598');
expect('no-sheet lake cards', (await cards()) === 'lake,land,elev,drains,onland,trees,inside,rain,goes,river,end', await cards());
expect('no-sheet wording', /not an FTL boundary/.test(await card('lake')), (await card('lake')).slice(0, 200));

// 4b. a lake whose catchment crosses the HMDA line: the message at the top, and the percentage over the part inside
expect('no message on a lake inside HMDA', !(await card('lake')).includes('inside the HMDA area'), (await card('lake')).slice(0, 200));
await open('?lake=oc_54856_2783');
expect('part-inside message', (await card('lake')).includes('Only 61% of this lake'), (await card('lake')).slice(0, 200));
expect('part-inside built-up', (await card('onland')).includes('of the catchment inside HMDA is built-up'), (await card('onland')).slice(0, 160));

// 4c. the emailed link: only the "Building your PDF" box, the PDF downloads by itself, and the address loses the token.
// The token here is made up: our server's answer (whose link it is) is given by the check itself, set before the page opens.
const early = await send('Page.addScriptToEvaluateOnNewDocument', { source: "{ const oc = URL.createObjectURL; URL.createObjectURL = (b) => { if (b.type === 'application/pdf') window.__pdf = b; return oc.call(URL, b); }; const ck = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__pdfName = this.download; else ck.call(this); }; const f = window.fetch; window.fetch = (u, o) => (String(u).endsWith('/for') ? Promise.resolve(new Response(JSON.stringify({ lake: 'ftl_2876', email: 'check@example.org' }))) : f(u, o)); }" });
await open(`?lake=ftl_2876&pdf=1#pdf=${'x'.repeat(32)}`);
expect('pdf box covers the page', await evaluate("document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('#pdfbox') !== null && !location.hash.includes('pdf')"), 'box');
for (let i = 0; i < 80 && !(await evaluate('!!window.__pdfName')); i++) await sleep(500);
expect('pdf', await evaluate("(async () => window.__pdf && window.__pdf.size > 100000 && window.__pdfName === 'Pedda-cheruvu-lake-factsheet.pdf' && document.getElementById('pdfbox').dataset.state === 'done' && new TextDecoder().decode(await window.__pdf.slice(0, 8).arrayBuffer()) === '%PDF-1.4')()"), await evaluate("String(window.__pdf && window.__pdf.size) + ' ' + window.__pdfName"));
await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: early.identifier });

// 4d. a lake opened from the main page loads fully and the map comes to rest (moving dashes once kept it loading for ever)
await open('?rest=1');
await evaluate("window.__rest = null; history.pushState(null, '', '?lake=ftl_2308'); const t0 = performance.now(); window.__lakesMap.once('idle', () => { window.__rest = Math.round(performance.now() - t0); }); dispatchEvent(new PopStateEvent('popstate'))");
for (let i = 0; i < 80 && (await evaluate('window.__rest')) === null; i++) await sleep(250);
expect('the map comes to rest with a lake open', (await evaluate('window.__rest')) !== null && await evaluate("!!window.__lakesMap.getLayer('path-arrows')"), 'still loading after 20 s');

// 5. a spot: the map click path (grid lookup → lake)
await open('?pt=78.4500,17.4200');
expect('spot', /flows (into|to)/i.test(await evaluate("document.querySelector('#steps .step .eyebrow').innerText")) || /Outside/.test(await evaluate("document.querySelector('#steps .step h2').innerText")), await cards());
await shot('5-spot');

// 6. About
await open('');
await evaluate("document.getElementById('btn-about').click()");
await sleep(300);
expect('about', await evaluate("!document.getElementById('about').hidden"), 'did not open');

// 7. phone
await viewport(375, 812, true);
await open('');
expect('phone main page no sideways scroll', await evaluate('document.documentElement.scrollWidth <= innerWidth'), 'scrolls sideways');
await shot('6-phone-main');
await open('?lake=ftl_2876');
expect('phone lake', /Pedda cheruvu/.test(await text('bar-name')), await text('bar-name'));
for (const k of ['sheet', 'onland', 'trees', 'rain', 'end']) { await toCard(k); expect(`phone ${k} no sideways scroll`, await evaluate('document.documentElement.scrollWidth <= innerWidth'), 'scrolls sideways'); }
await shot('7-phone-lake');

if (problems.length) { console.log('\nPROBLEMS'); for (const p of [...new Set(problems)]) console.log(' -', p); process.exit(1); }
console.log('\nall good');
process.exit(0);
