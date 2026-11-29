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
import { deliver } from './messaging.js';
import { findMinutes } from './intents.js';
import { findTrack, nextTrack, firstByArtist, MUSIC_WORDS, ARTIST_DEVA, LIBRARY } from './music.js';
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
    jam: !s.jamOn ? null : s.jamSource === 'gps' ? { live: true, kmh: s.gpsKmh ?? null } : { min: 12, km: 1.5, road: jamRoad(s) },
    evidence: s.evidence || null,
    moments: s.moments,
    stopped: Boolean(s.stopped),
    onBreak: Boolean(s.onBreak),
    breakMin: s.breakMin,
    music: s.music ? { ...LIBRARY.find((t) => t.id === s.music.trackId), playing: s.music.playing } : null,
    ready: s.ready ? cardFor('ready', s.ready.contactId, s.ready.body) : null,
  };
}

function cardFor(type, contactId, body, extra = {}) {
  const c = db().contacts.find((x) => x.id === contactId);
  return { type, to: c ? tt(c.name) : '', nickname: c?.nickname || '', body, ...extra };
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
  jamGps: L('Gaadi kaafi der se bahut dheere chal rahi hai, lagta hai jam hai. Pakka nahi pata kitna lamba hai, par aage 1 km slow hai.', 'गाड़ी काफ़ी देर से बहुत धीरे चल रही है, लगता है जाम है। पक्का नहीं पता कितना लंबा है, पर आगे 1 किलोमीटर स्लो है।', "We've been crawling for a while, looks like a jam. Not sure how long it is, but the next 1 km is slow."),
  noJamNoDest: L('Pakka nahi pata, par aage 1 km thoda slow hai.', 'पक्का नहीं पता, पर आगे 1 किलोमीटर थोड़ा स्लो है।', "Not sure, but the next 1 km is a bit slow."),
  checkin: L('Jam lag gaya? Kuch help chahiye?', 'जाम लग गया? कुछ हेल्प चाहिए?', 'Stuck in a jam? Need anything?'),
  checkinNo: L("Theek hai, main yahin hoon. Zarurat ho toh 'Saathi' bolo.", "ठीक है, मैं यहीं हूँ। ज़रूरत हो तो 'साथी' बोलो।", "Okay, I'm right here. Say 'Saathi' if you need me."),
  heyListening: L('Haan, boliye?', 'हाँ, बोलिए?', 'Yes, tell me?'),
  helpLine: L("Main jam ka haal bata sakta hoon, aapko shaant kar sakta hoon, aur kahin aur chalna ho toh bas jagah ka naam boliye.", "मैं जाम का हाल बता सकता हूँ, आपको शांत कर सकता हूँ, और कहीं और चलना हो तो बस जगह का नाम बोलिए।", "I can tell you about the jam, help you calm down, and if plans change just say the place."),
  notUnderstood: L('Ye abhi samajh nahi aaya.', 'ये अभी समझ नहीं आया।', "I didn't get that one yet."),
  keyNotSet: 'Claude key not set - built-in commands only',
  musicOffer: (fav) => L(`Mood theek karne ke liye aapka favourite ${fav} laga doon? Ya koi aur gaana, bas naam bolo.`, `मूड ठीक करने के लिए आपका फ़ेवरेट ${ARTIST_DEVA[fav] || fav} लगा दूँ? या कोई और गाना, बस नाम बोलो।`, `Shall I put on your favourite, ${fav}, to lift the mood? Or just name a song.`),
  musicOfferAny: L('Mood theek karne ke liye kuch gaana laga doon? Bas naam bolo.', 'मूड ठीक करने के लिए कुछ गाना लगा दूँ? बस नाम बोलो।', 'Shall I play something to lift the mood? Just name it.'),
  playing: (t) => L(`${t.title}, ${t.artist}. Enjoy karo!`, `${t.title}, ${ARTIST_DEVA[t.artist] || t.artist}। एन्जॉय करो!`, `${t.title} by ${t.artist}. Enjoy!`),
  noTrack: L('Ye gaana abhi library mein nahi hai. Kishore Kumar, Arijit, bhajan ya chill bolo.', 'ये गाना अभी लाइब्रेरी में नहीं है। किशोर कुमार, अरिजीत, भजन या चिल बोलो।', "That song isn't in the library yet. Try Kishore Kumar, Arijit, bhajan or chill."),
  paused: L('Gaana roka.', 'गाना रोका।', 'Paused.'),
  resumed: L('Phir se chalu.', 'फिर से चालू।', 'Playing again.'),
  stopped: L('Gaana band.', 'गाना बंद।', 'Music off.'),
  volDown: L('Volume kam kar diya.', 'वॉल्यूम कम कर दिया।', 'Turned it down.'),
  volUp: L('Volume badha diya.', 'वॉल्यूम बढ़ा दिया।', 'Turned it up.'),
  noMusic: L('Abhi koi gaana nahi chal raha.', 'अभी कोई गाना नहीं चल रहा।', "Nothing's playing right now."),
  okay: L('Theek hai.', 'ठीक है।', 'Okay.'),

  // Breaks, heading away, arrival
  backFromBreak: (dest, min) => cat(L('Wapas aa gaye! Kaisa raha break?', 'वापस आ गए! कैसा रहा ब्रेक?', 'Welcome back! How was the break?'), dest ? cat(L('Chalo,', 'चलो,', "Let's go,"), dest, L(`${min} minute.`, `${min} मिनट।`, `${min} minutes.`)) : null),
  breakReply: L('Waah! Chalo, chalte hain.', 'वाह! चलो, चलते हैं।', "Nice! Let's get going."),
  longBreak: L('Kaafi lamba break ho gaya. Aaj ka safar yahin khatam karein?', 'काफ़ी लंबा ब्रेक हो गया। आज का सफ़र यहीं ख़त्म करें?', "That was a long break. Shall we end today's trip here?"),
  carryOn: L('Theek hai, chalte hain.', 'ठीक है, चलते हैं।', "Okay, let's carry on."),
  away: L('Kya hua, hum wahan nahi ja rahe? Sab theek? Kuch ghar pe bhool gaye kya?', 'क्या हुआ, हम वहाँ नहीं जा रहे? सब ठीक? कुछ घर पे भूल गए क्या?', "What happened, aren't we going there? All okay? Forgot something at home?"),
  forgot: (dest) => cat(L('Koi baat nahi, ghar ho ke', 'कोई बात नहीं, घर हो के', "No problem, we'll go home first, then"), dest, L('chalte hain.', 'चलते हैं।', '.')),
  allGood: L('Theek hai. Main chup rehta hoon.', 'ठीक है। मैं चुप रहता हूँ।', "Okay. I'll stay quiet."),
  arrivedAsk: (place) => cat(place, L('pahunch gaye! Aaj ka safar 1 se 5?', 'पहुँच गए! आज का सफ़र 1 से 5?', "reached! How was today's drive, 1 to 5?")),
  arrivedAskNoDest: L('Pahunch gaye! Aaj ka safar 1 se 5?', 'पहुँच गए! आज का सफ़र 1 से 5?', "You've arrived! How was today's drive, 1 to 5?"),
  emergency: L('Aap theek ho? Zarurat ho toh 112 call karoon?', 'आप ठीक हो? ज़रूरत हो तो 112 कॉल करूँ?', 'Are you okay? Shall I call 112?'),
  emergencyCall: L('112 call laga raha hoon. Gaadi side mein roko, main saath hoon.', '112 कॉल लगा रहा हूँ। गाड़ी साइड में रोको, मैं साथ हूँ।', "Calling 112. Pull over to the side, I'm with you."),
  emergencyOk: L('Shukar hai. Aaram se, main saath hoon.', 'शुक्र है। आराम से, मैं साथ हूँ।', "Thank goodness. Take it easy, I'm with you."),
  sosWaiting: L("Main yahin hoon. 112 ke liye 'haan' bolo ya button dabao.", "मैं यहीं हूँ। 112 के लिए 'हाँ' बोलो या बटन दबाओ।", "I'm right here. Say 'yes' or press the button for 112."),
  emergencyAgain: L('Aap theek ho? Haan ya nahi boliye.', 'आप ठीक हो? हाँ या नहीं बोलिए।', 'Are you okay? Say yes or no.'),

  // Late updates and calls - never sent without a clear "haan".
  askSend: (c) => cat(L('', '', 'Send this to'), c, L('ko ye bhejoon?', 'को ये भेजूँ?', '?')),
  sent: L('Bhej diya.', 'भेज दिया।', 'Sent.'),
  cancelled: L('Theek hai, nahi bheja.', 'ठीक है, नहीं भेजा।', "Okay, I didn't send it."),
  sendUnclear: (c) => cat(L('Clear nahi sunai diya, bahut shor hai.', 'क्लियर नहीं सुनाई दिया, बहुत शोर है।', "I couldn't hear clearly, it's very noisy."), L('', '', 'Send it to'), c, L('ko bhejoon? Haan ya nahi?', 'को भेजूँ? हाँ या नहीं?', '? Yes or no?')),
  whoNoisy: L('Clear nahi sunai diya, bahut shor hai. Kis ko late bata doon?', 'क्लियर नहीं सुनाई दिया, बहुत शोर है। किस को लेट बता दूँ?', "I couldn't hear clearly, it's very noisy. Who should I tell you're late?"),
  who: (names) => cat(L('Kisko bataun?', 'किसको बताऊँ?', 'Who should I tell?'), names, L('?', '?', '?')),
  whoTwo: (a, b) => cat(L('Sorry, phir se clear nahi hua.', 'सॉरी, फिर से क्लियर नहीं हुआ।', "Sorry, still couldn't make it out."), a, L('ko ya', 'को या', 'or'), b, L('ko?', 'को?', '?')),
  readyKept: L("Shor bahut hai. Message ready rakha hai, signal pe 'haan' bolo ya ek tap kar do.", "शोर बहुत है। मैसेज रेडी रखा है, सिग्नल पे 'हाँ' बोलो या एक टैप कर दो।", "It's too noisy. The message is ready; say 'yes' at the signal or tap once."),
  signalOffer: (c) => cat(L('Signal pe ruke ho.', 'सिग्नल पे रुके हो।', "You're stopped at a signal."), c, L('wala message ready hai, ab bhejoon?', 'वाला मैसेज रेडी है, अब भेजूँ?', "'s message is ready, send it now?")),
  cardStays: L('Theek hai, card yahin rakha hai.', 'ठीक है, कार्ड यहीं रखा है।', "Okay, the card stays right here."),
  noContacts: L('Koi contact saved nahi hai. Home pe menu se setup mein jod lo.', 'कोई कॉन्टैक्ट सेव नहीं है। होम पे मेन्यू से सेटअप में जोड़ लो।', 'No contacts are saved. Add some from the Home menu, in setup.'),
  askCall: (c) => cat(L('', '', 'Call'), c, L('ko call karoon?', 'को कॉल करूँ?', '?')),
  calling: (c) => cat(L('', '', 'Calling'), c, L('ko call laga raha hoon.', 'को कॉल लगा रहा हूँ।', '.')),
  whoCall: (names) => cat(L('Kisko call karoon?', 'किसको कॉल करूँ?', 'Who should I call?'), names, L('?', '?', '?')),
  callCancelled: L('Theek hai, call nahi kiya.', 'ठीक है, कॉल नहीं किया।', "Okay, I won't call."),
  later: L('Koi baat nahi, baad mein dekh lenge.', 'कोई बात नहीं, बाद में देख लेंगे।', "No problem, we'll do it later."),
  breakVoice: L('Achha idea hai. Safe jagah gaadi side mein lagao; engine band karte hi main trip pause kar dunga.', 'अच्छा आइडिया है। सेफ़ जगह गाड़ी साइड में लगाओ; इंजन बंद करते ही मैं ट्रिप पॉज़ कर दूँगा।', "Good idea. Pull over somewhere safe; I'll pause the trip as soon as the engine is off."),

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

// ---------- late updates and calls ----------
const TELL = ['bata do', 'batao', 'bata de', 'bol do', 'bolo', 'bol de', 'keh do', 'inform', 'tell', 'message', 'msg', 'text', 'sms', 'update', 'bhej',
  'बता दो', 'बताओ', 'बता दे', 'बोल दो', 'बोलो', 'कह दो', 'मैसेज', 'भेज'];
const LATE = ['late', 'der', 'लेट', 'देर'];
const CALL = ['call', 'phone kar', 'phone laga', 'phone karo', 'baat karao', 'कॉल', 'फ़ोन', 'फोन'];

function lev(a, b) {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 1) return 2;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return dp[m][n];
}

