// Tiny JSON-file store. Good enough for a single-driver prototype and
// survives container restarts through the Docker volume mounted at DATA_DIR.
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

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

let data = null;

export function db() {
  if (data) return data;
  try {
    data = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    // Data from the first prototype had a different shape: start fresh.
    if (data.version !== SCHEMA_VERSION) throw new Error('old data');
  } catch {
    data = defaultData();
    save();
  }
  return data;
}

export function resetAll() {
  data = defaultData();
  save();
  return data;
}

let saveTimer = null;
export function save() {
  // Debounce writes so a burst of updates turns into one disk write.
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = DB_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
      fs.renameSync(tmp, DB_FILE);
    } catch (err) {
      console.error('[store] could not save:', err.message);
    }
  }, 50);
}

export function newId(prefix) {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}
