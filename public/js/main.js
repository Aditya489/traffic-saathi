// App shell: picks the screen, the mood (day / night / drive), toasts and the menu.
import { api } from './api.js';
import { L, show, setPrefs } from './i18n.js';
import { setupScreen } from './setup.js';
import { homeScreen } from './home.js';
import { driveScreen } from './drive.js';
import { endScreen } from './end.js';
import { weeklyScreen } from './weekly.js';
import { now } from './demo.js';
import { stopSpeaking, stopListening } from './voice.js';
import { openVoiceCheck } from './voicecheck.js';

const phone = document.getElementById('phone');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const T = {
  menu: L('Menu', 'मेन्यू', 'Menu'),
  editSetup: L('Setup badlo', 'सेटअप बदलो', 'Change setup'),
  loadSample: L('Sample data load karo', 'सैंपल डेटा लोड करो', 'Load sample data'),
  removeSample: L('Sample data hatao', 'सैंपल डेटा हटाओ', 'Remove sample data'),
  reset: L('Sab reset karo', 'सब रीसेट करो', 'Reset everything'),
  voiceCheck: L('🔊🎙️ Awaaz check karo', '🔊🎙️ आवाज़ चेक करो', '🔊🎙️ Check speaker and mic'),
  resetSure: L('Sab data mit jayega. Pakka?', 'सब डेटा मिट जाएगा। पक्का?', 'This erases all your data. Sure?'),
  close: L('Band karo', 'बंद करो', 'Close'),
  keys: L('Extra services', 'एक्स्ट्रा सर्विसेज़', 'Extra services'),
  keyOn: L('on', 'चालू', 'on'),
  keyOff: L('key not set', 'key not set', 'key not set'),
  claude: L('Claude AI (aur bhashayein, free baat-cheet)', 'Claude AI (और भाषाएँ, फ़्री बातचीत)', 'Claude AI (more languages, free chat)'),
  sms: L('Real SMS', 'असली SMS', 'Real SMS'),
  traffic: L('Live traffic', 'लाइव ट्रैफ़िक', 'Live traffic'),
  builtIn: L('Hindi, English aur Hinglish bina key ke chalte hain.', 'हिंदी, इंग्लिश और हिंग्लिश बिना key के चलते हैं।', 'Hindi, English and Hinglish work without any key.'),
};

const app = {
  phone,
  profile: null,
  keys: { claude: false, sms: false, traffic: false },
  current: null,

  async go(name) {
    this.current?.destroy?.();
    stopSpeaking();
    stopListening();
    setPrefs(this.profile || {});
    applyMood(name);
    phone.innerHTML = '';
    const root = document.createElement('div');
    root.style.cssText = 'display:flex;flex-direction:column;flex:1;min-height:0';
    phone.appendChild(root);
    if (name === 'setup') this.current = setupScreen(root, this);
    else if (name === 'drive') this.current = driveScreen(root, this);
    else if (name === 'end') this.current = endScreen(root, this);
    else if (name === 'weekly') this.current = await weeklyScreen(root, this);
    else this.current = await homeScreen(root, this);
  },

  toast(text) {
    phone.querySelector('.toast')?.remove();
    const t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    t.textContent = text;
    phone.appendChild(t);
    setTimeout(() => t.remove(), Math.min(9000, 3000 + String(text).length * 45)); // longer messages stay longer
  },

  menu() {
    const k = this.keys;
    const keyRow = (on, label) => `<div>${on ? '🟢' : '⚪'} ${esc(show(label))}: ${esc(show(on ? T.keyOn : T.keyOff))}</div>`;
    const scrim = document.createElement('div');
    scrim.className = 'scrim';
    scrim.innerHTML = `
      <div class="sheet" role="dialog" aria-label="${esc(show(T.menu))}">
        <h3>${esc(show(T.menu))}</h3>
        <button class="btn ghost" data-m="setup">${esc(show(T.editSetup))}</button>
        <button class="btn ghost" data-m="sample">${esc(show(this.profile.sampleData ? T.removeSample : T.loadSample))}</button>
        <button class="btn ghost" data-m="voice">${esc(show(T.voiceCheck))}</button>
        <button class="btn ghost" data-m="reset">${esc(show(T.reset))}</button>
        <div class="keys"><b>${esc(show(T.keys))}</b>
          ${keyRow(k.claude, T.claude)}${keyRow(k.sms, T.sms)}${keyRow(k.traffic, T.traffic)}
          <div>${esc(show(T.builtIn))}</div>
        </div>
        <button class="link" data-m="close">${esc(show(T.close))}</button>
      </div>`;
    scrim.addEventListener('click', async (e) => {
      const m = e.target.closest('[data-m]')?.dataset.m;
      if (e.target === scrim || m === 'close') return scrim.remove();
      if (!m) return;
      scrim.remove();
      if (m === 'setup') return this.go('setup');
      if (m === 'voice') return openVoiceCheck(phone);
      if (m === 'sample') {
        this.profile = await api.post(this.profile.sampleData ? '/api/demo/remove' : '/api/demo/load');
        return this.go('home');
      }
      if (m === 'reset' && confirm(show(T.resetSure))) {
        this.profile = await api.post('/api/reset');
        return this.go('setup');
      }
    });
    phone.appendChild(scrim);
  },
};

/** Warm day look while parked; warm night look after sunset (and while driving). */
function applyMood(screen) {
  const h = now().getHours();
  const night = h >= 19 || h < 6;
  const mood = screen === 'drive' ? 'drive' : night ? 'night' : 'day';
  phone.dataset.mood = mood;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', mood === 'day' ? '#FFF6E8' : '#1F1A2B');
}

async function start() {
  try {
    const [profile, status] = await Promise.all([api.get('/api/profile'), api.get('/api/status')]);
    app.profile = profile;
    app.keys = status.keys;
    await app.go(profile.setupDone ? 'home' : 'setup');
  } catch (err) {
    phone.innerHTML = `<section class="screen welcome"><h1 class="title">Server se connect nahi ho paya</h1><p class="sub">${esc(err.message)}</p></section>`;
  }
}

window.saathiApp = app;
start();
