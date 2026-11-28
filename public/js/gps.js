// Live GPS: reads the phone's real speed and turns it into driving events.
//   jam_on   - crawling (average under 10 km/h) for 3 minutes after real driving
//   jam_off  - moving freely again (average over 20 km/h for a minute)
//   stop     - standing still for 8 seconds (a signal or a stop in the jam)
//   move     - moving again after a stop
// Laptops report a location but no movement, so nothing fires until the car has
// actually driven (15+ km/h) once - a desk never "stops at a signal".

export const GPS_RULES = {
  movedKmh: 15,      // must have really driven before any stop/jam counts
  stopKmh: 3,
  stopSec: 8,
  moveKmh: 10,
  moveSec: 4,
  jamKmh: 10,
  jamSec: 180,       // "after 3 minutes stuck"
  clearKmh: 20,
  clearSec: 60,
  maxAccuracyM: 50,  // ignore rough fixes
};

/** Pure detector: feed it { t (ms), kmh } readings, it returns events. Testable without a phone. */
export function createDetector(rules = GPS_RULES) {
  const samples = [];
  let moved = false;
  let stopped = false;
  let jam = false;

  const avg = (fromT) => {
    const w = samples.filter((s) => s.t >= fromT);
    return w.length ? w.reduce((a, s) => a + s.kmh, 0) / w.length : null;
  };
  const allSince = (fromT, test) => {
    const w = samples.filter((s) => s.t >= fromT);
    return w.length >= 2 && w.every(test);
  };

  return {
    get state() { return { moved, stopped, jam }; },
    push({ t, kmh }) {
      const events = [];
      samples.push({ t, kmh });
      while (samples.length && samples[0].t < t - Math.max(rules.jamSec, rules.clearSec) * 1000 - 5000) samples.shift();
      if (kmh >= rules.movedKmh) moved = true;
      if (!moved) return events;

      const covers = (sec) => samples[0].t <= t - sec * 1000 + 1000;

      if (!stopped && covers(rules.stopSec) && allSince(t - rules.stopSec * 1000, (s) => s.kmh < rules.stopKmh)) {
        stopped = true;
        events.push('stop');
      } else if (stopped && covers(rules.moveSec) && allSince(t - rules.moveSec * 1000, (s) => s.kmh >= rules.moveKmh)) {
        stopped = false;
        events.push('move');
      }

      if (!jam && covers(rules.jamSec) && avg(t - rules.jamSec * 1000) < rules.jamKmh) {
        jam = true;
        events.push('jam_on');
      } else if (jam && covers(rules.clearSec) && avg(t - rules.clearSec * 1000) >= rules.clearKmh) {
        jam = false;
        events.push('jam_off');
      }
      return events;
    },
  };
}

const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;
function metres(a, b) {
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Watches the phone's position. onReading({ kmh, events }) per fix; onError(code).
 * Returns a stop() function. Needs https (or localhost) and the user's permission.
 */
export function watchGps({ onReading, onError }) {
  if (!('geolocation' in navigator)) { onError?.('unsupported'); return () => {}; }
  const detector = createDetector();
  let last = null;
  const id = navigator.geolocation.watchPosition(
    (pos) => {
      const { coords, timestamp } = pos;
      if (coords.accuracy > GPS_RULES.maxAccuracyM) return;
      let kmh = coords.speed != null && !Number.isNaN(coords.speed) ? coords.speed * 3.6 : null;
      if (kmh == null && last) {
        const dt = (timestamp - last.t) / 1000;
        kmh = dt > 0 ? (metres(last.coords, coords) / dt) * 3.6 : 0;
      }
      last = { coords, t: timestamp };
      if (kmh == null) return;
      kmh = Math.max(0, Math.round(kmh));
      onReading?.({ kmh, events: detector.push({ t: timestamp, kmh }), state: detector.state });
    },
    (err) => onError?.(err.code === 1 ? 'denied' : 'unavailable'),
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}
