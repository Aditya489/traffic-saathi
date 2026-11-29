import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'saathi-drive-'));
delete process.env.ANTHROPIC_API_KEY;
const { db } = await import('../server/store.js');
const { loadSampleData } = await import('../server/profile.js');
const { startDrive, talk, driveEvent, extractOtherPlace, matchPlace, parseRating, rateTrip } = await import('../server/drive.js');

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
  await driveEvent({ sessionId: 'jam', type: 'jam', on: true, now: WED_AM });

  const jam = await talk({ sessionId: 'jam', text: 'kitna time lagega?', now: WED_AM });
  assert.match(jam.line.r, /12 minute ka jam hai, 1.5 km/);

  const vent = await talk({ sessionId: 'jam', text: 'Ghatkopar Powai road pe phir jam! ye auto wala cut maar gaya', now: WED_AM });
  assert.equal(vent.intent, 'vent');
  assert.doesNotMatch(vent.line.r, /maar|thok|sabak/i); // never sides with the fight
  assert.equal(vent.state.moments, 1);
  // The check-in never talks over an open question (the music offer).
  assert.equal((await driveEvent({ sessionId: 'jam', type: 'checkin', now: WED_AM })).line, undefined);
  await talk({ sessionId: 'jam', text: 'nahi', now: WED_AM });

  const ci = await driveEvent({ sessionId: 'jam', type: 'checkin', now: WED_AM });
  assert.match(ci.line.r, /Jam lag gaya\? Kuch help chahiye/);
  assert.equal((await driveEvent({ sessionId: 'jam', type: 'checkin', now: WED_AM })).line, undefined); // only once per jam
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

// ---------- Phase C: late updates, mishearing, signal, calls, emergency ----------
async function drivingSession(id) {
  startDrive({ sessionId: id, now: WED_AM, from: 'ghar' });
  await talk({ sessionId: id, text: 'haan', now: WED_AM });
  await driveEvent({ sessionId: id, type: 'jam', on: true, now: WED_AM });
}

test('"Boss ko bol do 20 minute late" -> preview, confirm, sent only after haan', async () => {
  await drivingSession('late');
  const ask = await talk({ sessionId: 'late', text: 'Boss ko bol do 20 minute late', now: WED_AM });
  assert.match(ask.line.r, /Rahul Mehta ko ye bhejoon\?/);
  assert.equal(ask.card.type, 'preview');
  assert.match(ask.card.body, /Adi is stuck in traffic near Ghatkopar–Powai Road\. Running about 20 min late, ETA \d+:\d\d/);
  const outboxBefore = db().outbox.length;
  const sent = await talk({ sessionId: 'late', text: 'haan bhej do', now: WED_AM });
  assert.equal(sent.line.r, 'Bhej diya.');
  assert.equal(sent.card.type, 'sent');
  assert.equal(db().outbox.length, outboxBefore + 1);
});

test('correction mid-action: "Nahi, Mummy ko" updates the preview and asks again', async () => {
  await drivingSession('fix');
  await talk({ sessionId: 'fix', text: 'boss ko bata do bees minute late', now: WED_AM });
  const fixed = await talk({ sessionId: 'fix', text: 'nahi, Mummy ko', now: WED_AM });
  assert.match(fixed.line.r, /Mummy ko ye bhejoon\?/);
  assert.match(fixed.card.body, /Lagbhag 20 minute late/); // family gets Hinglish
  const no = await talk({ sessionId: 'fix', text: 'nahi rehne do', now: WED_AM });
  assert.equal(no.intent, 'cancel');
});

test('name variants: "Raahul" and "bos"', async () => {
  await drivingSession('fuzzy');
  const a = await talk({ sessionId: 'fuzzy', text: 'Raahul ko msg kar do late', now: WED_AM });
  assert.equal(a.card?.nickname, 'Boss');
  await talk({ sessionId: 'fuzzy', text: 'nahi', now: WED_AM });
  const b = await talk({ sessionId: 'fuzzy', text: 'bos ko bata do aadha ghanta late', now: WED_AM });
  assert.match(b.card.body, /30 min late/);
});

