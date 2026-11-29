// Demo controls for judges testing at a desk: pick a time of day, pretend
// there's a jam, skip the 2-week learning period. In the real app GPS, the
// clock and the phone's sensors do all of this; nothing here is needed.
import { L, show } from './i18n.js';
import { api } from './api.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** The most recent such weekday (today counts), so sample trips from the last two weeks stay "this week". */
function weekday(dayIndex, h, m) {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() - dayIndex + 7) % 7));
  d.setHours(h, m, 0, 0);
  return d;
}

export const PRESETS = {
  real: { label: L('Abhi ka asli time', 'अभी का असली टाइम', 'Real time now'), at: () => new Date(), from: null },
  'wed-am': { label: L('Budh 8:20 AM · ghar se', 'बुध 8:20 AM · घर से', 'Wed 8:20 AM · from home'), at: () => weekday(3, 8, 20), from: 'ghar' },
  'wed-pm': { label: L('Budh 6:35 PM · office se', 'बुध 6:35 PM · ऑफिस से', 'Wed 6:35 PM · from the office'), at: () => weekday(3, 18, 35), from: 'office' },
  'sat-am': { label: L('Shani 11:00 AM · ghar se', 'शनि 11:00 AM · घर से', 'Sat 11:00 AM · from home'), at: () => weekday(6, 11, 0), from: 'ghar' },
};

