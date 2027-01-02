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
const card = (k) => evaluate(`document.querySelector('#steps .step[data-k="${k}"]')?.innerText || ''`);
const toCard = async (k, off = 0) => { await evaluate(`(() => { const s = document.querySelector('#steps .step[data-k="${k}"]'); scrollTo(0, s.getBoundingClientRect().top + scrollY - innerHeight * 0.35 + ${off}); })()`); await sleep(2500); };
function expect(step, cond, detail) { if (!cond) problems.push(`${step}: ${detail}`); else console.log('ok  ', step); }

// 1. the city page: floating cards, the map free
await viewport(1440, 900);
await open('');
expect('city cards', (await cards()) === 'home,search,rain,harvest', await cards());
expect('city lake count', /4,531\s*lakes/.test(await card('home')), (await card('home')).slice(0, 120));
expect('city rain', /\d+(\.\d)? ?mm/.test(await card('rain')), (await card('rain')).slice(0, 200));
expect('search box in its card', await evaluate("!!document.querySelector('#search-slot #ps-input')"), 'not there');
expect('city not a story', await evaluate("!document.body.classList.contains('story')"), 'story class set');
await shot('1-city');

// 2. the city's story
await evaluate("document.querySelector('[data-act=city]').click()");
await sleep(3000);
expect('city story address', await evaluate("location.search === '?story=city'"), await evaluate('location.search'));
expect('city story cards', (await cards()) === 'c-lakes,c-elev,c-drains,c-built,c-rain,c-harvest,c-end', await cards());
expect('city story built-up', /of the region is built-up/.test(await card('c-built')), (await card('c-built')).slice(0, 160));
await toCard('c-built', 300);
expect('city story year badge', await evaluate("!document.getElementById('yr').hidden && +document.getElementById('yr-n').textContent > 1985"), await text('yr-n'));
await shot('2-city-story');
await evaluate('history.back()');
await sleep(2000);
expect('browser Back closes the story', await evaluate("!document.body.classList.contains('story') && location.search === ''"), await evaluate('location.search'));

// 3. a lake with an FTL sheet, lakes upstream and a chain to the river
await open('?lake=ftl_2876');
expect('lake title', /Pedda cheruvu/.test(await text('bar-name')), await text('bar-name'));
expect('lake cards', (await cards()) === 'lake,sheet,land,elev,drains,onland,inside,rain,goes,river,end', await cards());
expect('lake sheet', /561\.85/.test(await card('sheet')) && /Open the HMDA sheet/.test(await card('sheet')), (await card('sheet')).slice(0, 200));
expect('lake upstream', /14\s*lakes further up drain into it/.test(await card('drains')), (await card('drains')).slice(0, 120));
expect('lake built-up', /31%\s*of that land is built-up/.test(await card('onland')), (await card('onland')).slice(0, 120));
expect('lake river', /to the Manjra/.test(await card('river')), (await card('river')).slice(0, 120));
expect('lake highlight', await evaluate("JSON.stringify(window.__lakesMap.getFilter('lake-sel')).includes('ftl_2876')"), 'selection filter');
await toCard('elev');
expect('ground colours on', await evaluate("window.__lakesMap.getPaintProperty('relief', 'color-relief-opacity') > 0"), 'relief hidden');
await toCard('onland', 300);
expect('built-up steps on', await evaluate("window.__lakesMap.getPaintProperty('built-0', 'raster-opacity') > 0 && !document.getElementById('yr').hidden"), 'built-up hidden');
await shot('3-lake');
await evaluate("document.getElementById('explore').click()");
await sleep(800);
expect('explore map', await evaluate("document.body.classList.contains('free') && getComputedStyle(document.getElementById('tools')).display !== 'none' && getComputedStyle(document.getElementById('back')).display !== 'none'"), 'map not freed');
await evaluate("document.getElementById('btn-layers').click()");
await sleep(300);
expect('layers card', await evaluate("!document.getElementById('layers').hidden"), 'did not open');
await shot('4-explore');
await evaluate("document.getElementById('back').click()");
await sleep(2000);
expect('back to the city', await evaluate("!document.body.classList.contains('story') && location.search === ''"), await evaluate('location.search'));

// 4. a lake without an FTL sheet
await open('?lake=oc_54563_2598');
expect('no-sheet lake cards', (await cards()) === 'lake,land,elev,drains,onland,inside,rain,goes,river,end', await cards());
expect('no-sheet wording', /not an FTL boundary/.test(await card('lake')), (await card('lake')).slice(0, 200));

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
expect('phone city no sideways scroll', await evaluate('document.documentElement.scrollWidth <= innerWidth'), 'scrolls sideways');
await shot('6-phone-city');
await open('?lake=ftl_2876');
expect('phone lake', /Pedda cheruvu/.test(await text('bar-name')), await text('bar-name'));
for (const k of ['sheet', 'onland', 'rain', 'end']) { await toCard(k); expect(`phone ${k} no sideways scroll`, await evaluate('document.documentElement.scrollWidth <= innerWidth'), 'scrolls sideways'); }
await shot('7-phone-lake');

if (problems.length) { console.log('\nPROBLEMS'); for (const p of [...new Set(problems)]) console.log(' -', p); process.exit(1); }
console.log('\nall good');
process.exit(0);
