// One-time setup, done while parked: language -> places -> contacts.
// Voice-first: Saathi asks each question out loud and the answers fill the
// screen. Tapping and typing work too, but are never required.
import { L, show, userText, setPrefs, joinLangs, LANG_NAMES } from './i18n.js';
import { translit, titleCase, hasDevanagari } from './translit.js';
import { createFace } from './face.js';
import { Convo, LINES } from './convo.js';
import { api } from './api.js';
import { canListen, micPermission } from './voice.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tt = (s) => titleCase(translit(s));
/** A name or place the driver said, as a line: shown in their script, spoken as said. */
const said = (s) => L(tt(s), hasDevanagari(s) ? s : titleCase(s), tt(s));
const joinSp = (parts) => parts.join(' ').replace(/\s+([.!?,:।])/g, '$1');
const cat = (...lines) => L(joinSp(lines.map((l) => l.r)), joinSp(lines.map((l) => l.d)), joinSp(lines.map((l) => l.e)));

const T = {
  stepOf: (n) => L(`Step ${n} of 3 · Sirf ek baar`, `स्टेप ${n} / 3 · सिर्फ़ एक बार`, `Step ${n} of 3 · Just once`),
  welcomeTitle: L('Namaste! Main aapka Saathi hoon.', 'नमस्ते! मैं आपका साथी हूँ।', "Namaste! I'm your Saathi."),
  welcomeSub: L('Setup sirf ek baar hoga, aur bolkar hoga. Uske baad bas baat karni hai.', 'सेटअप सिर्फ़ एक बार होगा, और बोलकर होगा। उसके बाद बस बात करनी है।', "Setup happens once, by voice. After that, you just talk."),
  startVoice: L('🎙️  Bolkar setup karein', '🎙️  बोलकर सेटअप करें', '🎙️  Set up by voice'),
  typeInstead: L('Main type karke bharunga', 'मैं टाइप करके भरूँगा', "I'll type instead"),
  demoSetup: L('Demo: sample setup se seedha shuru karo', 'डेमो: सैंपल सेटअप से सीधा शुरू करो', 'Demo: start with the sample setup'),
  noMicHere: L('Is browser mein bolkar setup nahi ho sakta. Chrome ya Edge kholo, ya type karke bharo.', 'इस ब्राउज़र में बोलकर सेटअप नहीं हो सकता। Chrome या Edge खोलो, या टाइप करके भरो।', "This browser can't listen. Open Chrome or Edge, or type instead."),

  // Step 1 - language
  langTitle: L('Namaste! Main aapka Saathi hoon.', 'नमस्ते! मैं आपका साथी हूँ।', "Namaste! I'm your Saathi."),
  langSub: L('Pehle bataiye, hum kis bhasha mein baat karein?', 'पहले बताइए, हम किस भाषा में बात करें?', 'First, which language shall we talk in?'),
  qSpeak: L('Aap kis bhasha mein bologe?', 'आप किस भाषा में बोलोगे?', 'Which languages do you speak?'),
  manyOk: L('Ek se zyada chuno', 'एक से ज़्यादा चुनो', 'Pick more than one'),
  needsKey: L('AI key chahiye', 'AI key चाहिए', 'needs AI key'),
  qReply: L('Saathi kis bhasha mein jawab de?', 'साथी किस भाषा में जवाब दे?', 'Which language should Saathi reply in?'),
  likeMe: L('Jaise main bolun', 'जैसे मैं बोलूँ', 'The way I speak'),
  likeMeSub: (langs) => cat(joinLangs(langs), L('mix, jo upar chuni', 'मिक्स, जो ऊपर चुनी', 'mix, as picked above')),
  qScript: L('Screen pe kaise dikhe?', 'स्क्रीन पे कैसे दिखे?', 'How should the screen look?'),
  mixNote: L('Beech mein bhasha badlo, koi baat nahi. Saathi samajh lega.', 'बीच में भाषा बदलो, कोई बात नहीं। साथी समझ लेगा।', 'Switch languages mid-sentence, no problem. Saathi will understand.'),
  askLangs: L("Namaste! Main aapka Saathi hoon. Pehle bataiye, aap kis bhasha mein bologe? Jaise, 'Hindi aur English'.", "नमस्ते! मैं आपका साथी हूँ। पहले बताइए, आप किस भाषा में बोलोगे? जैसे, 'हिंदी और इंग्लिश'।", "Namaste! I'm your Saathi. First, which languages do you speak? For example, 'Hindi and English'."),
  askReply: L("Aur main kis bhasha mein jawab doon? 'Jaise main bolun', Hindi, ya English?", "और मैं किस भाषा में जवाब दूँ? 'जैसे मैं बोलूँ', हिंदी, या इंग्लिश?", "And which language should I reply in? 'The way I speak', Hindi, or English?"),
  askScript: L('Screen pe kaise likhun? Hinglish, Hindi lipi, ya poori English?', 'स्क्रीन पे कैसे लिखूँ? हिंग्लिश, हिंदी लिपि, या पूरी इंग्लिश?', 'How should I write on screen? Hinglish, Hindi script, or full English?'),
  gotLangs: (langs) => cat(L('Theek hai:', 'ठीक है:', 'Got it:'), joinLangs(langs), L('.', '।', '.')),
  keyLater: L('Inke liye AI key chahiye. Tab tak Hindi aur English mein baat karenge.', 'इनके लिए AI key चाहिए। तब तक हिंदी और इंग्लिश में बात करेंगे।', "These need an AI key. Until then we'll talk in Hindi and English."),
  gotReply: {
    mix: L('Theek hai, jaise aap bolenge, waise hi jawab dunga.', 'ठीक है, जैसे आप बोलेंगे, वैसे ही जवाब दूँगा।', "Okay, I'll reply the way you speak."),
    hi: L('Theek hai, Hindi mein jawab dunga.', 'ठीक है, हिंदी में जवाब दूँगा।', "Okay, I'll reply in Hindi."),
    en: L('Okay, English mein jawab dunga.', 'ओके, इंग्लिश में जवाब दूँगा।', "Okay, I'll reply in English."),
  },
  gotScript: L('Theek hai, screen ab aise dikhegi.', 'ठीक है, स्क्रीन अब ऐसे दिखेगी।', 'Done, the screen will look like this now.'),
  langDone: L("Badhiya! Aage chalein? 'Aage' boliye.", "बढ़िया! आगे चलें? 'आगे' बोलिए।", "Great! Shall we go on? Say 'next'."),
  next: L('Aage', 'आगे', 'Next'),

  // Step 2 - places
  placeTitle: L('Aap sabse zyada kahan jaate ho?', 'आप सबसे ज़्यादा कहाँ जाते हो?', 'Where do you go most often?'),
  placeSub: L('Teen jagah bata do. Inke alawa kahin bhi jao, Saathi saath chalega.', 'तीन जगह बता दो। इनके अलावा कहीं भी जाओ, साथी साथ चलेगा।', 'Name three places. Go anywhere else too, Saathi comes along.'),
  areaPh: L('Area bolo ya likho', 'एरिया बोलो या लिखो', 'Say or type the area'),
  p3Ph: L('Jaise Gym', 'जैसे जिम', 'Like Gym'),
  p3None: L('Teesri jagah nahi', 'तीसरी जगह नहीं', 'No third place'),
  learnNote: L('Pehle 2 hafte main har drive pe poochunga "Kahan chalein?" aur aapka routine seekhunga. Uske baad din aur time dekh ke khud guess karunga.', 'पहले 2 हफ़्ते मैं हर ड्राइव पे पूछूँगा "कहाँ चलें?" और आपका रूटीन सीखूँगा। उसके बाद दिन और टाइम देख के ख़ुद गेस करूँगा।', 'For the first 2 weeks I\'ll ask "Where to?" on every drive and learn your routine. After that I\'ll guess from the day and time.'),
  learnBar: L('Seekhna: din 0 / 14', 'सीखना: दिन 0 / 14', 'Learning: day 0 / 14'),
  askGhar: L('Ab aapki jagah. Aapka ghar kis area mein hai?', 'अब आपकी जगह। आपका घर किस एरिया में है?', 'Now your places. Which area is your home in?'),
  askOffice: L('Aur office kahan hai?', 'और ऑफिस कहाँ है?', 'And where is your office?'),
  askP3: L("Ek aur jagah jahan aap aksar jaate ho? Jaise 'Gym, Vidyavihar'. Ya 'koi nahi' boliye.", "एक और जगह जहाँ आप अक्सर जाते हो? जैसे 'जिम, विद्याविहार'। या 'कोई नहीं' बोलिए।", "One more place you go often? Like 'Gym, Vidyavihar'. Or say 'none'."),
  noP3: L('Theek hai, do jagah kaafi hain.', 'ठीक है, दो जगह काफ़ी हैं।', 'Okay, two places are enough.'),
  placeDone: L("Pehle do hafte main aapka routine seekhunga. Aage chalein?", "पहले दो हफ़्ते मैं आपका रूटीन सीखूँगा। आगे चलें?", "I'll learn your routine for the first two weeks. Shall we go on?"),
  placeRetry: L('Area ka naam phir se boliye?', 'एरिया का नाम फिर से बोलिए?', 'Could you say the area again?'),

  // Step 3 - contacts
  contactTitle: L('Ab aapke contacts ke baare mein.', 'अब आपके कॉन्टैक्ट्स के बारे में।', 'Now, your contacts.'),
  contactSub: L('Jam mein late ho rahe ho toh kisko update bhejun?', 'जाम में लेट हो रहे हो तो किसको अपडेट भेजूँ?', "If you're running late in a jam, who should I update?"),
  yourName: L('Aapka naam', 'आपका नाम', 'Your name'),
  namePh: L('Naam bolo ya likho', 'नाम बोलो या लिखो', 'Say or type your name'),
  whoUpdate: L('Kisko update bhejun?', 'किसको अपडेट भेजूँ?', 'Who should get updates?'),
  byNick: L('Nickname se bulao', 'निकनेम से बुलाओ', 'Call them by nickname'),
  nickPh: L('Nickname (Boss)', 'निकनेम (बॉस)', 'Nickname (Boss)'),
  personPh: L('Naam (Rahul Mehta)', 'नाम (राहुल मेहता)', 'Name (Rahul Mehta)'),
  phonePh: L('Phone (optional)', 'फ़ोन (ज़रूरी नहीं)', 'Phone (optional)'),
  add: L('Jodo', 'जोड़ो', 'Add'),
  pickPhone: L('Phone se chuno', 'फ़ोन से चुनो', 'Pick from phone'),
  optedIn: L('Opted in', 'जुड़ गए', 'Opted in'),
  inviteSent: L('Invite bheja', 'इनवाइट भेजा', 'Invite sent'),
  micRow: L('Mic sirf drive ke time on rahega', 'माइक सिर्फ़ ड्राइव के टाइम ऑन रहेगा', 'The mic is only on while you drive'),
  micOk: L('Allowed', 'चालू', 'Allowed'),
  micAsk: L('Poochega', 'पूछेगा', 'Will ask'),
  micNo: L('Band hai', 'बंद है', 'Blocked'),
  start: L('Shuru karein', 'शुरू करें', "Let's start"),
  askName: L('Aapka naam kya hai?', 'आपका नाम क्या है?', "What's your name?"),
  hello: (n) => cat(L('Namaste,', 'नमस्ते,', 'Hello,'), said(n), L('!', '!', '!')),
  askContacts: L("Jam mein late ho rahe ho toh kisko update bhejun? Nickname aur naam boliye, jaise 'Boss, Rahul Mehta'.", "जाम में लेट हो रहे हो तो किसको अपडेट भेजूँ? निकनेम और नाम बोलिए, जैसे 'बॉस, राहुल मेहता'।", "If you're late in a jam, who should I update? Say a nickname and name, like 'Boss, Rahul Mehta'."),
  askMore: L("Aur koi contact? Ya 'bas' boliye.", "और कोई कॉन्टैक्ट? या 'बस' बोलिए।", "Anyone else? Or say 'that's all'."),
  savedContact: (name, nick) => cat(said(name), L(`ko '${nick}' naam se save kiya.`, `को '${nick}' नाम से सेव किया।`, `is saved as '${nick}'.`)),
  threeDone: L('Teen contacts ho gaye.', 'तीन कॉन्टैक्ट्स हो गए।', "That's three contacts."),
  okay: L('Theek hai.', 'ठीक है।', 'Okay.'),
  contactRetry: L("Nickname aur naam phir se boliye, jaise 'Dost, Karan'.", "निकनेम और नाम फिर से बोलिए, जैसे 'दोस्त, करन'।", "Say the nickname and name again, like 'Friend, Karan'."),
  contactDone: L('Mic sirf drive ke time on rahega. Shuru karein?', 'माइक सिर्फ़ ड्राइव के टाइम ऑन रहेगा। शुरू करें?', "The mic is only on while you drive. Shall we start?"),
  needName: L('Pehle apna naam bataiye.', 'पहले अपना नाम बताइए।', 'Tell me your name first.'),

  // Done
  allSet: (n) => cat(L('Sab set hai,', 'सब सेट है,', "You're all set,"), said(n || 'dost'), L('!', '!', '!')),
  allSetSub: L("Ab bas 'Drive shuru karo' dabao aur baat karo. Phone ko haath lagane ki zarurat nahi.", "अब बस 'ड्राइव शुरू करो' दबाओ और बात करो। फ़ोन को हाथ लगाने की ज़रूरत नहीं।", "Now just press 'Start drive' and talk. No need to touch the phone."),
  askSample: L('Demo ke liye do hafte ka sample data load karoon? Isse Home aur weekly summary mein patterns dikhenge.', 'डेमो के लिए दो हफ़्ते का सैंपल डेटा लोड करूँ? इससे होम और वीकली समरी में पैटर्न दिखेंगे।', 'Shall I load two weeks of sample data for the demo? Then Home and the weekly summary show patterns.'),
  sampleYes: L('Haan, sample data load karo', 'हाँ, सैंपल डेटा लोड करो', 'Yes, load sample data'),
  sampleNo: L('Nahi, khaali shuru karo', 'नहीं, ख़ाली शुरू करो', 'No, start fresh'),
};

