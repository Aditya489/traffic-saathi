// Traffic model for the prototype route.
//
// Live traffic (Google Maps / MapmyIndia) needs a paid key, so the prototype uses
// a congestion curve shaped like a typical Indian metro weekday: a morning peak
// around 9-10 am and a worse evening peak around 6-8 pm. The voice flow is the
// same either way - swapping in a live provider only changes snapshot().

export const ROUTE = { from: 'Home', to: 'Office', km: 18, freeFlowMin: 32 };

// Travel-time multiplier vs. free flow, per hour of the day.
const WEEKDAY = [1.0, 1.0, 1.0, 1.0, 1.0, 1.05, 1.15, 1.45, 1.95, 2.3, 2.0, 1.6,
  1.5, 1.5, 1.5, 1.55, 1.7, 1.95, 2.45, 2.6, 2.1, 1.6, 1.25, 1.1];
const WEEKEND = [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.05, 1.1, 1.2, 1.35, 1.5, 1.6,
  1.6, 1.55, 1.5, 1.5, 1.6, 1.75, 1.9, 1.85, 1.6, 1.35, 1.15, 1.05];

/** Congestion factor at a date, interpolated between hours, with gentle wobble. */
export function factorAt(date) {
  const curve = [0, 6].includes(date.getDay()) ? WEEKEND : WEEKDAY;
  const h = date.getHours();
  const frac = date.getMinutes() / 60;
  const f = curve[h] + (curve[(h + 1) % 24] - curve[h]) * frac;
  const minuteOfWeek = date.getDay() * 1440 + h * 60 + date.getMinutes();
  const wobble = Math.sin(minuteOfWeek / 9) * 0.05;
  return Math.max(1, f + wobble);
}

export function travelMinutes(date) {
  return Math.round(ROUTE.freeFlowMin * factorAt(date));
}

/** What the driver would see on a live map right now. */
export function snapshot(now = new Date()) {
  const factor = factorAt(now);
  const etaMin = Math.round(ROUTE.freeFlowMin * factor);
  const delayMin = Math.max(0, etaMin - ROUTE.freeFlowMin);
  const jamKm = Math.round(ROUTE.km * (1 - 1 / factor) * 0.9 * 10) / 10;
  const speedKmh = Math.round((ROUTE.km / etaMin) * 60);

  // How long until the road eases off (factor drops under 1.3)?
  let clearsInMin = 0;
  if (factor >= 1.3) {
    clearsInMin = 180;
    for (let m = 5; m <= 180; m += 5) {
      if (factorAt(new Date(now.getTime() + m * 60000)) < 1.3) { clearsInMin = m; break; }
    }
  }

  const level = Math.min(1, (factor - 1) / 1.6); // 0 = free, 1 = gridlock
  const label = level < 0.2 ? 'clear' : level < 0.5 ? 'slow' : level < 0.8 ? 'heavy' : 'gridlock';
  return { route: ROUTE, factor: Math.round(factor * 100) / 100, etaMin, delayMin, jamKm, speedKmh, clearsInMin, level, label, live: false };
}
