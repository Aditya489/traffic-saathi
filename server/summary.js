// Numbers for the Home card (and later the weekly summary).
import { db } from './store.js';

export const LEARNING_DAYS = 14;
const DAY = 86400000;
const SLOT = 15;
const fmt = (min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

export function learningDay(profile, now = new Date()) {
  if (profile.sampleData) return LEARNING_DAYS;
  if (!profile.learningStart) return 0;
  return Math.min(LEARNING_DAYS, Math.floor((now - new Date(profile.learningStart)) / DAY));
}

/** Calmest 15-minute leave slot for a destination: fewest jam minutes, Saathi moments weigh extra. */
export function bestLeave(trips, dest = 'office') {
  const slots = new Map();
  for (const t of trips.filter((x) => x.dest === dest)) {
    const d = new Date(t.start);
    const slot = Math.floor((d.getHours() * 60 + d.getMinutes()) / SLOT) * SLOT;
    const s = slots.get(slot) || { n: 0, jam: 0, moments: 0 };
    s.n++; s.jam += t.jamMin || 0; s.moments += t.moments || 0;
    slots.set(slot, s);
  }
  let best = null;
  for (const [slot, s] of slots) {
    const score = s.jam / s.n + (s.moments / s.n) * 10;
    if (!best || score < best.score) best = { slot, score };
  }
  return best ? fmt(best.slot) : null;
}

export function homeSummary(now = new Date()) {
  const { profile, trips } = db();
  const day = learningDay(profile, now);
  const week = trips.filter((t) => now - new Date(t.start) <= 7 * DAY);
  return {
    learning: { day, of: LEARNING_DAYS, done: day >= LEARNING_DAYS },
    sample: Boolean(profile.sampleData),
    week: {
      trips: week.length,
      jamMin: week.reduce((a, t) => a + (t.jamMin || 0), 0),
      moments: week.reduce((a, t) => a + (t.moments || 0), 0),
    },
    bestLeave: bestLeave(trips, 'office'),
  };
}
