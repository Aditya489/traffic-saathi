// Learns the best time to leave from the driver's own weekly trips.
//
// Every trip ("main nikal gaya" ... "pahunch gaya") is stored with its start
// time and duration. For each 15-minute departure slot we blend what the driver
// actually experienced with the traffic model: the more real trips in a slot,
// the more we trust them over the model.
import { db, save, newId } from './store.js';
import { travelMinutes } from './traffic.js';

const SLOT = 15;                  // minutes
const WINDOW = [7 * 60, 10 * 60 + 30]; // morning commute window 7:00 - 10:30
const PRIOR_WEIGHT = 2;           // the model counts as 2 "virtual trips"

export const fmt = (min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
const minuteOfDay = (d) => d.getHours() * 60 + d.getMinutes();
const isWeekend = (d) => d.getDay() === 0 || d.getDay() === 6;

/** Four weeks of believable past commutes so the demo has history on day one. */
export function seedTrips(now = new Date()) {
  const d = db();
  if (d.trips.length) return;
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let back = 28; back >= 1; back--) {
    const date = new Date(now);
    date.setDate(now.getDate() - back);
    if (isWeekend(date)) continue;
    const dep = 8 * 60 + 30 + Math.round((rnd() - 0.5) * 6) * SLOT; // usually ~8:30, +/- 45 min
    date.setHours(Math.floor(dep / 60), dep % 60, 0, 0);
    const minutes = Math.round(travelMinutes(date) * (0.9 + rnd() * 0.2));
    d.trips.push({ id: newId('t'), from: 'Home', to: 'Office', start: date.toISOString(), minutes, seeded: true });
  }
  save();
}

export function startTrip(now = new Date()) {
  db().activeTrip = { start: now.toISOString() };
  save();
}

export function endTrip(now = new Date()) {
  const d = db();
  if (!d.activeTrip) return null;
  const start = new Date(d.activeTrip.start);
  const minutes = Math.max(1, Math.round((now - start) / 60000));
  const trip = { id: newId('t'), from: 'Home', to: 'Office', start: start.toISOString(), minutes, seeded: false };
  d.trips.push(trip);
  d.trips = d.trips.slice(-200);
  d.activeTrip = null;
  save();
  return trip;
}

/** Best departure slot for a given day (default: tomorrow). */
export function bestLeaveTime(targetDay = nextWorkday()) {
  const trips = db().trips.filter((t) => isWeekend(new Date(t.start)) === isWeekend(targetDay));

  const bySlot = new Map();
  for (const t of trips) {
    const slot = Math.floor(minuteOfDay(new Date(t.start)) / SLOT) * SLOT;
    if (!bySlot.has(slot)) bySlot.set(slot, []);
    bySlot.get(slot).push(t.minutes);
  }

  const slots = [];
  for (let m = WINDOW[0]; m <= WINDOW[1]; m += SLOT) {
    const at = new Date(targetDay);
    at.setHours(Math.floor(m / 60), m % 60, 0, 0);
    const model = travelMinutes(at);
    const seen = bySlot.get(m) || [];
    const avg = seen.length ? seen.reduce((a, b) => a + b, 0) / seen.length : model;
    const minutes = Math.round((avg * seen.length + model * PRIOR_WEIGHT) / (seen.length + PRIOR_WEIGHT));
    slots.push({ min: m, time: fmt(m), minutes, trips: seen.length });
  }

  // The driver's usual departure = the slot they used most often.
  let usualMin = 8 * 60 + 30;
  let most = 0;
  for (const [slot, list] of bySlot) {
    if (list.length > most && slot >= WINDOW[0] && slot <= WINDOW[1]) { most = list.length; usualMin = slot; }
  }
  const usual = slots.find((s) => s.min === usualMin) || slots[0];

  // Prefer quick trips, but don't send someone off 2 hours early to save 2 minutes.
  const score = (s) => s.minutes + Math.abs(s.min - usual.min) * 0.08;
  const best = slots.reduce((a, b) => (score(b) < score(a) ? b : a));

  return {
    day: targetDay.toDateString(),
    slots,
    best: { time: best.time, minutes: best.minutes },
    usual: { time: usual.time, minutes: usual.minutes },
    savingMin: Math.max(0, usual.minutes - best.minutes),
    tripCount: trips.length,
  };
}

export function tomorrow(now = new Date()) {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  return d;
}

/** The next day the driver commutes (skips Saturday and Sunday). */
export function nextWorkday(now = new Date()) {
  const d = tomorrow(now);
  while (isWeekend(d)) d.setDate(d.getDate() + 1);
  return d;
}