/** Saved contact named in the sentence - also "Raahul", "bos", or Devanagari "राहुल". */
export function findContactFuzzy(text) {
  const n = normalize(text);
  const roman = ` ${translit(n).toLowerCase().replace(/\s+/g, ' ').trim()} `;
  const tokens = roman.trim().split(' ').filter((t) => t.length >= 3);
  const contacts = db().contacts;
  for (const c of contacts) {
    const names = [c.nickname, c.name, ...(c.aliases || [])].filter(Boolean).map((a) => String(a).toLowerCase());
    const romanNames = names.map((a) => translit(a).toLowerCase());
    if ([...names, ...romanNames].some((a) => n.includes(` ${a} `) || roman.includes(` ${a} `))) return c;
  }
  for (const c of contacts) {
    const words = [c.nickname, c.name].filter(Boolean).flatMap((a) => translit(String(a)).toLowerCase().split(' ')).filter((w) => w.length >= 4);
    if (tokens.some((t) => words.some((w) => lev(t, w) <= 1))) return c;
  }
  return null;
}

const contactLine = (c) => said(c.name);

function lateMinutes(s, text, now) {
  const m = findMinutes(normalize(text));
  if (m) return m;
  if (s.jamOn) return 15;
  const base = ROUTE_BASE[`${s.from}-${s.dest}`] || 30;
  return Math.max(10, Math.ceil((driveMinutes(s, now) - base) / 5) * 5);
}

