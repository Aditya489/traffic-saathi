// Drive mode brain: where are we going, how long is the jam, and calming the
// driver down. Every reply is a line in three forms - r (Hinglish), d
// (Devanagari, what the Hindi voice reads) and e (English) - so the screen and
// voice follow the driver's setup choices. Works fully offline; Claude (when a
// key is set) only handles things the built-in rules don't cover.
import { parse, normalize } from './intents.js';
import { db, save, newId } from './store.js';
import { factorAt } from './traffic.js';
import { learningDay, LEARNING_DAYS } from './summary.js';
import { chat, claudeConfigured } from './llm.js';
import { translit, titleCase, hasDevanagari } from '../public/js/translit.js';

const L = (r, d, e) => ({ r, d, e: e ?? r });
const joinSp = (parts) => parts.filter(Boolean).join(' ').replace(/\s+([.!?,:।])/g, '$1');
const cat = (...ls) => L(joinSp(ls.map((l) => l?.r)), joinSp(ls.map((l) => l?.d)), joinSp(ls.map((l) => l?.e)));
const tt = (s) => titleCase(translit(s));
/** Something the driver said (a place, a name) as a line. */
const said = (s) => L(tt(s), hasDevanagari(s) ? s : titleCase(s), tt(s));
const pick = (arr, i) => arr[i % arr.length];

const sessions = new Map();
export const getSession = (id) => sessions.get(String(id || ''));

// ---------- places ----------
const PLACE_WORDS = {
  ghar: ['ghar', 'home', 'house', 'घर', 'होम'],
  office: ['office', 'ofis', 'offic', 'kaam pe', 'work', 'ऑफिस', 'ऑफ़िस', 'दफ़्तर', 'दफ्तर'],
};

function placeLine(id) {
  if (id === 'ghar') return L('Ghar', 'घर', 'home');
  if (id === 'office') return L('Office', 'ऑफिस', 'the office');
  const p = db().places.find((x) => x.id === id);
  return p ? said(p.label) : L('wahan', 'वहाँ', 'there');
}

function areaOf(id) {
  return db().places.find((x) => x.id === id)?.area || '';
}

/** Which saved place does this sentence name? */
export function matchPlace(text) {
  const n = normalize(text);
  const { places } = db();
  for (const pl of places) {
    const words = [...(PLACE_WORDS[pl.id] || []), pl.label, pl.area, translit(pl.label), translit(pl.area)]
      .filter(Boolean).map((w) => String(w).toLowerCase().trim()).filter((w) => w.length > 1);
    if (words.some((w) => n.includes(` ${w} `) || (w.length > 3 && n.includes(w)))) return pl.id;
  }
  return null;
}

const OTHER_FILLERS = new Set(['nahi', 'nahin', 'no', 'aaj', 'today', 'abhi', 'mujhe', 'hume', 'humein', 'chalo', 'chalte', 'hain', 'hai', 'jaana', 'jana', 'jaenge', 'jayenge', 'mein', 'me', 'ko', 'pe', 'par',
  'client', 'meeting', 'kaam', 'se', 'ek', 'and', 'the', 'to', 'go', 'lets', "let's", 'plan', 'badal', 'gaya', 'gya', 'change', 'saathi', 'sathi', 'arre', 'haan', 'han', 'ha', 'yaar', 'bhai', 'wahan', 'udhar', 'please',
  'pata', 'kuch', 'kya', 'kahan', 'hmm', 'theek', 'thik', 'ok', 'okay', 'bas', 'accha', 'acha', 'sure', 'yes', 'not', 'sorry', 'i', 'dont', 'know', 'main', 'hoon',
  'पता', 'कुछ', 'क्या', 'कहाँ', 'ठीक', 'ओके', 'बस', 'अच्छा', 'मैं', 'हूँ',
  'नहीं', 'आज', 'अभी', 'मुझे', 'चलो', 'चलते', 'हैं', 'है', 'जाना', 'जाएँगे', 'में', 'को', 'पे', 'पर', 'क्लाइंट', 'मीटिंग', 'काम', 'से', 'एक', 'प्लान', 'बदल', 'गया', 'साथी', 'अरे', 'हाँ', 'यार', 'भाई']);

