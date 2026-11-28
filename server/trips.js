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

// Sample morning office trips, shaped like the design's weekly chart:
// leave at 7:45 -> ~12 min of jam, 8:30 -> ~35 min and 2 "Saathi moments".
const SAMPLE_OFFICE = [
  { at: 7 * 60 + 45, jam: 12, moments: 0, rating: 5 },
  { at: 8 * 60, jam: 20, moments: 0, rating: 4 },
  { at: 8 * 60 + 15, jam: 31, moments: 1, rating: 3 },
  { at: 8 * 60 + 30, jam: 35, moments: 1, rating: 2 },
  { at: 8 * 60 + 45, jam: 28, moments: 1, rating: 3 },
];

/**
 * Two weeks of believable trips so a demo shows patterns on day one:
 * weekday office mornings, evenings home, a few gym visits and a few
 * trips to an unsaved place (Marol) that Saathi can offer to save.
 */
export function seedTrips(now = new Date()) {
  const d = db();
  if (d.trips.some((t) => t.seeded)) return;
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const trip = (date, min, fields) => {
    const start = new Date(date);
    start.setHours(Math.floor(min / 60), min % 60, 0, 0);
    d.trips.push({ id: newId('t'), start: start.toISOString(), breakMin: 0, seeded: true, ...fields });
  };

  let weekday = 0;
  let officeIdx = 0;
  for (let back = 14; back >= 1; back--) {
    const date = new Date(now);
    date.setDate(now.getDate() - back);
    if (isWeekend(date)) {
      if (date.getDay() === 6) trip(date, 11 * 60, { from: 'ghar', dest: 'p3', destLabel: 'Gym', minutes: 18, jamMin: 4, moments: 0, rating: 5 });
      continue;
    }
    const pick = SAMPLE_OFFICE[officeIdx % SAMPLE_OFFICE.length];
    const jamMin = Math.max(5, pick.jam + Math.round((rnd() - 0.5) * 6));
    if ([1, 3, 6, 8].includes(weekday)) {
      // Client meetings in Marol (an unsaved place) - 4 trips, so Saathi offers to save it.
      trip(date, 8 * 60 + 40, { from: 'ghar', dest: 'other', destLabel: 'Marol, Andheri East', minutes: 50, jamMin: 22, moments: 1, rating: 3 });
    } else {
      officeIdx++;
      trip(date, pick.at, { from: 'ghar', dest: 'office', destLabel: 'Office', minutes: 25 + jamMin, jamMin, moments: pick.moments, rating: pick.rating });
    }
    trip(date, 18 * 60 + 35, { from: 'office', dest: 'ghar', destLabel: 'Ghar', minutes: 45 + Math.round(rnd() * 10), jamMin: 18 + Math.round(rnd() * 8), moments: weekday % 3 === 0 ? 1 : 0, rating: 3 });
    weekday++;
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