test('mishearing ladder: noisy -> two choices -> ready card, offered once at the signal', async () => {
  await drivingSession('noise');
  const one = await talk({ sessionId: 'noise', text: 'ko bata do late', now: WED_AM, confidence: 0.4 });
  assert.match(one.line.r, /Clear nahi sunai diya, bahut shor hai\. Kis ko late bata doon\?/);
  const two = await talk({ sessionId: 'noise', text: 'hmm kuch', now: WED_AM });
  assert.match(two.line.r, /Sorry, phir se clear nahi hua\. Rahul Mehta ko ya Mummy ko\?/);
  assert.equal(two.card.type, 'choices');
  const three = await talk({ sessionId: 'noise', text: 'zzz', now: WED_AM });
  assert.match(three.line.r, /Message ready rakha hai/);
  assert.equal(three.state.ready.type, 'ready');

  const sig = await driveEvent({ sessionId: 'noise', type: 'signal', now: WED_AM });
  assert.match(sig.line.r, /Signal pe ruke ho\. Rahul Mehta wala message ready hai, ab bhejoon\?/);
  const again = await driveEvent({ sessionId: 'noise', type: 'signal', now: WED_AM });
  assert.equal(again.line, undefined); // asked once only
  const sent = await talk({ sessionId: 'noise', text: 'haan', now: WED_AM });
  assert.equal(sent.card.type, 'sent');
  assert.equal(sent.state.ready, null);
});

test('ready card disappears when the car moves after the signal', async () => {
  await drivingSession('move');
  await talk({ sessionId: 'move', text: 'boss ko bata do late', now: WED_AM });
  await talk({ sessionId: 'move', text: 'umm', now: WED_AM });
  await talk({ sessionId: 'move', text: 'umm', now: WED_AM });
  await driveEvent({ sessionId: 'move', type: 'signal', now: WED_AM });
  await talk({ sessionId: 'move', text: 'nahi', now: WED_AM });
  const moved = await driveEvent({ sessionId: 'move', type: 'moving', now: WED_AM });
  assert.equal(moved.state.ready, null);
});

test('calls need a clear haan; emergency never dials by itself', async () => {
  await drivingSession('call');
  const ask = await talk({ sessionId: 'call', text: 'Mummy ko call karo', now: WED_AM });
  assert.match(ask.line.r, /Mummy ko call karoon\?/);
  const yes = await talk({ sessionId: 'call', text: 'haan', now: WED_AM });
  assert.equal(yes.card.type, 'calling');

  const sos = await talk({ sessionId: 'call', text: 'accident ho gaya', now: WED_AM });
  assert.equal(sos.card.type, 'emergency');
  const ok = await talk({ sessionId: 'call', text: 'main theek hoon', now: WED_AM });
  assert.equal(ok.intent, 'emergency_ok');
  await talk({ sessionId: 'call', text: 'lag gayi yaar', now: WED_AM });
  const call112 = await talk({ sessionId: 'call', text: 'haan call karo', now: WED_AM });
  assert.equal(call112.card.to, '112');
});

test('silence after a question cancels it quietly', async () => {
  await drivingSession('quiet');
  await talk({ sessionId: 'quiet', text: 'boss ko bata do late', now: WED_AM });
  await driveEvent({ sessionId: 'quiet', type: 'timeout', now: WED_AM });
  const later = await talk({ sessionId: 'quiet', text: 'haan', now: WED_AM });
  assert.notEqual(later.card?.type, 'sent');
});

