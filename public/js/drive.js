// Drive mode: dark, calm, voice only. Saathi waits for its name, then listens.
// Nothing on this screen needs to be read or touched while moving.
import { L, show, spoken, userText, listenLang } from './i18n.js';
import { createFace } from './face.js';
import { speak, listen, stopSpeaking, stopListening, setState, canListen } from './voice.js';
import { api } from './api.js';
import { demo, now, presetFrom, openDemoDrawer, saveDemo, advanceClock } from './demo.js';
import { musicAction, onMusic, musicState } from './music.js';
import { watchGps } from './gps.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const WAKE = /\b(arre\s+|hey\s+|o\s+)?(saathi|sathi|saathee|sathee|saati|sathiya)\b|(अरे\s+)?(साथी|साथि|सथी)/i;
const CHECKIN_AFTER_MS = 15000; // 3 minutes in real life; 15 seconds in the demo

const T = {
  mode: L('Drive mode', 'ड्राइव मोड', 'Drive mode'),
  end: L('End', 'खत्म', 'End'),
  waiting: L("'Saathi' boliye", "'साथी' बोलिए", "Say 'Saathi'"),
  listening: L('Sun raha hoon…', 'सुन रहा हूँ…', 'Listening…'),
  thinking: L('Soch raha hoon…', 'सोच रहा हूँ…', 'Thinking…'),
  speaking: L('Saathi bol raha hai…', 'साथी बोल रहा है…', 'Saathi is speaking…'),
  you: L('Aap', 'आप', 'You'),
  jamBanner: (min, km) => L(`Jam · aage lagbhag ${min} min · ${km} km`, `जाम · आगे लगभग ${min} मिनट · ${km} किमी`, `Jam · about ${min} min ahead · ${km} km`),
  todayOnly: L('Sirf aaj ke liye', 'सिर्फ़ आज के लिए', 'Just for today'),
  savedSame: L('Ghar, Office aur baaki saved jagah nahi badli', 'घर, ऑफिस और बाकी सेव्ड जगह नहीं बदली', 'Your saved places are unchanged'),
  eta: L('ETA', 'पहुँचोगे', 'ETA'),
  places: L('Kahin aur jaana hai? Bas jagah ka naam bolo.', 'कहीं और जाना है? बस जगह का नाम बोलो।', 'Going somewhere else? Just say the place.'),
  hereNow: L('aap yahin ho', 'आप यहीं हो', "you're here"),
  evidence: (n, k) => L(`Pichhle 2 hafte: ${n} mein se ${k} weekday subah, Office`, `पिछले 2 हफ़्ते: ${n} में से ${k} वीकडे सुबह, ऑफिस`, `Last 2 weeks: ${k} of ${n} weekday mornings, Office`),
  leaving: (place, t) => L(`${place} se nikal rahe ho · ${t}`, `${place} से निकल रहे हो · ${t}`, `Leaving ${place} · ${t}`),
  micOff: L('Mic band hai. Saathi ko tap karke phir shuru karo.', 'माइक बंद है। साथी को टैप करके फिर शुरू करो।', 'The mic stopped. Tap Saathi to start again.'),
  micBlocked: L('Mic allowed nahi hai. Address bar mein 🔒 se allow karo.', 'माइक की अनुमति नहीं है। एड्रेस बार में 🔒 से अनुमति दो।', 'The microphone is blocked. Allow it from the 🔒 in the address bar.'),
  noSpeech: L('Is browser mein awaaz se baat nahi ho sakti. Chrome ya Edge kholo.', 'इस ब्राउज़र में आवाज़ से बात नहीं हो सकती। Chrome या Edge खोलो।', "This browser can't listen. Open Chrome or Edge."),
  sayWhere: L('Ya tap karo:', 'या टैप करो:', 'Or tap:'),
  typeHere: L('Saathi ko likho… (jaise "kitna jam hai")', 'साथी को लिखो… (जैसे "कितना जाम है")', 'Type to Saathi… (like "how bad is the jam")'),
  typeSend: L('Bhejo', 'भेजो', 'Send'),
  typing: L('Neeche likh ke baat karo', 'नीचे लिख के बात करो', 'Type below to talk'),
  to: L('To', 'किसको', 'To'),
  waPreview: L('WhatsApp preview', 'WhatsApp प्रीव्यू', 'WhatsApp preview'),
  liveLoc: L('Live location dekho', 'लाइव लोकेशन देखो', 'See live location'),
  via: L('via Traffic Saathi', 'Traffic Saathi से', 'via Traffic Saathi'),
  no: L('Nahi', 'नहीं', 'No'),
  yesSend: L('Haan, bhejo', 'हाँ, भेजो', 'Yes, send'),
  backup: L("Buttons sirf backup hain, bas 'haan' bolo", "बटन सिर्फ़ बैकअप हैं, बस 'हाँ' बोलो", "Buttons are only a backup, just say 'yes'"),
  sentTitle: L('Bhej diya', 'भेज दिया', 'Sent'),
  readyTitle: L('Ready to send', 'भेजने को तैयार', 'Ready to send'),
  send: L('Bhejo', 'भेजो', 'Send'),
  leaveIt: L('Rehne do', 'रहने दो', 'Leave it'),
  readyNote: L("Bas 'haan' bolo. Gaadi chalte hi ye card hat jayega.", "बस 'हाँ' बोलो। गाड़ी चलते ही ये कार्ड हट जाएगा।", "Just say 'yes'. This card goes away once the car moves."),
  signal: L('Gaadi ruki hai · signal · Saibaba Nagar junction · 0 km/h', 'गाड़ी रुकी है · सिग्नल · साईबाबा नगर जंक्शन · 0 km/h', 'Car stopped · signal · Saibaba Nagar junction · 0 km/h'),
  callQ: L('Call karoon?', 'कॉल करूँ?', 'Call?'),
  yesCall: L('Haan, call karo', 'हाँ, कॉल करो', 'Yes, call'),
  calling: L('Call lag raha hai…', 'कॉल लग रहा है…', 'Calling…'),
  demoCall: L('Demo: asli call nahi lagega', 'डेमो: असली कॉल नहीं लगेगा', 'Demo: no real call is made'),
  hangUp: L('Call kaato', 'कॉल काटो', 'Hang up'),
  sosTitle: L('Aap theek ho?', 'आप ठीक हो?', 'Are you okay?'),
  sosCall: L('Haan, 112 call karo', 'हाँ, 112 कॉल करो', 'Yes, call 112'),
  sosOk: L('Main theek hoon', 'मैं ठीक हूँ', "I'm okay"),
  gpsOn: (kmh) => L(`📡 Live GPS · ${kmh} km/h`, `📡 लाइव GPS · ${kmh} km/h`, `📡 Live GPS · ${kmh} km/h`),
  gpsWait: L('📡 Live GPS · location dhoondh raha hoon…', '📡 लाइव GPS · लोकेशन ढूँढ रहा हूँ…', '📡 Live GPS · finding your location…'),
  gpsDenied: L('📡 Location ki permission nahi mili. Demo buttons se chalao.', '📡 लोकेशन की परमिशन नहीं मिली। डेमो बटन से चलाओ।', '📡 Location permission was denied. Use the demo buttons.'),
  gpsNone: L('📡 Is device pe GPS nahi mil raha.', '📡 इस डिवाइस पे GPS नहीं मिल रहा।', '📡 No GPS on this device.'),
  jamLive: (kmh) => L(`Jam · ${kmh} km/h · GPS se pata chala`, `जाम · ${kmh} km/h · GPS से पता चला`, `Jam · ${kmh} km/h · detected by GPS`),
  stoppedLive: L('Gaadi ruki hai · 0 km/h · GPS', 'गाड़ी रुकी है · 0 km/h · GPS', 'Car stopped · 0 km/h · GPS'),
  demoJamOn: L('🚦 Jam on. 15 second mein Saathi khud poochega "Jam lag gaya?". Ya boliye "Saathi, kitna time lagega?"', '🚦 जाम ऑन। 15 सेकंड में साथी ख़ुद पूछेगा "जाम लग गया?"। या बोलिए "साथी, कितना टाइम लगेगा?"', '🚦 Jam on. In 15 s Saathi will ask "Stuck in a jam?". Or say "Saathi, how long will it take?"'),
  demoJamOff: L('Jam off.', 'जाम ऑफ़।', 'Jam off.'),
  demoGpsOn: L('📡 Live GPS on. Phone pe chalti gaadi mein kaam karega; laptop pe speed nahi milti, isliye yahan kuch nahi hoga.', '📡 लाइव GPS ऑन। फ़ोन पे चलती गाड़ी में काम करेगा; लैपटॉप पे स्पीड नहीं मिलती, इसलिए यहाँ कुछ नहीं होगा।', '📡 Live GPS on. Works on a phone in a moving car; laptops have no speed, so nothing happens here.'),
  demoGpsOff: L('Live GPS off.', 'लाइव GPS ऑफ़।', 'Live GPS off.'),
  demoSignalQuiet: L('🔴 Gaadi ruki. Koi message bhejna baaki nahi hai, isliye Saathi chup hai. Try: "Saathi, Boss ko bol do late" → phir Signal pe ruko.', '🔴 गाड़ी रुकी। कोई मैसेज भेजना बाकी नहीं है, इसलिए साथी चुप है। ट्राई: "साथी, बॉस को बोल दो लेट" → फिर सिग्नल पे रुको।', '🔴 Car stopped. No message is waiting to be sent, so Saathi stays quiet. Try: "Saathi, tell Boss I\'m late" → then Stop at signal.'),
  demoSignalOffered: L('🔴 Gaadi ruki. Ye message is drive mein pehle hi ek baar offer ho chuka hai; Saathi dobara nahi poochta. Card pe "Bhejo" tap kar sakte ho.', '🔴 गाड़ी रुकी। ये मैसेज इस ड्राइव में पहले ही एक बार ऑफ़र हो चुका है; साथी दोबारा नहीं पूछता। कार्ड पे "भेजो" टैप कर सकते हो।', '🔴 Car stopped. This message was already offered once this drive; Saathi never asks twice. You can tap "Send" on the card.'),
  demoSignalBusy: L('🔴 Gaadi ruki. Abhi ek zaroori sawaal khula hai (call, choice ya SOS), isliye Saathi beech mein nahi bolta.', '🔴 गाड़ी रुकी। अभी एक ज़रूरी सवाल खुला है (कॉल, चॉइस या SOS), इसलिए साथी बीच में नहीं बोलता।', '🔴 Car stopped. An important question is open (a call, a choice or SOS), so Saathi doesn\'t interrupt.'),
  demoMoving: L('🟢 Gaadi chal padi. Signal wala card (agar tha) hat gaya.', '🟢 गाड़ी चल पड़ी। सिग्नल वाला कार्ड (अगर था) हट गया।', '🟢 Moving again. The signal card (if any) is gone.'),
  demoAwayNoDest: L('↩️ Pehle destination set karo (jaise "office"), tabhi Saathi poochega.', '↩️ पहले डेस्टिनेशन सेट करो (जैसे "ऑफिस"), तभी साथी पूछेगा।', '↩️ Set a destination first (like "office"), then Saathi will ask.'),
  demoAwayAsked: L('↩️ Saathi is drive mein pehle hi pooch chuka hai (dobara nahi poochta), ya abhi koi aur sawaal khula hai.', '↩️ साथी इस ड्राइव में पहले ही पूछ चुका है (दोबारा नहीं पूछता), या अभी कोई और सवाल खुला है।', "↩️ Saathi already asked once this drive (it never asks twice), or another question is open."),
  demoNoBreak: L('Pehle "Gaadi band (break)" dabao.', 'पहले "गाड़ी बंद (ब्रेक)" दबाओ।', 'Press "Engine off (break)" first.'),
  fromFav: L('Aapki favourite list se · aap bolo toh volume kam', 'आपकी फ़ेवरेट लिस्ट से · आप बोलो तो वॉल्यूम कम', 'From your favourites · volume dips when you talk'),
  demoTune: L('Demo dhun, asli gaana nahi', 'डेमो धुन, असली गाना नहीं', 'Demo tune, not the real song'),
  breakTitle: L('Break', 'ब्रेक', 'Break'),
  carOff: L('Gaadi band', 'गाड़ी बंद', 'Car off'),
  backIn: L('Wapas gaadi mein', 'वापस गाड़ी में', 'Back in the car'),
  tripPaused: L('Trip ruki hai, timer chal raha hai. Mic band hai.', 'ट्रिप रुकी है, टाइमर चल रहा है। माइक बंद है।', 'Trip paused, the timer keeps running. Mic is off.'),
  breakNotJam: L('Break ka time jam mein nahi gina jata', 'ब्रेक का टाइम जाम में नहीं गिना जाता', "Break time isn't counted as jam time"),
  inJam: L('jam mein', 'जाम में', 'in jams'),
  onBreak: L('break', 'ब्रेक', 'break'),
  left: L('baaki', 'बाकी', 'to go'),
  away: (dest, min, km) => L(`${dest} se door ja rahe ho · ${min} min se, +${km} km`, `${dest} से दूर जा रहे हो · ${min} मिनट से, +${km} किमी`, `Moving away from ${dest} · for ${min} min, +${km} km`),
  canSay: L('Aap bol sakte ho', 'आप बोल सकते हो', 'You can say'),
  awayA1: L('"Haan, phone bhool gaya." → ghar ho ke chalenge', '"हाँ, फ़ोन भूल गया।" → घर हो के चलेंगे', '"Yes, forgot my phone." → home first'),
  awayA2: L('"Plan badal gaya, Andheri chalo." → destination Andheri', '"प्लान बदल गया, अंधेरी चलो।" → डेस्टिनेशन अंधेरी', '"Plans changed, go to Andheri." → new destination'),
  awayA3: L('"Sab theek, bas raasta badla." → Saathi chup', '"सब ठीक, बस रास्ता बदला।" → साथी चुप', '"All good, just a different route." → Saathi stays quiet'),
  noNag: L('Jawab nahi diya toh bhi dobara nahi poochega', 'जवाब नहीं दिया तो भी दोबारा नहीं पूछेगा', "Won't ask again, even with no answer"),
  sosNote: L('Saathi kabhi khud call nahi karta. Sirf aapke "haan" pe.', 'साथी कभी ख़ुद कॉल नहीं करता। सिर्फ़ आपके "हाँ" पे।', 'Saathi never calls on its own. Only on your "yes".'),
};