function messageBody(s, c, minutes, now) {
  const me = tt(db().profile.name || 'Driver');
  const road = jamRoad(s);
  const eta = s.dest ? etaAt(now, driveMinutes(s, now)) : etaAt(now, minutes + 15);
  const english = db().profile.reply === 'en' || /boss|manager|sir/i.test(c.nickname || '');
  return english
    ? `${me} is stuck in traffic${road ? ` near ${road}` : ''}. Running about ${minutes} min late, ETA ${eta}.`
    : `${me} traffic mein hai${road ? `, ${road} ke paas` : ''}. Lagbhag ${minutes} minute late, ETA ${eta}.`;
}

function proposeSend(s, c, minutes, now) {
  const body = messageBody(s, c, minutes, now);
  s.pending = { type: 'send', contactId: c.id, minutes, body, tries: 0 };
  return { line: T.askSend(contactLine(c)), expect: true, intent: 'send_late', card: cardFor('preview', c.id, body) };
}

function proposeCall(s, c) {
  s.pending = { type: 'call', contactId: c.id, tries: 0 };
  return { line: T.askCall(contactLine(c)), expect: true, intent: 'call', card: cardFor('call_confirm', c.id, '') };
}

async function doSend(s, contactId, body) {
  const c = db().contacts.find((x) => x.id === contactId);
  s.pending = null;
  s.ready = null;
  if (!c) return { line: T.noContacts, expect: false, intent: 'send_late' };
  const entry = await deliver(c, body);
  return { line: T.sent, expect: false, intent: 'sent', card: cardFor('sent', c.id, body, { status: entry.status, note: entry.note }) };
}

