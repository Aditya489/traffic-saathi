// Rule-based understanding of what the driver said, in Hindi (Devanagari or
// Roman "Hinglish") and Indian English. Runs fully offline - no API key needed.
//
// Browser speech recognition with lang=hi-IN returns Devanagari, en-IN returns
// Roman script, and people mix both - so every list carries both spellings.

const LEX = {
  yes: ['haan', 'haa', 'han', 'haanji', 'ha ji', 'haan ji', 'yes', 'yeah', 'yep', 'ok', 'okay', 'theek hai', 'thik hai',
    'bhej do', 'bhejo', 'sure', 'send it', 'go ahead', 'kar do',
    'हाँ', 'हां', 'हा', 'जी', 'हाँ जी', 'हांजी', 'ठीक है', 'भेज दो', 'भेजो', 'ओके', 'कर दो'],
  no: ['nahi', 'nahin', 'nai', 'no', 'nope', 'mat', 'cancel', 'rehne do', 'rahne do', 'don\'t', 'dont',
    'नहीं', 'नही', 'ना', 'मत', 'रहने दो', 'कैंसल'],
  jam: ['jam', 'traffic', 'kitna time', 'kitni der', 'kab tak', 'how long', 'delay', 'route', 'road', 'eta', 'kab pahunch',
    'जाम', 'ट्रैफिक', 'ट्रैफ़िक', 'कितना टाइम', 'कितना समय', 'कितनी देर', 'कब तक', 'रास्ता', 'रास्ते', 'सड़क', 'कब पहुँच', 'कब पहुंच'],
  lateWord: ['late', 'der ho', 'der se', 'deri', 'लेट', 'देर'],
  tellVerb: ['bata do', 'batao', 'bata de', 'bol do', 'bolo', 'bol de', 'keh do', 'inform', 'tell', 'message', 'msg', 'text', 'sms', 'update',
    'बता दो', 'बताओ', 'बता दे', 'बोल दो', 'बोलो', 'बोल दे', 'कह दो', 'मैसेज', 'संदेश', 'खबर'],
  calm: ['gussa', 'angry', 'frustrat', 'tension', 'stress', 'pareshan', 'irritat', 'bore', 'pagal', 'thak', 'calm me', 'relax', 'annoyed', 'fed up',
    'गुस्सा', 'परेशान', 'टेंशन', 'तनाव', 'चिढ़', 'थक', 'बोर', 'पागल', 'शांत कर'],
  musicStop: ['band karo', 'band kar', 'stop music', 'stop the music', 'music stop', 'music band', 'gaana band', 'gana band', 'stop song', 'chup',
    'बंद करो', 'बंद कर', 'गाना बंद', 'म्यूजिक बंद', 'चुप'],
  music: ['gaana', 'gana', 'gaane', 'song', 'music', 'bajao', 'play', 'sangeet',
    'गाना', 'गाने', 'संगीत', 'म्यूजिक', 'म्यूज़िक', 'बजाओ', 'बजा दो', 'चलाओ'],
  bestTime: ['kab niklu', 'kab nikal', 'best time', 'when should i leave', 'when to leave', 'leave time', 'kis time nikal', 'kitne baje nikal',
    'सबसे अच्छा समय', 'कब निकलूं', 'कब निकलूँ', 'कब निकलना', 'कब निकलू', 'कब निकलें', 'निकलने का', 'कितने बजे निकल', 'किस टाइम निकल'],
  tripStart: ['nikal gaya', 'nikal raha', 'nikal rahi', 'nikal gayi', 'start trip', 'starting trip', 'leaving now', 'chal diya', 'chal raha',
    'निकल गया', 'निकल रहा', 'निकल रही', 'निकल गई', 'चल दिया', 'चल रहा', 'ट्रिप शुरू'],
  tripEnd: ['pahunch gaya', 'pahuch gaya', 'pahunch gayi', 'reached', 'arrived', 'end trip',
    'पहुंच गया', 'पहुँच गया', 'पहुंच गई', 'पहुँच गई', 'पहुंचा', 'पहुँचा'],
  help: ['help', 'kya kar sakte', 'what can you do', 'madad', 'मदद', 'क्या कर सकते', 'क्या कर सकती'],
  greet: ['hello', 'hi', 'namaste', 'hey', 'नमस्ते', 'हेलो', 'हाय'],
};

const STATIONS = {
  calm: ['shant', 'shanti', 'calm', 'slow', 'soft', 'relax', 'dheere', 'शांत', 'धीमा', 'धीरे', 'सुकून'],
  upbeat: ['masti', 'fast', 'upbeat', 'dance', 'party', 'josh', 'tez', 'मस्ती', 'तेज़', 'तेज', 'जोश', 'डांस'],
};

