// Delivers "running late" messages. With Twilio keys set it sends a real SMS;
// without them the message is kept in the in-app outbox so the flow still works.
import { db, save, newId } from './store.js';

export function smsConfigured() {
  return Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM);
}

async function sendSms(to, body) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: to, From: process.env.TWILIO_FROM, Body: body }),
    signal: AbortSignal.timeout(10000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message || `Twilio error ${res.status}`);
  return json.sid;
}

export async function deliver(contact, body) {
  const entry = { id: newId('m'), to: contact.name, phone: contact.phone || '', body, at: new Date().toISOString() };

  if (!smsConfigured()) {
    Object.assign(entry, { status: 'saved', note: 'Demo: simulated, not actually sent (SMS key not set)' });
  } else if (!contact.phone) {
    Object.assign(entry, { status: 'saved', note: 'No phone number saved for this contact' });
  } else {
    try {
      entry.sid = await sendSms(contact.phone, body);
      Object.assign(entry, { status: 'sent', note: 'Sent by SMS' });
    } catch (err) {
      Object.assign(entry, { status: 'failed', note: `SMS failed: ${err.message}` });
    }
  }

  const d = db();
  d.outbox.unshift(entry);
  d.outbox = d.outbox.slice(0, 50);
  save();
  return entry;
}
