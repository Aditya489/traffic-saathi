import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'saathi-weekly-'));
const { db } = await import('../server/store.js');
const { loadSampleData } = await import('../server/profile.js');
const { weekly, setReminder, promotePlace } = await import('../server/weekly.js');

loadSampleData({ fillSetup: true });

test('office advice from leave-time slots, read aloud in the chosen language', () => {
  const w = weekly({ dest: 'office', now: new Date() });
  assert.deepEqual(w.slots.map((s) => s.time), ['7:45', '8:00', '8:15', '8:30', '8:45']);
  assert.equal(w.advice.best, '7:45');
  assert.match(w.advice.line.r, /Office ke liye 8:15 ke baad nikle toh \d baar meri zarurat padi\. (Kal|\w+vaar) 7:45 try karein\?/);
  assert.match(w.readAloud.d, /इस हफ़्ते/);
  assert.match(w.reminderAsk.e, /reminder for 7:45/);
});

test('filters by destination', () => {
  const all = weekly({ dest: 'all', now: new Date() });
  const office = weekly({ dest: 'office', now: new Date() });
  const other = weekly({ dest: 'other', now: new Date() });
  assert.ok(all.stats.trips > office.stats.trips);
  assert.ok(other.stats.trips >= 1);
});

test('offers to save a place visited 3+ times, replacing the one chosen', () => {
  const w = weekly({ dest: 'all', now: new Date() });
  assert.equal(w.other.label, 'Marol, Andheri East');
  assert.ok(w.other.trips >= 3);
  const places = promotePlace(w.other.label, 'p3');
  assert.equal(places.find((p) => p.id === 'p3').label, 'Marol');
  assert.ok(db().trips.some((t) => t.dest === 'p3' && /marol/i.test(t.destLabel)));
  assert.equal(weekly({ dest: 'all', now: new Date() }).other?.label === 'Marol, Andheri East', false);
});

test('reminder is stored', () => {
  assert.deepEqual(setReminder('7:45', 'Mon Nov 30 2026'), { time: '7:45', day: 'Mon Nov 30 2026' });
  assert.equal(db().profile.reminder.time, '7:45');
});
