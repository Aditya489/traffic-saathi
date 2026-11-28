import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, save, newId } from './store.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(here, '..', 'public')));

// Which optional services are configured. The UI shows "key not set" for the rest.
function keyStatus() {
  return {
    claude: Boolean(process.env.ANTHROPIC_API_KEY),
    sms: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM),
  };
}

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.get('/api/status', (_req, res) => {
  res.json({ ok: true, keys: keyStatus(), profile: db().profile });
});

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
