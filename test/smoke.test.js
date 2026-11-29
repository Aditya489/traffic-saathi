// Starts the real server on a spare port with a throwaway data folder and
// checks the app works end to end - with no API keys set.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 3999;
const base = `http://localhost:${PORT}`;
const json = async (method, url, body) => (await fetch(base + url, {
  method,
  headers: body ? { 'Content-Type': 'application/json' } : undefined,
  body: body ? JSON.stringify(body) : undefined,
})).json();

async function waitForServer() {
  for (let i = 0; i < 200; i++) { // up to 20 s: test files run in parallel
    try {
      if ((await fetch(`${base}/api/health`)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}

test('server starts without keys; setup, sample data and home work', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'saathi-'));
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir };
  delete env.ANTHROPIC_API_KEY;
  delete env.TWILIO_ACCOUNT_SID;
  const child = spawn(process.execPath, ['server/index.js'], { env, stdio: 'ignore' });
  t.after(() => child.kill());
  await waitForServer();

  const page = await fetch(base + '/');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Traffic Saathi/);

  const status = await json('GET', '/api/status');
  assert.equal(status.keys.claude, false);
  assert.equal(status.keys.sms, false);

  // A brand-new user starts in setup.
  let profile = await json('GET', '/api/profile');
  assert.equal(profile.setupDone, false);

  // Spoken setup answers are understood by the server.
  assert.deepEqual((await json('POST', '/api/setup/parse', { kind: 'languages', text: 'हिंदी और इंग्लिश' })).value, ['hi', 'en']);
  assert.deepEqual((await json('POST', '/api/setup/parse', { kind: 'contact', text: 'Boss ka naam Rahul Mehta' })).value, { nickname: 'Boss', name: 'rahul mehta' });

  // Save the three setup steps.
  await json('PUT', '/api/profile', { languages: ['hi', 'en'], reply: 'mix', script: 'roman' });
  await json('PUT', '/api/profile', { places: [{ id: 'ghar', label: 'Ghar', area: 'Ghatkopar West' }, { id: 'office', label: 'Office', area: 'Powai' }] });
  profile = await json('PUT', '/api/profile', { name: 'Adi', contacts: [{ nickname: 'Boss', name: 'Rahul Mehta' }], setupDone: true });
  assert.equal(profile.setupDone, true);
  assert.equal(profile.places.length, 2);
  assert.equal(profile.contacts[0].nickname, 'Boss');

  // Bad input is refused.
  const bad = await fetch(base + '/api/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ script: 'klingon' }) });
  assert.equal(bad.status, 400);

  // A new user is in the learning period.
  let home = await json('GET', '/api/home');
  assert.equal(home.learning.day, 0);
  assert.equal(home.sample, false);

  // Sample data for demos.
  await json('POST', '/api/demo/load');
  home = await json('GET', '/api/home');
  assert.equal(home.sample, true);
  assert.equal(home.learning.done, true);
  assert.ok(home.week.trips > 0);
  assert.equal(home.bestLeave, '7:45');

  // Drive mode on a demo clock: Wednesday 8:20 am from home -> guesses the office.
  const clock = new Date(2026, 10, 25, 8, 20).toISOString();
  const start = await json('POST', '/api/drive/start', { sessionId: 'smoke', from: 'ghar', clock });
  assert.match(start.line.r, /office chal rahe hain/);
  const go = await json('POST', '/api/drive/talk', { sessionId: 'smoke', text: 'haan', clock });
  assert.equal(go.state.dest, 'office');
  await json('POST', '/api/drive/event', { sessionId: 'smoke', type: 'jam', on: true, clock });
  const jam = await json('POST', '/api/drive/talk', { sessionId: 'smoke', text: 'कितना जाम है', clock });
  assert.equal(jam.intent, 'jam_status');
  const end = await json('POST', '/api/drive/end', { sessionId: 'smoke', clock });
  assert.equal(end.end, true);
});