function keepReady(s, contactId, body) {
  s.pending = null;
  s.ready = { contactId, body, offered: false };
  return { line: T.readyKept, expect: false, intent: 'ready', card: cardFor('ready', contactId, body) };
}

function namesLine(contacts) {
  const names = contacts.map((c) => contactLine(c));
  if (names.length <= 1) return names[0] || L('', '', '');
  return cat(...names.slice(0, -1).flatMap((x, i) => (i ? [L(',', ',', ','), x] : [x])), L('ya', 'या', 'or'), names[names.length - 1]);
}

function startUpdate(s, text, n, now, confidence, kind) {
  const contacts = db().contacts;
  if (!contacts.length) return { line: T.noContacts, expect: false, intent: kind };
  const c = findContactFuzzy(text);
  if (c) return kind === 'call' ? proposeCall(s, c) : proposeSend(s, c, lateMinutes(s, text, now), now);
  s.pending = { type: 'pick', kind, minutes: kind === 'send' ? lateMinutes(s, text, now) : null, tries: 0 };
  if (kind === 'call') return { line: T.whoCall(namesLine(contacts.slice(0, 3))), expect: true, intent: 'call' };
  // Half-heard ("...ko bata do... late...") sounds like noise; a clear sentence just needs a name.
  const noisy = confidence > 0 && confidence < 0.6;
  return { line: noisy ? T.whoNoisy : T.who(namesLine(contacts.slice(0, 3))), expect: true, intent: 'send_late' };
}

/** Saathi asked something about a message or call; this is the answer. */
async function answerPending(s, text, now) {
  const p = s.pending;
  const yn = parse(text, [], { awaiting: 'x' }).intent;
  const c = findContactFuzzy(text);

  if (p.type === 'send') {
    if (c && c.id !== p.contactId) return proposeSend(s, c, p.minutes, now); // "Nahi, Mummy ko"
    if (yn === 'yes') return doSend(s, p.contactId, p.body);
    if (yn === 'no') {
      s.pending = null;
      if (p.atSignal) return { line: T.cardStays, expect: false, intent: 'cancel' };
      return { line: T.cancelled, expect: false, intent: 'cancel' };
    }
    p.tries++;
    if (p.atSignal) { s.pending = null; return { line: T.cardStays, expect: false, intent: 'ready' }; }
    if (p.tries === 1) {
      const pc = db().contacts.find((x) => x.id === p.contactId);
      return { line: T.sendUnclear(contactLine(pc)), expect: true, intent: 'send_late', card: cardFor('preview', p.contactId, p.body) };
    }
    return keepReady(s, p.contactId, p.body); // never a third time
  }

  if (p.type === 'pick') {
    if (c) return p.kind === 'call' ? proposeCall(s, c) : proposeSend(s, c, p.minutes || lateMinutes(s, text, now), now);
    if (yn === 'no') { s.pending = null; return { line: p.kind === 'call' ? T.callCancelled : T.cancelled, expect: false, intent: 'cancel' }; }
    p.tries++;
    const [a, b] = db().contacts;
    if (p.tries === 1 && a && b) {
      return {
        line: T.whoTwo(contactLine(a), contactLine(b)), expect: true, intent: 'pick',
        card: { type: 'choices', options: [a, b].map((x) => ({ id: x.id, label: tt(x.name), nickname: x.nickname })) },
      };
    }
    s.pending = null;
    if (p.kind === 'send' && a) return keepReady(s, a.id, messageBody(s, a, p.minutes || 15, now));
    return { line: T.later, expect: false, intent: 'cancel' };
  }

  if (p.type === 'call') {
    if (c && c.id !== p.contactId) return proposeCall(s, c);
    const pc = db().contacts.find((x) => x.id === p.contactId);
    if (yn === 'yes') { s.pending = null; return { line: T.calling(contactLine(pc)), expect: false, intent: 'calling', card: cardFor('calling', pc.id, '', { number: pc.phone }) }; }
    if (yn === 'no') { s.pending = null; return { line: T.callCancelled, expect: false, intent: 'cancel' }; }
    p.tries++;
    if (p.tries === 1) return { line: T.askCall(contactLine(pc)), expect: true, intent: 'call' };
    s.pending = null;
    return { line: T.later, expect: false, intent: 'cancel' };
  }
  s.pending = null;
  return null;
}

