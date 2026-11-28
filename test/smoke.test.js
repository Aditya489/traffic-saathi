// Starts the real server on a spare port with a throwaway data folder and
// checks that the main screen and the API answer - with no API keys set.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 3999;
const base = `http://localhost:${PORT}`;

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}

test('server starts without keys and serves the app', async (t) => {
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

  const status = await (await fetch(base + '/api/status')).json();
  assert.equal(status.keys.claude, false);
  assert.equal(status.keys.sms, false);

  const contacts = await (await fetch(base + '/api/contacts')).json();
  assert.ok(contacts.length >= 3);
});
