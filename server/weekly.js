// "Is hafte" - the weekly summary Saathi reads out on Sunday.
// Trips are grouped by destination, so office advice only uses office trips.
import { db, save } from './store.js';
import { translit, titleCase, hasDevanagari } from '../public/js/translit.js';

const L = (r, d, e) => ({ r, d, e: e ?? r });
const joinSp = (parts) => parts.filter(Boolean).join(' ').replace(/\s+([.!?,:।])/g, '$1');
const cat = (...ls) => L(joinSp(ls.map((l) => l?.r)), joinSp(ls.map((l) => l?.d)), joinSp(ls.map((l) => l?.e)));
const tt = (s) => titleCase(translit(s));
const said = (s) => L(tt(s), hasDevanagari(s) ? s : titleCase(s), tt(s));

const DAY = 86400000;
const SLOT = 15;
const fmt = (min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
const minuteOfDay = (d) => d.getHours() * 60 + d.getMinutes();
const isWeekend = (d) => d.getDay() === 0 || d.getDay() === 6;
const DAYS_HI = ['Ravivaar', 'Somvaar', 'Mangalvaar', 'Budhvaar', 'Guruvaar', 'Shukravaar', 'Shanivaar'];
const DAYS_D = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];
const DAYS_E = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function placeName(id) {
  if (id === 'ghar') return L('Ghar', 'घर', 'Home');
  if (id === 'office') return L('Office', 'ऑफिस', 'Office');
  const p = db().places.find((x) => x.id === id);
  return p ? said(p.label) : L('Baaki jagah', 'बाकी जगह', 'Other places');
}

/** The next day the driver commutes, as "Kal" or the weekday name. */
function nextCommute(now) {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  const tomorrow = true;
  while (isWeekend(d)) d.setDate(d.getDate() + 1);
  const isTomorrow = d.toDateString() === new Date(now.getTime() + DAY).toDateString();
  return {
    date: d,
    word: isTomorrow && tomorrow ? L('Kal', 'कल', 'Tomorrow') : L(DAYS_HI[d.getDay()], DAYS_D[d.getDay()], DAYS_E[d.getDay()]),
  };
}

/** Jam minutes and Saathi moments per 15-minute leave slot. */
function slotsFor(trips) {
  const map = new Map();
  for (const t of trips) {
    const slot = Math.floor(minuteOfDay(new Date(t.start)) / SLOT) * SLOT;
    const s = map.get(slot) || { slot, n: 0, jam: 0, moments: 0 };
    s.n++; s.jam += t.jamMin || 0; s.moments += t.moments || 0;
    map.set(slot, s);
  }
  return [...map.values()]
    .sort((a, b) => a.slot - b.slot)
    .map((s) => ({ time: fmt(s.slot), slot: s.slot, avgJam: Math.round(s.jam / s.n), moments: s.moments, trips: s.n }));
}

function adviceFor(dest, slots, now) {
  if (!slots.length) return null;
  const score = (s) => s.avgJam + (s.moments / s.trips) * 10;
  const best = slots.reduce((a, b) => (score(b) < score(a) ? b : a));
  const when = nextCommute(now);
  const place = placeName(dest);
  // From which leave time did the driver start needing Saathi?
  const firstBad = slots.find((s) => s.slot > best.slot && s.moments > 0);
  const momentsAfter = firstBad ? slots.filter((s) => s.slot >= firstBad.slot).reduce((a, s) => a + s.moments, 0) : 0;
  const line = firstBad && momentsAfter > 0
    ? cat(place, L(`ke liye ${firstBad.time} ke baad nikle toh ${momentsAfter} baar meri zarurat padi.`, `के लिए ${firstBad.time} के बाद निकले तो ${momentsAfter} बार मेरी ज़रूरत पड़ी।`, `: when you left after ${firstBad.time}, you needed me ${momentsAfter} times.`),
      when.word, L(`${best.time} try karein?`, `${best.time} ट्राई करें?`, `try ${best.time}?`))
    : cat(place, L(`ke liye ${best.time} sabse aaram ka time raha.`, `के लिए ${best.time} सबसे आराम का टाइम रहा।`, `: ${best.time} was your calmest leave time.`),
      when.word, L(`bhi ${best.time} try karein?`, `भी ${best.time} ट्राई करें?`, `try ${best.time} again?`));
  return { best: best.time, line, day: when.date.toDateString(), dayWord: when.word };
}

/** Unsaved places visited 3+ times this month: offer to save one. */
function frequentOther(trips, now) {
  const month = trips.filter((t) => t.dest === 'other' && t.destLabel && now - new Date(t.start) <= 31 * DAY);
  const counts = new Map();
  for (const t of month) {
    const key = t.destLabel.toLowerCase();
    const c = counts.get(key) || { label: t.destLabel, n: 0 };
    c.n++;
    counts.set(key, c);
  }
  const top = [...counts.values()].sort((a, b) => b.n - a.n)[0];
  return top && top.n >= 3 ? { label: tt(top.label), raw: top.label, trips: top.n } : null;
}