// ---------- music ----------
function play(s, track) {
  s.music = { trackId: track.id, playing: true };
  const p = db().profile;
  if (p.favArtist !== track.artist && track.artist !== 'Bhajan') { p.favArtist = track.artist; save(); } // learns your favourite
  return { line: T.playing(track), expect: false, intent: 'music', music: { action: 'play', track } };
}

/** Music commands. Returns null if the sentence isn't about music. */
function musicCommand(s, text, n) {
  const songWords = has(n, MUSIC_WORDS.song);
  const playing = Boolean(s.music);
  if (has(n, ['band', 'stop', 'बंद', 'स्टॉप']) && (songWords || playing)) {
    if (!playing) return { line: T.noMusic, expect: false, intent: 'music' };
    s.music = null;
    return { line: T.stopped, expect: false, intent: 'music', music: { action: 'stop' } };
  }
  if (playing && has(n, MUSIC_WORDS.next)) {
    const t = nextTrack(s.music.trackId);
    return play(s, t);
  }
  if (playing && has(n, MUSIC_WORDS.down)) return { line: T.volDown, expect: false, intent: 'music', music: { action: 'volume', level: 'low' } };
  if (playing && has(n, MUSIC_WORDS.up)) return { line: T.volUp, expect: false, intent: 'music', music: { action: 'volume', level: 'high' } };
  if (playing && has(n, MUSIC_WORDS.pause) && (songWords || n.trim().split(' ').length <= 3)) {
    s.music.playing = false;
    return { line: T.paused, expect: false, intent: 'music', music: { action: 'pause' } };
  }
  if (playing && !s.music.playing && has(n, MUSIC_WORDS.resume)) {
    s.music.playing = true;
    return { line: T.resumed, expect: false, intent: 'music', music: { action: 'resume' } };
  }
  const wantsPlay = has(n, MUSIC_WORDS.play) || songWords;
  const found = findTrack(text);
  if (found && (wantsPlay || found.by === 'title')) return play(s, found.track);
  if (wantsPlay && songWords) {
    const fav = firstByArtist(db().profile.favArtist);
    return fav ? play(s, fav) : { line: T.noTrack, expect: false, intent: 'music' };
  }
  return null;
}

/** After venting, offer a song once per drive (if nothing is playing). */
function withMusicOffer(s, out) {
  if (s.music?.playing || s.musicOffered) return out;
  s.musicOffered = true;
  s.pending = { type: 'music_offer' };
  const fav = db().profile.favArtist;
  return { ...out, followUp: fav ? T.musicOffer(fav) : T.musicOfferAny, expect: true };
}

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
    music: null,        // { trackId, playing }
    musicOffered: false,
    breakMin: 0,
    onBreak: null,
    awayAsked: false,
    jamEver: false,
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
  s.planned = { at: now.toISOString(), min: driveMinutes(s, now), breakAt: s.breakMin };
  const eta = etaAt(now, s.planned.min);
  let line;
  if (how === 'guess') line = T.setGuess(eta);
  else if (dest === 'other') line = T.setOther(said(label), eta);
  else line = T.setSaved(placeLine(dest), eta);
  return { line: cat(line, s.firstHintDone ? null : T.wakeHint), expect: false };
}

/** Minutes stuck in jams this trip: measured from GPS, or the demo jam's 12 minutes. */
function jamMinutes(s, now) {
  if (s.gpsJam) {
    const open = s.jamOnSince ? Math.round((now - new Date(s.jamOnSince)) / 60000) + 3 : 0; // +3: the minutes it took to detect
    return (s.gpsJamMin || 0) + open;
  }
  return s.jamEver || s.jamOn ? 12 : 0;
}

