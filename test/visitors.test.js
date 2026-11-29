// On a public live link, every browser must get its own data: one judge's
// setup or reset must never change what another judge sees.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 3998;
const base = `http://localhost:${PORT}`;
const as = (visitor) => async (method, url, body) => (await fetch(base + url, {
  method,
  headers: { 'X-Saathi-User': visitor, ...(body ? { 'Content-Type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined,
})).json();

test('two visitors keep separate data; a reset only affects the one who did it', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'saathi-visitors-'));
  const child = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir }, stdio: 'ignore' });
  t.after(() => child.kill());
  for (let i = 0; i < 200; i++) { // up to 20 s: test files run in parallel
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }

  const judgeA = as('aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa');
  const judgeB = as('bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb');

  await judgeA('POST', '/api/demo/load', { fillSetup: true });
  const a = await judgeA('GET', '/api/profile');
  const b = await judgeB('GET', '/api/profile');
  assert.equal(a.setupDone, true);
  assert.equal(a.name, 'Adi');
  assert.equal(b.setupDone, false); // B still sees a fresh app

  await judgeB('PUT', '/api/profile', { name: 'Priya', setupDone: true });
  await judgeB('POST', '/api/reset');
  assert.equal((await judgeA('GET', '/api/profile')).name, 'Adi'); // B's reset didn't touch A

  // Drive mode works per visitor too.
  const clock = new Date(2026, 10, 25, 8, 20).toISOString();
  const start = await judgeA('POST', '/api/drive/start', { sessionId: 'a-drive', from: 'ghar', clock });
  assert.match(start.line.r, /office chal rahe hain/);

  // A bad id falls back safely instead of touching the file system.
  const odd = await as('../../etc')('GET', '/api/profile');
  assert.equal(typeof odd.setupDone, 'boolean');

  // Each visitor's data is saved in its own file.
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(fs.existsSync(path.join(dataDir, 'users', 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa.json')));
});