const NUMBER_WORDS = [
  [/(aadha|adha|half an?) ?(ghanta|hour)|आधा घंटा|आधे घंटे/, 30],
  [/(ek|one|an) ?(ghanta|hour)|एक घंटा|एक घंटे/, 60],
  [/\b(paintalis|forty[- ]five)\b|पैंतालीस/, 45], [/\b(chalis|forty)\b|चालीस/, 40], [/\b(pachis|twenty[- ]five)\b|पच्चीस/, 25],
  [/\b(tees|thirty)\b|तीस/, 30], [/\b(bees|twenty)\b|बीस/, 20], [/\b(pandrah|fifteen)\b|पंद्रह/, 15],
  [/\b(das|ten)\b|दस/, 10], [/\b(paanch|five)\b|पांच|पाँच/, 5],
];

export function normalize(text) {
  return ' ' + String(text || '')
    .replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d))) // Devanagari digits (५) -> 5
    .toLowerCase()
    .replace(/[।,.!?;:"'()\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() + ' ';
}

// Short words ("ha", "na", "no", "ok", "hi") must match a whole word; longer
// phrases may match anywhere (so "frustrat" catches "frustrated").
function has(norm, words) {
  return words.some((w) => {
    const word = w.toLowerCase();
    if (word.length <= 3 || /^[ऀ-ॿ]{1,3}$/.test(word)) return norm.includes(` ${word} `);
    return norm.includes(word);
  });
}

export function findContact(norm, contacts) {
  for (const c of contacts) {
    const names = [c.name, ...(c.aliases || [])].map((a) => a.toLowerCase());
    if (names.some((a) => a && (norm.includes(` ${a} `) || norm.includes(` ${a}को `) || norm.includes(` ${a}ko `)))) return c;
  }
  return null;
}

export function findMinutes(norm) {
  const digits = norm.match(/(\d{1,3})\s*(min|minute|minutes|mins|मिनट|m\b)/);
  if (digits) return Number(digits[1]);
  const hours = norm.match(/(\d)\s*(ghanta|ghante|hour|hours|घंटा|घंटे)/);
  if (hours) return Number(hours[1]) * 60;
  for (const [re, val] of NUMBER_WORDS) if (re.test(norm)) return val;
  return null;
}

function findStation(norm) {
  if (has(norm, STATIONS.calm)) return 'calm';
  if (has(norm, STATIONS.upbeat)) return 'upbeat';
  return null;
}

/**
 * @param {string} text  what the driver said
 * @param {object[]} contacts saved contacts
 * @param {{awaiting?: string}} ctx  set when Saathi just asked a yes/no question
 */
export function parse(text, contacts = [], ctx = {}) {
  const norm = normalize(text);
  const contact = findContact(norm, contacts);
  const minutes = findMinutes(norm);
  const base = { text, contact, minutes };

  if (norm.trim() === '') return { ...base, intent: 'empty' };

  // A pending yes/no question takes priority. Check "no" first because
  // "mat bhejo" (don't send) also contains "bhejo" (send).
  if (ctx.awaiting) {
    if (has(norm, LEX.no)) return { ...base, intent: 'no' };
    if (has(norm, LEX.yes)) return { ...base, intent: 'yes' };
  }

  if (has(norm, LEX.musicStop)) return { ...base, intent: 'music_stop' };
  if (has(norm, LEX.tripEnd)) return { ...base, intent: 'trip_end' };
  if (has(norm, LEX.bestTime)) return { ...base, intent: 'best_time' };

  const wantsToTell = has(norm, LEX.tellVerb);
  const saysLate = has(norm, LEX.lateWord);
  if ((contact && (wantsToTell || saysLate)) || (wantsToTell && saysLate)) {
    return { ...base, intent: 'send_late' };
  }

  if (has(norm, LEX.tripStart)) return { ...base, intent: 'trip_start' };
  if (has(norm, LEX.calm)) return { ...base, intent: 'calm' };
  if (has(norm, LEX.music)) return { ...base, intent: 'music', station: findStation(norm) };
  if (has(norm, LEX.jam) || saysLate) return { ...base, intent: 'jam_status' };
  if (has(norm, LEX.help)) return { ...base, intent: 'help' };
  if (has(norm, LEX.greet)) return { ...base, intent: 'greet' };

  return { ...base, intent: 'unknown' };
}
