// End of drive: "Office pahunch gaye! Aaj ka safar 1 se 5?"
// The driver answers by voice ("Teen. Thik-thak tha."); the 1-5 buttons are a backup.
import { L, show, userText } from './i18n.js';
import { createFace } from './face.js';
import { Convo, LINES } from './convo.js';
import { api } from './api.js';
import { canListen } from './voice.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const T = {
  done: (t) => L(`Drive khatam · ${t}`, `ड्राइव ख़त्म · ${t}`, `Drive over · ${t}`),
  arrived: L('Pahunch gaye!', 'पहुँच गए!', "You've arrived!"),
  left: L('nikle', 'निकले', 'left'),
  inJam: L('jam mein', 'जाम में', 'in jams'),
  breakApart: L('break (alag se gina)', 'ब्रेक (अलग से गिना)', 'break (counted separately)'),
  moments: L('Saathi moments', 'साथी मोमेंट्स', 'Saathi moments'),
  rateQ: L('"Aaj ka safar 1 se 5?"', '"आज का सफ़र 1 से 5?"', '"How was today\'s drive, 1 to 5?"'),
  youSaid: (t) => L(`Aap bole: "${t}"`, `आप बोले: "${t}"`, `You said: "${t}"`),
  home: L('Home', 'होम', 'Home'),
  retry: L('1 se 5 mein boliye, jaise "teen" ya "paanch".', '1 से 5 में बोलिए, जैसे "तीन" या "पाँच"।', 'Say a number from 1 to 5, like "three" or "five".'),
};

export function endScreen(root, app) {
  const trip = app.lastTrip || {};
  let rated = false;

  const scr = document.createElement('section');
  scr.className = 'screen end';
  const headline = trip.line ? show(trip.line).split('!')[0] + '!' : show(T.arrived);
  scr.innerHTML = `
    <div class="eyebrow">${esc(show(T.done(trip.arrivedAt || '')))}</div>
    <h1 class="title">${esc(headline)}</h1>
    <div class="stats end-stats">
      <div><b>${esc(trip.leftAt || '—')}</b><small>${esc(show(T.left))}</small></div>
      <div><b>${trip.jamMin ?? 0} min</b><small>${esc(show(T.inJam))}</small></div>
      <div><b>${trip.breakMin ?? 0} min</b><small>${esc(show(T.breakApart))}</small></div>
      <div><b>${trip.moments ?? 0}</b><small>${esc(show(T.moments))}</small></div>
    </div>
    <div class="card warm rate-card">
      <span class="face-slot"></span>
      <div class="rate-q">${esc(show(T.rateQ))}</div>
      <div class="rate-row">${[1, 2, 3, 4, 5].map((n) => `<button class="rate" data-rate="${n}">${n}</button>`).join('')}</div>
      <p class="heard note"></p>
      <p class="said"></p>
    </div>
    <div class="spacer"></div>
    <button class="btn" data-act="home">${esc(show(T.home))}</button>`;
  root.appendChild(scr);

  const face = createFace({ tag: 'button', label: show(LINES.tapMe) });
  scr.querySelector('.face-slot').replaceWith(face);
  const els = { said: scr.querySelector('.said'), heard: scr.querySelector('.heard') };

  function showRating(r) {
    scr.querySelectorAll('.rate').forEach((b) => b.classList.toggle('on', Number(b.dataset.rate) === r));
  }

  async function rate(payload, heardText) {
    const out = await api.post('/api/trip/rate', { tripId: trip.tripId, ...payload });
    if (!out.ok) return null;
    rated = true;
    showRating(out.rating);
    if (heardText) els.heard.textContent = show(T.youSaid(userText(heardText)));
    return out;
  }

  const convo = new Convo({
    said: (t) => { els.said.textContent = t; },
    heard: (t) => { if (!rated) els.heard.textContent = t ? `“${t}”` : ''; }, // keep "Aap bole: ..." once rated
    micBlocked: () => {},
  });

  function runVoice() {
    convo.run({
      questions: [{
        answered: () => rated,
        ask: () => (trip.line ? L(trip.line.r, trip.line.d, trip.line.e) : T.rateQ),
        handle: async (text) => {
          const out = await rate({ text }, text);
          return out ? { ok: true, confirm: out.line } : { ok: false, retry: T.retry };
        },
      }],
      doneLine: () => null,
      canNext: () => false,
      onNext: () => {},
    });
  }

  scr.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b === face) { if (canListen) runVoice(); return; } // without a mic, the 1-5 buttons do it
    if (b.dataset.act === 'home') { convo.cancel(); app.go('home'); return; }
    if (b.dataset.rate) {
      convo.cancel();
      const out = await rate({ rating: Number(b.dataset.rate) });
      if (out) {
        els.said.textContent = show(out.line);
        convo.say?.(out.line, convo.token);
      }
    }
  });

  if (trip.tripId && canListen) runVoice();
  else if (trip.line) els.said.textContent = show(trip.line);

  return { destroy: () => convo.cancel() };
}
