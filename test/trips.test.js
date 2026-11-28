import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'saathi-trips-'));
const { db } = await import('../server/store.js');
const { seedTrips, bestLeaveTime, startTrip, endTrip } = await import('../server/trips.js');
const { snapshot, factorAt } = await import('../server/traffic.js');

const wednesday = new Date(2026, 10, 25, 12, 0); // a weekday

test('traffic model: evening peak is worse than midnight', () => {
  assert.ok(factorAt(new Date(2026, 10, 25, 19, 0)) > 2);
  assert.ok(factorAt(new Date(2026, 10, 25, 2, 0)) < 1.1);
  const s = snapshot(new Date(2026, 10, 25, 18, 30));
  assert.ok(s.delayMin > 20 && s.jamKm > 0 && s.clearsInMin > 0);
});

test('seeds four weeks of weekday history once', () => {
  seedTrips(wednesday);
  const n = db().trips.length;
  assert.ok(n >= 18 && n <= 22, `got ${n} trips`);
  seedTrips(wednesday);
  assert.equal(db().trips.length, n);
});

test('recommends a time that beats the usual one', () => {
  const plan = bestLeaveTime(new Date(2026, 10, 26)); // Thursday
  assert.equal(plan.slots.length, 15); // 7:00 .. 10:30
  assert.ok(plan.best.minutes <= plan.usual.minutes);
  assert.equal(plan.savingMin, plan.usual.minutes - plan.best.minutes);
});

test('learns from a new trip', () => {
  const before = db().trips.length;
  startTrip(new Date(2026, 10, 25, 8, 0));
  const trip = endTrip(new Date(2026, 10, 25, 8, 41));
  assert.equal(trip.minutes, 41);
  assert.equal(db().trips.length, before + 1);
  assert.equal(endTrip(), null); // no trip running any more
});
