// What Saathi *does* besides talking: music, breathing, and the live cards.
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const getJSON = async (url) => (await fetch(url)).json();
const isHi = () => window.saathi?.state.lang === 'hi-IN';

// =====================================================================
// Music: generated live in the browser with Web Audio (no files, no
// licences, no API key). "calm" = slow warm chords, "upbeat" = bouncy arpeggio.
// =====================================================================
const music = {
  ctx: null, master: null, timer: null, station: null, step: 0,

  start(station = 'calm') {
    this.stop();
    this.ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    this.ctx.resume();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.0001;
    this.master.connect(this.ctx.destination);
    this.station = station;
    this.step = 0;
    const tick = station === 'calm' ? 2400 : 280;
    this.timer = setInterval(() => this.play(), tick);
    this.play();
    $('#player').hidden = false;
    $('#player-title').textContent = station === 'calm'
      ? (isHi() ? 'शांत संगीत' : 'Calm music')
      : (isHi() ? 'मस्ती वाला संगीत' : 'Upbeat music');
  },

  // Raag-flavoured scales: Yaman-ish for calm, Bilawal (major) for upbeat.
  play() {
    const t = this.ctx.currentTime;
    if (this.station === 'calm') {
      const chords = [[220, 277.18, 329.63], [196, 246.94, 293.66], [174.61, 220, 261.63], [196, 246.94, 311.13]];
      const chord = chords[this.step++ % chords.length];
      chord.forEach((f, i) => this.note(f, t + i * 0.08, 3.2, 'sine', 0.18));
      this.note(chord[0] / 2, t, 3.2, 'triangle', 0.12);
    } else {
      const scale = [261.63, 293.66, 329.63, 392, 440, 523.25];
      const pattern = [0, 2, 4, 5, 4, 2, 3, 1];
      const f = scale[pattern[this.step % pattern.length]];
      this.note(f, t, 0.25, 'triangle', 0.22);
      if (this.step % 4 === 0) this.kick(t);
      if (this.step % 8 === 0) this.note(scale[0] / 2, t, 1.1, 'sine', 0.2);
      this.step++;
    }
  },

  note(freq, when, dur, type, vol) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(vol, when + Math.min(0.4, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g).connect(this.master);
    o.start(when);
    o.stop(when + dur + 0.05);
  },

  kick(when) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.setValueAtTime(140, when);
    o.frequency.exponentialRampToValueAtTime(45, when + 0.15);
    g.gain.setValueAtTime(0.5, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.2);
    o.connect(g).connect(this.master);
    o.start(when);
    o.stop(when + 0.25);
  },

  // Quieter while Saathi speaks, almost silent while listening (so the mic hears the driver).
  duck() {
    if (!this.master) return;
    const st = window.saathi?.state || {};
    const target = st.listening ? 0.03 : st.speaking ? 0.12 : 0.5;
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.15);
  },

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    if (this.master) {
      const m = this.master;
      m.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.2);
      setTimeout(() => m.disconnect(), 800);
      this.master = null;
    }
    $('#player').hidden = true;
  },
};
setInterval(() => music.duck(), 200);
$('#player-stop').addEventListener('click', () => music.stop());

// =====================================================================
// Breathing: 4 counts in, 6 counts out, spoken + animated.
// =====================================================================
let breathing = false;
async function breathe(rounds = 3) {
  if (breathing) return;
  breathing = true;
  const overlay = $('#breathe');
  const circle = overlay.querySelector('.breathe-circle');
  const label = $('#breathe-text');
  overlay.hidden = false;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const sayShort = (text) => window.saathi?.speak(text);

  for (let i = 0; i < rounds && breathing; i++) {
    label.textContent = isHi() ? 'साँस अंदर…' : 'Breathe in…';
    circle.className = 'breathe-circle in';
    sayShort(isHi() ? 'साँस अंदर' : 'Breathe in');
    await wait(4000);
    if (!breathing) break;
    label.textContent = isHi() ? 'धीरे से बाहर…' : 'Slowly out…';
    circle.className = 'breathe-circle out';
    sayShort(isHi() ? 'धीरे से बाहर' : 'Slowly out');
    await wait(6000);
  }
  const finished = breathing;
  breathing = false;
  overlay.hidden = true;
  circle.className = 'breathe-circle';
  if (finished) {
    window.saathi?.speak(isHi() ? 'शाबाश। अब थोड़ा बेहतर लग रहा होगा। मैं साथ हूँ।' : 'Well done. You are doing great, and I am right here.', () => {
      if (window.saathi?.state.handsFree) window.saathi.listen();
    });
  }
}
$('#breathe-stop').addEventListener('click', () => { breathing = false; });

