// A small sample music library for the prototype. Song names are only
// metadata: the app plays an original demo tune that matches the mood, never
// the real recording. The real app hands the request to Spotify / JioSaavn /
// YouTube Music on the phone (see the pitch deck).
import { normalize } from './intents.js';
import { translit } from '../public/js/translit.js';

export const LIBRARY = [
  { id: 'm1', title: 'Pal Pal Dil Ke Paas', artist: 'Kishore Kumar', tags: ['retro', 'bollywood'], mood: 'calm' },
  { id: 'm2', title: 'Mere Sapno Ki Rani', artist: 'Kishore Kumar', tags: ['retro', 'bollywood'], mood: 'upbeat' },
  { id: 'm3', title: 'Ek Ajnabee Haseena Se', artist: 'Kishore Kumar', tags: ['retro', 'bollywood'], mood: 'calm' },
  { id: 'm4', title: 'Lag Jaa Gale', artist: 'Lata Mangeshkar', tags: ['retro', 'sad'], mood: 'calm' },
  { id: 'm5', title: 'Kesariya', artist: 'Arijit Singh', tags: ['bollywood'], mood: 'calm' },
  { id: 'm6', title: 'Channa Mereya', artist: 'Arijit Singh', tags: ['bollywood', 'sad'], mood: 'calm' },
  { id: 'm7', title: 'Ilahi', artist: 'Arijit Singh', tags: ['bollywood', 'upbeat'], mood: 'upbeat' },
  { id: 'm8', title: 'Kun Faya Kun', artist: 'A. R. Rahman', tags: ['devotional', 'chill'], mood: 'calm' },
  { id: 'm9', title: 'Achyutam Keshavam', artist: 'Bhajan', tags: ['devotional'], mood: 'calm' },
  { id: 'm10', title: 'Shape of You', artist: 'Ed Sheeran', tags: ['english', 'upbeat'], mood: 'upbeat' },
  { id: 'm11', title: 'Perfect', artist: 'Ed Sheeran', tags: ['english', 'chill'], mood: 'calm' },
  { id: 'm12', title: 'Mumbai Rain Lo-fi', artist: 'Saathi Lo-fi', tags: ['chill'], mood: 'calm' },
];

export const ARTIST_DEVA = {
  'Kishore Kumar': 'किशोर कुमार', 'Lata Mangeshkar': 'लता मंगेशकर', 'Arijit Singh': 'अरिजीत सिंह',
  'A. R. Rahman': 'ए. आर. रहमान', 'Ed Sheeran': 'एड शीरन', Bhajan: 'भजन', 'Saathi Lo-fi': 'साथी लो-फ़ाई',
};

const ARTISTS = {
  'Kishore Kumar': ['kishore', 'kishor', 'किशोर'],
  'Lata Mangeshkar': ['lata', 'लता'],
  'Arijit Singh': ['arijit', 'arjit', 'अरिजीत', 'अरिजित'],
  'A. R. Rahman': ['rahman', 'rehman', 'रहमान'],
  'Ed Sheeran': ['ed sheeran', 'sheeran', 'शीरन'],
};

const MOODS = {
  retro: ['retro', 'purane', 'purana', 'old', 'oldies', 'पुराने', 'पुराना'],
  sad: ['sad', 'dukhi', 'udaas', 'udas', 'दुख', 'उदास', 'सैड'],
  chill: ['chill', 'shant', 'calm', 'relax', 'soft', 'शांत', 'सुकून', 'चिल'],
  devotional: ['bhajan', 'devotional', 'bhakti', 'भजन', 'भक्ति'],
  english: ['english', 'angrezi', 'इंग्लिश', 'अंग्रेज़ी'],
  upbeat: ['party', 'masti', 'dance', 'josh', 'upbeat', 'fast', 'मस्ती', 'जोश', 'पार्टी'],
  bollywood: ['bollywood', 'filmi', 'hindi gaana', 'बॉलीवुड', 'फ़िल्मी'],
};

const has = (n, words) => words.some((w) => n.includes(w));

/** Picks a track for "Pal Pal Dil Ke Paas laga do", "Kishore Kumar", "kuch chill chalao". */
export function findTrack(text, { exclude = null } = {}) {
  const n = normalize(text);
  const both = `${n} ${normalize(translit(n))}`;
  for (const t of LIBRARY) {
    const title = t.title.toLowerCase();
    const words = title.split(' ').filter((w) => w.length > 2);
    if (both.includes(title) || (words.length >= 2 && words.every((w) => both.includes(w)))) return { track: t, by: 'title' };
  }
  for (const [artist, keys] of Object.entries(ARTISTS)) {
    if (has(both, keys)) {
      const list = LIBRARY.filter((t) => t.artist === artist && t.id !== exclude);
      if (list.length) return { track: list[0], by: 'artist' };
    }
  }
  for (const [tag, keys] of Object.entries(MOODS)) {
    if (has(both, keys)) {
      const list = LIBRARY.filter((t) => t.tags.includes(tag) && t.id !== exclude);
      if (list.length) return { track: list[0], by: 'mood' };
    }
  }
  return null;
}

/** "Agla gaana": same artist or mood if possible. */
export function nextTrack(currentId) {
  const cur = LIBRARY.find((t) => t.id === currentId) || LIBRARY[0];
  const same = LIBRARY.filter((t) => t.id !== cur.id && (t.artist === cur.artist || t.tags.some((g) => cur.tags.includes(g))));
  const pool = same.length ? same : LIBRARY.filter((t) => t.id !== cur.id);
  const idx = pool.findIndex((t) => LIBRARY.indexOf(t) > LIBRARY.indexOf(cur));
  return pool[idx >= 0 ? idx : 0];
}

export const firstByArtist = (artist) => LIBRARY.find((t) => t.artist === artist) || null;

export const MUSIC_WORDS = {
  pause: ['pause', 'rok do', 'roko', 'ruko', 'पॉज़', 'पॉज', 'रोको', 'रुको', 'रोक दो'],
  resume: ['chalu', 'resume', 'continue', 'phir se bajao', 'चालू', 'फिर से बजाओ'],
  next: ['agla', 'next', 'dusra', 'doosra', 'badlo', 'change karo', 'अगला', 'दूसरा', 'बदलो'],
  down: ['volume kam', 'awaaz kam', 'aawaz kam', 'dheere', 'dhire', 'slow karo', 'आवाज़ कम', 'आवाज कम', 'वॉल्यूम कम', 'धीरे'],
  up: ['volume badha', 'volume zyada', 'awaaz badha', 'tez karo', 'loud', 'आवाज़ बढ़ा', 'आवाज बढ़ा', 'वॉल्यूम बढ़ा'],
  play: ['laga do', 'lagao', 'chalao', 'sunao', 'bajao', 'play', 'लगा दो', 'लगाओ', 'चलाओ', 'सुनाओ', 'बजाओ'],
  song: ['gaana', 'gana', 'gaane', 'song', 'music', 'गाना', 'गाने', 'म्यूज़िक', 'म्यूजिक'],
};
