// "Awaaz check": tests the speaker and the microphone and shows what the
// browser actually heard - useful before a drive or a demo recording.
import { L, show, spoken, listenLang, userText } from './i18n.js';
import { speak, listen, canListen, canSpeak, hasVoice, lastListen, micPermission } from './voice.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const T = {
  title: L('Awaaz check', 'आवाज़ चेक', 'Voice check'),
  speaker: L('🔊 Speaker test', '🔊 स्पीकर टेस्ट', '🔊 Speaker test'),
  mic: L('🎙️ Mic test', '🎙️ माइक टेस्ट', '🎙️ Mic test'),
  testLine: L('Namaste! Main Saathi hoon. Kya aapko meri awaaz sunai de rahi hai?', 'नमस्ते! मैं साथी हूँ। क्या आपको मेरी आवाज़ सुनाई दे रही है?', "Namaste! I'm Saathi. Can you hear me?"),
  sayIt: L('Chime ke baad boliye, jaise "paanch" ya "kitna jam hai"…', 'चाइम के बाद बोलिए, जैसे "पाँच" या "कितना जाम है"…', 'After the chime, say something like "five" or "how bad is the jam"…'),
  heard: L('Suna', 'सुना', 'Heard'),
  nothing: L('Kuch sunai nahi diya. Mic paas laao, ya browser mein mic ki permission check karo.', 'कुछ सुनाई नहीं दिया। माइक पास लाओ, या ब्राउज़र में माइक की परमिशन चेक करो।', "Didn't hear anything. Move closer, or check the browser's mic permission."),
  blocked: L('Mic blocked hai: address bar mein 🔒 → Microphone → Allow.', 'माइक ब्लॉक है: एड्रेस बार में 🔒 → Microphone → Allow।', 'The mic is blocked: address bar 🔒 → Microphone → Allow.'),
  network: L('Speech service tak nahi pahunch paye (internet chahiye, Chrome ki speech recognition online chalti hai).', 'स्पीच सर्विस तक नहीं पहुँच पाए (इंटरनेट चाहिए, Chrome की स्पीच रिकग्निशन ऑनलाइन चलती है)।', "Couldn't reach the speech service (Chrome's recognition needs the internet)."),
  noHindi: L('Is device pe Hindi awaaz nahi hai, isliye Saathi Hinglish English awaaz mein bolega.', 'इस डिवाइस पे हिंदी आवाज़ नहीं है, इसलिए साथी हिंग्लिश इंग्लिश आवाज़ में बोलेगा।', "No Hindi voice on this device, so Saathi speaks Hinglish with an English voice."),
  unsupported: L('Ye browser sun nahi sakta. Chrome ya Edge use karo.', 'ये ब्राउज़र सुन नहीं सकता। Chrome या Edge यूज़ करो।', "This browser can't listen. Use Chrome or Edge."),
  close: L('Band karo', 'बंद करो', 'Close'),
  tips: L('Tips: phone/laptop ka volume up rakho; bolne se pehle chime ka intezaar karo; shor mein mic ke paas bolo.', 'टिप्स: फ़ोन/लैपटॉप का वॉल्यूम ऊपर रखो; बोलने से पहले चाइम का इंतज़ार करो; शोर में माइक के पास बोलो।', 'Tips: keep the volume up; wait for the chime before speaking; speak close to the mic in noise.'),
};

export function openVoiceCheck(phone) {
  phone.querySelector('.scrim')?.remove();
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  scrim.innerHTML = `
    <div class="sheet" role="dialog" aria-label="${esc(show(T.title))}">
      <h3>${esc(show(T.title))}</h3>
      <button class="btn ghost" data-v="speaker">${esc(show(T.speaker))}</button>
      <p class="note v-speaker"></p>
      <button class="btn ghost" data-v="mic">${esc(show(T.mic))}</button>
      <p class="note v-mic"></p>
      <p class="note">${esc(show(T.tips))}</p>
      <button class="link" data-v="close">${esc(show(T.close))}</button>
    </div>`;
  const $ = (s) => scrim.querySelector(s);

  scrim.addEventListener('click', async (e) => {
    if (e.target === scrim || e.target.closest('[data-v="close"]')) { scrim.remove(); return; }
    const v = e.target.closest('[data-v]')?.dataset.v;
    if (v === 'speaker') {
      if (!canSpeak) { $('.v-speaker').textContent = show(T.unsupported); return; }
      const { text, lang } = spoken(T.testLine);
      const voices = speechSynthesis.getVoices().filter((x) => String(x.lang).replace('_', '-').startsWith(lang.slice(0, 2)));
      $('.v-speaker').textContent = `${lang} · ${voices[0]?.name || 'default voice'}${hasVoice('hi-IN') ? '' : ' · ' + show(T.noHindi)}`;
      await speak(text, lang);
    }
    if (v === 'mic') {
      if (!canListen) { $('.v-mic').textContent = show(T.unsupported); return; }
      const lang = listenLang();
      $('.v-mic').textContent = `${lang} · ${show(T.sayIt)}`;
      try {
        const h = await listen({ lang, silenceMs: 8000, onInterim: (t) => { $('.v-mic').textContent = `${lang} · “${userText(t)}”`; } });
        const perm = await micPermission();
        if (h) $('.v-mic').textContent = `✅ ${show(T.heard)}: “${userText(h.text)}”${h.text !== userText(h.text) ? ` (${h.text})` : ''} · ${lang}`;
        else $('.v-mic').textContent = `⚠️ ${show(T.nothing)} (${lang}${lastListen.error ? ', ' + lastListen.error : ''}${perm !== 'granted' ? ', mic: ' + perm : ''})`;
      } catch (err) {
        $('.v-mic').textContent = `⚠️ ${show(err.message === 'mic-blocked' ? T.blocked : T.network)} (${err.message})`;
      }
    }
  });
  phone.appendChild(scrim);
}
