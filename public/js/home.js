// Home: one big "Drive shuru karo" button and this week at a glance.
import { L, show, userText } from './i18n.js';
import { createFace } from './face.js';
import { api } from './api.js';
import { now, openDemoDrawer, demo, PRESETS } from './demo.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cat = (...lines) => L(lines.map((l) => l.r).join(' '), lines.map((l) => l.d).join(' '), lines.map((l) => l.e).join(' '));

const T = {
  morning: L('Good morning', 'सुप्रभात', 'Good morning'),
  afternoon: L('Namaste', 'नमस्ते', 'Good afternoon'),
  evening: L('Good evening', 'शुभ संध्या', 'Good evening'),
  where: L('Kahan chalein aaj? Drive shuru karte hi bata dena.', 'कहाँ चलें आज? ड्राइव शुरू करते ही बता देना।', 'Where to today? Tell me once the drive starts.'),
  drive: L('Drive shuru karo', 'ड्राइव शुरू करो', 'Start drive'),
  noTouch: L('Iske baad phone ko haath lagane ki zarurat nahi. Bas "Saathi" bolo.', 'इसके बाद फ़ोन को हाथ लगाने की ज़रूरत नहीं। बस "साथी" बोलो।', 'After this, no need to touch the phone. Just say "Saathi".'),
  thisWeek: L('Is hafte', 'इस हफ़्ते', 'This week'),
  summary: L('Summary dekho →', 'समरी देखो →', 'See summary →'),
  moments: L('Saathi moments', 'साथी मोमेंट्स', 'Saathi moments'),
  inJam: L('jam mein', 'जाम में', 'in jams'),
  bestLeave: L('best leave time', 'निकलने का बेस्ट टाइम', 'best leave time'),
  sample: L('Sample data', 'सैंपल डेटा', 'Sample data'),
  learning: (d, of) => L(`Seekh raha hoon · din ${d} / ${of}`, `सीख रहा हूँ · दिन ${d} / ${of}`, `Learning · day ${d} / ${of}`),
  learningNote: L('2 hafte baad main aapka routine samajh ke batauga ki kab nikalna sabse aaram ka hai.', '2 हफ़्ते बाद मैं आपका रूटीन समझ के बताऊँगा कि कब निकलना सबसे आराम का है।', "After 2 weeks I'll know your routine and tell you the calmest time to leave."),
  driveSoon: L('Drive mode agle phase mein aa raha hai.', 'ड्राइव मोड अगले फ़ेज़ में आ रहा है।', 'Drive mode arrives in the next phase.'),
  summarySoon: L('Weekly summary jaldi aa rahi hai.', 'वीकली समरी जल्दी आ रही है।', 'The weekly summary is coming soon.'),
  places: L('Aapki jagah', 'आपकी जगह', 'Your places'),
  demoNext: L('Ye "Drive shuru karo" dabane pe drive mode mein dikhega.', 'ये "ड्राइव शुरू करो" दबाने पे ड्राइव मोड में दिखेगा।', 'You\'ll see this in drive mode after pressing "Start drive".'),
};

function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 12 ? T.morning : h < 17 ? T.afternoon : T.evening;
}

/** "Kal 7:45 pe nikalna hai" - set from the weekly summary's advice. */
function reminderHtml(rem) {
  if (!rem?.time || !rem.day) return '';
  const day = new Date(rem.day);
  if (Number.isNaN(day.getTime())) return '';
  const today = now();
  const diff = Math.round((new Date(day.toDateString()) - new Date(today.toDateString())) / 86400000);
  if (diff < 0) return '';
  const r = ['Ravivaar', 'Somvaar', 'Mangalvaar', 'Budhvaar', 'Guruvaar', 'Shukravaar', 'Shanivaar'][day.getDay()];
  const d = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'][day.getDay()];
  const e = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][day.getDay()];
  const when = diff === 0 ? L('Aaj', 'आज', 'Today') : diff === 1 ? L('Kal', 'कल', 'Tomorrow') : L(r, d, e);
  const line = L(`${when.r} ${rem.time} pe nikalna hai`, `${when.d} ${rem.time} पे निकलना है`, `${when.e}: leave at ${rem.time}`);
  return `<div class="card warm reminder">⏰ ${esc(show(line))}</div>`;
}