function jamLine(s, now) {
  if (s.jamOn && s.jamSource === 'gps') {
    // Detected from our own speed: no traffic data on how long it is, so don't invent one.
    return T.jamGps;
  }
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
export async function talk({ sessionId, text, now = new Date(), confidence = 0 }) {
  const s = getSession(sessionId);
  if (!s) return { line: T.notUnderstood, expect: false, error: 'no-drive' };
  // Hindi recognition writes English words in Devanagari ("आई वांट टू टेक ए ब्रेक"):
  // also match the English-letter reading so both scripts are understood.
  const heard = hasDevanagari(text) ? `${text} ${translit(text)}` : String(text);
  const n = normalize(heard);
  const out = await route(s, heard, n, now, Number(confidence) || 0);
  s.history.push({ role: 'user', content: String(text) }, { role: 'assistant', content: out.line.r });
  s.history = s.history.slice(-12);
  if (out.line && s.dest) s.firstHintDone = true;
  return { ...out, state: publicState(s, now) };
}

async function route(s, text, n, now, confidence) {
  // Safety first, always.
  if (has(n, EMERGENCY)) {
    s.pending = { type: 'emergency', tries: 0 };
    return { line: T.emergency, expect: true, intent: 'emergency', card: { type: 'emergency' } };
  }

  if (s.pending?.type === 'emergency') {
    const yn = parse(text, [], { awaiting: 'x' }).intent;
    if (yn === 'yes' || has(n, ['112', 'call', 'कॉल', 'ambulance', 'एम्बुलेंस'])) {
      s.pending = null;
      return { line: T.emergencyCall, expect: false, intent: 'calling', card: { type: 'calling', to: '112', nickname: 'Emergency', emergency: true } };
    }
    if (yn === 'no' || has(n, ['theek', 'thik', 'fine', 'okay', 'ठीक'])) {
      s.pending = null;
      return { line: T.emergencyOk, expect: false, intent: 'emergency_ok', card: { type: 'clear' } };
    }
    s.pending.tries++;
    if (s.pending.tries < 2) return { line: T.emergencyAgain, expect: true, intent: 'emergency', card: { type: 'emergency' } };
    // The SOS screen stays with big buttons and Saathi keeps listening for yes/no, without asking again.
    return { line: T.sosWaiting, expect: true, intent: 'emergency', card: { type: 'emergency' } };
  }

  if (['send', 'pick', 'call'].includes(s.pending?.type)) {
    const out = await answerPending(s, text, now);
    if (out) return out;
  }

  if (s.pending?.type === 'music_offer') {
    s.pending = null;
    const yn = parse(text, [], { awaiting: 'x' }).intent;
    const found = findTrack(text);
    if (found) return play(s, found.track);
    if (yn === 'yes') {
      const fav = firstByArtist(db().profile.favArtist) || LIBRARY.find((t) => t.tags.includes('chill'));
      return play(s, fav);
    }
    if (yn === 'no') return { line: T.okay, expect: false, intent: 'music_no' };
  }

  if (s.pending?.type === 'break_chat') {
    s.pending = null;
    // Small talk about the break gets a friendly reply; a real command still works.
    const kind = parse(text, db().contacts).intent;
    if (['unknown', 'greet', 'calm'].includes(kind) && !has(n, VENT_WORDS) && !findTrack(text)) return { line: T.breakReply, expect: false, intent: 'break' };
  }

  if (s.pending?.type === 'end_confirm') {
    s.pending = null;
    const yn = parse(text, [], { awaiting: 'x' }).intent;
    if (yn === 'yes') return { ...endDrive(s, now), intent: 'arrived' };
    return { line: T.carryOn, expect: false, intent: 'break' };
  }

  if (s.pending?.type === 'away') {
    s.pending = null;
    const placeId = matchPlace(text);
    if (has(n, ['bhool', 'bhul', 'forgot', 'भूल'])) {
      const dest = s.dest === 'other' ? said(s.destLabel) : placeLine(s.dest);
      return { line: T.forgot(dest), expect: false, intent: 'away' };
    }
    if (has(n, GO_WORDS) || (placeId && placeId !== s.dest)) {
      if (placeId && placeId !== s.dest) return { ...setDestination(s, placeId, null, now, 'saved'), intent: 'destination' };
      const other = extractOtherPlace(text);
      if (other) return { ...setDestination(s, 'other', other, now, 'other'), intent: 'destination' };
    }
    return { line: T.allGood, expect: false, intent: 'away' }; // "sab theek, bas raasta badla"
  }

  if (s.pending?.type === 'checkin') {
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
  if (vent && jamQ) return withMusicOffer(s, { line: cat(ventLine(s, n), jamLine(s, now)), expect: false, intent: 'vent' });
  if (vent) return withMusicOffer(s, { line: ventLine(s, n), expect: false, intent: 'vent' });

  const music = musicCommand(s, text, n);
  if (music) return music;

  // Plans changed mid-drive: "Andheri chalo", "ghar chalo".
  if (has(n, GO_WORDS)) {
    const placeId = matchPlace(text);
    if (placeId && placeId !== s.dest) return { ...setDestination(s, placeId, null, now, 'saved'), intent: 'destination' };
    const other = extractOtherPlace(text);
    if (!placeId && other) return { ...setDestination(s, 'other', other, now, 'other'), intent: 'destination' };
  }

  // "I want to take a break" / "chai peeni hai": the break itself starts when the engine goes off.
  if (has(n, ['break', 'brek', 'chai', 'tea', 'ब्रेक', 'चाय']) && has(n, ['want', 'take', 'lena', 'leni', 'peeni', 'pini', 'chahiye', 'karna', 'rukna', 'need', 'लेना', 'पीनी', 'चाहिए', 'रुकना'])) {
    return { line: T.breakVoice, expect: false, intent: 'break_request' };
  }

  // Calls and "running late" updates (contact names can be a little off: "Raahul", "bos").
  const contact = findContactFuzzy(text);
  if (has(n, CALL) && (contact || has(n, ['karo', 'karna', 'lagao', 'करो', 'लगाओ']))) return startUpdate(s, text, n, now, confidence, 'call');
  if ((has(n, TELL) && (contact || has(n, LATE))) || (contact && has(n, LATE))) return startUpdate(s, text, n, now, confidence, 'send');

  const p = parse(text, db().contacts);
  switch (p.intent) {
    case 'jam_status':
      return { line: jamLine(s, now), expect: false, intent: 'jam_status' };
    case 'calm':
      return withMusicOffer(s, { line: ventLine(s, n), expect: false, intent: 'vent' });
    case 'music_stop':
      if (!s.music) return { line: T.noMusic, expect: false, intent: 'music' };
      s.music = null;
      return { line: T.stopped, expect: false, intent: 'music', music: { action: 'stop' } };
    case 'music': {
      const fav = firstByArtist(db().profile.favArtist) || LIBRARY.find((t) => t.tags.includes('chill'));
      return play(s, fav);
    }
    case 'send_late':
      return startUpdate(s, text, n, now, confidence, 'send');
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
export async function driveEvent({ sessionId, type, on, source, kmh, now = new Date() }) {
  const s = getSession(sessionId);
  if (!s) return { error: 'no-drive' };
  const withState = (o = {}) => ({ ...o, state: publicState(s, now) });

  if (type === 'jam') {
    s.jamOn = Boolean(on);
    const was = s.jamOnSince;
    s.jamSource = source === 'gps' ? 'gps' : 'demo';
    if (s.jamSource === 'gps') {
      s.gpsJam = true;
      if (on && !was) s.jamOnSince = now.toISOString();
      if (!on && was) { s.gpsJamMin = (s.gpsJamMin || 0) + Math.round((now - new Date(was)) / 60000) + 3; s.jamOnSince = null; }
    }
    if (kmh != null) s.gpsKmh = Math.round(Number(kmh)) || 0;
    if (s.jamOn) s.jamEver = true;
    if (s.jamOn) s.checkedIn = false;
    return withState();
  }
  if (type === 'checkin') {
    // Once per jam, after the car has been stuck a while - and never over another question.
    if (!s.jamOn || s.checkedIn || s.pending) return withState();
    s.checkedIn = true;
    s.pending = { type: 'checkin' };
    return withState({ line: T.checkin, expect: true });
  }
  if (type === 'signal') {
    // Car stopped (GPS speed ~0 near a signal): a safer moment to offer a waiting message, once, by voice.
    s.stopped = true;
    const offer = (contactId, body, minutes) => {
      s.pending = { type: 'send', contactId, body, minutes, tries: 0, atSignal: true };
      const c = db().contacts.find((x) => x.id === contactId);
      return withState({ line: T.signalOffer(c ? contactLine(c) : L('', '', '')), expect: true, card: cardFor('ready', contactId, body, { atSignal: true }) });
    };
    // 1. A preview still waiting for "haan" (e.g. "Boss ko bol do late" with no answer yet).
    if (s.pending?.type === 'send' && !s.pending.atSignal) return offer(s.pending.contactId, s.pending.body, s.pending.minutes);
    // 2. A ready card kept after Saathi couldn't hear. Small open questions (music offer,
    //    jam check-in, break chat, heading away) give way; calls, choices and SOS don't.
    const minor = ['music_offer', 'checkin', 'break_chat', 'away'];
    if (s.ready && !s.ready.offered && (!s.pending || minor.includes(s.pending.type))) {
      s.ready.offered = true;
      return offer(s.ready.contactId, s.ready.body, null);
    }
    const reason = s.ready?.offered ? 'already_offered' : s.ready || s.pending ? 'busy' : 'nothing';
    return withState({ reason });
  }
  if (type === 'moving') {
    s.stopped = false;
    if (s.ready?.offered) s.ready = null; // "Gaadi chalte hi ye card hat jayega"
    if (s.pending?.atSignal) s.pending = null;
    return withState({ card: { type: 'clear' } });
  }
  if (type === 'send_ready') {
    if (!s.ready) return withState();
    return withState(await doSend(s, s.ready.contactId, s.ready.body));
  }
  if (type === 'jam_seen') { s.jamEver = true; return withState(); }
  if (type === 'break_start') {
    // Engine off / driver walked away before reaching: pause the trip, keep the clock running.
    if (!s.onBreak) s.onBreak = { start: now.toISOString() };
    const wasPlaying = s.music?.playing;
    if (s.music) s.music.playing = false;
    return withState({ card: { type: 'break', since: clock12(now) }, music: wasPlaying ? { action: 'pause' } : undefined });
  }
  if (type === 'break_end') {
    if (!s.onBreak) return withState();
    const start = new Date(s.onBreak.start);
    const min = Math.max(1, Math.round((now - start) / 60000));
    s.breakMin += min;
    s.onBreak = null;
    if (min >= 120) {
      s.pending = { type: 'end_confirm' };
      return withState({ line: T.longBreak, expect: true });
    }
    s.pending = { type: 'break_chat' };
    const dest = !s.dest ? null : s.dest === 'other' ? said(s.destLabel) : said(areaOf(s.dest) || s.dest);
    // Time left = planned drive minus time already spent driving (breaks not counted).
    const driven = s.planned ? Math.round((now - new Date(s.planned.at)) / 60000) - (s.breakMin - s.planned.breakAt) : 0;
    const remaining = s.dest ? Math.max(5, (s.planned?.min ?? driveMinutes(s, now)) - Math.max(0, driven)) : null;
    return withState({
      line: T.backFromBreak(dest, remaining), expect: true,
      card: { type: 'break_summary', stoppedAt: clock12(start), backAt: clock12(now), jamMin: jamMinutes(s, now), breakMin: s.breakMin, remaining },
    });
  }
  if (type === 'away') {
    // Distance to the destination kept growing for ~5 minutes. Ask once per trip, never nag.
    if (s.awayAsked || !s.dest || s.pending) return withState();
    s.awayAsked = true;
    s.pending = { type: 'away' };
    return withState({ line: T.away, expect: true, card: { type: 'away', minutes: 5, km: 1.8 } });
  }
  if (type === 'arrive') return withState(endDrive(s, now));
  if (type === 'timeout') {
    // 8 seconds of silence after a question cancels it quietly (a ready card stays).
    if (s.pending && s.pending.type !== 'emergency') s.pending = null;
    return withState();
  }
  return withState();
}

export function endDrive(s, now = new Date()) {
  if (!s || s.ended) return { line: T.arrivedAskNoDest, expect: false, end: true };
  s.ended = true;
  if (s.onBreak) { s.breakMin += Math.max(0, Math.round((now - new Date(s.onBreak.start)) / 60000)); s.onBreak = null; }
  const minutes = Math.max(1, Math.round((now - new Date(s.startedAt)) / 60000) - s.breakMin);
  const jamMin = jamMinutes(s, now);
  const trip = {
    id: newId('t'), start: s.startedAt, from: s.from, dest: s.dest || 'other', destLabel: s.destLabel || (s.dest ? null : 'Unknown'),
    minutes, jamMin, breakMin: s.breakMin, moments: s.moments, rating: null, seeded: false,
  };
  db().trips.push(trip);
  save();
  sessions.delete(s.id);
  const place = s.dest === 'other' ? said(s.destLabel) : s.dest ? placeLine(s.dest) : null;
  return {
    line: place ? T.arrivedAsk(place) : T.arrivedAskNoDest,
    expect: false,
    end: true,
    music: { action: 'stop' },
    summary: {
      tripId: trip.id,
      place: place || null,
      leftAt: clock12(new Date(s.startedAt)),
      arrivedAt: clock12(now),
      jamMin,
      breakMin: s.breakMin,
      moments: s.moments,
    },
  };
}

const RATING_WORDS = [
  [1, ['1', 'ek', 'one', 'एक', 'bekaar', 'bekar', 'bura', 'kharab', 'bakwas', 'बेकार', 'बुरा', 'ख़राब', 'खराब']],
  [2, ['2', 'do', 'two', 'दो', 'theek nahi', 'thik nahi']],
  [3, ['3', 'teen', 'three', 'तीन', 'thik-thak', 'thik thak', 'theek thaak', 'theek thak', 'okay', 'ठीक-ठाक', 'ठीक ठाक']],
  [4, ['4', 'char', 'chaar', 'four', 'चार', 'accha', 'achha', 'acha', 'good', 'अच्छा']],
  [5, ['5', 'paanch', 'panch', 'five', 'पाँच', 'पांच', 'badhiya', 'mast', 'zabardast', 'great', 'बढ़िया', 'मस्त', 'ज़बरदस्त']],
];

/** "Teen. Thik-thak tha." -> 3. Numbers win over mood words. */
export function parseRating(text) {
  const n = normalize(text);
  const words = n.trim().split(' ');
  for (const [r, keys] of RATING_WORDS) if (keys.slice(0, 4).some((k) => words.includes(k))) return r;
  for (const [r, keys] of RATING_WORDS) if (keys.slice(4).some((k) => n.includes(k))) return r;
  return null;
}

export function rateTrip(tripId, rating) {
  const t = db().trips.find((x) => x.id === tripId);
  if (!t || !(rating >= 1 && rating <= 5)) return null;
  t.rating = rating;
  save();
  return {
    rating,
    line: L('Note kar liya. Sunday ko bataunga kaunsa time sabse aaram ka raha.', 'नोट कर लिया। संडे को बताऊँगा कौनसा टाइम सबसे आराम का रहा।', "Noted. On Sunday I'll tell you which leave time was the calmest."),
  };
}

export function endDriveById(sessionId, now) {
  return endDrive(getSession(sessionId), now);
}