/** An unsaved place: "Nahi, aaj Marol mein client meeting hai" -> "marol". */
export function extractOtherPlace(text) {
  const n = normalize(text).trim();
  const m = n.match(/(\S+(?:\s+\S+)?)\s+(mein|me|में|chalo|चलो|jana|jaana|जाना|ko|को)\b/);
  const pool = (m ? m[1] : n).split(' ').filter((w) => w && !OTHER_FILLERS.has(w));
  const words = pool.length ? pool : n.split(' ').filter((w) => w && !OTHER_FILLERS.has(w));
  return words.slice(0, 3).join(' ') || null;
}

// ---------- time and routes ----------
const ROUTE_BASE = { 'ghar-office': 25, 'office-ghar': 30, 'ghar-p3': 15, 'p3-ghar': 15, 'office-p3': 20, 'p3-office': 20 };

function driveMinutes(s, now) {
  const base = ROUTE_BASE[`${s.from}-${s.dest}`] || 30;
  return Math.round(base * Math.min(2.2, factorAt(now))) + (s.jamOn ? 12 : 0);
}

const clock12 = (d) => `${((d.getHours() + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, '0')}`;
const etaAt = (now, min) => clock12(new Date(now.getTime() + min * 60000));
const isWeekend = (d) => d.getDay() === 0 || d.getDay() === 6;

function routeLabel(s) {
  const from = areaOf(s.from) || (s.from === 'office' ? 'Office' : 'Ghar');
  const to = s.dest === 'other' ? s.destLabel : (areaOf(s.dest) || s.destLabel);
  return { from: tt(from), to: to ? tt(to) : '' };
}

function publicState(s, now) {
  return {
    from: s.from,
    dest: s.dest,
    destLabel: s.destLabel ? tt(s.destLabel) : null,
    todayOnly: s.dest === 'other',
    route: routeLabel(s),
    eta: s.dest ? etaAt(now, driveMinutes(s, now)) : null,
    jamOn: s.jamOn,
    jam: s.jamOn ? { min: 12, km: 1.5, road: jamRoad(s) } : null,
    evidence: s.evidence || null,
    moments: s.moments,
  };
}

function jamRoad(s) {
  const a = `${s.from}-${s.dest}`;
  return a === 'ghar-office' || a === 'office-ghar' ? 'Ghatkopar–Powai Road' : null;
}