const fmtMin =(m) => (m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`);

export async function homeScreen(root, app) {
  const data = await api.get(`/api/home?clock=${encodeURIComponent(now().toISOString())}`);
  app.profile = data.profile;
  app.keys = data.keys;
  const p = data.profile;
  const name = p.name ? userText(p.name, { title: true }) : '';
  const initial = (name || 'S').trim()[0].toUpperCase();

  const weekCard = data.learning.done || data.sample
    ? `<div class="card">
        <div class="card-head"><span>${esc(show(T.thisWeek))} ${data.sample ? `<span class="pill">${esc(show(T.sample))}</span>` : ''}</span>
        <button data-act="summary">${esc(show(T.summary))}</button></div>
        <div class="stats">
          <div><b>${data.week.moments}</b><small>${esc(show(T.moments))}</small></div>
          <div><b>${fmtMin(data.week.jamMin)}</b><small>${esc(show(T.inJam))}</small></div>
          <div class="best"><b>${esc(data.bestLeave || '—')}</b><small>${esc(show(T.bestLeave))}</small></div>
        </div>
      </div>`
    : `<div class="card">
        <div class="card-head"><span>${esc(show(T.learning(data.learning.day, data.learning.of)))}</span></div>
        <div class="progress"><span style="width:${Math.max(3, Math.round((data.learning.day / data.learning.of) * 100))}%"></span></div>
        <p class="note" style="margin-top:8px">${esc(show(T.learningNote))}</p>
      </div>`;

  const places = (p.places || []).map((pl) => `<span class="chip">${pl.id === 'ghar' ? '🏠' : pl.id === 'office' ? '💼' : '⭐'} ${esc(userText(pl.label, { title: true }))}</span>`).join('');

  const scr = document.createElement('section');
  scr.className = 'screen';
  scr.innerHTML = `
    <div class="topbar">
      <span class="brand">🚗 Traffic Saathi</span>
      <span class="row" style="gap:8px">
        <button class="pill-btn" data-act="demo" aria-label="Demo controls">🧪 ${demo.preset !== 'real' ? esc(show(PRESETS[demo.preset].label).split('·')[0].trim()) : 'Demo'}</button>
        <button class="avatar" data-act="menu" aria-label="Menu">${esc(initial)}</button>
      </span>
    </div>
    <div>
      <h1 class="title">${esc(show(greeting(now())))}${name ? `, ${esc(name)}` : ''}</h1>
      <p class="sub" style="margin-top:4px">${esc(show(T.where))}</p>
    </div>
    <div class="spacer"></div>
    <button class="drive-btn" data-act="drive"><span class="face-slot"></span>${esc(show(T.drive))}</button>
    <p class="note" style="text-align:center;max-width:260px;align-self:center">${esc(show(T.noTouch))}</p>
    <div class="spacer"></div>
    ${places ? `<div class="chips" style="justify-content:center">${places}</div>` : ''}
    ${reminderHtml(p.reminder)}
    ${weekCard}`;
  scr.querySelector('.face-slot').replaceWith(createFace({ follow: false }));
  scr.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'drive') app.go('drive');
    if (act === 'summary') app.go('weekly');
    if (act === 'menu') app.menu();
    if (act === 'demo') {
      openDemoDrawer(app.phone, app, (kind) => {
        // Jam and GPS take effect in drive mode: say so, keep the drawer open.
        if (kind === 'jam' || kind === 'gps') app.toast(show(T.demoNext));
        else app.go('home');
      });
    }
  });
  root.appendChild(scr);
}
