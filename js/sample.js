// A made-up but realistic year of hourly use for a family home in Ontario
// (about 7,000 kWh/year, evening-heavy, summer air conditioning, gas heat).
// Seeded, so every visitor and every test gets the same numbers.

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Relative weekday shape by hour (0–23).
const WEEKDAY = [0.5, 0.45, 0.42, 0.42, 0.45, 0.55, 0.9, 1.3, 1.0, 0.7, 0.6, 0.6, 0.65, 0.6, 0.6, 0.75, 1.05, 1.5, 1.8, 1.7, 1.45, 1.2, 0.95, 0.7];
const WEEKEND = [0.55, 0.48, 0.44, 0.42, 0.42, 0.45, 0.55, 0.75, 1.1, 1.3, 1.25, 1.15, 1.1, 1.05, 1.0, 1.05, 1.2, 1.5, 1.7, 1.6, 1.4, 1.2, 1.0, 0.75];

export function sampleRows(start = "2025-11-01", days = 365, seed = 20261101) {
  const rand = rng(seed);
  const rows = [];
  const [y0, m0, d0] = start.split("-").map(Number);
  for (let i = 0; i < days; i++) {
    const dt = new Date(Date.UTC(y0, m0 - 1, d0 + i));
    const date = dt.toISOString().slice(0, 10);
    const dow = dt.getUTCDay();
    const month = dt.getUTCMonth() + 1;
    const shape = dow === 0 || dow === 6 ? WEEKEND : WEEKDAY;
    const winter = [12, 1, 2].includes(month) ? 1.18 : [11, 3].includes(month) ? 1.08 : 1;
    const summer = [7, 8].includes(month) ? 1 : [6, 9].includes(month) ? 0.55 : 0;
    const laundryDay = dow === 6 || dow === 3; // washer + dryer in the early evening
    for (let h = 0; h < 24; h++) {
      let kwh = 0.62 * shape[h] * winter * (0.85 + 0.3 * rand());
      if (summer && h >= 12 && h <= 21) kwh += summer * (0.6 + 0.9 * Math.sin(((h - 11) / 11) * Math.PI)) * (0.7 + 0.6 * rand());
      if (laundryDay && (h === 18 || h === 19)) kwh += 1.4;
      if (h === 20 && rand() < 0.8) kwh += 1.1; // dishwasher after dinner
      rows.push({ date, hour: h, kwh: Math.round(kwh * 1000) / 1000 });
    }
  }
  return { rows, format: "Sample data", first: rows[0].date, last: rows[rows.length - 1].date, days, trimmed: false };
}
