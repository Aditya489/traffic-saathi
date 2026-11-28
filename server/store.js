// Tiny JSON-file store. Good enough for a single-driver prototype and
// survives container restarts through the Docker volume mounted at DATA_DIR.
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

function defaultData() {
  return {
    profile: { name: 'Driver', lang: 'hi-IN', home: 'Home', office: 'Office' },
    contacts: [
      { id: 'c1', name: 'Mummy', aliases: ['mummy', 'mumma', 'maa', 'mom', 'mother', 'मम्मी', 'माँ', 'मां', 'मम्मा'], phone: '' },
      { id: 'c2', name: 'Boss', aliases: ['boss', 'manager', 'sir', 'office', 'बॉस', 'मैनेजर', 'सर', 'ऑफिस'], phone: '' },
      { id: 'c3', name: 'Priya', aliases: ['priya', 'wife', 'biwi', 'प्रिया', 'बीवी', 'पत्नी', 'वाइफ'], phone: '' },
    ],
    trips: [],
    outbox: [],
  };
}

let data = null;

export function db() {
  if (data) return data;
  try {
    data = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch {
    data = defaultData();
    save();
  }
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