const PLACE_ICON = { ghar: '🏠', office: '💼', p3: '⭐' };

export function driveScreen(root, app) {
  const sessionId = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random())).slice(0, 36);
  let alive = true;
  app.lastTrip = null;
  let mode = 'waiting';    // waiting (for "Saathi") | open (listening without the wake word) | busy
  let state = null;        // drive state from the server
  let exchanges = [];      // [{ who: 'you'|'saathi', text, source }]
  let proactive = null;    // a line Saathi wants to say on its own (jam check-in)
  let jamTimer = null;
  let micProblem = null;

  const scr = document.createElement('section');
  scr.className = 'screen drive';
  scr.innerHTML = `
    <div class="drive-top">
      <div style="min-width:0">
        <div class="eyebrow drive-eyebrow"></div>
        <div class="route"></div>
      </div>
      <div class="row" style="gap:6px">
        <button class="pill-btn" data-act="demo" aria-label="Demo">🧪</button>
        <button class="pill-btn end" data-act="end"></button>
      </div>
    </div>
    <div class="banner jam-banner" hidden></div>
    <div class="banner info-banner" hidden></div>
    <div class="banner signal-banner" hidden></div>
    <div class="banner gps-banner" hidden></div>
    <div class="ring-wrap">
      <span class="face-slot"></span>
      <div class="ring-label" aria-live="polite"></div>
    </div>
    <div class="captions"></div>
    <div class="action-card" hidden></div>
    <div class="dest-card" hidden></div>
    <div class="place-picks" hidden></div>
    <div class="mic-warn" hidden></div>
    <form class="type-box" hidden autocomplete="off">
      <input name="say" aria-label="Type to Saathi" />
      <button class="btn" type="submit"></button>
    </form>
    <div class="music-bar" hidden></div>
    <div class="overlay" hidden></div>`;
  root.appendChild(scr);

  const $ = (s) => scr.querySelector(s);
  const face = createFace({ tag: 'button', label: 'Saathi' });
  $('.face-slot').replaceWith(face);
  $('[data-act="end"]').textContent = show(T.end);
  $('.drive-eyebrow').textContent = show(T.mode);

  // ---------- typing fallback ----------
  // Only when this browser can't listen (e.g. Firefox) or the mic is blocked.
  // Speaking stays the main way; this just keeps the app usable everywhere.
  const typeBox = $('.type-box');
  typeBox.querySelector('input').placeholder = show(T.typeHere);
  typeBox.querySelector('button').textContent = show(T.typeSend);
  function showTypeBox() { typeBox.hidden = false; }
  if (!canListen) showTypeBox();
  typeBox.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = typeBox.querySelector('input');
    const text = input.value.trim();
    if (!text || mode === 'busy' || !alive) return;
    input.value = '';
    stopSpeaking();
    // Typed text never needs the wake word; drop it if typed anyway.
    const clean = text.replace(WAKE, ' ').trim() || text;
    send(clean, 1);
  });

  // ---------- rendering ----------
  function label(kind) {
    // Without speech recognition, "Say 'Saathi'" would be wrong: point to the typing box.
    const waitLine = !canListen || micProblem ? T.typing : T.waiting;
    $('.ring-label').textContent = show({ waiting: waitLine, listening: T.listening, thinking: T.thinking, speaking: T.speaking }[kind]);
    face.dataset.drive = kind;
  }

  function renderState() {
    if (!state) return;
    const r = state.route || {};
    $('.route').textContent = r.to ? `${r.from} → ${r.to}` : `${r.from || ''}`;
    const jam = $('.jam-banner');
    jam.hidden = !state.jam;
    if (state.jam) jam.textContent = state.jam.live ? `🚦 ${show(T.jamLive(lastKmh ?? state.jam.kmh ?? 0))}` : `🚦 ${show(T.jamBanner(state.jam.min, state.jam.km))}`;

    const card = $('.dest-card');
    if (state.dest) {
      const placeName = state.dest === 'other' ? state.destLabel : userText((app.profile.places || []).find((p) => p.id === state.dest)?.label || state.dest, { title: true });
      card.hidden = false;
      card.innerHTML = `<div class="row" style="justify-content:space-between"><b>📍 ${esc(placeName)}</b><span>${esc(show(T.eta))} ${esc(state.eta || '')}</span></div>
        ${state.todayOnly ? `<div class="note">${esc(show(T.todayOnly))} · ${esc(show(T.savedSame))}</div>` : ''}`;
      $('.place-picks').hidden = true;
    } else {
      card.hidden = true;
      const picks = (app.profile.places || []).map((p) => {
        const here = p.id === state.from;
        return `<button class="chip ${here ? 'here' : ''}" data-place="${esc(p.id)}" ${here ? 'disabled' : ''}>${PLACE_ICON[p.id] || '⭐'} ${esc(userText(p.label, { title: true }))}${here ? ` <small>· ${esc(show(T.hereNow))}</small>` : ''}</button>`;
      }).join('');
      $('.place-picks').hidden = false;
      $('.place-picks').innerHTML = `<p class="note">${esc(show(T.places))}</p><div class="chips">${picks}</div>`;
    }
    $('.signal-banner').hidden = !state.stopped;
    $('.signal-banner').textContent = '🔴 ' + show(stopFromGps ? T.stoppedLive : T.signal);
    if (cardShown?.type === 'ready' && !state.ready) renderCard(null);
    else renderReady();
  }

  let cardShown = null;

  /** Cards for messages and calls. Every button is a backup for saying it. */
  function renderCard(card) {
    const box = $('.action-card');
    if (!card || card.type === 'clear') {
      cardShown = null;
      // Only an explicit "clear" (e.g. "main theek hoon") closes the SOS / call screen.
      if (card?.type === 'clear') $('.overlay').hidden = true;
      box.hidden = true;
      return renderReady();
    }
    if (card.type === 'calling' || card.type === 'emergency' || card.type === 'break') return renderOverlay(card);
    cardShown = card;
    box.hidden = false;
    const who = esc(card.to) + (card.nickname ? ' (' + esc(card.nickname) + ')' : '');
    const initial = esc((card.to || '?').trim()[0] || '?');
    const msg = '<div class="wa"><div class="wa-body">' + esc(card.body) + '</div>'
      + '<div class="wa-link">📍 ' + esc(show(T.liveLoc)) + '</div><div class="wa-via">' + esc(show(T.via)) + '</div></div>';
    const yesNo = (yes, no) => '<div class="row"><button class="btn ghost" data-say="nahi">' + esc(show(no)) + '</button><button class="btn" data-say="haan">' + esc(show(yes)) + '</button></div>';
    if (card.type === 'preview') {
      box.innerHTML = '<div class="card-row"><span class="avatar-sm">' + initial + '</span><div><b>' + esc(show(T.to)) + ': ' + who + '</b><div class="note">' + esc(show(T.waPreview)) + '</div></div></div>'
        + msg + yesNo(T.yesSend, T.no) + '<p class="note center">' + esc(show(T.backup)) + '</p>';
    } else if (card.type === 'sent') {
      box.innerHTML = '<div class="card-row"><span class="avatar-sm ok">✓</span><div><b>' + esc(show(T.sentTitle)) + ' · ' + who + '</b><div class="note">' + esc(card.note || '') + '</div></div></div>' + msg;
      setTimeout(() => { if (cardShown === card) renderCard(null); }, 9000);
    } else if (card.type === 'ready') {
      box.innerHTML = '<div class="card-row"><span class="avatar-sm">' + initial + '</span><div><b>' + who + '</b><div class="note">' + esc(show(T.readyTitle)) + '</div></div></div>'
        + '<div class="wa"><div class="wa-body">' + esc(card.body) + '</div></div>'
        + (card.atSignal
          ? yesNo(T.yesSend, T.leaveIt) + '<p class="note center">' + esc(show(T.readyNote)) + '</p>'
          : '<button class="btn" data-act="send-ready">' + esc(show(T.send)) + '</button>');
    } else if (card.type === 'choices') {
      box.innerHTML = '<div class="choices">' + card.options.map((o) => '<button class="btn choice" data-say="' + esc(o.label) + '">' + esc(o.label) + '<small>' + esc(o.nickname) + '</small></button>').join('') + '</div>';
    } else if (card.type === 'break_summary') {
      box.innerHTML = '<div class="timeline"><div>🅿️ ' + esc(show(T.carOff)) + ' · ' + esc(card.stoppedAt) + '</div><div>🚗 ' + esc(show(T.backIn)) + ' · ' + esc(card.backAt) + '</div></div>'
        + '<div class="stats">'
        + '<div><b>' + card.jamMin + ' min</b><small>' + esc(show(T.inJam)) + '</small></div>'
        + '<div><b>' + card.breakMin + ' min</b><small>' + esc(show(T.onBreak)) + '</small></div>'
        + (card.remaining != null ? '<div><b>' + card.remaining + ' min</b><small>' + esc(show(T.left)) + '</small></div>' : '')
        + '</div><p class="note center">' + esc(show(T.breakNotJam)) + '</p>';
      setTimeout(() => { if (cardShown === card) renderCard(null); }, 15000);
    } else if (card.type === 'away') {
      const dest = state?.route?.to || '';
      box.innerHTML = '<div class="banner away-banner">↩️ ' + esc(show(T.away(dest, card.minutes, card.km))) + '</div>'
        + '<div class="note"><b>' + esc(show(T.canSay)) + '</b></div>'
        + '<ul class="say-list"><li>' + esc(show(T.awayA1)) + '</li><li>' + esc(show(T.awayA2)) + '</li><li>' + esc(show(T.awayA3)) + '</li></ul>'
        + '<p class="note center">' + esc(show(T.noNag)) + '</p>';
    } else if (card.type === 'call_confirm') {
      box.innerHTML = '<div class="card-row"><span class="avatar-sm">📞</span><div><b>' + who + '</b><div class="note">' + esc(show(T.callQ)) + '</div></div></div>' + yesNo(T.yesCall, T.no);
    }
  }

  /** The ready-to-send card stays on screen until it's sent or the car moves on. */
  function renderReady() {
    if (cardShown) return;
    if (!state?.ready) { $('.action-card').hidden = true; return; }
    renderCard(state.ready);
  }

  function renderOverlay(card) {
    const o = $('.overlay');
    o.hidden = false;
    if (card.type === 'break') {
      o.className = 'overlay break';
      o.innerHTML = '<div class="ov-icon">☕</div><h2>' + esc(show(T.breakTitle)) + '</h2>'
        + '<p>' + esc(show(T.carOff)) + ' · ' + esc(card.since) + '</p>'
        + '<p class="note center">' + esc(show(T.tripPaused)) + '<br>' + esc(show(T.breakNotJam)) + '</p>'
        + '<button class="btn" data-act="break-end">' + esc(show(T.backIn)) + '</button>';
      return;
    }
    if (card.type === 'emergency') {
      o.className = 'overlay sos';
      o.innerHTML = '<div class="ov-icon">🆘</div><h2>' + esc(show(T.sosTitle)) + '</h2>'
        + '<button class="btn danger" data-say="haan, 112 call karo">' + esc(show(T.sosCall)) + '</button>'
        + '<button class="btn ghost" data-say="main theek hoon">' + esc(show(T.sosOk)) + '</button>'
        + '<p class="note center">' + esc(show(T.sosNote)) + '</p>';
    } else {
      o.className = 'overlay call';
      o.innerHTML = '<div class="ov-icon">📞</div><h2>' + esc(card.to) + '</h2><p>' + esc(show(T.calling)) + '</p>'
        + '<p class="note center">' + esc(show(T.demoCall)) + '</p>'
        + '<button class="btn danger" data-act="hangup">' + esc(show(T.hangUp)) + '</button>';
      setTimeout(() => { if (!o.hidden && o.classList.contains('call')) o.hidden = true; }, card.emergency ? 20000 : 8000);
    }
  }

  const offMusic = onMusic(renderMusic);
  function renderMusic({ track, playing, level }) {
    const bar = $('.music-bar');
    if (!bar) return;
    bar.hidden = !track;
    if (!track) return;
    bar.innerHTML = '<span class="eq ' + (playing ? 'on' : '') + '" aria-hidden="true"><i></i><i></i><i></i></span>'
      + '<div style="flex:1;min-width:0"><b>' + esc(track.title) + ' · ' + esc(track.artist) + '</b>'
      + '<div class="note">' + esc(show(T.fromFav)) + (level === 'low' ? ' · 🔉' : '') + ' · ' + esc(show(T.demoTune)) + '</div></div>'
      + '<button class="pill-btn" data-say="' + (playing ? 'gaana pause karo' : 'gaana chalu karo') + '" aria-label="' + (playing ? 'Pause' : 'Play') + '">' + (playing ? '⏸' : '▶') + '</button>';
  }

  function renderCaptions() {
    // Only the latest exchange is large; up to two older lines fade above it.
    const recent = exchanges.slice(-4);
    $('.captions').innerHTML = recent.map((x, i) => {
      const latest = i >= recent.length - 2;
      return `<div class="cap ${x.who} ${latest ? 'latest' : 'old'}">
        <span class="who">${esc(x.who === 'you' ? show(T.you) : 'Saathi')}</span>
        <span class="txt">${esc(x.text)}</span>${x.source ? `<span class="src">${esc(x.source)}</span>` : ''}</div>`;
    }).join('');
  }

  function addYou(text) {
    exchanges.push({ who: 'you', text: userText(text) });
    renderCaptions();
  }

  async function saathiSays(line, source) {
    if (!alive) return;
    exchanges.push({ who: 'saathi', text: show(line), source });
    renderCaptions();
    label('speaking');
    const { text, lang } = spoken(line);
    await speak(text, lang);
    if (alive) label(mode === 'open' ? 'listening' : 'waiting');
  }

  // ---------- talking to the server ----------
  async function send(text, confidence = 0) {
    mode = 'busy';
    addYou(text);
    label('thinking');
    setState('thinking');
    let out;
    try {
      out = await api.post('/api/drive/talk', { sessionId, text, confidence, clock: now().toISOString() });
    } catch {
      out = { line: L('Server se baat nahi ho payi.', 'सर्वर से बात नहीं हो पाई।', "Couldn't reach the server."), expect: false };
    }
    setState('idle');
    if (!alive) return;
    if (out.state) { state = out.state; renderState(); }
    if (out.card) renderCard(out.card);
    else if (cardShown && !['sent', 'break_summary'].includes(cardShown.type)) renderCard(null);
    musicAction(out.music);
    if (out.end) { toEndScreen(out); return; }
    await saathiSays(out.line, out.source);
    if (out.followUp) await saathiSays(out.followUp);
    mode = out.expect || sosOpen() ? 'open' : 'waiting';
    scheduleCheckin();
  }

  /** While the SOS screen is up, Saathi listens for a plain yes/no - no wake word. */
  const sosOpen = () => !$('.overlay').hidden && $('.overlay').classList.contains('sos');

  // ---------- the listening loop ----------
  async function loop() {
    while (alive) {
      if (proactive) {
        const p = proactive;
        proactive = null;
        if (p.state) { state = p.state; renderState(); }
        if (p.card) renderCard(p.card);
        musicAction(p.music);
        await saathiSays(p.line);
        mode = p.expect ? 'open' : 'waiting';
        continue;
      }
      // No speech recognition (e.g. Firefox) or mic blocked: the typing box is used instead.
      // Always pause here - an instant "nothing heard" must never spin the loop and freeze the tab.
      if (mode === 'busy' || mode === 'break' || micProblem || !canListen) { await new Promise((r) => setTimeout(r, 250)); continue; }

      if (mode === 'open') {
        // Saathi just asked something: listen 8 seconds, no wake word needed.
        label('listening');
        // Browsers may stop early on silence; keep the window open the full 8 seconds.
        const until = Date.now() + 8000;
        let h = null;
        while (alive && mode === 'open' && !h && !micProblem && !proactive && Date.now() < until - 300) { // a signal offer or check-in speaks first
          h = await safeListen({ silenceMs: Math.max(1000, until - Date.now()) });
        }
        if (!alive) return;
        if (mode !== 'open') continue; // a tap took over
        if (!h && proactive) continue; // Saathi has something new to say: say it, don't cancel anything
        if (!h && sosOpen()) continue; // keep listening during an emergency
        if (!h) {
          // 8 seconds of silence cancels the question quietly.
          mode = 'waiting';
          label('waiting');
          api.post('/api/drive/event', { sessionId, type: 'timeout', clock: now().toISOString() }).then((o) => {
            if (!o?.state) return;
            state = o.state;
            if (cardShown && !['ready', 'sent'].includes(cardShown.type)) renderCard(null);
            renderState();
          }).catch(() => {});
          continue;
        }
        await send(h.text, h.confidence);
        continue;
      }

      // Waiting for "Saathi". Low-confidence noise (horns, radio) is ignored.
      label('waiting');
      const h = await safeListen({ silenceMs: 15000, quiet: true });
      if (!alive || !h || proactive || mode !== 'waiting') continue;
      if (h.confidence > 0 && h.confidence < 0.35) continue;
      if (!WAKE.test(h.text)) continue;
      const rest = h.text.replace(WAKE, ' ').replace(/^[\s,.!?।]+|[\s,.!?।]+$/g, '');
      if (rest.length > 1) {
        await send(rest, h.confidence);
      } else {
        await saathiSays(L('Haan, boliye?', 'हाँ, बोलिए?', 'Yes, tell me?'));
        mode = 'open';
      }
    }
  }

  async function safeListen(opts) {
    if (!canListen) return null;
    try {
      return await listen({ lang: listenLang(), ...opts, onInterim: opts.quiet ? undefined : (t) => { $('.ring-label').textContent = `“${userText(t)}”`; } });
    } catch (err) {
      micProblem = err.message;
      const w = $('.mic-warn');
      w.hidden = false;
      w.textContent = show(err.message === 'mic-blocked' ? T.micBlocked : T.micOff);
      showTypeBox(); // mic blocked or unreachable: typing still works
      label('waiting');
      return null;
    }
  }

  // ---------- jam check-in ----------
  function scheduleCheckin() {
    clearTimeout(jamTimer);
    if (!state?.jamOn) return;
    jamTimer = setTimeout(async () => {
      if (!alive) return;
      const out = await api.post('/api/drive/event', { sessionId, type: 'checkin', clock: now().toISOString() }).catch(() => null);
      if (out?.line) {
        proactive = out;
        if (mode === 'waiting') stopListening(); // let the loop speak now
      }
    }, CHECKIN_AFTER_MS);
  }

  async function carEvent(type) {
    const out = await api.post('/api/drive/event', { sessionId, type, clock: now().toISOString() }).catch(() => null);
    if (!out) return;
    if (out.state) { state = out.state; renderState(); }
    musicAction(out.music);
    if (out.end) { toEndScreen(out); return; }
    if (type === 'break_start') { mode = 'break'; stopListening(); stopSpeaking(); label('waiting'); }
    if (type === 'break_end') { $('.overlay').hidden = true; mode = 'waiting'; }
    if (out.card && !out.line) renderCard(out.card);
    if (out.line) {
      proactive = out;
      if (mode === 'waiting' || mode === 'open') stopListening();
    }
    return out;
  }

  /** Demo buttons: say what happened, or why nothing visible did. */
  async function demoEvent(kind) {
    if (kind === 'break_end') advanceClock(18);
    if (kind === 'signal') stopFromGps = false;
    const out = await carEvent(kind);
    if (!out || out.end) return;
    const said = Boolean(out.line);
    const msg = {
      signal: said ? null : { already_offered: T.demoSignalOffered, busy: T.demoSignalBusy }[out.reason] || T.demoSignalQuiet,
      moving: T.demoMoving,
      away: said ? null : (state?.dest ? T.demoAwayAsked : T.demoAwayNoDest),
      break_start: null,
      break_end: said ? null : T.demoNoBreak,
    }[kind];
    if (msg) app.toast(show(msg));
  }

  async function setJam(on, source = 'demo') {
    if (on) api.post('/api/drive/event', { sessionId, type: 'jam_seen', clock: now().toISOString() }).catch(() => {});
    const out = await api.post('/api/drive/event', { sessionId, type: 'jam', on, source, kmh: lastKmh, clock: now().toISOString() }).catch(() => null);
    if (out?.state) { state = out.state; renderState(); }
    // GPS already waited the 3 minutes before calling it a jam: check in right away.
    // (If another question is open, the server holds it back; the timer below tries again.)
    if (on && source === 'gps') carEvent('checkin');
    scheduleCheckin();
  }

  // ---------- Live GPS (phone) ----------
  let lastKmh = null;
  let gpsActive = false;
  let stopFromGps = false; // label a stop "GPS" only when GPS detected it, not a demo button
  let stopGps = () => {};
  function startGps() {
    gpsActive = true;
    const info = $('.gps-banner');
    info.hidden = false;
    info.textContent = show(T.gpsWait);
    stopGps = watchGps({
      onReading: ({ kmh, events }) => {
        if (!alive) return;
        lastKmh = kmh;
        info.textContent = show(T.gpsOn(kmh));
        if (state?.jam?.live) $('.jam-banner').textContent = '🚦 ' + show(T.jamLive(kmh));
        for (const e of events) {
          if (e === 'stop') { stopFromGps = true; carEvent('signal'); }
          if (e === 'move') carEvent('moving');
          if (e === 'jam_on') setJam(true, 'gps');
          if (e === 'jam_off') setJam(false, 'gps');
        }
      },
      onError: (code) => {
        gpsActive = false;
        info.textContent = show(code === 'denied' ? T.gpsDenied : T.gpsNone);
      },
    });
  }

  // ---------- start / end ----------
  async function begin() {
    const t = now();
    const out = await api.post('/api/drive/start', { sessionId, from: presetFrom(), clock: t.toISOString() });
    state = out.state;
    const fromPlace = (app.profile.places || []).find((p) => p.id === state.from);
    const fromName = fromPlace ? userText(fromPlace.label, { title: true }) : state.from;
    const day = t.toLocaleDateString('en-IN', { weekday: 'short' });
    const time = t.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    $('.drive-eyebrow').textContent = `${show(T.mode)} · ${day} ${time}`;
    const info = $('.info-banner');
    info.hidden = false;
    info.textContent = show(T.leaving(fromName, `${day} ${time}`)) + (state.evidence ? ` · ${show(T.evidence(state.evidence.of, state.evidence.office))}` : '');
    renderState();
    if (demo.jam) await setJam(true);
    if (demo.gps) startGps();
    if (!canListen) {
      const w = $('.mic-warn');
      w.hidden = false;
      w.textContent = show(T.noSpeech);
    }
    await saathiSays(out.line);
    mode = out.expect ? 'open' : 'waiting';
    loop();
  }

  function toEndScreen(out) {
    stopGps();
    alive = false;
    clearTimeout(jamTimer);
    stopListening();
    musicAction({ action: 'stop' });
    offMusic();
    app.lastTrip = { ...out.summary, line: out.line };
    app.go('end');
  }

  async function finish() {
    alive = false;
    clearTimeout(jamTimer);
    stopListening();
    setTimeout(() => app.go('home'), 600);
  }

  async function endNow() {
    alive = false;
    clearTimeout(jamTimer);
    stopListening();
    stopSpeaking();
    const out = await api.post('/api/drive/end', { sessionId, clock: now().toISOString() }).catch(() => null);
    if (out?.summary) { alive = true; toEndScreen(out); return; }
    musicAction({ action: 'stop' });
    app.go('home');
  }

  // ---------- taps (backup only) ----------
  scr.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b === face) {
      if (!canListen) { stopSpeaking(); typeBox.querySelector('input').focus(); return; }
      // Tap to interrupt Saathi or to talk without the wake word.
      stopSpeaking();
      micProblem = null;
      $('.mic-warn').hidden = true;
      mode = 'open';
      stopListening();
      return;
    }
    if (b.dataset.act === 'end') endNow();
    if (b.dataset.say) { stopListening(); stopSpeaking(); send(b.dataset.say, 1); return; }
    if (b.dataset.act === 'send-ready') { stopListening(); carEvent('send_ready'); return; }
    if (b.dataset.act === 'hangup') { $('.overlay').hidden = true; return; }
    if (b.dataset.act === 'break-end') { advanceClock(18); carEvent('break_end'); return; }
    if (b.dataset.act === 'demo') {
      openDemoDrawer(app.phone, app, (kind) => {
        if (kind === 'jam') { setJam(demo.jam); app.toast(show(demo.jam ? T.demoJamOn : T.demoJamOff)); }
        if (kind === 'gps') {
          if (demo.gps) { startGps(); app.toast(show(T.demoGpsOn)); } else { stopGps(); gpsActive = false; $('.gps-banner').hidden = true; app.toast(show(T.demoGpsOff)); }
        }
        if (['signal', 'moving', 'away', 'arrive', 'break_start', 'break_end'].includes(kind)) demoEvent(kind);
        if (kind === 'preset' || kind === 'sample') { saveDemo(); endQuietlyAndRestart(); }
      }, { driving: true });
    }
    if (b.dataset.place) {
      stopListening();
      const p = (app.profile.places || []).find((x) => x.id === b.dataset.place);
      if (p) send(p.label);
    }
  });

  function endQuietlyAndRestart() {
    alive = false;
    clearTimeout(jamTimer);
    stopListening();
    stopSpeaking();
    app.go('drive');
  }

  renderMusic(musicState());
  begin();
  return {
    destroy() {
      stopGps();
      offMusic();
      if (!app.lastTrip) musicAction({ action: 'stop' });
      alive = false;
      clearTimeout(jamTimer);
      stopListening();
      stopSpeaking();
    },
  };
}
