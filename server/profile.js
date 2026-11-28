// Setup data: the driver's languages, name, 3 saved places and contacts.
import { db, save, newId } from './store.js';
import { LANGS } from './setupParse.js';
import { seedTrips } from './trips.js';

const REPLY = ['mix', 'hi', 'en'];
const SCRIPT = ['roman', 'deva', 'en'];
const PLACE_IDS = ['ghar', 'office', 'p3'];
const clean = (s, max = 60) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function aliasesFor(nickname, name) {
  const set = new Set();
  for (const v of [nickname, name, String(name).split(' ')[0]]) if (v) set.add(String(v).toLowerCase());
  return [...set];
}

export function makeContact({ nickname, name, phone, status }) {
  const n = clean(name, 40);
  const nick = clean(nickname, 20) || n;
  const p = clean(phone, 16);
  if (!n) throw new Error('Contact needs a name');
  if (p && !/^\+?[0-9 ]{8,15}$/.test(p)) throw new Error('Phone number looks wrong');
  return { id: newId('c'), nickname: nick, name: n, phone: p, status: status || 'invite_sent', aliases: aliasesFor(nick, n) };
}

/** Apply a partial update from the setup screens. Throws on bad input. */
export function updateProfile(body = {}) {
  const d = db();
  const p = d.profile;

  if (body.languages !== undefined) {
    const langs = [...new Set((Array.isArray(body.languages) ? body.languages : []).filter((c) => c in LANGS))];
    if (!langs.length) throw new Error('Pick at least one language');
    p.languages = langs;
  }
  if (body.reply !== undefined) {
    if (!REPLY.includes(body.reply)) throw new Error('Unknown reply language');
    p.reply = body.reply;
  }
  if (body.script !== undefined) {
    if (!SCRIPT.includes(body.script)) throw new Error('Unknown script');
    p.script = body.script;
  }
  if (body.name !== undefined) p.name = clean(body.name, 40);

  if (body.places !== undefined) {
    if (!Array.isArray(body.places)) throw new Error('places must be a list');
    d.places = body.places
      .filter((pl) => PLACE_IDS.includes(pl?.id) && clean(pl.area || pl.label))
      .slice(0, 3)
      .map((pl) => ({ id: pl.id, label: clean(pl.label, 30) || 'Jagah', area: clean(pl.area, 60) }));
  }

  if (body.contacts !== undefined) {
    if (!Array.isArray(body.contacts)) throw new Error('contacts must be a list');
    d.contacts = body.contacts.slice(0, 5).map((c) => makeContact(c));
  }

  if (body.setupDone === true && !p.setupDone) {
    p.setupDone = true;
    p.learningStart = new Date().toISOString();
  }
  save();
  return publicProfile();
}

export function publicProfile() {
  const { profile, places, contacts } = db();
  return { ...profile, places, contacts };
}

/** The sample driver from the design (Adi, Ghatkopar -> Powai) plus two weeks of trips. */
export function loadSampleData({ fillSetup = false } = {}) {
  const d = db();
  const p = d.profile;
  if (fillSetup || !p.name) p.name = p.name || 'Adi';
  if (fillSetup || !d.places.length) {
    d.places = [
      { id: 'ghar', label: 'Ghar', area: 'Ghatkopar West' },
      { id: 'office', label: 'Office', area: 'Powai' },
      { id: 'p3', label: 'Gym', area: 'Vidyavihar' },
    ];
  }
  if (fillSetup || !d.contacts.length) {
    d.contacts = [
      makeContact({ nickname: 'Boss', name: 'Rahul Mehta', status: 'opted_in' }),
      makeContact({ nickname: 'Ghar', name: 'Mummy', status: 'opted_in' }),
      makeContact({ nickname: 'Dost', name: 'Karan', status: 'invite_sent' }),
    ];
  }
  if (!p.setupDone) {
    p.setupDone = true;
    p.learningStart = new Date().toISOString();
  }
  p.sampleData = true;
  if (!p.favArtist) p.favArtist = 'Kishore Kumar';
  save();
  seedTrips();
  return publicProfile();
}

export function removeSampleData() {
  const d = db();
  d.trips = d.trips.filter((t) => !t.seeded);
  d.profile.sampleData = false;
  save();
  return publicProfile();
}
