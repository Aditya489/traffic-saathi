// Understands spoken setup answers ("Hindi aur English", "mera naam Adi hai",
// "Boss ka naam Rahul Mehta") in Hindi (Devanagari or Roman) and English.
// Runs offline - setup works with no API key.

export const LANGS = {
  hi: ['hindi', 'हिंदी', 'हिन्दी'],
  en: ['english', 'inglish', 'angrezi', 'इंग्लिश', 'अंग्रेज़ी', 'अंग्रेजी'],
  mr: ['marathi', 'मराठी'],
  gu: ['gujarati', 'गुजराती'],
  ta: ['tamil', 'तमिल'],
  bn: ['bengali', 'bangla', 'बंगाली', 'बांग्ला'],
  te: ['telugu', 'तेलुगु', 'तेलुगू'],
  pa: ['punjabi', 'पंजाबी'],
  kn: ['kannada', 'कन्नड़', 'कन्नड'],
  ml: ['malayalam', 'मलयालम'],
};

export function norm(text) {
  return ' ' + String(text || '')
    .replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d))) // Devanagari digits (५) -> 5
    .toLowerCase()
    .replace(/[।,.!?;:"'()\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() + ' ';
}

const hasWord = (n, w) => n.includes(` ${w} `) || (w.length > 4 && n.includes(w));
const any = (n, words) => words.some((w) => hasWord(n, w));

export function parseLanguages(text) {
  const n = norm(text);
  // "Hinglish" means both Hindi and English.
  const found = any(n, ['hinglish', 'हिंग्लिश']) ? ['hi', 'en'] : [];
  for (const [code, words] of Object.entries(LANGS)) if (!found.includes(code) && any(n, words)) found.push(code);
  return found.length ? found : null;
}

export function parseReply(text) {
  const n = norm(text);
  if (any(n, ['jaise', 'jaisa', 'jaisi', 'same', 'mix', 'mixed', 'hinglish', 'mere jaise', 'जैसे', 'जैसा', 'जैसी', 'मिक्स', 'हिंग्लिश', 'सेम'])) return 'mix';
  const hi = any(n, LANGS.hi);
  const en = any(n, LANGS.en);
  if (hi && en) return 'mix';
  if (hi) return 'hi';
  if (en) return 'en';
  return null;
}

export function parseScript(text) {
  const n = norm(text);
  if (any(n, ['roman', 'hinglish', 'english letters', 'english letter', 'english alphabet', 'abcd', 'रोमन', 'हिंग्लिश', 'इंग्लिश लेटर', 'अंग्रेज़ी अक्षर', 'अंग्रेजी अक्षर', 'इंग्लिश अक्षर'])) return 'roman';
  if (any(n, ['devanagari', 'devnagari', 'देवनागरी', 'हिंदी लिपि', 'हिंदी अक्षर', 'hindi lipi', 'hindi akshar'])) return 'deva';
  if (any(n, LANGS.hi)) return 'deva';
  if (any(n, LANGS.en)) return 'en';
  return null;
}

const NAME_FILLERS = ['mera', 'meri', 'naam', 'name', 'my', 'is', 'i', 'am', "i'm", 'im', 'main', 'mai', 'hoon', 'hun', 'hu', 'hai', 'he', 'ji', 'ka', 'mujhe', 'bulao', 'call', 'me',
  'मेरा', 'मेरी', 'नाम', 'मैं', 'हूँ', 'हूं', 'है', 'जी', 'मुझे', 'बुलाओ', 'का'];

export function parseName(text) {
  const words = norm(text).trim().split(' ').filter((w) => w && !NAME_FILLERS.includes(w));
  if (!words.length) return null;
  return words.slice(0, 3).join(' ');
}

const PLACE_FILLERS = ['mera', 'meri', 'mere', 'hamara', 'ghar', 'office', 'hai', 'he', 'mein', 'me', 'main', 'in', 'at', 'is', 'my', 'home', 'the', 'wala', 'wali', 'par', 'pe', 'kahan', 'area', 'side', 'near', 'paas',
  'मेरा', 'मेरी', 'मेरे', 'हमारा', 'घर', 'ऑफिस', 'ऑफ़िस', 'है', 'में', 'मैं', 'वाला', 'वाली', 'पर', 'पे', 'कहाँ', 'एरिया', 'पास', 'साइड'];

const PLACE_LABELS = {
  Gym: ['gym', 'जिम'],
  School: ['school', 'स्कूल'],
  College: ['college', 'कॉलेज', 'कालेज'],
  Mandir: ['mandir', 'temple', 'मंदिर'],
  Market: ['market', 'bazaar', 'bazar', 'मार्केट', 'बाज़ार', 'बाजार'],
  Hospital: ['hospital', 'अस्पताल', 'हॉस्पिटल'],
  Dukaan: ['dukaan', 'dukan', 'shop', 'दुकान'],
  'Mummy ka ghar': ['mummy ka ghar', 'parents', 'मम्मी का घर', 'मायका'],
};

const NONE_WORDS = ['koi nahi', 'kuch nahi', 'nahi', 'nothing', 'none', 'skip', 'no', 'bas', 'कोई नहीं', 'कुछ नहीं', 'नहीं', 'बस', 'स्किप'];

/** slot: 'ghar' | 'office' | 'p3'. Returns { label, area } or { none: true } or null. */
export function parsePlace(text, slot) {
  const n = norm(text);
  if (slot === 'p3' && n.trim().split(' ').length <= 3 && any(n, NONE_WORDS)) return { none: true };

  let label = slot === 'ghar' ? 'Ghar' : slot === 'office' ? 'Office' : null;
  let rest = n;
  if (slot === 'p3') {
    for (const [name, words] of Object.entries(PLACE_LABELS)) {
      const w = words.find((x) => hasWord(n, x));
      if (w) { label = name; rest = n.replace(w, ' '); break; }
    }
  }
  const area = rest.trim().split(' ').filter((w) => w && !PLACE_FILLERS.includes(w)).join(' ');
  if (!area && !label) return null;
  if (!area) return slot === 'p3' ? { label, area: '' } : null;
  return { label: label || 'Jagah', area };
}

const NICKNAMES = {
  Boss: ['boss', 'bos', 'manager', 'बॉस', 'मैनेजर'],
  Ghar: ['ghar', 'home', 'family', 'घर', 'फैमिली'],
  Dost: ['dost', 'friend', 'yaar', 'दोस्त', 'यार', 'फ्रेंड'],
  Wife: ['wife', 'biwi', 'patni', 'वाइफ', 'बीवी', 'पत्नी'],
  Husband: ['husband', 'pati', 'हस्बैंड', 'पति'],
  Bhai: ['bhai', 'brother', 'भाई'],
  Didi: ['didi', 'sister', 'behen', 'दीदी', 'बहन'],
  Papa: ['papa', 'father', 'dad', 'पापा', 'पिताजी'],
};
const CONTACT_FILLERS = ['ka', 'ki', 'ke', 'naam', 'name', 'hai', 'he', 'ko', 'liye', 'for', 'is', 'my', 'mera', 'meri', 'mere', 'and', 'aur', 'save', 'karo', 'add',
  'का', 'की', 'के', 'नाम', 'है', 'को', 'लिए', 'मेरा', 'मेरी', 'मेरे', 'और', 'सेव', 'करो', 'ऐड'];
const DONE_WORDS = ['bas', 'ho gaya', 'hogaya', 'done', 'thats all', "that's all", 'nahi', 'koi nahi', 'aur nahi', 'no', 'nothing', 'aage', 'next',
  'बस', 'हो गया', 'नहीं', 'कोई नहीं', 'और नहीं', 'आगे'];

/** Returns { done: true } or { nickname, name } or null. */
export function parseContact(text) {
  const n = norm(text);
  const words = n.trim().split(' ').filter(Boolean);
  if (words.length <= 3 && any(n, DONE_WORDS)) return { done: true };

  let nickname = null;
  let rest = words;
  for (const [nick, keys] of Object.entries(NICKNAMES)) {
    const idx = words.findIndex((w) => keys.includes(w));
    if (idx !== -1) { nickname = nick; rest = words.filter((_, i) => i !== idx); break; }
  }
  const name = rest.filter((w) => !CONTACT_FILLERS.includes(w)).slice(0, 3).join(' ');
  if (!name && !nickname) return null;
  // "Mummy" on its own is family: save under the "Ghar" nickname.
  if (!nickname && ['mummy', 'mumma', 'maa', 'mom', 'mother', 'मम्मी', 'माँ', 'मां', 'मम्मा'].includes(name)) nickname = 'Ghar';
  return { nickname: nickname || null, name: name || nickname };
}

const NEXT_WORDS = ['aage', 'aagey', 'age', 'next', 'chalo', 'haan', 'han', 'ha', 'yes', 'ok', 'okay', 'theek hai', 'thik hai', 'sahi hai', 'shuru', 'shuru karein', 'start', 'continue', 'done',
  'आगे', 'चलो', 'हाँ', 'हां', 'ठीक है', 'सही है', 'शुरू', 'ओके', 'जी'];
const NO_WORDS = ['nahi', 'nahin', 'no', 'mat', 'ruko', 'rehne do', 'नहीं', 'नही', 'मत', 'रुको', 'रहने दो'];

export function parseYesNo(text) {
  const n = norm(text);
  if (any(n, NO_WORDS)) return 'no';
  if (any(n, NEXT_WORDS)) return 'yes';
  return null;
}

export function parseSetupAnswer(kind, text, slot) {
  switch (kind) {
    case 'languages': return parseLanguages(text);
    case 'reply': return parseReply(text);
    case 'script': return parseScript(text);
    case 'name': return parseName(text);
    case 'place': return parsePlace(text, slot);
    case 'contact': return parseContact(text);
    case 'yesno': return parseYesNo(text);
    default: return null;
  }
}