// ---------- lines ----------
const T = {
  learningAsk: L('Chalo, main saath hoon. Kahan chalein?', 'चलो, मैं साथ हूँ। कहाँ चलें?', "Let's go, I'm with you. Where to?"),
  openAsk: L('Kahan chalein aaj?', 'कहाँ चलें आज?', 'Where are we going today?'),
  eveningAsk: L('Office ka kaam ho gaya? Kahan chalein?', 'ऑफिस का काम हो गया? कहाँ चलें?', 'Done at the office? Where to?'),
  guessOffice: (eta) => L(`Aaj weekday hai, office chal rahe hain? ${eta} tak pahunch jaoge.`, `आज वीकडे है, ऑफिस चल रहे हैं? ${eta} तक पहुँच जाओगे।`, `It's a weekday, heading to the office? You'll be there by ${eta}.`),
  whereThen: L('Theek hai, kahan chalein?', 'ठीक है, कहाँ चलें?', 'Okay, where to?'),
  destUnclear: L('Clear nahi hua. Kahan chalein? Ghar, Office, ya jagah ka naam boliye.', 'क्लियर नहीं हुआ। कहाँ चलें? घर, ऑफिस, या जगह का नाम बोलिए।', "I didn't catch that. Where to? Home, office, or say the place."),
  destGiveUp: L("Koi baat nahi, chalte hain. Jagah ka naam kabhi bhi bol dena.", 'कोई बात नहीं, चलते हैं। जगह का नाम कभी भी बोल देना।', "No problem, let's go. Tell me the place any time."),
  setSaved: (place, eta) => cat(L('Chalo', 'चलो', "Let's go to"), place, L(`. ${eta} tak pahunch jaoge.`, `। ${eta} तक पहुँच जाओगे।`, `. You'll be there by ${eta}.`)),
  setGuess: (eta) => L(`Badhiya, ${eta} tak pahunch jaoge.`, `बढ़िया, ${eta} तक पहुँच जाओगे।`, `Great, you'll be there by ${eta}.`),
  setOther: (place, eta) => cat(L('Theek hai,', 'ठीक है,', 'Okay,'), place, L(`set kar diya. ${eta} tak pahunch jaoge.`, `सेट कर दिया। ${eta} तक पहुँच जाओगे।`, `is set. You'll be there by ${eta}.`)),
  wakeHint: L("Zarurat ho toh bas 'Saathi' bolo.", "ज़रूरत हो तो बस 'साथी' बोलो।", "If you need me, just say 'Saathi'."),
  hereAlready: (place) => cat(L('Aap abhi', 'आप अभी', "You're at"), place, L('pe hi ho. Kahan chalein?', 'पे ही हो। कहाँ चलें?', 'already. Where to?')),
  jam: (min, km, road) => road
    ? L(`Aage ${road} pe lagbhag ${min} minute ka jam hai, ${km} km tak.`, `आगे ${road} पे लगभग ${min} मिनट का जाम है, ${km} किलोमीटर तक।`, `About ${min} minutes of jam ahead on ${road}, for ${km} km.`)
    : L(`Aage lagbhag ${min} minute ka jam hai, ${km} km tak.`, `आगे लगभग ${min} मिनट का जाम है, ${km} किलोमीटर तक।`, `About ${min} minutes of jam ahead, for ${km} km.`),
  jamEta: (eta) => L(`${eta} tak pahunch jaoge.`, `${eta} तक पहुँच जाओगे।`, `You'll get there by ${eta}.`),
  noJam: (eta) => L(`Abhi raasta theek chal raha hai. ${eta} tak pahunch jaoge.`, `अभी रास्ता ठीक चल रहा है। ${eta} तक पहुँच जाओगे।`, `The road is moving fine right now. You'll be there by ${eta}.`),
  noJamNoDest: L('Pakka nahi pata, par aage 1 km thoda slow hai.', 'पक्का नहीं पता, पर आगे 1 किलोमीटर थोड़ा स्लो है।', "Not sure, but the next 1 km is a bit slow."),
  checkin: L('Jam lag gaya? Kuch help chahiye?', 'जाम लग गया? कुछ हेल्प चाहिए?', 'Stuck in a jam? Need anything?'),
  checkinNo: L("Theek hai, main yahin hoon. Zarurat ho toh 'Saathi' bolo.", "ठीक है, मैं यहीं हूँ। ज़रूरत हो तो 'साथी' बोलो।", "Okay, I'm right here. Say 'Saathi' if you need me."),
  heyListening: L('Haan, boliye?', 'हाँ, बोलिए?', 'Yes, tell me?'),
  helpLine: L("Main jam ka haal bata sakta hoon, aapko shaant kar sakta hoon, aur kahin aur chalna ho toh bas jagah ka naam boliye.", "मैं जाम का हाल बता सकता हूँ, आपको शांत कर सकता हूँ, और कहीं और चलना हो तो बस जगह का नाम बोलिए।", "I can tell you about the jam, help you calm down, and if plans change just say the place."),
  notUnderstood: L('Ye abhi samajh nahi aaya.', 'ये अभी समझ नहीं आया।', "I didn't get that one yet."),
  keyNotSet: 'Claude key not set - built-in commands only',
  soonMusic: L('Gaana bajana agle update mein aa raha hai.', 'गाना बजाना अगले अपडेट में आ रहा है।', 'Playing music arrives in the next update.'),
  soonSend: L('Late update bhejna agle update mein aa raha hai.', 'लेट अपडेट भेजना अगले अपडेट में आ रहा है।', 'Sending late updates arrives in the next update.'),
  emergency: L('Aap theek ho? Zarurat ho toh 112 call karoon?', 'आप ठीक हो? ज़रूरत हो तो 112 कॉल करूँ?', 'Are you okay? Shall I call 112?'),
  arrived: (place) => cat(place, L('pahunch gaye! Aaj ka safar save kar diya.', 'पहुँच गए! आज का सफ़र सेव कर दिया।', 'reached! Saved today\'s trip.')),
  arrivedNoDest: L('Pahunch gaye! Aaj ka safar save kar diya.', 'पहुँच गए! आज का सफ़र सेव कर दिया।', "You've arrived! Saved today's trip."),
};

