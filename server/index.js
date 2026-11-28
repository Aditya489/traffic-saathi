import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, save, newId } from './store.js';
import { handle } from './brain.js';
import { snapshot } from './traffic.js';
import { seedTrips, bestLeaveTime } from './trips.js';
import { smsConfigured } from './messaging.js';
import { claudeConfigured } from './llm.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(here, '..', 'public')));

seedTrips();

// Which optional services are configured. The UI shows "key not set" for the rest.
function keyStatus() {
  return { claude: claudeConfigured(), sms: smsConfigured() };
}

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.get('/api/status', (_req, res) => {
  res.json({ ok: true, keys: keyStatus(), profile: db().profile });
});

// ---- The voice loop: one sentence in, one spoken reply out ----
app.post('/api/talk', async (req, res) => {
  const text = String(req.body?.text || '').slice(0, 500);
  const lang = req.body?.lang === 'en-IN' ? 'en-IN' : 'hi-IN';
  try {
    const out = await handle({ sessionId: req.body?.sessionId, text, lang });
    res.json(out);
  } catch (err) {
    console.error('[talk]', err);
    res.status(500).json({ reply: lang === 'hi-IN' ? 'कुछ गड़बड़ हो गई, फिर से बोलिए।' : 'Something went wrong, please try again.' });
  }
});

app.get('/api/traffic', (_req, res) => res.json(snapshot()));
app.get('/api/outbox', (_req, res) => res.json(db().outbox));
app.get('/api/leave-time', (_req, res) => res.json(bestLeaveTime()));

// ---- Contacts (people Saathi can send "running late" updates to) ----
app.get('/api/contacts', (_req, res) => res.json(db().contacts));

app.post('/api/contacts', (req, res) => {
  const name = String(req.body?.name || '').trim();
  const phone = String(req.body?.phone || '').trim();
  if (!name) return res.status(400).json({ error: 'name is required' });
  if (phone && !/^\+?[0-9 ]{8,15}$/.test(phone)) return res.status(400).json({ error: 'phone looks invalid' });
  const extra = String(req.body?.aliases || '')
    .split(',')
    .map((a) => a.trim().toLowerCase())
    .filter(Boolean);
  const contact = { id: newId('c'), name, phone, aliases: [name.toLowerCase(), ...extra] };
  db().contacts.push(contact);
  save();
  res.status(201).json(contact);
});

app.delete('/api/contacts/:id', (req, res) => {
  const d = db();
  const before = d.contacts.length;
  d.contacts = d.contacts.filter((c) => c.id !== req.params.id);
  save();
  res.json({ removed: before - d.contacts.length });
});

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, '0.0.0.0', () => {
  const k = keyStatus();
  console.log(`Traffic Saathi running on http://localhost:${PORT}`);
  console.log(`  Claude conversation: ${k.claude ? 'on' : 'key not set (built-in voice commands still work)'}`);
  console.log(`  Real SMS:            ${k.sms ? 'on' : 'key not set (messages go to in-app outbox)'}`);
});