export function weekly({ dest = 'all', now = new Date() } = {}) {
  const { trips, places, profile } = db();
  const inWeek = trips.filter((t) => now - new Date(t.start) <= 7 * DAY && new Date(t.start) <= now);
  const twoWeeks = trips.filter((t) => now - new Date(t.start) <= 14 * DAY && new Date(t.start) <= now);
  const match = (t) => dest === 'all' || (dest === 'other' ? t.dest === 'other' : t.dest === dest);
  const week = inWeek.filter(match);

  // Chart and advice: the chosen place, or the office for "Sab".
  const chartDest = dest === 'all' || dest === 'other' ? 'office' : dest;
  const chartTrips = twoWeeks.filter((t) => t.dest === chartDest && (chartDest !== 'office' || (!isWeekend(new Date(t.start)) && new Date(t.start).getHours() < 12)));
  const slots = slotsFor(chartTrips);
  const advice = adviceFor(chartDest, slots, now);
  const other = frequentOther(trips, now);

  const stats = {
    trips: week.length,
    jamMin: week.reduce((a, t) => a + (t.jamMin || 0), 0),
    moments: week.reduce((a, t) => a + (t.moments || 0), 0),
  };

  const placeLine = dest === 'all' ? L('', '', '') : placeName(dest === 'other' ? 'other' : dest);
  const readAloud = cat(
    L('Is hafte', 'इस हफ़्ते', 'This week'),
    dest === 'all' ? null : cat(placeLine, L('ke liye', 'के लिए', 'for')),
    L(`${stats.trips} trips, ${stats.jamMin} minute jam mein, aur ${stats.moments} baar aapne mujhe yaad kiya.`, `${stats.trips} ट्रिप्स, ${stats.jamMin} मिनट जाम में, और ${stats.moments} बार आपने मुझे याद किया।`, `${stats.trips} trips, ${stats.jamMin} minutes in jams, and you needed me ${stats.moments} times.`),
    advice?.line,
  );

  return {
    dest,
    chartDest,
    places: places.map((p) => ({ id: p.id, label: tt(p.label) })),
    stats,
    slots,
    advice,
    other,
    sample: Boolean(profile.sampleData),
    reminder: profile.reminder || null,
    readAloud,
    reminderAsk: advice ? cat(advice.dayWord, L(`${advice.best} ka reminder laga doon?`, `${advice.best} का रिमाइंडर लगा दूँ?`, `shall I set a reminder for ${advice.best}?`)) : null,
    otherAsk: other ? cat(said(other.raw), L(`aap is mahine ${other.trips} baar gaye. Saved jagah bana doon? Teen ki limit hai, toh kisi ek ki jagah aayega.`, `आप इस महीने ${other.trips} बार गए। सेव्ड जगह बना दूँ? तीन की लिमिट है, तो किसी एक की जगह आएगा।`, `you went there ${other.trips} times this month. Save it as a place? The limit is three, so it replaces one.`)) : null,
  };
}

export function setReminder(time, dayString) {
  const p = db().profile;
  p.reminder = { time: String(time).slice(0, 5), day: String(dayString || '') };
  save();
  return p.reminder;
}

/** Make a frequent place one of the saved three (replacing the one the driver picks). */
export function promotePlace(label, replaceId) {
  const d = db();
  const name = String(label || '').trim().slice(0, 40);
  if (!name) throw new Error('Place name missing');
  const free = ['ghar', 'office', 'p3'].find((id) => !d.places.some((p) => p.id === id));
  const id = free || replaceId;
  if (!['ghar', 'office', 'p3'].includes(id)) throw new Error('Choose which saved place to replace');
  const label2 = name.split(',')[0].trim();
  // Trips to the place being replaced keep their history as an "other" place.
  const old = d.places.find((p) => p.id === id);
  if (old) for (const t of d.trips) if (t.dest === id) { t.dest = 'other'; t.destLabel = old.area || old.label; }
  d.places = d.places.filter((p) => p.id !== id);
  d.places.push({ id, label: label2, area: name });
  d.places.sort((a, b) => ['ghar', 'office', 'p3'].indexOf(a.id) - ['ghar', 'office', 'p3'].indexOf(b.id));
  // Past trips to that place now count under it.
  for (const t of d.trips) if (t.dest === 'other' && t.destLabel && t.destLabel.toLowerCase() === name.toLowerCase()) t.dest = id;
  save();
  return d.places;
}
