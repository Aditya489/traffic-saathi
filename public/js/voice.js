// Speaking and listening with the browser's built-in Web Speech API (free, no key).
// One thing at a time: Saathi never listens while it speaks, so it can't hear itself.

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = Boolean(Recognition);
export const canSpeak = 'speechSynthesis' in window;

const listeners = new Set();
let state = 'idle'; // idle | listening | thinking | speaking
export const getState = () => state;
export function onState(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function setState(s) {
  if (s === state) return;
  state = s;
  listeners.forEach((fn) => fn(s));
}

// ---------- speaking ----------
let voices = [];
const loadVoices = () => { voices = canSpeak ? speechSynthesis.getVoices() : []; };
if (canSpeak) {
  loadVoices();
  speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
}

function pickVoice(lang) {
  const base = lang.slice(0, 2);
  return voices.find((v) => v.lang === lang && /google|female|swara|kalpana|neerja|heera/i.test(v.name))
    || voices.find((v) => v.lang === lang)
    || voices.find((v) => v.lang?.replace('_', '-').startsWith(base))
    || null;
}

let speakToken = 0;
/** Speaks and resolves when done (or after a safety timeout - some browsers never fire "end"). */
export function speak(text, lang = 'hi-IN') {
  if (!canSpeak || !text) return Promise.resolve();
  stopListening();
  speechSynthesis.cancel();
  const token = ++speakToken;
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    const v = pickVoice(lang);
    if (v) u.voice = v;
    u.rate = lang.startsWith('hi') ? 0.98 : 1;
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      clearTimeout(guard);
      if (token === speakToken) setState('idle');
      resolve();
    };
    const guard = setTimeout(done, 1500 + text.length * 110);
    u.onstart = () => setState('speaking');
    u.onend = done;
    u.onerror = done;
    setState('speaking');
    speechSynthesis.speak(u);
  });
}

export function stopSpeaking() {
  speakToken++;
  if (canSpeak) speechSynthesis.cancel();
  if (state === 'speaking') setState('idle');
}

// ---------- "your turn" sound ----------
let cueCtx = null;
let lastCue = 0;
/** A short, soft two-note chime when Saathi starts listening. */
export function cue() {
  if (Date.now() - lastCue < 1500) return; // not on every restart of the same window
  lastCue = Date.now();
  try {
    cueCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    const t = cueCtx.currentTime;
    [880, 1320].forEach((f, i) => {
      const o = cueCtx.createOscillator();
      const g = cueCtx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.12, t + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.09 + 0.16);
      o.connect(g).connect(cueCtx.destination);
      o.start(t + i * 0.09);
      o.stop(t + i * 0.09 + 0.2);
    });
  } catch {}
}

// ---------- listening ----------
let rec = null;
let finishListen = null;

/**
 * Listens for one sentence. Resolves { text, confidence } or null on silence.
 * Rejects with Error('mic-blocked') if the microphone is not allowed.
 */
export function listen({ lang = 'hi-IN', silenceMs = 8000, onInterim, quiet = false } = {}) {
  if (!canListen) return Promise.resolve(null);
  stopListening();
  return new Promise((resolve, reject) => {
    rec = new Recognition();
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    let text = '';
    let confidence = 0;
    let error = null;
    let settled = false;
    const timer = setTimeout(() => rec?.stop(), silenceMs);

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      finishListen = null;
      rec = null;
      if (state === 'listening') setState('idle');
      if (error === 'not-allowed' || error === 'service-not-allowed') reject(new Error('mic-blocked'));
      else if (error === 'network' || error === 'audio-capture') reject(new Error(`mic-${error}`));
      else resolve(text.trim() ? { text: text.trim(), confidence } : null);
    };
    finishListen = finish;

    // quiet: waiting for the wake word - the face stays calm instead of glowing.
    // Otherwise a soft "ting" tells the driver the mic is on now (no need to look).
    rec.onstart = () => {
      if (quiet) return;
      setState('listening');
      cue();
    };
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) { text += r[0].transcript; confidence = r[0].confidence; } else interim += r[0].transcript;
      }
      onInterim?.(interim || text);
    };
    rec.onerror = (e) => { error = e.error; };
    rec.onend = finish;
    try {
      rec.start();
    } catch {
      finish();
    }
  });
}

export function stopListening() {
  if (rec) {
    try { rec.abort(); } catch {}
  }
  finishListen?.();
}

/** Asks the browser for the microphone once (setup step 3 shows the result). */
export async function micPermission() {
  try {
    const p = await navigator.permissions?.query({ name: 'microphone' });
    return p?.state || 'prompt';
  } catch {
    return 'prompt';
  }
}
