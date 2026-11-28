// Devanagari -> Hindi in English letters ("घाटकोपर वेस्ट" -> "Ghaatkopar Vest").
// Browser speech recognition writes Hindi in Devanagari; drivers who chose
// Roman script see their own words this way. Approximate but readable.
// Shared by the browser and the server (plain ES module, no dependencies).

const VOWELS = { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऑ': 'o', 'ऍ': 'e' };
const MATRAS = { 'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e' };
const CONS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh',
  'ष': 'sh', 'स': 's', 'ह': 'h', 'ळ': 'l',
};
const NUKTA = { k: 'q', kh: 'kh', g: 'g', j: 'z', d: 'r', dh: 'rh', ph: 'f' };
const DIGITS = '०१२३४५६७८९';
const VIRAMA = '्';
const DEVA = /[ऀ-ॿ]/;

export const hasDevanagari = (s) => DEVA.test(String(s || ''));

function word(w) {
  // Split into syllables: { c: consonant sound, v: vowel sound, inherent: bool }
  const syl = [];
  for (let i = 0; i < w.length; i++) {
    const ch = w[i];
    if (CONS[ch]) {
      syl.push({ c: CONS[ch], v: 'a', inherent: true });
    } else if (ch === '़' && syl.length) {
      const last = syl[syl.length - 1];
      last.c = NUKTA[last.c] || last.c;
    } else if (MATRAS[ch] && syl.length) {
      Object.assign(syl[syl.length - 1], { v: MATRAS[ch], inherent: false });
    } else if (ch === VIRAMA && syl.length) {
      Object.assign(syl[syl.length - 1], { v: '', inherent: false });
    } else if (VOWELS[ch]) {
      syl.push({ c: '', v: VOWELS[ch], inherent: false });
    } else if (ch === 'ं' || ch === 'ँ') {
      if (syl.length) syl[syl.length - 1].tail = 'n';
      else syl.push({ c: '', v: 'n', inherent: false });
    } else if (ch === 'ः') {
      if (syl.length) syl[syl.length - 1].tail = 'h';
    } else {
      const d = DIGITS.indexOf(ch);
      syl.push({ c: '', v: d >= 0 ? String(d) : ch, inherent: false });
    }
  }
  // Hindi schwa deletion, right to left: drop the final inherent "a", and a
  // middle one between two pronounced vowels ("ghaa-ta-ko" -> "ghaat-ko").
  for (let i = syl.length - 1; i >= 0; i--) {
    const s = syl[i];
    if (!s.inherent || s.tail) continue;
    const isLast = i === syl.length - 1;
    if (isLast && syl.length > 1) { s.v = ''; continue; }
    const prev = syl[i - 1];
    const next = syl[i + 1];
    const nextIsLastSchwa = i + 1 === syl.length - 1 && next?.inherent;
    if (prev && next && prev.v && next.v && next.c && !nextIsLastSchwa) s.v = '';
  }
  // Hinglish spelling: a word ends in "a"/"i", not "aa"/"ee" (mera, Mehta, Powai).
  const last = syl[syl.length - 1];
  if (last && !last.tail && syl.length > 1) {
    if (last.v === 'aa') last.v = 'a';
    else if (last.v === 'ee') last.v = 'i';
  }
  return syl.map((s) => s.c + s.v + (s.tail || '')).join('');
}

// Common words people say during setup and drives, spelled the usual way.
const KNOWN = {
  'वेस्ट': 'West', 'ईस्ट': 'East', 'नॉर्थ': 'North', 'साउथ': 'South', 'रोड': 'Road', 'नगर': 'Nagar', 'ऑफिस': 'Office', 'जिम': 'Gym',
  'मम्मी': 'Mummy', 'पापा': 'Papa', 'बॉस': 'Boss', 'घर': 'Ghar', 'दोस्त': 'Dost', 'भाई': 'Bhai', 'दीदी': 'Didi',
  'मुंबई': 'Mumbai', 'दिल्ली': 'Delhi', 'बेंगलुरु': 'Bengaluru', 'बैंगलोर': 'Bangalore', 'पुणे': 'Pune',
  'घाटकोपर': 'Ghatkopar', 'पवई': 'Powai', 'अंधेरी': 'Andheri', 'विद्याविहार': 'Vidyavihar', 'मरोल': 'Marol', 'साकीनाका': 'Saki Naka',
  'बांद्रा': 'Bandra', 'दादर': 'Dadar', 'ठाणे': 'Thane', 'कुर्ला': 'Kurla', 'गुड़गांव': 'Gurgaon', 'गुरुग्राम': 'Gurugram', 'नोएडा': 'Noida',
  'राहुल': 'Rahul', 'हिंदी': 'Hindi', 'इंग्लिश': 'English',
  // English words that Hindi speech recognition writes in Devanagari.
  'आई': 'I', 'वांट': 'want', 'टू': 'to', 'टेक': 'take', 'ए': 'a', 'द': 'the', 'ब्रेक': 'break', 'प्लीज़': 'please', 'प्लीज': 'please',
  'म्यूजिक': 'music', 'म्यूज़िक': 'music', 'सॉन्ग': 'song', 'प्ले': 'play', 'पॉज़': 'pause', 'पॉज': 'pause', 'नेक्स्ट': 'next', 'स्टॉप': 'stop',
  'कॉल': 'call', 'मैसेज': 'message', 'लेट': 'late', 'ट्रैफिक': 'traffic', 'ट्रैफ़िक': 'traffic', 'जैम': 'jam', 'रोड': 'road', 'टाइम': 'time',
  'मिनट': 'minute', 'मिनट्स': 'minutes', 'हाउ': 'how', 'लॉन्ग': 'long', 'मच': 'much', 'वेयर': 'where', 'व्हाट': 'what', 'इज़': 'is', 'इज': 'is',
  'माय': 'my', 'मी': 'me', 'यू': 'you', 'एंड': 'and', 'ओके': 'okay', 'यस': 'yes', 'नो': 'no', 'सॉरी': 'sorry', 'थैंक': 'thank', 'थैंक्स': 'thanks',
  'हेल्प': 'help', 'टेल': 'tell', 'सेंड': 'send', 'गो': 'go', 'होम': 'home', 'वर्क': 'work', 'जिम': 'Gym', 'स्कूल': 'school', 'मार्केट': 'market',
  'रीच्ड': 'reached', 'अराइव्ड': 'arrived', 'एक्सीडेंट': 'accident', 'वॉल्यूम': 'volume', 'डाउन': 'down', 'अप': 'up', 'चिल': 'chill', 'पार्टी': 'party',
};

export function translit(text) {
  return String(text || '')
    .replace(/।/g, '.')
    .split(/(\s+)/)
    .map((tok) => (KNOWN[tok] || (hasDevanagari(tok) ? word(tok) : tok)))
    .join('');
}

export const titleCase = (s) => String(s || '').replace(/(^|\s)(\S)/g, (_, sp, c) => sp + c.toUpperCase());
