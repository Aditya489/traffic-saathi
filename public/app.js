// Traffic Saathi front end: the listen -> understand -> speak loop.
// Uses the browser's built-in Web Speech API, so voice works with no API key.
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const state = {
  lang: localGet('saathi.lang') || 'hi-IN',
  handsFree: localGet('saathi.handsfree') === '1',
  listening: false,
  speaking: false,
  busy: false,
  expectReply: false,
  sessionId: localGet('saathi.session') || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())),
};
localSet('saathi.session', state.sessionId);

function localGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localSet(k, v) { try { localStorage.setItem(k, v); } catch {} }

const UI = {
  'hi-IN': { idle: 'बोलने के लिए दबाएँ', listening: 'सुन रहा हूँ…', thinking: 'सोच रहा हूँ…', speaking: 'बोल रहा हूँ…', denied: 'माइक की अनुमति दीजिए (ब्राउज़र के एड्रेस बार में 🔒)' },
  'en-IN': { idle: 'Tap and speak', listening: 'Listening…', thinking: 'Thinking…', speaking: 'Speaking…', denied: 'Please allow the microphone (🔒 in the address bar)' },
};
const ui = (k) => UI[state.lang][k];

// ---------- speech recognition ----------
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;

function setupRecognition() {
  if (!Recognition) {
    $('#no-speech').hidden = false;
    return;
  }
  rec = new Recognition();
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let finalText = '';

  rec.onstart = () => { finalText = ''; state.listening = true; render(); };
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript;
      else interim += r[0].transcript;
    }
    $('#interim').textContent = interim || finalText;
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      state.handsFree = false;
      $('#handsfree').checked = false;
      setMicState(ui('denied'));
    }
  };
  rec.onend = () => {
    state.listening = false;
    $('#interim').textContent = '';
    render();
    if (finalText.trim()) send(finalText.trim());
    else if (state.handsFree && !state.speaking && !state.busy) setTimeout(listen, 300);
  };
}

function listen() {
  if (!rec || state.listening || state.speaking || state.busy) return;
  stopSpeaking();
  rec.lang = state.lang;
  try { rec.start(); } catch { /* already started */ }
}

function stopListening() {
  if (rec && state.listening) rec.stop();
}

// ---------- speech synthesis ----------
let voices = [];
function loadVoices() { voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; }
if (window.speechSynthesis) {
  loadVoices();
  speechSynthesis.onvoiceschanged = loadVoices;
}

function pickVoice(lang) {
  const base = lang.slice(0, 2);
  return voices.find((v) => v.lang === lang && /female|heera|swara|kalpana|neerja/i.test(v.name))
    || voices.find((v) => v.lang === lang)
    || voices.find((v) => v.lang?.startsWith(base))
    || null;
}

function speak(text, onDone) {
  if (!window.speechSynthesis) { onDone?.(); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = state.lang;
  const v = pickVoice(state.lang);
  if (v) u.voice = v;
  u.rate = state.lang === 'hi-IN' ? 0.95 : 1;
  u.onstart = () => { state.speaking = true; render(); };
  const end = () => { state.speaking = false; render(); onDone?.(); };
  u.onend = end;
  u.onerror = end;
  speechSynthesis.speak(u);
}

function stopSpeaking() {
  if (window.speechSynthesis?.speaking) speechSynthesis.cancel();
  state.speaking = false;
}

// ---------- talking to the server ----------
async function send(text) {
  addMsg('user', text);
  state.busy = true;
  render();
  let out;
  try {
    const res = await fetch('/api/talk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, lang: state.lang, sessionId: state.sessionId }),
    });
    out = await res.json();
  } catch {
    out = { reply: state.lang === 'hi-IN' ? 'सर्वर से जुड़ नहीं पाया।' : 'Could not reach the server.' };
  }
  state.busy = false;
  state.expectReply = Boolean(out.expectReply);
  addMsg('bot', out.reply, out.source);
  if (out.action) window.dispatchEvent(new CustomEvent('saathi:action', { detail: out.action }));
  if (out.data) window.dispatchEvent(new CustomEvent('saathi:data', { detail: out.data }));
  render();

  speak(out.reply, () => {
    window.dispatchEvent(new CustomEvent('saathi:spoken', { detail: out }));
    // Keep the conversation going hands-free, or when Saathi asked a question.
    if ((state.handsFree || state.expectReply) && !out.action?.holdMic) setTimeout(listen, 250);
  });
}

function addMsg(who, text, source) {
  const el = document.createElement('div');
  el.className = `msg ${who}`;
  el.innerHTML = esc(text) + (source ? `<span class="meta">${esc(source)}</span>` : '');
  $('#chat').appendChild(el);
  $('#chat').scrollTop = $('#chat').scrollHeight;
}

// ---------- rendering ----------
function setMicState(text) { $('#mic-state').textContent = text; }

function render() {
  const mic = $('#mic');
  mic.classList.toggle('listening', state.listening);
  mic.classList.toggle('speaking', state.speaking);
  mic.classList.toggle('thinking', state.busy);
  if (state.listening) setMicState(ui('listening'));
  else if (state.busy) setMicState(ui('thinking'));
  else if (state.speaking) setMicState(ui('speaking'));
  else setMicState(ui('idle'));
  document.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.lang === state.lang));
  document.documentElement.lang = state.lang.slice(0, 2);
}

async function loadStatus() {
  try {
    const { keys } = await (await fetch('/api/status')).json();
    $('#keys').innerHTML = [
      `<span class="badge on">Voice: browser speech (free, no key)</span>`,
      `<span class="badge ${keys.claude ? 'on' : ''}">Claude free-form chat: ${keys.claude ? 'on' : 'key not set'}</span>`,
      `<span class="badge ${keys.sms ? 'on' : ''}">Real SMS: ${keys.sms ? 'on' : 'key not set (in-app outbox)'}</span>`,
      `<span class="badge">Live traffic: key not set (traffic model)</span>`,
    ].join('');
  } catch {}
}

// ---------- wiring ----------
$('#mic').addEventListener('click', () => {
  if (state.listening) stopListening();
  else if (state.speaking) { stopSpeaking(); render(); listen(); }
  else listen();
});

document.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => {
  state.lang = b.dataset.lang;
  localSet('saathi.lang', state.lang);
  stopListening();
  render();
}));

$('#handsfree').checked = state.handsFree;
$('#handsfree').addEventListener('change', (e) => {
  state.handsFree = e.target.checked;
  localSet('saathi.handsfree', state.handsFree ? '1' : '0');
  if (state.handsFree) listen();
  else stopListening();
});

$('#typed').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('#typed-text').value.trim();
  if (!v) return;
  $('#typed-text').value = '';
  send(v);
});

document.querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => send(c.textContent)));

// Space bar = push to talk (when not typing in a field).
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
    e.preventDefault();
    $('#mic').click();
  }
});

window.saathi = { send, speak, state, listen };

setupRecognition();
render();
loadStatus();
