// "Is hafte": the weekly summary. Tap "Sunao" (or Saathi's face) and Saathi
// reads it out, offers a reminder for the calmest leave time, and offers to
// save a place you keep visiting - all answered by voice.
import { L, show, userText, spoken } from './i18n.js';
import { speak, canListen } from './voice.js';
import { createFace } from './face.js';
import { Convo, LINES } from './convo.js';
import { api } from './api.js';
import { now } from './demo.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const joinSp = (parts) => parts.filter(Boolean).join(' ').replace(/\s+([.!?,:।])/g, '$1');
const cat = (...ls) => L(joinSp(ls.map((l) => l?.r)), joinSp(ls.map((l) => l?.d)), joinSp(ls.map((l) => l?.e)));

const T = {
  title: L('Is hafte', 'इस हफ़्ते', 'This week'),
  sunao: L('Sunao', 'सुनाओ', 'Read out'),
  all: L('Sab', 'सब', 'All'),
  other: L('Baaki jagah', 'बाकी जगह', 'Other places'),
  trips: (dest) => (dest === 'office' ? L('office trips', 'ऑफिस ट्रिप्स', 'office trips') : L('trips', 'ट्रिप्स', 'trips')),
  inJam: L('jam mein', 'जाम में', 'in jams'),
  moments: L('Saathi moments', 'साथी मोमेंट्स', 'Saathi moments'),
  chart: (place) => cat(place, L(': nikalne ka time vs jam', ': निकलने का टाइम vs जाम', ': leave time vs jam')),
  chartSub: L('Avg minutes in jam · Saathi moments neeche · pichhle 2 hafte', 'जाम में औसत मिनट · साथी मोमेंट्स नीचे · पिछले 2 हफ़्ते', 'Avg minutes in jams · Saathi moments below · last 2 weeks'),
  advice: L('Saathi ki salah', 'साथी की सलाह', "Saathi's advice"),
  remind: (day, t) => cat(day, L(`${t} reminder`, `${t} रिमाइंडर`, `${t} reminder`)),
  reminded: (t) => L(`✓ Reminder set: ${t}`, `✓ रिमाइंडर सेट: ${t}`, `✓ Reminder set: ${t}`),
  otherHead: L('Baaki jagah · is mahine', 'बाकी जगह · इस महीने', 'Other places · this month'),
  otherBody: L('Saved jagah bana doon? Teen ki limit hai, toh kisi ek ki jagah aayega.', 'सेव्ड जगह बना दूँ? तीन की लिमिट है, तो किसी एक की जगह आएगा।', 'Save it as a place? The limit is three, so it replaces one.'),
  choose: L('Haan, choose karo', 'हाँ, चुनो', 'Yes, choose'),
  notNow: L('Abhi nahi', 'अभी नहीं', 'Not now'),
  replaceWhich: L('Kiski jagah aaye?', 'किसकी जगह आए?', 'Replace which one?'),
  saved: (p) => cat(L('Ho gaya,', 'हो गया,', 'Done,'), p, L('ab saved jagah hai.', 'अब सेव्ड जगह है।', 'is now a saved place.')),
  noData: L('Abhi is jagah ka data nahi hai. Kuch drives ke baad yahan patterns dikhenge.', 'अभी इस जगह का डेटा नहीं है। कुछ ड्राइव्स के बाद यहाँ पैटर्न दिखेंगे।', 'No data for this place yet. Patterns show up after a few drives.'),
  sample: L('Sample data', 'सैंपल डेटा', 'Sample data'),
  remSet: L('Reminder laga diya.', 'रिमाइंडर लगा दिया।', 'Reminder set.'),
  okay: L('Theek hai.', 'ठीक है।', 'Okay.'),
  whichSpoken: (names) => cat(L('Kiski jagah?', 'किसकी जगह?', 'Replace which one?'), names, L('?', '?', '?')),
  back: L('Wapas', 'वापस', 'Back'),
};

