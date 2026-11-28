import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDetector } from '../public/js/gps.js';

/** Feeds one reading per second: [[seconds, kmh], ...] and collects events with their time. */
function drive(segments) {
  const d = createDetector();
  const events = [];
  let t = 0;
  for (const [secs, kmh] of segments) {
    for (let i = 0; i < secs; i++, t += 1000) for (const e of d.push({ t, kmh })) events.push([e, Math.round(t / 1000)]);
  }
  return { events, state: d.state };
}

test('a laptop on a desk (never moved) triggers nothing', () => {
  const { events } = drive([[600, 0]]);
  assert.deepEqual(events, []);
});

test('stopping at a signal: stop after 8 s, move after 4 s of driving', () => {
  const { events } = drive([[60, 35], [30, 0], [20, 25]]);
  assert.deepEqual(events.map((e) => e[0]), ['stop', 'move']);
  assert.ok(events[0][1] >= 66 && events[0][1] <= 70);
});

test('crawling for 3 minutes is a jam; free road clears it', () => {
  const { events } = drive([[60, 40], [200, 6], [90, 35]]);
  const names = events.map((e) => e[0]);
  assert.ok(names.includes('jam_on'));
  assert.ok(names.includes('jam_off'));
  const jamAt = events.find((e) => e[0] === 'jam_on')[1];
  // The 3-minute average crosses 10 km/h after roughly 2.5-3 minutes of crawling.
  assert.ok(jamAt >= 200 && jamAt <= 245, `jam detected at ${jamAt}s`);
});

test('a short slow patch is not a jam', () => {
  const { events } = drive([[60, 40], [60, 7], [120, 40]]);
  assert.ok(!events.some((e) => e[0] === 'jam_on'));
});
