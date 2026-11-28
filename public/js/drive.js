// Drive mode: dark, calm, voice only. Saathi waits for its name, then listens.
// Nothing on this screen needs to be read or touched while moving.
import { L, show, spoken, userText, listenLang } from './i18n.js';
import { createFace } from './face.js';
import { speak, listen, stopSpeaking, stopListening, setState, canListen } from './voice.js';
import { api } from './api.js';
import { demo, now, presetFrom, openDemoDrawer, saveDemo } from './demo.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const WAKE = /\b(arre\s+|hey\s+|o\s+)?(saathi|sathi|saathee|sathee|saati|sathiya)\b|(अरे\s+)?(साथी|साथि|सथी)/i;
const CHECKIN_AFTER_MS = 15000; // 3 minutes in real life; 15 seconds in the demo

const T = {
  mode: L('Drive mode', 'ड्राइव मोड', 'Drive mode'),
  end: L('End', 'खत्म', 'End'),
  waiting: L("'Saathi' boliye", "'साथी' बोलिए", "Say 'Saathi'"),
  listening: L('Sun raha hoon…', 'सुन रहा हूँ…', 'Listening…'),
  thinking: L('Soch raha hoon…', 'सोच रहा हूँ…', 'Thinking…'),
  speaking: L('Saathi bol raha hai…', 'साथी बोल रहा है…', 'Saathi is speaking…'),
  you: L('Aap', 'आप', 'You'),
  jamBanner: (min, km) => L(`Jam · aage lagbhag ${min} min · ${km} km`, `जाम · आगे लगभग ${min} मिनट · ${km} किमी`, `Jam · about ${min} min ahead · ${km} km`),
  todayOnly: L('Sirf aaj ke liye', 'सिर्फ़ आज के लिए', 'Just for today'),
  savedSame: L('Ghar, Office aur baaki saved jagah nahi badli', 'घर, ऑफिस और बाकी सेव्ड जगह नहीं बदली', 'Your saved places are unchanged'),
  eta: L('ETA', 'पहुँचोगे', 'ETA'),
  places: L('Kahin aur jaana hai? Bas jagah ka naam bolo.', 'कहीं और जाना है? बस जगह का नाम बोलो।', 'Going somewhere else? Just say the place.'),
  hereNow: L('aap yahin ho', 'आप यहीं हो', "you're here"),
  evidence: (n, k) => L(`Pichhle 2 hafte: ${n} mein se ${k} weekday subah, Office`, `पिछले 2 हफ़्ते: ${n} में से ${k} वीकडे सुबह, ऑफिस`, `Last 2 weeks: ${k} of ${n} weekday mornings, Office`),
  leaving: (place, t) => L(`${place} se nikal rahe ho · ${t}`, `${place} से निकल रहे हो · ${t}`, `Leaving ${place} · ${t}`),
  micOff: L('Mic band hai. Saathi ko tap karke phir shuru karo.', 'माइक बंद है। साथी को टैप करके फिर शुरू करो।', 'The mic stopped. Tap Saathi to start again.'),
  micBlocked: L('Mic allowed nahi hai. Address bar mein 🔒 se allow karo.', 'माइक की अनुमति नहीं है। एड्रेस बार में 🔒 से अनुमति दो।', 'The microphone is blocked. Allow it from the 🔒 in the address bar.'),
  noSpeech: L('Is browser mein awaaz se baat nahi ho sakti. Chrome ya Edge kholo.', 'इस ब्राउज़र में आवाज़ से बात नहीं हो सकती। Chrome या Edge खोलो।', "This browser can't listen. Open Chrome or Edge."),
  sayWhere: L('Ya tap karo:', 'या टैप करो:', 'Or tap:'),
};

const PLACE_ICON = { ghar: '🏠', office: '💼', p3: '⭐' };

