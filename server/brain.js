// The conversation engine: takes one spoken sentence, works out what the
// driver wants, does it, and returns what Saathi should say back.
import { parse } from './intents.js';
import { snapshot } from './traffic.js';
import { db } from './store.js';
import { deliver } from './messaging.js';
import { bestLeaveTime, startTrip, endTrip, tomorrow, nextWorkday } from './trips.js';
import { chat, claudeConfigured } from './llm.js';

const sessions = new Map();

function getSession(id) {
  const key = String(id || 'default').slice(0, 64);
  if (!sessions.has(key)) sessions.set(key, { pending: null, history: [] });
  return sessions.get(key);
}

const isHindi = (lang) => String(lang).toLowerCase().startsWith('hi');
const say = (lang, hi, en) => (isHindi(lang) ? hi : en);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function contactNames(lang) {
  const names = db().contacts.map((c) => c.name);
  if (names.length <= 1) return names.join('');
  return names.slice(0, -1).join(', ') + say(lang, ' या ', ' or ') + names.at(-1);
}

// ---------- intent handlers ----------

function jamStatus(lang, now) {
  const s = snapshot(now);
  if (s.label === 'clear') {
    return {
      reply: say(lang,
        `रास्ता लगभग खाली है। ऑफिस पहुँचने में करीब ${s.etaMin} मिनट लगेंगे।`,
        `The road is mostly clear. About ${s.etaMin} minutes to the office.`),
      data: { traffic: s },
    };
  }
  const clears = s.clearsInMin >= 180
    ? say(lang, 'अगले तीन घंटे तक ऐसा ही रहने वाला है।', 'It is likely to stay like this for the next three hours.')
    : say(lang, `करीब ${s.clearsInMin} मिनट में ट्रैफिक हल्का होगा।`, `It should ease in about ${s.clearsInMin} minutes.`);
  return {
    reply: say(lang,
      `आगे लगभग ${s.jamKm} किलोमीटर का जाम है। ऑफिस पहुँचने में करीब ${s.etaMin} मिनट लगेंगे, यानी आम दिन से ${s.delayMin} मिनट ज़्यादा। ${clears}`,
      `There is about ${s.jamKm} km of jam ahead. Around ${s.etaMin} minutes to the office, ${s.delayMin} minutes more than usual. ${clears}`),
    data: { traffic: s },
  };
}

function lateMessageBody(lang, contact, minutes) {
  return say(lang,
    `नमस्ते ${contact.name}, मैं ट्रैफिक जाम में हूँ। पहुँचने में लगभग ${minutes} मिनट की देरी होगी। (Traffic Saathi से भेजा गया)`,
    `Hi ${contact.name}, I'm stuck in traffic and will be about ${minutes} minutes late. (Sent by Traffic Saathi)`);
}

function proposeLateMessage(session, lang, contact, minutes, now) {
  const delay = minutes ?? Math.max(10, Math.ceil(snapshot(now).delayMin / 5) * 5);
  const body = lateMessageBody(lang, contact, delay);
  session.pending = { type: 'confirm_send', contactId: contact.id, minutes: delay, body };
  return {
    reply: say(lang,
      `${contact.name} को मैसेज भेजूँ कि आप ${delay} मिनट लेट हैं? हाँ या ना बोलिए।`,
      `Shall I tell ${contact.name} you're running ${delay} minutes late? Say yes or no.`),
    expectReply: true,
  };
}

function sendLate(session, parsed, lang, now) {
  if (!db().contacts.length) {
    return { reply: say(lang, 'अभी कोई कॉन्टैक्ट सेव नहीं है। पहले स्क्रीन पर एक कॉन्टैक्ट जोड़िए।', 'No contacts are saved yet. Add one on the screen first.') };
  }
  if (!parsed.contact) {
    session.pending = { type: 'pick_contact', minutes: parsed.minutes };
    return {
      reply: say(lang, `किसको बताना है? ${contactNames(lang)}?`, `Who should I tell? ${contactNames(lang)}?`),
      expectReply: true,
    };
  }
  return proposeLateMessage(session, lang, parsed.contact, parsed.minutes, now);
}