// ---------- Phase D: music, breaks, heading away, arrival ----------
test('venting offers the favourite once; named songs, pause, next and stop work', async () => {
  await drivingSession('music');
  const vent = await talk({ sessionId: 'music', text: 'Ghatkopar Powai road pe phir jam! auto wala cut maar gaya', now: WED_AM });
  assert.match(vent.followUp.r, /favourite Kishore Kumar laga doon\? Ya koi aur gaana, bas naam bolo/);
  assert.equal(vent.expect, true);
  const song = await talk({ sessionId: 'music', text: 'Haan, Pal Pal Dil Ke Paas laga do', now: WED_AM });
  assert.equal(song.music.action, 'play');
  assert.equal(song.music.track.title, 'Pal Pal Dil Ke Paas');
  assert.equal((await talk({ sessionId: 'music', text: 'pause karo', now: WED_AM })).music.action, 'pause');
  const next = await talk({ sessionId: 'music', text: 'agla gaana', now: WED_AM });
  assert.equal(next.music.action, 'play');
  assert.notEqual(next.music.track.title, 'Pal Pal Dil Ke Paas');
  assert.equal((await talk({ sessionId: 'music', text: 'volume kam karo', now: WED_AM })).music.level, 'low');
  assert.equal((await talk({ sessionId: 'music', text: 'gaana band karo', now: WED_AM })).music.action, 'stop');
  const vent2 = await talk({ sessionId: 'music', text: 'bahut gussa aa raha hai', now: WED_AM });
  assert.equal(vent2.followUp, undefined); // offered only once per drive
  const mood = await talk({ sessionId: 'music', text: 'kuch chill chalao', now: WED_AM });
  assert.ok(mood.music.track.tags.includes('chill'));
});

test('break pauses the trip; back in the car: "Kaisa raha break?"', async () => {
  await drivingSession('brk');
  const t0 = new Date(WED_AM.getTime() + 22 * 60000);
  const b = await driveEvent({ sessionId: 'brk', type: 'break_start', now: t0 });
  assert.equal(b.card.type, 'break');
  assert.equal(b.state.onBreak, true);
  const back = await driveEvent({ sessionId: 'brk', type: 'break_end', now: new Date(t0.getTime() + 18 * 60000) });
  assert.match(back.line.r, /Wapas aa gaye! Kaisa raha break\? Chalo, Powai \d+ minute/);
  assert.equal(back.card.breakMin, 18);
  assert.equal(back.card.jamMin, 12);
  const reply = await talk({ sessionId: 'brk', text: 'Badhiya, ek cutting chai pi li', now: t0 });
  assert.equal(reply.intent, 'break');
});

test('heading away: asks once, never nags; "phone bhool gaya" keeps the destination', async () => {
  await drivingSession('away');
  const ask = await driveEvent({ sessionId: 'away', type: 'away', now: WED_AM });
  assert.match(ask.line.r, /Kya hua, hum wahan nahi ja rahe\? Sab theek\?/);
  const forgot = await talk({ sessionId: 'away', text: 'Haan, phone bhool gaya', now: WED_AM });
  assert.match(forgot.line.r, /ghar ho ke Office chalte hain/);
  assert.equal(forgot.state.dest, 'office');
  assert.equal((await driveEvent({ sessionId: 'away', type: 'away', now: WED_AM })).line, undefined);
});

test('heading away: "Plan badal gaya, Andheri chalo" changes the destination', async () => {
  await drivingSession('away2');
  await driveEvent({ sessionId: 'away2', type: 'away', now: WED_AM });
  const out = await talk({ sessionId: 'away2', text: 'Plan badal gaya, Andheri chalo', now: WED_AM });
  assert.equal(out.state.destLabel, 'Andheri');
});

test('arrival: summary with jam and break kept apart, then a spoken 1-5 rating', async () => {
  await drivingSession('arr');
  const t0 = new Date(WED_AM.getTime() + 22 * 60000);
  await driveEvent({ sessionId: 'arr', type: 'break_start', now: t0 });
  await driveEvent({ sessionId: 'arr', type: 'break_end', now: new Date(t0.getTime() + 18 * 60000) });
  const end = await talk({ sessionId: 'arr', text: 'pahunch gaya', now: new Date(WED_AM.getTime() + 78 * 60000) });
  assert.equal(end.end, true);
  assert.match(end.line.r, /Office pahunch gaye! Aaj ka safar 1 se 5\?/);
  assert.deepEqual([end.summary.leftAt, end.summary.jamMin, end.summary.breakMin], ['8:20', 12, 18]);
  assert.equal(parseRating('Teen. Thik-thak tha.'), 3);
  assert.equal(parseRating('पाँच, बढ़िया था'), 5);
  assert.equal(parseRating('bahut badhiya'), 5);
  assert.equal(parseRating('hmm'), null);
  const r = rateTrip(end.summary.tripId, 3);
  assert.match(r.line.r, /Sunday ko bataunga/);
  assert.equal(db().trips.find((t) => t.id === end.summary.tripId).rating, 3);
});