// Empathise with the feeling, never with the fight. Two short sentences at most.
const VENT_GENERAL = [
  L('Haan yaar, ye roz roz ka sar dard hai. Jaane do, aapne control rakha.', 'हाँ यार, ये रोज़ रोज़ का सर दर्द है। जाने दो, आपने कंट्रोल रखा।', "Yeah, this daily jam is a real headache. Let it go, you kept your cool."),
  L('Samajh sakta hoon, ye jam sach mein thaka deta hai. Ek lambi saans lo, main saath hoon.', 'समझ सकता हूँ, ये जाम सच में थका देता है। एक लंबी साँस लो, मैं साथ हूँ।', "I get it, this jam is truly draining. Take a deep breath, I'm with you."),
  L('Gussa aana bilkul jayaz hai. Par aap shaant ho, yahi sabse badi baat hai.', 'गुस्सा आना बिल्कुल जायज़ है। पर आप शांत हो, यही सबसे बड़ी बात है।', "Feeling angry is completely fair. But you're staying calm, and that's what matters."),
];
const VENT_OTHER_DRIVER = [
  L('Haan yaar, kuch log aise hi chalate hain. Jaane do, aapne control rakha, wahi important hai.', 'हाँ यार, कुछ लोग ऐसे ही चलाते हैं। जाने दो, आपने कंट्रोल रखा, वही इम्पोर्टेन्ट है।', "Yeah, some people just drive like that. Let it go, you kept control, that's what counts."),
  L('Unse uljhne ka koi faayda nahi. Aap safe ho, wahi sabse zaroori hai.', 'उनसे उलझने का कोई फ़ायदा नहीं। आप सेफ़ हो, वही सबसे ज़रूरी है।', "No point getting into it with them. You're safe, that's what matters most."),
];

const VENT_WORDS = ['phir jam', 'fir jam', 'fir se jam', 'phir se jam', 'cut maar', 'cut mara', 'pagal', 'auto wala', 'bike wala', 'truck wala', 'bus wala', 'idiot', 'bakwas', 'sar dard', 'sardard',
  'pareshan', 'gussa', 'angry', 'frustrat', 'irritat', 'fed up', 'hadd hai', 'faltu', 'bewakoof', 'ullu', 'roz ka', 'har roz', 'tang aa', 'thak gaya', 'thak gayi',
  'फिर जाम', 'फिर से जाम', 'कट मार', 'पागल', 'ऑटो वाला', 'बाइक वाला', 'ट्रक वाला', 'बकवास', 'सर दर्द', 'परेशान', 'गुस्सा', 'बेवकूफ', 'हद है', 'रोज़ का', 'रोज का', 'तंग आ', 'थक गया', 'थक गई'];
const OTHER_DRIVER = ['auto wala', 'bike wala', 'truck wala', 'bus wala', 'cut maar', 'cut mara', 'uska', 'woh banda', 'ऑटो वाला', 'बाइक वाला', 'ट्रक वाला', 'कट मार'];
const JAM_QUESTION = ['kitna time', 'kitni der', 'kab tak', 'how long', 'kitna jam', 'aage kya', 'kya scene', 'कितना टाइम', 'कितनी देर', 'कब तक', 'कितना जाम', 'आगे क्या'];
const EMERGENCY = ['accident', 'lag gayi', 'lag gaya', 'chot', 'takkar', 'thok diya', 'crash', 'injur', 'hurt', 'एक्सीडेंट', 'चोट', 'टक्कर', 'लग गई', 'लग गया'];
const GO_WORDS = ['chalo', 'chalte', 'chalna', 'jaana', 'jana', 'le chalo', 'change', 'badal', 'चलो', 'चलना', 'जाना', 'बदल'];
const has = (n, words) => words.some((w) => n.includes(w));