export async function weeklyScreen(root, app) {
  let dest = 'all';
  let data = null;
  let choosing = false;
  let answered = { reminder: false, other: false, which: true };

  const scr = document.createElement('section');
  scr.className = 'screen weekly';
  root.appendChild(scr);

  const convo = new Convo({
    said: (t) => { const el = scr.querySelector('.w-said'); if (el) el.textContent = t; },
    heard: (t) => { const el = scr.querySelector('.w-heard'); if (el) el.textContent = t ? `“${t}”` : ''; },
    micBlocked: () => {},
  });

  async function load() {
    data = await api.get(`/api/weekly?dest=${dest}&clock=${encodeURIComponent(now().toISOString())}`);
    render();
  }

  function rangeLabel() {
    const end = now();
    const start = new Date(end.getTime() - 6 * 86400000);
    const f = (d) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    return `${f(start)} – ${f(end)}`;
  }

  function render() {
    const placeName = (id) => (id === 'ghar' ? 'Ghar' : id === 'office' ? 'Office' : data.places.find((p) => p.id === id)?.label || id);
    const chips = [['all', show(T.all)], ...data.places.map((p) => [p.id, userText(p.label, { title: true })]), ['other', show(T.other)]]
      .map(([id, label]) => `<button class="chip ${dest === id ? 'on' : ''}" data-dest="${esc(id)}">${esc(label)}</button>`).join('');

    const max = Math.max(1, ...data.slots.map((s) => s.avgJam));
    const best = data.advice?.best;
    const bars = data.slots.length
      ? `<div class="wbars">${data.slots.map((s) => `
          <div class="wbar ${s.time === best ? 'best' : ''}">
            <span class="v">${s.avgJam}m</span>
            <span class="b" style="height:${Math.round((s.avgJam / max) * 100)}%"></span>
            <span class="t">${esc(s.time)}</span>
            <span class="m">${s.moments}</span>
          </div>`).join('')}</div>`
      : `<p class="note">${esc(show(T.noData))}</p>`;

    const reminderDone = data.reminder && data.advice && data.reminder.time === data.advice.best;
    scr.innerHTML = `
      <div class="topbar">
        <button class="pill-btn" data-act="back" aria-label="${esc(show(T.back))}">←</button>
        <span class="eyebrow">${esc(rangeLabel())}${data.sample ? ` · ${esc(show(T.sample))}` : ''}</span>
      </div>
      <div class="row" style="justify-content:space-between">
        <h1 class="title">${esc(show(T.title))}</h1>
        <button class="pill-btn sunao" data-act="sunao">🔊 ${esc(show(T.sunao))}</button>
      </div>
      <div class="chips">${chips}</div>
      <div class="stats wstats">
        <div><b>${data.stats.trips}</b><small>${esc(show(T.trips(dest)))}</small></div>
        <div><b>${fmtMin(data.stats.jamMin)}</b><small>${esc(show(T.inJam))}</small></div>
        <div><b>${data.stats.moments}</b><small>${esc(show(T.moments))}</small></div>
      </div>
      <div class="card">
        <div style="font-weight:700">${esc(show(T.chart(L(placeName(data.chartDest), placeName(data.chartDest), placeName(data.chartDest)))))}</div>
        <div class="note">${esc(show(T.chartSub))}</div>
        ${bars}
      </div>
      ${data.advice ? `<div class="card warm">
        <div class="who-tag">${esc(show(T.advice))}</div>
        <p class="advice">${esc(show(data.advice.line))}</p>
        ${reminderDone
          ? `<span class="pill">${esc(show(T.reminded(`${data.reminder.time}`)))}</span>`
          : `<button class="btn" data-act="remind" style="width:auto;padding:10px 18px;font-size:15px">${esc(show(T.remind(data.advice.dayWord, data.advice.best)))}</button>`}
      </div>` : ''}
      ${data.other ? `<div class="card">
        <div class="note">${esc(show(T.otherHead))}</div>
        <div style="font-weight:700">${esc(data.other.label)} · ${data.other.trips} trips</div>
        <p class="note" style="margin:4px 0 8px">${esc(show(T.otherBody))}</p>
        ${choosing
          ? `<div class="note">${esc(show(T.replaceWhich))}</div><div class="chips">${data.places.map((p) => `<button class="chip" data-replace="${esc(p.id)}">${esc(userText(p.label, { title: true }))}</button>`).join('')}</div>`
          : `<div class="row"><button class="btn" data-act="choose" style="font-size:15px;padding:10px">${esc(show(T.choose))}</button><button class="btn ghost" data-act="notnow" style="font-size:15px;padding:10px">${esc(show(T.notNow))}</button></div>`}
      </div>` : ''}
      <div class="saathi-bar"><span class="face-slot"></span><div style="flex:1;min-width:0"><div class="who">Saathi</div><div class="said w-said">${esc(show(LINES.tapMe))}</div><div class="heard w-heard"></div></div></div>`;
    const face = createFace({ tag: 'button', label: show(LINES.tapMe) });
    face.addEventListener('click', readOut);
    scr.querySelector('.face-slot').replaceWith(face);
  }

  const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`);

  async function setReminder() {
    await api.post('/api/reminder', { time: data.advice.best, day: data.advice.day });
    app.profile.reminder = { time: data.advice.best, day: data.advice.day };
    await load();
  }

  async function promote(replace) {
    const out = await api.post('/api/places/promote', { label: data.other.label, replace });
    app.profile.places = out.places;
    const label = data.other.label;
    choosing = false;
    await load();
    return label;
  }

  const placeNames = () => {
    const names = data.places.map((p) => userText(p.label, { title: true }));
    return L(names.slice(0, -1).join(', ') + ' ya ' + names.at(-1), names.slice(0, -1).join(', ') + ' या ' + names.at(-1), names.slice(0, -1).join(', ') + ' or ' + names.at(-1));
  };

  /** Saathi reads the week out and asks its two questions. */
  function readOut() {
    if (!canListen) {
      // This browser can't listen: read the week out, and leave the questions to the buttons.
      convo.cancel();
      const { text, lang } = spoken(data.readAloud);
      const el = scr.querySelector('.w-said');
      if (el) el.textContent = show(data.readAloud);
      speak(text, lang);
      return;
    }
    answered = { reminder: !data.reminderAsk, other: !data.otherAsk, which: true };
    const yesNo = async (text) => api.parse('yesno', text);
    convo.run({
      questions: [
        {
          answered: () => answered.reminder,
          ask: () => cat(data.readAloud, data.reminderAsk),
          handle: async (text) => {
            const yn = await yesNo(text);
            if (!yn) return { ok: false };
            answered.reminder = true;
            if (yn === 'yes') { await setReminder(); return { ok: true, confirm: T.remSet }; }
            return { ok: true, confirm: T.okay };
          },
        },
        {
          answered: () => answered.other,
          ask: () => data.otherAsk,
          handle: async (text) => {
            const yn = await yesNo(text);
            if (!yn) return { ok: false };
            answered.other = true;
            if (yn === 'no') return { ok: true, confirm: T.okay };
            if (data.places.length < 3) {
              const label = await promote(null);
              return { ok: true, confirm: T.saved(L(label, label, label)) };
            }
            choosing = true;
            answered.which = false;
            render();
            return { ok: true, confirm: T.whichSpoken(placeNames()) };
          },
        },
        {
          answered: () => answered.which,
          ask: () => null,
          handle: async (text) => {
            const { id } = await api.post('/api/places/match', { text });
            if (!id) return { ok: false, retry: T.whichSpoken(placeNames()) };
            answered.which = true;
            const label = await promote(id);
            return { ok: true, confirm: T.saved(L(label, label, label)) };
          },
        },
      ],
      doneLine: () => null,
      canNext: () => false,
      onNext: () => {},
    });
  }

  scr.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.dest) { convo.cancel(); dest = b.dataset.dest; await load(); return; }
    if (b.dataset.act === 'back') { convo.cancel(); app.go('home'); return; }
    if (b.dataset.act === 'sunao') { readOut(); return; }
    if (b.dataset.act === 'remind') { await setReminder(); app.toast(show(T.remSet)); return; }
    if (b.dataset.act === 'choose') {
      if (data.places.length < 3) { const label = await promote(null); app.toast(show(T.saved(L(label, label, label)))); return; }
      choosing = true; render(); return;
    }
    if (b.dataset.act === 'notnow') { data.other = null; render(); return; }
    if (b.dataset.replace) { const label = await promote(b.dataset.replace); app.toast(show(T.saved(L(label, label, label)))); }
  });

  await load();
  return { destroy: () => convo.cancel() };
}
