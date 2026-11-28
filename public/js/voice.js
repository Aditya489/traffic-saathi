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
  if (!voices.length) loadVoices();
  const base = lang.slice(0, 2);
  const norm = (v) => String(v.lang || '').replace('_', '-');
  return voices.find((v) => norm(v) === lang && /google|female|swara|kalpana|neerja|heera/i.test(v.name))
    || voices.find((v) => norm(v) === lang)
    || voices.find((v) => norm(v).startsWith(base))
    || null;
}

/** Is there a voice that can read this language? (e.g. no Hindi voice installed -> speak Hinglish in English) */
export function hasVoice(lang) {
  if (!canSpeak) return false;
  if (!voices.length) loadVoices();
  if (!voices.length) return true; // list not loaded yet: assume yes and let the browser choose
  return Boolean(pickVoice(lang));
}

let speakToken = 0;
let current = null;      // keep the utterance alive: Chrome drops "end" events for garbage-collected ones
let lastCancel = 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Speaks and resolves when done (or after a safety timeout - some browsers never fire "end"). */
export async function speak(text, lang = 'hi-IN') {
  if (!canSpeak || !text) return;
  stopListening();
  const token = ++speakToken;
  if (speechSynthesis.speaking || speechSynthesis.pending) {
    speechSynthesis.cancel();
    lastCancel = Date.now();
  }
  // Chrome silently drops an utterance queued right after cancel(): give it a moment.
  const since = Date.now() - lastCancel;
  if (since < 150) await wait(150 - since);
  if (token !== speakToken) return;
  speechSynthesis.resume?.(); // un-sticks Chrome if it was left paused

  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    current = u;
    u.lang = lang;
    const v = pickVoice(lang);
    if (v) u.voice = v;
    u.rate = lang.startsWith('hi') ? 0.98 : 1;
    let finished = false;
    let started = false;
    const done = () => {
      if (finished) return;
      finished = true;
      clearTimeout(guard);
      clearInterval(poll);
      if (current === u) current = null;
      if (token === speakToken) setState('idle');
      resolve();
    };
    // Safety nets: a generous timeout, and noticing when the browser has quietly stopped speaking.
    const guard = setTimeout(done, 2500 + text.length * 90);
    const poll = setInterval(() => {
      if (started && !speechSynthesis.speaking && !speechSynthesis.pending) done();
    }, 250);
    u.onstart = () => { started = true; setState('speaking'); };
    u.onend = done;
    u.onerror = done;
    setState('speaking');
    speechSynthesis.speak(u);
    // If it never even starts (no voice, blocked audio), don't keep the driver waiting.
    // (Online voices can take a moment to begin, so wait 3 s and only give up if nothing is queued either.)
    setTimeout(() => { if (!started && !speechSynthesis.speaking && !speechSynthesis.pending) done(); }, 3000);
  });
}

export function stopSpeaking() {
  speakToken++;
  if (canSpeak && (speechSynthesis.speaking || speechSynthesis.pending)) {
    speechSynthesis.cancel();
    lastCancel = Date.now();
  }
  current = null;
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
let lastEnd = 0;
export const lastListen = { lang: null, error: null, text: null }; // for the voice check screen

/**
 * Listens for one sentence. Resolves { text, confidence } or null on silence.
 * Rejects with Error('mic-blocked') if the microphone is not allowed.
 *
 * Uses continuous recognition and returns as soon as a sentence is final, so
 * Chrome doesn't close the mic mid-answer; anything half-heard ("5" that never
 * got marked final) is still returned instead of being thrown away.
 */
export async function listen({ lang = 'hi-IN', silenceMs = 8000, onInterim, quiet = false } = {}) {
  if (!canListen) return null;
  stopListening();
  // Starting a new recognizer right after the last one ended makes Chrome refuse it.
  const since = Date.now() - lastEnd;
  if (since < 250) await wait(250 - since);
  // Don't open the mic while Saathi is still talking (it would hear itself).
  for (let i = 0; i < 40 && canSpeak && (speechSynthesis.speaking || speechSynthesis.pending) && state === 'speaking'; i++) await wait(100);

  return new Promise((resolve, reject) => {
    const r = new Recognition();
    rec = r;
    r.lang = lang;
    r.interimResults = true;
    r.continuous = true;
    r.maxAlternatives = 1;
    let finalText = '';
    let interimText = '';
    let confidence = 0;
    let error = null;
    let settled = false;
    let heardSomething = false;
    let quietTimer = null;
    const timer = setTimeout(() => { try { r.stop(); } catch {} }, silenceMs);
    Object.assign(lastListen, { lang, error: null, text: null });

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(quietTimer);
      lastEnd = Date.now();
      if (finishListen === finish) finishListen = null;
      if (rec === r) rec = null;
      if (state === 'listening') setState('idle');
      const text = (finalText || interimText).trim();
      Object.assign(lastListen, { error, text: text || null });
      if (error === 'not-allowed' || error === 'service-not-allowed') reject(new Error('mic-blocked'));
      else if (!text && (error === 'network' || error === 'audio-capture')) reject(new Error(`mic-${error}`));
      else resolve(text ? { text, confidence: finalText ? confidence : 0.5 } : null);
    };
    finishListen = finish;

    // quiet: waiting for the wake word - the face stays calm instead of glowing.
    // Otherwise a soft chime tells the driver the mic is on now (no need to look).
    r.onstart = () => {
      if (quiet) return;
      setState('listening');
      cue();
    };
    r.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) {
          finalText += res[0].transcript;
          confidence = res[0].confidence;
        } else interim += res[0].transcript;
      }
      interimText = interim;
      heardSomething = true;
      onInterim?.(interim || finalText);
      clearTimeout(quietTimer);
      if (finalText.trim()) {
        // A full sentence is in: give a short moment for a trailing word, then answer.
        quietTimer = setTimeout(() => { try { r.stop(); } catch {} }, interim ? 900 : 400);
      } else if (interim) {
        // Only half-heard so far: if the speaker goes quiet, use what we have.
        quietTimer = setTimeout(() => { try { r.stop(); } catch {} }, 1500);
      }
    };
    r.onerror = (e) => { if (e.error !== 'no-speech' || !heardSomething) error = e.error; };
    r.onend = finish;
    try {
      r.start();
    } catch {
      finish();
    }
  });
}

export function stopListening() {
  const f = finishListen;
  if (rec) {
    try { rec.abort(); } catch {}
  }
  f?.();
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
