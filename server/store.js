// Tiny JSON-file store. Good enough for a prototype and survives container
// restarts through the Docker volume mounted at DATA_DIR.
//
// Each visitor gets their own data: the browser sends a random visitor id
// (X-Saathi-User), and every request runs "as" that visitor, so on a public
// link one judge's setup or reset never changes what another judge sees.
// Requests without an id (and the tests) use the single default store.
import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';

const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const USERS_DIR = path.join(DATA_DIR, 'users');
const MAX_IN_MEMORY = 500;

export const SCHEMA_VERSION = 2;

export function defaultData() {
  return {
    version: SCHEMA_VERSION,
    profile: {
      setupDone: false,
      name: '',
      languages: ['hi', 'en'], // what the driver speaks
      reply: 'mix',            // 'mix' (jaise main bolun) | 'hi' | 'en'
      script: 'roman',         // screen text: 'roman' (Hinglish) | 'deva' | 'en'
      learningStart: null,     // ISO date - the 14-day learning period starts at setup
      sampleData: false,
    },
    places: [],   // up to 3: { id: 'ghar'|'office'|'p3', label, area }
    contacts: [], // { id, nickname, name, phone, status, aliases }
    trips: [],
    outbox: [],
  };
}

// ---------- who is asking ----------
const current = new AsyncLocalStorage();
const VALID_ID = /^[A-Za-z0-9-]{8,64}$/;

/** Runs fn with the store of this visitor (falls back to the default store). */
export function asVisitor(id, fn) {
  return current.run(VALID_ID.test(String(id || '')) ? String(id) : 'default', fn);
}

const who = () => current.getStore() || 'default';
const fileFor = (user) => (user === 'default' ? DB_FILE : path.join(USERS_DIR, `${user}.json`));

// ---------- per-visitor data ----------
const stores = new Map(); // user -> data (most recently used last)

export function db() {
  const user = who();
  if (stores.has(user)) {
    const d = stores.get(user);
    stores.delete(user);
    stores.set(user, d); // keep recently used visitors in memory
    return d;
  }
  let d;
  try {
    d = JSON.parse(fs.readFileSync(fileFor(user), 'utf8'));
    // Data from the first prototype had a different shape: start fresh.
    if (d.version !== SCHEMA_VERSION) throw new Error('old data');
  } catch {
    d = defaultData();
    writeNow(user, d);
  }
  stores.set(user, d);
  if (stores.size > MAX_IN_MEMORY) stores.delete(stores.keys().next().value); // it's on disk; reloads on demand
  return d;
}

export function resetAll() {
  const user = who();
  const d = defaultData();
  stores.set(user, d);
  save();
  return d;
}

function writeNow(user, d) {
  try {
    fs.mkdirSync(path.dirname(fileFor(user)), { recursive: true });
    const file = fileFor(user);
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
    fs.renameSync(tmp, file);
  } catch (err) {
    console.error('[store] could not save:', err.message);
  }
}

const saveTimers = new Map();
export function save() {
  // Debounce writes so a burst of updates turns into one disk write (per visitor).
  const user = who();
  const d = stores.get(user);
  if (!d) return;
  clearTimeout(saveTimers.get(user));
  saveTimers.set(user, setTimeout(() => {
    saveTimers.delete(user);
    writeNow(user, d);
  }, 50));
}

export function newId(prefix) {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}
