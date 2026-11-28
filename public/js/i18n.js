// Every Saathi line exists in three forms:
//   r: Hindi in English letters (Hinglish) - the default screen text
//   d: Devanagari - shown when chosen, and always what the Hindi voice reads
//      (a Hindi voice reading "Aap kaise ho" sounds broken)
//   e: English
import { translit, titleCase, hasDevanagari } from './translit.js';
import { hasVoice } from './voice.js';

export const L = (r, d, e) => ({ r, d, e: e ?? r });

const prefs = { reply: 'mix', script: 'roman', languages: ['hi', 'en'] };

export function setPrefs(p) {
  if (p.reply) prefs.reply = p.reply;
  if (p.script) prefs.script = p.script;
  if (p.languages) prefs.languages = p.languages;
  document.documentElement.lang = prefs.script === 'deva' ? 'hi' : 'en';
}
export const getPrefs = () => ({ ...prefs });

/** Text to show on screen. */
export function show(line) {
  if (typeof line === 'string') return line;
  if (prefs.reply === 'en' || prefs.script === 'en') return line.e;
  return prefs.script === 'deva' ? line.d : line.r;
}

/** Text + voice language for speaking a line. */
export function spoken(line) {
  if (typeof line === 'string') return { text: line, lang: 'hi-IN' };
  if (prefs.reply === 'en') return { text: line.e, lang: 'en-IN' };
  // No Hindi voice on this device: an English voice can't read Devanagari (it goes
  // silent), but it reads Hinglish in English letters well enough.
  if (!hasVoice('hi-IN')) return { text: line.r, lang: 'en-IN' };
  return { text: line.d, lang: 'hi-IN' };
}

/** Which language the microphone listens in. Hindi recognition also catches English words. */
export function listenLang() {
  const langs = prefs.languages;
  // English replies chosen: the driver mostly speaks English, so listen in Indian English
  // (Hindi recognition writes English words in Devanagari: "आई वांट टू टेक ए ब्रेक").
  if (prefs.reply === 'en' && langs.includes('en')) return 'en-IN';
  if (langs.includes('hi')) return 'hi-IN';
  const other = langs.find((c) => c !== 'en');
  return other ? `${other}-IN` : 'en-IN';
}

/** Something the driver said (or a saved name), in the chosen screen script. */
export function userText(text, { title = false } = {}) {
  const s = String(text || '');
  if (prefs.script === 'deva' || !hasDevanagari(s)) return title ? titleCase(s) : s;
  const r = translit(s);
  return title ? titleCase(r) : r;
}

export const LANG_NAMES = {
  hi: L('Hindi', 'हिंदी', 'Hindi'),
  en: L('English', 'इंग्लिश', 'English'),
  mr: L('Marathi', 'मराठी', 'Marathi'),
  gu: L('Gujarati', 'गुजराती', 'Gujarati'),
  ta: L('Tamil', 'तमिल', 'Tamil'),
  bn: L('Bengali', 'बंगाली', 'Bengali'),
  te: L('Telugu', 'तेलुगु', 'Telugu'),
  pa: L('Punjabi', 'पंजाबी', 'Punjabi'),
  kn: L('Kannada', 'कन्नड़', 'Kannada'),
  ml: L('Malayalam', 'मलयालम', 'Malayalam'),
};

/** "Hindi, English aur Marathi" in the chosen script. */
export function joinLangs(codes) {
  const names = codes.map((c) => LANG_NAMES[c]).filter(Boolean);
  if (names.length <= 1) return L(names[0]?.r || '', names[0]?.d || '', names[0]?.e || '');
  const head = names.slice(0, -1);
  const tail = names[names.length - 1];
  return L(
    `${head.map((n) => n.r).join(', ')} aur ${tail.r}`,
    `${head.map((n) => n.d).join(', ')} और ${tail.d}`,
    `${head.map((n) => n.e).join(', ')} and ${tail.e}`,
  );
}