const KEY = 'saathi.demo';
function load() {
  try { return { preset: 'real', jam: false, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { preset: 'real', jam: false }; }
}
export const demo = load();
let started = Date.now();
let base = (PRESETS[demo.preset] || PRESETS.real).at();

export function saveDemo() {
  try { localStorage.setItem(KEY, JSON.stringify({ preset: demo.preset, jam: demo.jam, gps: demo.gps })); } catch {}
}

/** The app's clock: real time, or a preset that keeps ticking from e.g. Wed 8:20. */
let skipped = 0; // demo "time jumps", e.g. an 18-minute chai break

export function now() {
  if (demo.preset === 'real') return new Date(Date.now() + skipped);
  return new Date(base.getTime() + (Date.now() - started) + skipped);
}

/** Moves the demo clock forward (a break that would take 18 minutes takes a tap). */
export function advanceClock(minutes) {
  skipped += minutes * 60000;
}
export function presetFrom() {
  return PRESETS[demo.preset]?.from || null;
}
function setPreset(p) {
  demo.preset = PRESETS[p] ? p : 'real';
  base = PRESETS[demo.preset].at();
  started = Date.now();
  saveDemo();
}

const T = {
  title: L('Demo controls', 'डेमो कंट्रोल्स', 'Demo controls'),
  why: L('Desk pe test karne ke liye. Asli app mein GPS aur phone ye sab khud karte hain.', 'डेस्क पे टेस्ट करने के लिए। असली ऐप में GPS और फ़ोन ये सब ख़ुद करते हैं।', 'For testing at a desk. In the real app, GPS and the phone do all this.'),
  time: L('Din aur time', 'दिन और टाइम', 'Day and time'),
  jam: L('Jam simulate karo', 'जाम सिमुलेट करो', 'Simulate a jam'),
  jamNote: L('Jam mein 3 minute ruke toh Saathi ek baar poochta hai (demo mein 15 second).', 'जाम में 3 मिनट रुके तो साथी एक बार पूछता है (डेमो में 15 सेकंड)।', 'After 3 minutes stuck, Saathi checks in once (15 seconds in the demo).'),
  sample: L('2 hafte ka sample data (learning skip)', '2 हफ़्ते का सैंपल डेटा (लर्निंग स्किप)', '2 weeks of sample data (skip learning)'),
  sampleOn: L('Sample data loaded hai', 'सैंपल डेटा लोडेड है', 'Sample data is loaded'),
  close: L('Band karo', 'बंद करो', 'Close'),
  gps: L('Live GPS (phone pe)', 'लाइव GPS (फ़ोन पे)', 'Live GPS (on a phone)'),
  gpsNote: L('Asli speed se: 3 min dheere = jam, 8 sec ruke = signal. Laptop pe speed nahi milti.', 'असली स्पीड से: 3 मिनट धीरे = जाम, 8 सेकंड रुके = सिग्नल। लैपटॉप पे स्पीड नहीं मिलती।', 'From real speed: 3 min crawling = jam, 8 s stopped = signal. Laptops have no speed.'),
  signal: L('Signal pe ruko', 'सिग्नल पे रुको', 'Stop at signal'),
  moving: L('Gaadi chali', 'गाड़ी चली', 'Car moving'),
  breakStart: L('Gaadi band (break)', 'गाड़ी बंद (ब्रेक)', 'Engine off (break)'),
  breakEnd: L('Wapas gaadi mein (+18 min)', 'वापस गाड़ी में (+18 मिनट)', 'Back in car (+18 min)'),
  away: L('Ulta ja rahe ho', 'उल्टा जा रहे हो', 'Heading away'),
  arrive: L('Pahunch gaye', 'पहुँच गए', 'Arrived'),
  signalNote: L('Asli app mein GPS speed 0 hone pe pata chalta hai.', 'असली ऐप में GPS स्पीड 0 होने पे पता चलता है।', 'In the real app, GPS speed dropping to 0 detects this.'),
};

/** Opens the drawer inside the phone. onChange(kind) lets the screen react. */
export function openDemoDrawer(phone, app, onChange = () => {}, { driving = false } = {}) {
  phone.querySelector('.scrim')?.remove();
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  const render = () => {
    scrim.innerHTML = `
      <div class="sheet" role="dialog" aria-label="${esc(show(T.title))}">
        <h3>🧪 ${esc(show(T.title))}</h3>
        <p class="note">${esc(show(T.why))}</p>
        <h2 class="q">${esc(show(T.time))}</h2>
        <div class="opts">${Object.entries(PRESETS).map(([k, p]) => `
          <button class="opt ${demo.preset === k ? 'on' : ''}" data-preset="${k}"><span>${esc(show(p.label))}</span><span class="dot"></span></button>`).join('')}
        </div>
        <button class="opt ${demo.gps ? 'on' : ''}" data-gps="1"><span>📡 ${esc(show(T.gps))}<small>${esc(show(T.gpsNote))}</small></span><span class="dot"></span></button>
        <button class="opt ${demo.jam ? 'on' : ''}" data-jam="1"><span>🚦 ${esc(show(T.jam))}<small>${esc(show(T.jamNote))}</small></span><span class="dot"></span></button>
        ${driving ? `<div class="row">
          <button class="btn ghost" data-car="signal" style="font-size:15px">🔴 ${esc(show(T.signal))}</button>
          <button class="btn ghost" data-car="moving" style="font-size:15px">🟢 ${esc(show(T.moving))}</button>
        </div><p class="note">${esc(show(T.signalNote))}</p>
        <div class="row">
          <button class="btn ghost" data-car="break_start" style="font-size:15px">☕ ${esc(show(T.breakStart))}</button>
          <button class="btn ghost" data-car="break_end" style="font-size:15px">🚗 ${esc(show(T.breakEnd))}</button>
        </div>
        <div class="row">
          <button class="btn ghost" data-car="away" style="font-size:15px">↩️ ${esc(show(T.away))}</button>
          <button class="btn ghost" data-car="arrive" style="font-size:15px">📍 ${esc(show(T.arrive))}</button>
        </div>` : ''}
        ${app.profile?.sampleData
          ? `<p class="note">✓ ${esc(show(T.sampleOn))}</p>`
          : `<button class="btn ghost" data-sample="1">${esc(show(T.sample))}</button>`}
        <button class="link" data-close="1">${esc(show(T.close))}</button>
      </div>`;
  };
  render();
  scrim.addEventListener('click', async (e) => {
    if (e.target === scrim || e.target.closest('[data-close]')) { scrim.remove(); return; }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.preset) { setPreset(b.dataset.preset); onChange('preset'); }
    // While driving, close the drawer after a switch so its effect on the drive screen is visible.
    if (b.dataset.jam) { demo.jam = !demo.jam; saveDemo(); if (driving) scrim.remove(); onChange('jam'); if (driving) return; }
    if (b.dataset.gps) { demo.gps = !demo.gps; saveDemo(); if (driving) scrim.remove(); onChange('gps'); if (driving) return; }
    if (b.dataset.sample) { app.profile = await api.post('/api/demo/load'); onChange('sample'); }
    if (b.dataset.car) { scrim.remove(); onChange(b.dataset.car); return; }
    render();
  });
  phone.appendChild(scrim);
}
