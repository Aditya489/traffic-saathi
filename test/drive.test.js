import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'saathi-drive-'));
delete process.env.ANTHROPIC_API_KEY;
const { db } = await import('../server/store.js');
const { loadSampleData } = await import('../server/profile.js');
const { startDrive, talk, driveEvent, extractOtherPlace, matchPlace } = await import('../server/drive.js');

const WED_AM = new Date(2026, 10, 25, 8, 20);
const WED_PM = new Date(2026, 10, 25, 18, 35);

test('new user (learning period): Saathi asks where to', () => {
  db().places = [{ id: 'ghar', label: 'Ghar', area: 'Ghatkopar West' }, { id: 'office', label: 'Office', area: 'Powai' }];
  db().profile.setupDone = true;
  db().profile.learningStart = WED_AM.toISOString();
  const out = startDrive({ sessionId: 'learn', now: WED_AM, from: 'ghar' });
  assert.match(out.line.r, /Kahan chalein/);
  assert.equal(out.expect, true);
});

test('after learning: weekday morning from home guesses the office', async () => {
  loadSampleData({ fillSetup: true });
  const out = startDrive({ sessionId: 'am', now: WED_AM, from: 'ghar' });
  assert.match(out.line.r, /office chal rahe hain\? \d+:\d\d tak/);
  const yes = await talk({ sessionId: 'am', text: 'haan', now: WED_AM });
  assert.equal(yes.state.dest, 'office');
  assert.match(yes.line.r, /pahunch jaoge/);
});

test('"Nahi, aaj Marol mein client meeting hai" sets Marol for today only', async () => {
  startDrive({ sessionId: 'marol', now: WED_AM, from: 'ghar' });
  const out = await talk({ sessionId: 'marol', text: 'Nahi, aaj Marol mein client meeting hai', now: WED_AM });
  assert.equal(out.state.dest, 'other');
  assert.equal(out.state.destLabel, 'Marol');
  assert.equal(out.state.todayOnly, true);
  assert.match(out.line.r, /Marol set kar diya/);
  assert.equal(db().places.length, 3); // saved places untouched
});

test('evening from the office asks, never suggests the office', async () => {
  const out = startDrive({ sessionId: 'pm', now: WED_PM, from: 'office' });
  assert.match(out.line.r, /Office ka kaam ho gaya\? Kahan chalein/);
  const ghar = await talk({ sessionId: 'pm', text: 'घर', now: WED_PM });
  assert.equal(ghar.state.dest, 'ghar');
  assert.match(ghar.line.r, /Chalo Ghar/);
});

test('jam status, venting and the one-time jam check-in', async () => {
  startDrive({ sessionId: 'jam', now: WED_AM, from: 'ghar' });
  await talk({ sessionId: 'jam', text: 'haan', now: WED_AM });
  driveEvent({ sessionId: 'jam', type: 'jam', on: true, now: WED_AM });

  const jam = await talk({ sessionId: 'jam', text: 'kitna time lagega?', now: WED_AM });
  assert.match(jam.line.r, /12 minute ka jam hai, 1.5 km/);

  const vent = await talk({ sessionId: 'jam', text: 'Ghatkopar Powai road pe phir jam! ye auto wala cut maar gaya', now: WED_AM });
  assert.equal(vent.intent, 'vent');
  assert.doesNotMatch(vent.line.r, /maar|thok|sabak/i); // never sides with the fight
  assert.equal(vent.state.moments, 1);

  const ci = driveEvent({ sessionId: 'jam', type: 'checkin', now: WED_AM });
  assert.match(ci.line.r, /Jam lag gaya\? Kuch help chahiye/);
  assert.equal(driveEvent({ sessionId: 'jam', type: 'checkin', now: WED_AM }).line, undefined); // only once per jam
  const no = await talk({ sessionId: 'jam', text: 'nahi', now: WED_AM });
  assert.equal(no.intent, 'checkin_no');
});

test('plans change mid-drive and emergencies come first', async () => {
  startDrive({ sessionId: 'mid', now: WED_AM, from: 'ghar' });
  await talk({ sessionId: 'mid', text: 'office', now: WED_AM });
  const andheri = await talk({ sessionId: 'mid', text: 'plan badal gaya, Andheri chalo', now: WED_AM });
  assert.equal(andheri.state.destLabel, 'Andheri');
  const sos = await talk({ sessionId: 'mid', text: 'accident ho gaya', now: WED_AM });
  assert.match(sos.line.r, /112/);
});

test('place helpers', () => {
  assert.equal(extractOtherPlace('pata nahi'), null);
  assert.equal(extractOtherPlace('Bandra West chalo'), 'bandra west');
  assert.equal(matchPlace('ऑफिस चलो'), 'office');
  assert.equal(matchPlace('Powai'), 'office');
});