test('English spoken into Hindi recognition is still understood', async () => {
  await drivingSession('eng');
  const brk = await talk({ sessionId: 'eng', text: 'आई वांट टू टेक ए ब्रेक', now: WED_AM });
  assert.equal(brk.intent, 'break_request');
  const late = await talk({ sessionId: 'eng', text: 'बॉस को मैसेज करो लेट', now: WED_AM });
  assert.equal(late.card?.type, 'preview');
});

test('a jam detected by GPS is answered honestly and timed for real', async () => {
  startDrive({ sessionId: 'gps', now: WED_AM, from: 'ghar' });
  await talk({ sessionId: 'gps', text: 'haan', now: WED_AM });
  const on = await driveEvent({ sessionId: 'gps', type: 'jam', on: true, source: 'gps', kmh: 6, now: WED_AM });
  assert.equal(on.state.jam.live, true);
  const ci = await driveEvent({ sessionId: 'gps', type: 'checkin', now: WED_AM });
  assert.match(ci.line.r, /Jam lag gaya/);
  const q = await talk({ sessionId: 'gps', text: 'haan kitna time lagega', now: WED_AM });
  assert.match(q.line.r, /Pakka nahi pata kitna lamba hai/); // never invents a jam length
  const later = new Date(WED_AM.getTime() + 10 * 60000);
  await driveEvent({ sessionId: 'gps', type: 'jam', on: false, source: 'gps', now: later });
  const end = await talk({ sessionId: 'gps', text: 'pahunch gaya', now: later });
  assert.equal(end.summary.jamMin, 13); // 10 measured + 3 it took to notice
});

test('Devanagari digits: rating "५" and "२० मिनट"', async () => {
  assert.equal(parseRating('५'), 5);
  assert.equal(parseRating('पाँच'), 5);
  assert.equal(parseRating('Five.'), 5);
  await drivingSession('digits');
  const late = await talk({ sessionId: 'digits', text: 'बॉस को बता दो २० मिनट लेट', now: WED_AM });
  assert.match(late.card.body, /20 min late/);
});

test('signal stop offers a preview still waiting for "haan", and a ready card over a music offer', async () => {
  await drivingSession('sig2');
  await talk({ sessionId: 'sig2', text: 'Saathi boss ko bol do late', now: WED_AM });
  const sig = await driveEvent({ sessionId: 'sig2', type: 'signal', now: WED_AM });
  assert.match(sig.line.r, /Signal pe ruke ho\. Rahul Mehta wala message ready hai, ab bhejoon\?/);
  const sent = await talk({ sessionId: 'sig2', text: 'haan', now: WED_AM });
  assert.equal(sent.card.type, 'sent');

  // Ready card, then a music offer is open: the signal still offers the message.
  await drivingSession('sig3');
  await talk({ sessionId: 'sig3', text: 'ko bata do late', now: WED_AM });
  await talk({ sessionId: 'sig3', text: 'hmm', now: WED_AM });
  await talk({ sessionId: 'sig3', text: 'zzz', now: WED_AM });
  const vent = await talk({ sessionId: 'sig3', text: 'phir jam! auto wala cut maar gaya', now: WED_AM });
  assert.ok(vent.followUp); // music offer open
  const sig3 = await driveEvent({ sessionId: 'sig3', type: 'signal', now: WED_AM });
  assert.match(sig3.line.r, /ab bhejoon\?/);
  await talk({ sessionId: 'sig3', text: 'nahi', now: WED_AM });
  // Asked once: the next stop explains why it stays quiet.
  await driveEvent({ sessionId: 'sig3', type: 'moving', now: WED_AM });
  const again = await driveEvent({ sessionId: 'sig3', type: 'signal', now: WED_AM });
  assert.equal(again.line, undefined);
  assert.equal(again.reason, 'nothing'); // card was removed when the car moved

  // Nothing waiting at all.
  await drivingSession('sig4');
  assert.equal((await driveEvent({ sessionId: 'sig4', type: 'signal', now: WED_AM })).reason, 'nothing');
});