const PLACE_META = {
  ghar: { icon: '🏠', label: L('Ghar', 'घर', 'Home') },
  office: { icon: '💼', label: L('Office', 'ऑफिस', 'Office') },
  p3: { icon: '⭐', label: L('Teesri jagah', 'तीसरी जगह', 'Third place') },
};

export function setupScreen(root, app) {
  const p = app.profile;
  const placeOf = (id) => p.places?.find((x) => x.id === id);
  const st = {
    step: p.setupDone ? 1 : 0,
    voice: false,
    micBlocked: false,
    languages: p.languages?.length ? [...p.languages] : ['hi', 'en'],
    reply: p.reply || 'mix',
    script: p.script || 'roman',
    name: p.name || '',
    places: {
      ghar: { area: placeOf('ghar')?.area || '' },
      office: { area: placeOf('office')?.area || '' },
      p3: { label: placeOf('p3')?.label || '', area: placeOf('p3')?.area || '', none: false },
    },
    contacts: (p.contacts || []).map((c) => ({ nickname: c.nickname, name: c.name, phone: c.phone, status: c.status })),
    contactsDone: Boolean(p.setupDone),
    askedMore: false,
    answered: new Set(p.setupDone ? ['langs', 'reply', 'script', 'ghar', 'office', 'p3', 'name', 'contacts'] : []),
    error: '',
  };
  setPrefs(st);

  let convo = null;
  let els = {};

  // ---------- conversation definitions per step ----------
  const screens = {
    1: () => ({
      questions: [
        {
          answered: () => st.answered.has('langs'),
          ask: () => T.askLangs,
          handle: async (text) => {
            const v = await api.parse('languages', text);
            if (!v) return { ok: false };
            st.languages = v;
            st.answered.add('langs');
            setPrefs({ languages: v });
            renderContent();
            const extra = v.some((c) => c !== 'hi' && c !== 'en') && !app.keys.claude;
            return { ok: true, confirm: extra ? cat(T.gotLangs(v), T.keyLater) : T.gotLangs(v) };
          },
        },
        {
          answered: () => st.answered.has('reply'),
          ask: () => T.askReply,
          handle: async (text) => {
            const v = await api.parse('reply', text);
            if (!v) return { ok: false };
            st.reply = v;
            st.answered.add('reply');
            setPrefs({ reply: v });
            refresh();
            return { ok: true, confirm: T.gotReply[v] };
          },
        },
        {
          answered: () => st.answered.has('script'),
          ask: () => T.askScript,
          handle: async (text) => {
            const v = await api.parse('script', text);
            if (!v) return { ok: false };
            st.script = v;
            st.answered.add('script');
            setPrefs({ script: v });
            refresh();
            return { ok: true, confirm: T.gotScript };
          },
        },
      ],
      doneLine: () => T.langDone,
    }),
    2: () => ({
      questions: ['ghar', 'office', 'p3'].map((slot) => ({
        answered: () => st.answered.has(slot),
        ask: () => ({ ghar: T.askGhar, office: T.askOffice, p3: T.askP3 }[slot]),
        handle: async (text) => {
          const v = await api.parse('place', text, slot);
          if (!v) return { ok: false, retry: T.placeRetry };
          st.answered.add(slot);
          if (v.none) {
            st.places.p3 = { label: '', area: '', none: true };
            renderContent();
            return { ok: true, confirm: T.noP3 };
          }
          st.places[slot] = { ...st.places[slot], area: v.area, ...(slot === 'p3' ? { label: v.label, none: false } : {}) };
          renderContent();
          const label = slot === 'p3' ? said(v.label) : PLACE_META[slot].label;
          return { ok: true, confirm: cat(label, L(':', ':', ':'), said(v.area || v.label), L('.', '।', '.')) };
        },
      })),
      doneLine: () => T.placeDone,
    }),
    3: () => ({
      questions: [
        {
          answered: () => st.answered.has('name') && st.name,
          ask: () => T.askName,
          handle: async (text) => {
            const v = await api.parse('name', text);
            if (!v) return { ok: false };
            st.name = v;
            st.answered.add('name');
            renderContent();
            return { ok: true, confirm: T.hello(v) };
          },
        },
        {
          answered: () => st.contactsDone || st.contacts.length >= 3,
          ask: () => {
            if (st.askedMore) { st.askedMore = false; return null; }
            return st.contacts.length ? T.askMore : T.askContacts;
          },
          handle: async (text) => {
            const v = await api.parse('contact', text);
            if (!v) return { ok: false, retry: T.contactRetry };
            if (v.done) {
              st.contactsDone = true;
              return { ok: true, confirm: T.okay };
            }
            const nickname = v.nickname || tt(v.name);
            st.contacts.push({ nickname, name: v.name, phone: '', status: 'invite_sent' });
            renderContent();
            if (st.contacts.length >= 3) return { ok: true, confirm: cat(T.savedContact(v.name, nickname), T.threeDone) };
            st.askedMore = true;
            return { ok: true, confirm: cat(T.savedContact(v.name, nickname), T.askMore) };
          },
        },
      ],
      doneLine: () => T.contactDone,
    }),
    4: () => ({
      questions: [],
      doneLine: () => T.askSample,
    }),
  };

  const canNext = () => {
    if (st.step === 2) return Boolean(st.places.ghar.area.trim() && st.places.office.area.trim());
    if (st.step === 3) return Boolean(st.name.trim());
    return true;
  };

  function startVoice() {
    if (!canListen) { app.toast(show(T.noMicHere)); return; }
    st.voice = true;
    st.micBlocked = false;
    runConvo();
  }

  function runConvo() {
    if (!st.voice || !convo) return;
    const def = screens[st.step]();
    convo.run({
      ...def,
      canNext,
      onNext: () => (st.step === 4 ? finish(true) : goNext()),
    });
  }

  /** Something was changed by touch: let the conversation pick up from the next open question. */
  function touched() {
    if (st.voice && convo) {
      convo.cancel();
      setTimeout(runConvo, 400);
    }
  }

  async function save(step) {
    if (step === 1) return api.put('/api/profile', { languages: st.languages, reply: st.reply, script: st.script });
    if (step === 2) {
      const places = [
        { id: 'ghar', label: 'Ghar', area: st.places.ghar.area },
        { id: 'office', label: 'Office', area: st.places.office.area },
      ];
      if (!st.places.p3.none && (st.places.p3.area || st.places.p3.label)) places.push({ id: 'p3', label: st.places.p3.label || 'Jagah', area: st.places.p3.area });
      return api.put('/api/profile', { places });
    }
    if (step === 3) return api.put('/api/profile', { name: st.name, contacts: st.contacts, setupDone: true });
    return null;
  }

  async function goNext() {
    if (!canNext()) {
      app.toast(show(st.step === 3 ? T.needName : T.placeRetry));
      return;
    }
    convo?.cancel();
    try {
      const profile = await save(st.step);
      if (profile) app.profile = profile;
    } catch (err) {
      app.toast(err.message);
      return;
    }
    st.step += 1;
    renderAll();
    if (st.step !== 4) runConvo(); // the done screen runs its own question
  }

  async function finish(loadSample) {
    convo?.cancel();
    if (loadSample) app.profile = await api.post('/api/demo/load');
    app.go('home');
  }

  // ---------- rendering ----------
  function renderAll() {
    convo?.cancel();
    root.innerHTML = '';
    if (st.step === 0) return renderWelcome();
    if (st.step === 4) return renderDone();

    const scr = document.createElement('section');
    scr.className = 'screen';
    scr.innerHTML = `
      <div class="eyebrow">${esc(show(T.stepOf(st.step)))}</div>
      <div class="content" style="display:flex;flex-direction:column;gap:14px"></div>
      <div class="spacer"></div>
      <div class="saathi-bar">
        <span class="face-slot"></span>
        <div style="flex:1;min-width:0">
          <div class="who">Saathi</div>
          <div class="said"></div>
          <div class="heard"></div>
        </div>
      </div>
      <div class="footer"><button class="btn next"></button></div>`;
    root.appendChild(scr);
    els = {
      eyebrow: scr.querySelector('.eyebrow'),
      content: scr.querySelector('.content'),
      said: scr.querySelector('.said'),
      heard: scr.querySelector('.heard'),
      next: scr.querySelector('.next'),
    };
    const face = createFace({ tag: 'button', label: show(LINES.tapMe) });
    face.addEventListener('click', startVoice);
    scr.querySelector('.face-slot').replaceWith(face);
    els.said.textContent = show(st.voice ? '' : LINES.tapMe);
    els.next.addEventListener('click', goNext);
    convo = new Convo({
      said: (t) => { els.said.textContent = t; },
      heard: (t) => { els.heard.textContent = t ? `“${t}”` : ''; },
      micBlocked: () => {
        st.voice = false;
        st.micBlocked = true;
        els.said.innerHTML = `<span class="warn-mic">${esc(show(LINES.micBlocked))}</span>`;
      },
    });
    renderContent();
  }

  /** Redraw after the language or script changed, without stopping the conversation. */
  function refresh() {
    if (els.eyebrow) els.eyebrow.textContent = show(T.stepOf(st.step));
    renderContent();
  }

  function renderContent() {
    if (!els.content) return;
    els.next.textContent = show(st.step === 3 ? T.start : T.next);
    els.next.setAttribute('aria-disabled', String(!canNext()));
    const html = { 1: langHtml, 2: placesHtml, 3: contactsHtml }[st.step]();
    els.content.innerHTML = html;
    if (st.step === 3) wireContacts();
  }

  function langHtml() {
    const chips = Object.keys(LANG_NAMES).map((c) => {
      const on = st.languages.includes(c);
      const star = c !== 'hi' && c !== 'en' && !app.keys.claude ? '<span class="tag">*</span>' : '';
      return `<button class="chip ${on ? 'on' : ''}" data-lang="${c}" aria-pressed="${on}">${on ? '✓ ' : ''}${esc(show(LANG_NAMES[c]))}${star}</button>`;
    }).join('');
    const keyNote = app.keys.claude ? '' : `<p class="note">* ${esc(show(T.needsKey))} · ${esc(show(L('key not set, tab tak Hindi aur English', 'key not set, तब तक हिंदी और इंग्लिश', 'key not set, Hindi and English until then')))}</p>`;
    const opt = (v, title, sub) => `<button class="opt ${st.reply === v ? 'on' : ''}" data-reply="${v}" aria-pressed="${st.reply === v}">
        <span><span>${esc(show(title))}</span>${sub ? `<small>${esc(show(sub))}</small>` : ''}</span><span class="dot"></span></button>`;
    const tile = (v, big, small) => `<button class="tile ${st.script === v ? 'on' : ''}" data-script="${v}" aria-pressed="${st.script === v}">${esc(big)}<small>${esc(small)}</small></button>`;
    return `
      <h1 class="title">${esc(show(T.langTitle))}</h1>
      <p class="sub">${esc(show(T.langSub))}</p>
      <h2 class="q">${esc(show(T.qSpeak))} <small>${esc(show(T.manyOk))}</small></h2>
      <div class="chips">${chips}</div>
      ${keyNote}
      <h2 class="q">${esc(show(T.qReply))}</h2>
      <div class="opts">
        ${opt('mix', T.likeMe, T.likeMeSub(st.languages))}
        ${opt('hi', LANG_NAMES.hi)}
        ${opt('en', LANG_NAMES.en)}
      </div>
      <h2 class="q">${esc(show(T.qScript))}</h2>
      <div class="tiles">
        ${tile('roman', 'Aap kaise ho?', 'Hinglish')}
        ${tile('deva', 'आप कैसे हो?', 'Devanagari')}
        ${tile('en', 'How are you?', 'English')}
      </div>
      <p class="note">${esc(show(T.mixNote))}</p>`;
  }

  function placesHtml() {
    const row = (slot) => {
      const pl = st.places[slot];
      if (slot === 'p3' && pl.none) {
        return `<div class="field"><span class="ico">${PLACE_META.p3.icon}</span><div class="body"><div class="label">${esc(show(T.p3None))}</div></div>
          <button class="x" data-unnone="1" aria-label="Undo">↺</button></div>`;
      }
      const label = slot === 'p3'
        ? `<input class="label" data-p3label value="${esc(pl.label ? userText(pl.label, { title: true }) : '')}" placeholder="${esc(show(T.p3Ph))}" aria-label="${esc(show(T.p3Ph))}" />`
        : `<div class="label">${esc(show(PLACE_META[slot].label))}</div>`;
      return `<label class="field ${pl.area ? 'on' : ''}"><span class="ico">${PLACE_META[slot].icon}</span>
        <div class="body">${label}<input data-area="${slot}" value="${esc(pl.area ? userText(pl.area, { title: true }) : '')}" placeholder="${esc(show(T.areaPh))}" aria-label="${esc(show(PLACE_META[slot].label))}" /></div>
        <span aria-hidden="true">✎</span></label>`;
    };
    return `
      <h1 class="title">${esc(show(T.placeTitle))}</h1>
      <p class="sub">${esc(show(T.placeSub))}</p>
      ${row('ghar')}${row('office')}${row('p3')}
      <div class="card warm">
        <div class="who" style="font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#C27C0E">Saathi</div>
        <p style="margin:4px 0 0;font-size:15px;line-height:1.4">${esc(show(T.learnNote))}</p>
        <div class="progress"><span style="width:3%"></span></div>
        <p class="note" style="margin-top:4px">${esc(show(T.learnBar))}</p>
      </div>`;
  }

  function contactsHtml() {
    const list = st.contacts.map((c, i) => `
      <div class="field on">
        <div class="body">
          <div class="label">“${esc(userText(c.nickname, { title: true }))}”</div>
          <div class="note">${esc(userText(c.name, { title: true }))}${c.phone ? ' · ' + esc(c.phone) : ''}</div>
        </div>
        <span class="status ${c.status === 'opted_in' ? 'ok' : 'wait'}">${esc(show(c.status === 'opted_in' ? T.optedIn : T.inviteSent))}</span>
        <button class="x" data-remove="${i}" aria-label="Remove">×</button>
      </div>`).join('');
    const canAdd = st.contacts.length < 3;
    const picker = 'contacts' in navigator && 'select' in navigator.contacts
      ? `<button class="link" type="button" data-pick="1">${esc(show(T.pickPhone))}</button>` : '';
    return `
      <h1 class="title">${esc(show(T.contactTitle))}</h1>
      <p class="sub">${esc(show(T.contactSub))}</p>
      <h2 class="q">${esc(show(T.yourName))}</h2>
      <label class="field ${st.name ? 'on' : ''}"><div class="body"><input data-name value="${esc(st.name ? userText(st.name, { title: true }) : '')}" placeholder="${esc(show(T.namePh))}" aria-label="${esc(show(T.yourName))}" style="font-size:16px;color:var(--text)" /></div></label>
      <h2 class="q">${esc(show(T.whoUpdate))} <small>${esc(show(T.byNick))}</small></h2>
      ${list}
      ${canAdd ? `<form class="card" data-add style="display:flex;flex-direction:column;gap:8px;padding:12px">
        <div class="row"><input name="nickname" placeholder="${esc(show(T.nickPh))}" class="field" style="flex:1;padding:8px 10px" />
        <input name="name" placeholder="${esc(show(T.personPh))}" class="field" style="flex:1.4;padding:8px 10px" /></div>
        <div class="row"><input name="phone" inputmode="tel" placeholder="${esc(show(T.phonePh))}" class="field" style="flex:1;padding:8px 10px" />
        <button class="btn ghost" style="width:auto;padding:8px 16px;font-size:15px">${esc(show(T.add))}</button></div>
        ${picker}
        ${st.error ? `<p class="note" style="color:var(--speak)">${esc(st.error)}</p>` : ''}
      </form>` : ''}
      <div class="field"><span class="ico">🎙️</span><div class="body"><div class="label" style="font-weight:500">${esc(show(T.micRow))}</div></div><span class="status mic-status wait">…</span></div>`;
  }

  async function wireContacts() {
    const el = els.content.querySelector('.mic-status');
    if (!el) return;
    const s = await micPermission();
    el.textContent = show(s === 'granted' ? T.micOk : s === 'denied' ? T.micNo : T.micAsk);
    el.className = `status mic-status ${s === 'granted' ? 'ok' : 'wait'}`;
  }

  function renderWelcome() {
    const scr = document.createElement('section');
    scr.className = 'screen welcome';
    scr.innerHTML = `
      <span class="face-slot"></span>
      <h1 class="title">${esc(show(T.welcomeTitle))}</h1>
      <p class="sub">${esc(show(T.welcomeSub))}</p>
      <div class="footer" style="width:100%;margin-top:10px">
        <button class="btn" data-go="voice">${esc(show(T.startVoice))}</button>
        <button class="btn ghost" data-go="type">${esc(show(T.typeInstead))}</button>
        <button class="link" data-go="demo">${esc(show(T.demoSetup))}</button>
      </div>
      ${canListen ? '' : `<p class="note">${esc(show(T.noMicHere))}</p>`}`;
    scr.querySelector('.face-slot').replaceWith(createFace());
    scr.addEventListener('click', async (e) => {
      const go = e.target.closest('[data-go]')?.dataset.go;
      if (!go) return;
      if (go === 'demo') {
        app.profile = await api.post('/api/demo/load', { fillSetup: true });
        app.go('home');
        return;
      }
      st.step = 1;
      renderAll();
      if (go === 'voice') startVoice();
    });
    root.appendChild(scr);
  }

  function renderDone() {
    const scr = document.createElement('section');
    scr.className = 'screen welcome';
    scr.innerHTML = `
      <span class="face-slot"></span>
      <h1 class="title">${esc(show(T.allSet(st.name)))}</h1>
      <p class="sub">${esc(show(T.allSetSub))}</p>
      <div class="card warm" style="text-align:left"><p style="margin:0">${esc(show(T.askSample))}</p></div>
      <div class="footer" style="width:100%">
        <button class="btn" data-sample="yes">${esc(show(T.sampleYes))}</button>
        <button class="btn ghost" data-sample="no">${esc(show(T.sampleNo))}</button>
      </div>
      <p class="said note" aria-live="polite"></p><p class="heard note"></p>`;
    const face = createFace({ tag: 'button', label: show(LINES.tapMe) });
    face.addEventListener('click', startVoice);
    scr.querySelector('.face-slot').replaceWith(face);
    scr.addEventListener('click', (e) => {
      const v = e.target.closest('[data-sample]')?.dataset.sample;
      if (v) finish(v === 'yes');
    });
    root.appendChild(scr);
    els = { said: scr.querySelector('.said'), heard: scr.querySelector('.heard') };
    convo = new Convo({
      said: (t) => { els.said.textContent = t; },
      heard: (t) => { els.heard.textContent = t ? `“${t}”` : ''; },
      micBlocked: () => { st.voice = false; },
    });
    // On a "no", the done-line runner just stops; handle it here so "nahi" means start fresh.
    if (st.voice) {
      const def = { questions: [{
        answered: () => false,
        ask: () => cat(T.allSet(st.name), T.askSample),
        handle: async (text) => {
          const yn = await api.parse('yesno', text);
          if (!yn) return { ok: false };
          finish(yn === 'yes');
          return { ok: true };
        },
      }], doneLine: () => T.askSample, canNext: () => true, onNext: () => finish(true) };
      convo.run(def);
    }
  }

  // ---------- touch / typing (all optional) ----------
  root.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t || !els.content?.contains(t)) return;
    if (t.dataset.lang) {
      const c = t.dataset.lang;
      st.languages = st.languages.includes(c) ? st.languages.filter((x) => x !== c) : [...st.languages, c];
      if (!st.languages.length) st.languages = [c];
      st.answered.add('langs');
      setPrefs({ languages: st.languages });
      renderContent();
      touched();
    } else if (t.dataset.reply) {
      st.reply = t.dataset.reply;
      st.answered.add('reply');
      setPrefs({ reply: st.reply });
      refresh();
      touched();
    } else if (t.dataset.script) {
      st.script = t.dataset.script;
      st.answered.add('script');
      setPrefs({ script: st.script });
      refresh();
      touched();
    } else if (t.dataset.remove !== undefined) {
      st.contacts.splice(Number(t.dataset.remove), 1);
      st.contactsDone = false;
      renderContent();
    } else if (t.dataset.unnone) {
      st.places.p3.none = false;
      st.answered.delete('p3');
      renderContent();
    } else if (t.dataset.pick) {
      pickFromPhone();
    }
  });

  root.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.area) {
      st.places[t.dataset.area].area = t.value.trim();
      if (t.value.trim()) st.answered.add(t.dataset.area);
      renderContent();
      touched();
    } else if (t.dataset.p3label !== undefined) {
      st.places.p3.label = t.value.trim();
    } else if (t.dataset.name !== undefined) {
      st.name = t.value.trim();
      if (st.name) st.answered.add('name');
      renderContent();
      touched();
    }
  });

  root.addEventListener('input', (e) => {
    if (e.target.dataset.name !== undefined) {
      st.name = e.target.value.trim();
      els.next?.setAttribute('aria-disabled', String(!canNext()));
    }
    if (e.target.dataset.area) {
      st.places[e.target.dataset.area].area = e.target.value.trim();
      els.next?.setAttribute('aria-disabled', String(!canNext()));
    }
  });

  root.addEventListener('submit', (e) => {
    if (!e.target.matches('[data-add]')) return;
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const name = String(f.name || '').trim();
    const phone = String(f.phone || '').trim();
    if (!name) { st.error = show(L('Naam likho', 'नाम लिखो', 'Enter a name')); renderContent(); return; }
    if (phone && !/^\+?[0-9 ]{8,15}$/.test(phone)) { st.error = show(L('Phone number sahi nahi lag raha', 'फ़ोन नंबर सही नहीं लग रहा', "That phone number doesn't look right")); renderContent(); return; }
    st.error = '';
    st.contacts.push({ nickname: String(f.nickname || '').trim() || name, name, phone, status: 'invite_sent' });
    renderContent();
    touched();
  });

  async function pickFromPhone() {
    try {
      const [c] = await navigator.contacts.select(['name', 'tel'], { multiple: false });
      if (!c) return;
      st.contacts.push({ nickname: c.name?.[0] || '', name: c.name?.[0] || '', phone: (c.tel?.[0] || '').replace(/[^\d+ ]/g, '').slice(0, 15), status: 'invite_sent' });
      renderContent();
    } catch {}
  }

  renderAll();
  return { destroy: () => convo?.cancel() };
}