// ---------- session lifecycle ----------
export function startDrive({ sessionId, now = new Date(), from }) {
  const d = db();
  const hour = now.getHours();
  const s = {
    id: String(sessionId || newId('s')).slice(0, 64),
    from: from === 'office' || from === 'ghar' ? from : hour >= 14 ? 'office' : 'ghar',
    dest: null,
    destLabel: null,
    jamOn: false,
    phase: 'destination',
    tries: 0,
    moments: 0,
    jamMinutes: 0,
    startedAt: now.toISOString(),
    history: [],
    checkedIn: false,
  };
  sessions.set(s.id, s);

  const learnt = learningDay(d.profile, now) >= LEARNING_DAYS;
  let line = T.learningAsk;
  if (learnt && !isWeekend(now) && s.from === 'ghar' && hour < 12) {
    // Look at weekday mornings leaving home: did they usually go to the office?
    const mornings = d.trips.filter((t) => t.from === 'ghar' && !isWeekend(new Date(t.start)) && new Date(t.start).getHours() < 12);
    const office = mornings.filter((t) => t.dest === 'office').length;
    if (mornings.length >= 3 && office / mornings.length >= 0.6) {
      s.guess = 'office';
      s.evidence = { of: mornings.length, office };
      s.dest = 'office';
      line = T.guessOffice(etaAt(now, driveMinutes(s, now)));
      s.dest = null;
    } else line = T.openAsk;
  } else if (learnt && s.from === 'office' && hour >= 16) {
    line = T.eveningAsk;
  } else if (learnt) {
    line = T.openAsk;
  }
  return { sessionId: s.id, line, expect: true, state: publicState(s, now) };
}

function setDestination(s, dest, label, now, how) {
  s.dest = dest;
  s.destLabel = label;
  s.phase = 'driving';
  s.tries = 0;
  const eta = etaAt(now, driveMinutes(s, now));
  let line;
  if (how === 'guess') line = T.setGuess(eta);
  else if (dest === 'other') line = T.setOther(said(label), eta);
  else line = T.setSaved(placeLine(dest), eta);
  return { line: cat(line, s.firstHintDone ? null : T.wakeHint), expect: false };
}

function jamLine(s, now) {
  if (s.jamOn) {
    const line = T.jam(12, 1.5, jamRoad(s));
    return s.dest ? cat(line, T.jamEta(etaAt(now, driveMinutes(s, now)))) : line;
  }
  if (!s.dest) return T.noJamNoDest;
  return T.noJam(etaAt(now, driveMinutes(s, now)));
}

function ventLine(s, n) {
  s.moments++;
  s.ventCount = (s.ventCount || 0) + 1;
  return has(n, OTHER_DRIVER) ? pick(VENT_OTHER_DRIVER, s.ventCount) : pick(VENT_GENERAL, s.ventCount);
}

/** One spoken sentence in, one reply out. */
export async function talk({ sessionId, text, now = new Date() }) {
  const s = getSession(sessionId);
  if (!s) return { line: T.notUnderstood, expect: false, error: 'no-drive' };
  const n = normalize(text);
  const out = await route(s, text, n, now);
  s.history.push({ role: 'user', content: String(text) }, { role: 'assistant', content: out.line.r });
  s.history = s.history.slice(-12);
  if (out.line && s.dest) s.firstHintDone = true;
  return { ...out, state: publicState(s, now) };
}