// =====================================================================
// Live cards
// =====================================================================
async function renderJam(s) {
  s ??= await getJSON('/api/traffic');
  const word = { clear: 'Clear', slow: 'Slow', heavy: 'Heavy jam', gridlock: 'Gridlock' }[s.label];
  $('#card-jam .jam-body').innerHTML = `
    <div class="row"><span class="big">${esc(word)}</span><span class="muted">${esc(s.route.from)} → ${esc(s.route.to)}</span></div>
    <div class="level"><span style="width:${Math.round(s.level * 100)}%"></span></div>
    <div class="row">
      <div class="stat"><b>${s.etaMin}m</b><small>to office</small></div>
      <div class="stat"><b>+${s.delayMin}m</b><small>delay</small></div>
      <div class="stat"><b>${s.jamKm}km</b><small>jam ahead</small></div>
      <div class="stat"><b>${!s.clearsInMin ? '—' : s.clearsInMin >= 180 ? '3h+' : s.clearsInMin + 'm'}</b><small>eases in</small></div>
    </div>
    <p class="note">Live traffic key not set, so these numbers come from a metro traffic model.</p>`;
}

async function renderLeave(plan) {
  plan ??= await getJSON('/api/leave-time');
  const max = Math.max(...plan.slots.map((s) => s.minutes));
  const min = Math.min(...plan.slots.map((s) => s.minutes));
  const bars = plan.slots.map((s) => {
    const h = 25 + ((s.minutes - min) / Math.max(1, max - min)) * 75;
    const best = s.time === plan.best.time ? ' best' : '';
    return `<div class="${best}" style="height:${h}%" title="${s.time}: ~${s.minutes} min (${s.trips} trips)"></div>`;
  }).join('');
  $('#card-leave .leave-body').innerHTML = `
    <div class="row"><span class="big">${esc(plan.best.time)}</span><span class="muted">~${plan.best.minutes} min drive</span></div>
    <div class="bars">${bars}</div>
    <div class="bars-x"><span>${esc(plan.slots[0].time)}</span><span>${esc(plan.slots.at(-1).time)}</span></div>
    <p class="note">You usually leave at ${esc(plan.usual.time)} (~${plan.usual.minutes} min).
      ${plan.savingMin ? `Leaving at ${esc(plan.best.time)} saves ${plan.savingMin} min.` : 'That is already your best time.'}
      Learned from ${plan.tripCount} trips. Say "मैं निकल गया" and "पहुँच गया" to teach it more.</p>`;
}

async function renderOutbox() {
  const list = await getJSON('/api/outbox');
  $('.outbox').innerHTML = list.length
    ? list.slice(0, 5).map((m) => `<li><b>${esc(m.to)}</b>: ${esc(m.body)}
        <span class="status">${m.status === 'sent' ? '✅' : m.status === 'failed' ? '⚠️' : '📥'} ${esc(m.note)} · ${new Date(m.at).toLocaleTimeString()}</span></li>`).join('')
    : '<li class="muted">Nothing sent yet. Try "मम्मी को बता दो मैं लेट हूँ".</li>';
}

async function renderContacts() {
  const list = await getJSON('/api/contacts');
  $('.contacts').innerHTML = list.map((c) => `
    <li><span>${esc(c.name)} <small>${esc(c.phone || 'no phone')}</small></span>
    <button data-id="${esc(c.id)}" aria-label="Remove ${esc(c.name)}">✕</button></li>`).join('');
}

$('.contacts').addEventListener('click', async (e) => {
  const id = e.target.closest('button')?.dataset.id;
  if (!id) return;
  await fetch(`/api/contacts/${encodeURIComponent(id)}`, { method: 'DELETE' });
  renderContacts();
});

$('#add-contact').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const body = Object.fromEntries(new FormData(form));
  const res = await fetch('/api/contacts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) {
    alert((await res.json()).error || 'Could not add contact');
    return;
  }
  form.reset();
  renderContacts();
});

// =====================================================================
// React to what the conversation does
// =====================================================================
window.addEventListener('saathi:action', (e) => {
  const a = e.detail;
  if (a.type === 'music') music.start(a.station);
  if (a.type === 'music_stop') music.stop();
});

window.addEventListener('saathi:spoken', (e) => {
  if (e.detail.action?.type === 'breathe') breathe(e.detail.action.rounds);
});

window.addEventListener('saathi:data', (e) => {
  const d = e.detail;
  if (d.traffic) renderJam(d.traffic);
  if (d.leave) renderLeave(d.leave);
  if (d.message) renderOutbox();
});

renderJam();
renderLeave();
renderOutbox();
renderContacts();
setInterval(() => renderJam(), 30000);