async function confirmSend(session, lang) {
  const p = session.pending;
  session.pending = null;
  const contact = db().contacts.find((c) => c.id === p.contactId);
  if (!contact) return { reply: say(lang, 'वो कॉन्टैक्ट अब नहीं मिला।', 'I could not find that contact any more.') };
  const entry = await deliver(contact, p.body);
  if (entry.status === 'failed') {
    return {
      reply: say(lang, `${contact.name} को SMS नहीं जा पाया, पर मैसेज आउटबॉक्स में सेव है।`, `The SMS to ${contact.name} failed, but the message is saved in the outbox.`),
      data: { message: entry },
    };
  }
  const how = entry.status === 'sent' ? '' : say(lang, ' (SMS की API key सेट नहीं है, इसलिए आउटबॉक्स में रखा है।)', ' (SMS key not set, so it is in the outbox.)');
  return {
    reply: say(lang,
      `हो गया। ${contact.name} को बता दिया कि आप ${p.minutes} मिनट लेट हैं। आप आराम से चलाइए।`,
      `Done. ${contact.name} knows you'll be ${p.minutes} minutes late. Drive easy.`) + how,
    data: { message: entry },
  };
}

const DAYS_HI = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];
const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function bestTime(lang, text, now) {
  const today = /aaj|today|आज/i.test(text);
  const target = today ? now : nextWorkday(now);
  const plan = bestLeaveTime(target);
  const isTomorrow = target.toDateString() === tomorrow(now).toDateString();
  const when = today ? say(lang, 'आज', 'today')
    : isTomorrow ? say(lang, 'कल', 'tomorrow')
    : say(lang, `${DAYS_HI[target.getDay()]} को`, `on ${DAYS_EN[target.getDay()]}`);
  if (plan.savingMin < 3) {
    return {
      reply: say(lang,
        `आपकी पिछली ${plan.tripCount} ट्रिप्स देखकर, ${when} आपका रोज़ का समय ${plan.usual.time} बजे ही सबसे अच्छा है। करीब ${plan.usual.minutes} मिनट लगेंगे।`,
        `Looking at your last ${plan.tripCount} trips, your usual ${plan.usual.time} is already the best time ${when}. About ${plan.usual.minutes} minutes.`),
      data: { leave: plan },
    };
  }
  return {
    reply: say(lang,
      `आपकी पिछली ${plan.tripCount} ट्रिप्स के हिसाब से, ${when} सुबह ${plan.best.time} बजे निकलिए। ऑफिस करीब ${plan.best.minutes} मिनट में पहुँचेंगे। आप आमतौर पर ${plan.usual.time} बजे निकलते हैं और ${plan.usual.minutes} मिनट लगते हैं, यानी ${plan.savingMin} मिनट की बचत।`,
      `Based on your last ${plan.tripCount} trips, leave at ${plan.best.time} ${when} morning. You'd reach in about ${plan.best.minutes} minutes. You usually leave at ${plan.usual.time} and take ${plan.usual.minutes}, so that saves ${plan.savingMin} minutes.`),
    data: { leave: plan },
  };
}

function tripStarted(lang, now) {
  startTrip(now);
  return {
    reply: say(lang,
      'ठीक है, ट्रिप शुरू। पहुँचकर बोलिए "पहुँच गया", मैं आपका समय सीख लूँगा।',
      'Okay, trip started. Say "reached" when you arrive and I will learn from it.'),
  };
}

function tripEnded(lang, now) {
  const trip = endTrip(now);
  if (!trip) {
    return { reply: say(lang, 'बधाई हो! अगली बार निकलते समय बोलिए "मैं निकल गया", तो मैं समय नोट कर लूँगा।', 'Welcome! Next time, say "leaving now" when you start and I will time the trip.') };
  }
  const count = db().trips.length;
  return {
    reply: say(lang,
      `पहुँच गए! इस बार ${trip.minutes} मिनट लगे। अब मेरे पास आपकी ${count} ट्रिप्स का हिसाब है।`,
      `You made it! That took ${trip.minutes} minutes. I now have ${count} of your trips to learn from.`),
    data: { leave: bestLeaveTime() },
  };
}

async function freeChat(session, lang, text, now) {
  if (!claudeConfigured()) {
    return {
      reply: say(lang, 'माफ़ कीजिए, ये मैं अभी नहीं समझ पाया। ', 'Sorry, I did not understand that yet. ') + help(lang),
      source: 'Claude key not set - built-in commands only',
    };
  }
  const s = snapshot(now);
  const context = `language=${lang}; route ${s.route.from} to ${s.route.to}, ${s.etaMin} min ETA, ${s.delayMin} min delay, traffic ${s.label}; local time ${now.toLocaleTimeString('en-IN')}`;
  const reply = await chat(session.history, text, context);
  if (!reply) {
    return { reply: say(lang, 'अभी जवाब नहीं मिल पाया। ', 'I could not get an answer right now. ') + help(lang), source: 'Claude unavailable' };
  }
  return { reply, source: 'Claude' };
}