async function route(s, text, n, now) {
  // Safety first, always.
  if (has(n, EMERGENCY)) {
    s.pending = 'emergency';
    return { line: T.emergency, expect: true, intent: 'emergency' };
  }

  if (s.pending === 'checkin') {
    s.pending = null;
    const yn = parse(text, [], { awaiting: 'checkin' }).intent;
    if (yn === 'no') return { line: T.checkinNo, expect: false, intent: 'checkin_no' };
    // Any "yes" or question = they wanted help: that's a Saathi moment.
    s.moments++;
    if (has(n, VENT_WORDS)) return { line: ventLine(s, n), expect: false, intent: 'vent' };
    return { line: jamLine(s, now), expect: false, intent: 'jam_status' };
  }

  if (s.phase === 'destination') {
    const yn = parse(text, [], { awaiting: 'dest' }).intent;
    const placeId = matchPlace(text);
    if (placeId) {
      if (placeId === s.from) return { line: T.hereAlready(placeLine(placeId)), expect: true, intent: 'destination' };
      return { ...setDestination(s, placeId, null, now, 'saved'), intent: 'destination' };
    }
    if (yn === 'yes' && s.guess) return { ...setDestination(s, s.guess, null, now, 'guess'), intent: 'destination' };
    const other = extractOtherPlace(text);
    if (other) return { ...setDestination(s, 'other', other, now, 'other'), intent: 'destination' };
    if (yn === 'no') {
      s.guess = null;
      return { line: T.whereThen, expect: true, intent: 'destination' };
    }
    s.tries++;
    if (s.tries >= 2) {
      s.phase = 'driving';
      return { line: T.destGiveUp, expect: false, intent: 'destination' };
    }
    return { line: T.destUnclear, expect: true, intent: 'destination' };
  }

  // ---- driving ----
  const vent = has(n, VENT_WORDS);
  const jamQ = has(n, JAM_QUESTION);
  if (vent && jamQ) return { line: cat(ventLine(s, n), jamLine(s, now)), expect: false, intent: 'vent' };
  if (vent) return { line: ventLine(s, n), expect: false, intent: 'vent' };

  // Plans changed mid-drive: "Andheri chalo", "ghar chalo".
  if (has(n, GO_WORDS)) {
    const placeId = matchPlace(text);
    if (placeId && placeId !== s.dest) return { ...setDestination(s, placeId, null, now, 'saved'), intent: 'destination' };
    const other = extractOtherPlace(text);
    if (!placeId && other) return { ...setDestination(s, 'other', other, now, 'other'), intent: 'destination' };
  }

  const p = parse(text, db().contacts);
  switch (p.intent) {
    case 'jam_status':
      return { line: jamLine(s, now), expect: false, intent: 'jam_status' };
    case 'calm':
      return { line: ventLine(s, n), expect: false, intent: 'vent' };
    case 'music':
    case 'music_stop':
      return { line: T.soonMusic, expect: false, intent: p.intent };
    case 'send_late':
      return { line: T.soonSend, expect: false, intent: 'send_late' };
    case 'trip_end':
      return { ...endDrive(s, now), intent: 'arrived' };
    case 'help':
    case 'greet':
      return { line: T.helpLine, expect: false, intent: 'help' };
    default:
      return freeChat(s, text, now);
  }
}

async function freeChat(s, text, now) {
  if (!claudeConfigured()) return { line: cat(T.notUnderstood, T.helpLine), expect: false, intent: 'unknown', source: T.keyNotSet };
  const st = publicState(s, now);
  const reply = await chat(s.history, text, `driving ${st.route.from} to ${st.route.to || 'not set yet'}, ETA ${st.eta || 'unknown'}, jam ${s.jamOn ? '12 min ahead' : 'none reported'}; reply language preference: ${db().profile.reply}`);
  if (!reply) return { line: cat(T.notUnderstood, T.helpLine), expect: false, intent: 'unknown', source: 'Claude unavailable' };
  // Claude writes one language; show and speak it as-is.
  return { line: L(reply, reply, reply), expect: false, intent: 'chat', source: 'Claude' };
}

// ---------- events from the app (demo buttons now, GPS in the real app) ----------
export function driveEvent({ sessionId, type, on, now = new Date() }) {
  const s = getSession(sessionId);
  if (!s) return { error: 'no-drive' };
  if (type === 'jam') {
    s.jamOn = Boolean(on);
    if (s.jamOn) s.checkedIn = false;
    return { state: publicState(s, now) };
  }
  if (type === 'checkin') {
    // Once per jam, after the car has been stuck a while.
    if (!s.jamOn || s.checkedIn) return { state: publicState(s, now) };
    s.checkedIn = true;
    s.pending = 'checkin';
    return { line: T.checkin, expect: true, state: publicState(s, now) };
  }
  if (type === 'wake') return { line: T.heyListening, expect: true, state: publicState(s, now) };
  return { state: publicState(s, now) };
}

export function endDrive(s, now = new Date()) {
  if (!s || s.ended) return { line: T.arrivedNoDest, expect: false, end: true };
  s.ended = true;
  const minutes = Math.max(1, Math.round((now - new Date(s.startedAt)) / 60000));
  const d = db();
  d.trips.push({
    id: newId('t'), start: s.startedAt, from: s.from, dest: s.dest || 'other', destLabel: s.destLabel || (s.dest ? null : 'Unknown'),
    minutes, jamMin: s.jamOn ? 12 : 0, breakMin: 0, moments: s.moments, rating: null, seeded: false,
  });
  save();
  sessions.delete(s.id);
  const place = s.dest === 'other' ? said(s.destLabel) : s.dest ? placeLine(s.dest) : null;
  return { line: place ? T.arrived(place) : T.arrivedNoDest, expect: false, end: true };
}

export function endDriveById(sessionId, now) {
  return endDrive(getSession(sessionId), now);
}