export function driveScreen(root, app) {
  const sessionId = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random())).slice(0, 36);
  let alive = true;
  let mode = 'waiting';    // waiting (for "Saathi") | open (listening without the wake word) | busy
  let state = null;        // drive state from the server
  let exchanges = [];      // [{ who: 'you'|'saathi', text, source }]
  let proactive = null;    // a line Saathi wants to say on its own (jam check-in)
  let jamTimer = null;
  let micProblem = null;

  const scr = document.createElement('section');
  scr.className = 'screen drive';
  scr.innerHTML = `
    <div class="drive-top">
      <div style="min-width:0">
        <div class="eyebrow drive-eyebrow"></div>
        <div class="route"></div>
      </div>
      <div class="row" style="gap:6px">
        <button class="pill-btn" data-act="demo" aria-label="Demo">🧪</button>
        <button class="pill-btn end" data-act="end"></button>
      </div>
    </div>
    <div class="banner jam-banner" hidden></div>
    <div class="banner info-banner" hidden></div>
    <div class="ring-wrap">
      <span class="face-slot"></span>
      <div class="ring-label" aria-live="polite"></div>
    </div>
    <div class="captions"></div>
    <div class="dest-card" hidden></div>
    <div class="place-picks" hidden></div>
    <div class="mic-warn" hidden></div>`;
  root.appendChild(scr);

  const $ = (s) => scr.querySelector(s);
  const face = createFace({ tag: 'button', label: 'Saathi' });
  $('.face-slot').replaceWith(face);
  $('[data-act="end"]').textContent = show(T.end);
  $('.drive-eyebrow').textContent = show(T.mode);

  // ---------- rendering ----------
  function label(kind) {
    $('.ring-label').textContent = show({ waiting: T.waiting, listening: T.listening, thinking: T.thinking, speaking: T.speaking }[kind]);
    face.dataset.drive = kind;
  }

  function renderState() {
    if (!state) return;
    const r = state.route || {};
    $('.route').textContent = r.to ? `${r.from} → ${r.to}` : `${r.from || ''}`;
    const jam = $('.jam-banner');
    jam.hidden = !state.jam;
    if (state.jam) jam.textContent = `🚦 ${show(T.jamBanner(state.jam.min, state.jam.km))}`;

    const card = $('.dest-card');
    if (state.dest) {
      const placeName = state.dest === 'other' ? state.destLabel : userText((app.profile.places || []).find((p) => p.id === state.dest)?.label || state.dest, { title: true });
      card.hidden = false;
      card.innerHTML = `<div class="row" style="justify-content:space-between"><b>📍 ${esc(placeName)}</b><span>${esc(show(T.eta))} ${esc(state.eta || '')}</span></div>
        ${state.todayOnly ? `<div class="note">${esc(show(T.todayOnly))} · ${esc(show(T.savedSame))}</div>` : ''}`;
      $('.place-picks').hidden = true;
    } else {
      card.hidden = true;
      const picks = (app.profile.places || []).map((p) => {
        const here = p.id === state.from;
        return `<button class="chip ${here ? 'here' : ''}" data-place="${esc(p.id)}" ${here ? 'disabled' : ''}>${PLACE_ICON[p.id] || '⭐'} ${esc(userText(p.label, { title: true }))}${here ? ` <small>· ${esc(show(T.hereNow))}</small>` : ''}</button>`;
      }).join('');
      $('.place-picks').hidden = false;
      $('.place-picks').innerHTML = `<p class="note">${esc(show(T.places))}</p><div class="chips">${picks}</div>`;
    }
  }

  function renderCaptions() {
    // Only the latest exchange is large; up to two older lines fade above it.
    const recent = exchanges.slice(-4);
    $('.captions').innerHTML = recent.map((x, i) => {
      const latest = i >= recent.length - 2;
      return `<div class="cap ${x.who} ${latest ? 'latest' : 'old'}">
        <span class="who">${esc(x.who === 'you' ? show(T.you) : 'Saathi')}</span>
        <span class="txt">${esc(x.text)}</span>${x.source ? `<span class="src">${esc(x.source)}</span>` : ''}</div>`;
    }).join('');
  }

  function addYou(text) {
    exchanges.push({ who: 'you', text: userText(text) });
    renderCaptions();
  }

  async function saathiSays(line, source) {
    if (!alive) return;
    exchanges.push({ who: 'saathi', text: show(line), source });
    renderCaptions();
    label('speaking');
    const { text, lang } = spoken(line);
    await speak(text, lang);
    if (alive) label(mode === 'open' ? 'listening' : 'waiting');
  }

  // ---------- talking to the server ----------
  async function send(text) {
    mode = 'busy';
    addYou(text);
    label('thinking');
    setState('thinking');
    let out;
    try {
      out = await api.post('/api/drive/talk', { sessionId, text, clock: now().toISOString() });
    } catch {
      out = { line: L('Server se baat nahi ho payi.', 'सर्वर से बात नहीं हो पाई।', "Couldn't reach the server."), expect: false };
    }
    setState('idle');
    if (!alive) return;
    if (out.state) { state = out.state; renderState(); }
    await saathiSays(out.line, out.source);
    if (out.end) { finish(); return; }
    mode = out.expect ? 'open' : 'waiting';
    scheduleCheckin();
  }

  // ---------- the listening loop ----------
  async function loop() {
    while (alive) {
      if (proactive) {
        const p = proactive;
        proactive = null;
        if (p.state) { state = p.state; renderState(); }
        await saathiSays(p.line);
        mode = p.expect ? 'open' : 'waiting';
        continue;
      }
      if (mode === 'busy' || micProblem) { await new Promise((r) => setTimeout(r, 200)); continue; }

      if (mode === 'open') {
        // Saathi just asked something: listen 8 seconds, no wake word needed.
        label('listening');
        // Browsers may stop early on silence; keep the window open the full 8 seconds.
        const until = Date.now() + 8000;
        let h = null;
        while (alive && mode === 'open' && !h && !micProblem && Date.now() < until - 300) {
          h = await safeListen({ silenceMs: Math.max(1000, until - Date.now()) });
        }
        if (!alive) return;
        if (mode !== 'open') continue; // a tap took over
        if (!h) { mode = 'waiting'; label('waiting'); continue; } // silence cancels quietly
        await send(h.text);
        continue;
      }

      // Waiting for "Saathi". Low-confidence noise (horns, radio) is ignored.
      label('waiting');
      const h = await safeListen({ silenceMs: 15000, quiet: true });
      if (!alive || !h || proactive || mode !== 'waiting') continue;
      if (h.confidence > 0 && h.confidence < 0.35) continue;
      if (!WAKE.test(h.text)) continue;
      const rest = h.text.replace(WAKE, ' ').replace(/^[\s,.!?।]+|[\s,.!?।]+$/g, '');
      if (rest.length > 1) {
        await send(rest);
      } else {
        await saathiSays(L('Haan, boliye?', 'हाँ, बोलिए?', 'Yes, tell me?'));
        mode = 'open';
      }
    }
  }

  async function safeListen(opts) {
    if (!canListen) return null;
    try {
      return await listen({ lang: listenLang(), ...opts, onInterim: opts.quiet ? undefined : (t) => { $('.ring-label').textContent = `“${userText(t)}”`; } });
    } catch (err) {
      micProblem = err.message;
      const w = $('.mic-warn');
      w.hidden = false;
      w.textContent = show(err.message === 'mic-blocked' ? T.micBlocked : T.micOff);
      label('waiting');
      return null;
    }
  }

  // ---------- jam check-in ----------
  function scheduleCheckin() {
    clearTimeout(jamTimer);
    if (!state?.jamOn) return;
    jamTimer = setTimeout(async () => {
      if (!alive) return;
      const out = await api.post('/api/drive/event', { sessionId, type: 'checkin', clock: now().toISOString() }).catch(() => null);
      if (out?.line) {
        proactive = out;
        if (mode === 'waiting') stopListening(); // let the loop speak now
      }
    }, CHECKIN_AFTER_MS);
  }

  async function setJam(on) {
    const out = await api.post('/api/drive/event', { sessionId, type: 'jam', on, clock: now().toISOString() }).catch(() => null);
    if (out?.state) { state = out.state; renderState(); }
    scheduleCheckin();
  }

  // ---------- start / end ----------
  async function begin() {
    const t = now();
    const out = await api.post('/api/drive/start', { sessionId, from: presetFrom(), clock: t.toISOString() });
    state = out.state;
    const fromPlace = (app.profile.places || []).find((p) => p.id === state.from);
    const fromName = fromPlace ? userText(fromPlace.label, { title: true }) : state.from;
    const day = t.toLocaleDateString('en-IN', { weekday: 'short' });
    const time = t.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    $('.drive-eyebrow').textContent = `${show(T.mode)} · ${day} ${time}`;
    const info = $('.info-banner');
    info.hidden = false;
    info.textContent = show(T.leaving(fromName, `${day} ${time}`)) + (state.evidence ? ` · ${show(T.evidence(state.evidence.of, state.evidence.office))}` : '');
    renderState();
    if (demo.jam) await setJam(true);
    if (!canListen) {
      const w = $('.mic-warn');
      w.hidden = false;
      w.textContent = show(T.noSpeech);
    }
    await saathiSays(out.line);
    mode = out.expect ? 'open' : 'waiting';
    loop();
  }

  async function finish() {
    alive = false;
    clearTimeout(jamTimer);
    stopListening();
    setTimeout(() => app.go('home'), 600);
  }

  async function endNow() {
    alive = false;
    clearTimeout(jamTimer);
    stopListening();
    stopSpeaking();
    const out = await api.post('/api/drive/end', { sessionId, clock: now().toISOString() }).catch(() => null);
    if (out?.line) {
      const { text, lang } = spoken(out.line);
      app.toast(show(out.line));
      speak(text, lang);
    }
    app.go('home');
  }

  // ---------- taps (backup only) ----------
  scr.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b === face) {
      // Tap to interrupt Saathi or to talk without the wake word.
      stopSpeaking();
      micProblem = null;
      $('.mic-warn').hidden = true;
      mode = 'open';
      stopListening();
      return;
    }
    if (b.dataset.act === 'end') endNow();
    if (b.dataset.act === 'demo') {
      openDemoDrawer(app.phone, app, (kind) => {
        if (kind === 'jam') setJam(demo.jam);
        if (kind === 'preset' || kind === 'sample') { saveDemo(); endQuietlyAndRestart(); }
      });
    }
    if (b.dataset.place) {
      stopListening();
      const p = (app.profile.places || []).find((x) => x.id === b.dataset.place);
      if (p) send(p.label);
    }
  });

  function endQuietlyAndRestart() {
    alive = false;
    clearTimeout(jamTimer);
    stopListening();
    stopSpeaking();
    app.go('drive');
  }

  begin();
  return {
    destroy() {
      alive = false;
      clearTimeout(jamTimer);
      stopListening();
      stopSpeaking();
    },
  };
}