function calmDown(lang, now) {
  const s = snapshot(now);
  const line = pick(say(lang,
    ['जाम हमारे हाथ में नहीं है, पर हमारा सुकून हमारे हाथ में है।', 'गुस्सा आना ठीक है, पर हॉर्न से रास्ता नहीं खुलेगा।', 'आप अकेले नहीं हैं, मैं साथ हूँ।'],
    ['The jam is not in our hands, but our calm is.', 'It is okay to feel angry. Honking will not open the road.', 'You are not alone here, I am with you.']));
  const delayNote = s.delayMin > 0
    ? say(lang, ` आप सिर्फ़ ${s.delayMin} मिनट पीछे हैं, और चाहें तो मैं किसी को बता दूँ।`, ` You are only ${s.delayMin} minutes behind, and I can tell someone if you like.`)
    : '';
  return {
    reply: say(lang,
      `${line}${delayNote} चलिए मेरे साथ साँस लीजिए। चार गिनती में अंदर, छह गिनती में बाहर।`,
      `${line}${delayNote} Breathe with me. In for four, out for six.`),
    action: { type: 'breathe', rounds: 3, holdMic: true },
  };
}

function playMusic(lang, station) {
  const st = station || 'calm';
  return {
    reply: st === 'calm'
      ? say(lang, 'चलिए, कुछ शांत संगीत चलाता हूँ।', 'Here is something calm.')
      : say(lang, 'चलिए, थोड़ा जोश वाला संगीत!', 'Here is something upbeat!'),
    action: { type: 'music', station: st },
  };
}

function help(lang) {
  return say(lang,
    'मैं आपको जाम का हाल बता सकता हूँ, घरवालों को लेट होने का मैसेज भेज सकता हूँ, गाना चला सकता हूँ, गुस्सा आए तो शांत करा सकता हूँ, और बता सकता हूँ कि कल कब निकलें। बोलिए, "कितना जाम है?" या "मम्मी को बता दो मैं लेट हूँ"।',
    'I can tell you about the jam, message people that you are running late, play music, help you calm down, and tell you the best time to leave tomorrow. Try "how bad is the traffic?" or "tell Mummy I am late".');
}

// ---------- main entry ----------

export async function handle({ sessionId, text, lang = 'hi-IN', now = new Date() }) {
  const session = getSession(sessionId);
  const awaiting = session.pending?.type === 'confirm_send' ? 'confirm_send' : undefined;
  const parsed = parse(text, db().contacts, { awaiting });
  let out;

  // Answering "who should I tell?" with just a name.
  if (session.pending?.type === 'pick_contact' && parsed.contact && ['unknown', 'send_late', 'jam_status'].includes(parsed.intent)) {
    const minutes = parsed.minutes ?? session.pending.minutes;
    out = proposeLateMessage(session, lang, parsed.contact, minutes, now);
  } else {
    switch (parsed.intent) {
      case 'yes':
        out = await confirmSend(session, lang);
        break;
      case 'best_time':
        out = bestTime(lang, text, now);
        break;
      case 'trip_start':
        out = tripStarted(lang, now);
        break;
      case 'trip_end':
        out = tripEnded(lang, now);
        break;
      case 'no':
        session.pending = null;
        out = { reply: say(lang, 'ठीक है, नहीं भेजा।', 'Okay, I did not send it.') };
        break;
      case 'jam_status':
        out = jamStatus(lang, now);
        break;
      case 'send_late':
        out = sendLate(session, parsed, lang, now);
        break;
      case 'calm':
        out = calmDown(lang, now);
        break;
      case 'music':
        out = playMusic(lang, parsed.station);
        break;
      case 'music_stop':
        out = { reply: say(lang, 'संगीत बंद कर दिया।', 'Music stopped.'), action: { type: 'music_stop' } };
        break;
      case 'greet':
        out = { reply: say(lang, 'नमस्ते! मैं आपका ट्रैफिक साथी हूँ। ', 'Namaste! I am your Traffic Saathi. ') + help(lang) };
        break;
      case 'empty':
        out = { reply: say(lang, 'मैंने कुछ सुना नहीं, फिर से बोलिए।', 'I did not catch that, please say it again.'), expectReply: true };
        break;
      default:
        out = await freeChat(session, lang, text, now);
    }
    // Any new request cancels a stale question, except the one we just asked.
    if (!out.expectReply && !['yes', 'no'].includes(parsed.intent)) session.pending = null;
  }

  session.history.push({ role: 'user', content: String(text) }, { role: 'assistant', content: out.reply });
  session.history = session.history.slice(-20);
  return { intent: parsed.intent, ...out };
}
