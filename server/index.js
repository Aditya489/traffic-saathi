import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, resetAll } from './store.js';
import { handle } from './brain.js';
import { snapshot } from './traffic.js';
import { smsConfigured } from './messaging.js';
import { claudeConfigured } from './llm.js';
import { parseSetupAnswer } from './setupParse.js';
import { updateProfile, publicProfile, loadSampleData, removeSampleData } from './profile.js';
import { homeSummary } from './summary.js';
import { startDrive, talk as driveTalk, driveEvent, endDriveById } from './drive.js';

// The app can run on a demo clock ("Wed 8:20 AM") so judges see morning and
// evening behaviour at any time of day.
function clockFrom(body) {
  const t = body?.clock ? new Date(body.clock) : null;
  return t && !Number.isNaN(t.getTime()) ? t : new Date();
}

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(here, '..', 'public')));

// Which optional services are configured. The UI shows "key not set" for the rest.
function keyStatus() {
  return { claude: claudeConfigured(), sms: smsConfigured(), traffic: false };
}

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.get('/api/status', (_req, res) => res.json({ ok: true, keys: keyStatus() }));

// ---- Setup: profile, places, contacts ----
app.get('/api/profile', (_req, res) => res.json(publicProfile()));

app.put('/api/profile', (req, res) => {
  try {
    res.json(updateProfile(req.body));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Turns a spoken setup answer into a value ("Hindi aur English" -> ['hi','en']).
app.post('/api/setup/parse', (req, res) => {
  const kind = String(req.body?.kind || '');
  const text = String(req.body?.text || '').slice(0, 300);
  const value = parseSetupAnswer(kind, text, req.body?.slot);
  res.json({ ok: value !== null, value });
});

app.post('/api/demo/load', (req, res) => res.json(loadSampleData({ fillSetup: Boolean(req.body?.fillSetup) })));
app.post('/api/demo/remove', (_req, res) => res.json(removeSampleData()));
app.post('/api/reset', (_req, res) => {
  resetAll();
  res.json(publicProfile());
});

app.get('/api/home', (req, res) => res.json({ profile: publicProfile(), keys: keyStatus(), ...homeSummary(clockFrom(req.query)) }));

// ---- Drive mode ----
app.post('/api/drive/start', (req, res) => {
  res.json(startDrive({ sessionId: req.body?.sessionId, from: req.body?.from, now: clockFrom(req.body) }));
});

app.post('/api/drive/talk', async (req, res) => {
  try {
    res.json(await driveTalk({ sessionId: req.body?.sessionId, text: String(req.body?.text || '').slice(0, 500), now: clockFrom(req.body) }));
  } catch (err) {
    console.error('[drive]', err);
    res.status(500).json({ line: { r: 'Kuch gadbad ho gayi, phir se boliye.', d: 'कुछ गड़बड़ हो गई, फिर से बोलिए।', e: 'Something went wrong, please say that again.' } });
  }
});

app.post('/api/drive/event', (req, res) => {
  const out = driveEvent({ sessionId: req.body?.sessionId, type: String(req.body?.type || ''), on: req.body?.on, now: clockFrom(req.body) });
  res.status(out.error ? 404 : 200).json(out);
});

app.post('/api/drive/end', (req, res) => res.json(endDriveById(req.body?.sessionId, clockFrom(req.body))));

// ---- The voice loop: one sentence in, one spoken reply out (drive mode) ----
app.post('/api/talk', async (req, res) => {
  const text = String(req.body?.text || '').slice(0, 500);
  const lang = req.body?.lang === 'en-IN' ? 'en-IN' : 'hi-IN';
  try {
    res.json(await handle({ sessionId: req.body?.sessionId, text, lang }));
  } catch (err) {
    console.error('[talk]', err);
    res.status(500).json({ reply: lang === 'hi-IN' ? 'कुछ गड़बड़ हो गई, फिर से बोलिए।' : 'Something went wrong, please try again.' });
  }
});

app.get('/api/traffic', (_req, res) => res.json(snapshot()));
app.get('/api/outbox', (_req, res) => res.json(db().outbox));

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, '0.0.0.0', () => {
  const k = keyStatus();
  console.log(`Traffic Saathi running on http://localhost:${PORT}`);
  console.log(`  Claude (extra languages, free chat): ${k.claude ? 'on' : 'key not set (Hindi/English/Hinglish built in)'}`);
  console.log(`  Real SMS:                            ${k.sms ? 'on' : 'key not set (messages are simulated)'}`);
});
