// Prices a year of hourly usage on each plan, and simulates moving load to overnight.
// Input rows: [{ date: "YYYY-MM-DD", hour: 0–23, kwh }]. Money is in dollars.

import { RATES } from "./rates.js";
import { touPeriod, uloPeriod, isWinter } from "./periods.js";

function daysInMonth(ym) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function priceAll(rows, rates = RATES) {
  const tou = { total: 0, periods: { off: { kwh: 0, cost: 0 }, mid: { kwh: 0, cost: 0 }, on: { kwh: 0, cost: 0 } } };
  const ulo = { total: 0, periods: { overnight: { kwh: 0, cost: 0 }, weekend: { kwh: 0, cost: 0 }, mid: { kwh: 0, cost: 0 }, on: { kwh: 0, cost: 0 } } };
  const months = new Map(); // "YYYY-MM" → { kwh, days:Set, tou, ulo }
  let kwh = 0;

  for (const r of rows) {
    const tp = touPeriod(r.date, r.hour), up = uloPeriod(r.date, r.hour);
    const tc = (r.kwh * rates.tou[tp]) / 100, uc = (r.kwh * rates.ulo[up]) / 100;
    tou.periods[tp].kwh += r.kwh; tou.periods[tp].cost += tc; tou.total += tc;
    ulo.periods[up].kwh += r.kwh; ulo.periods[up].cost += uc; ulo.total += uc;
    kwh += r.kwh;
    const ym = r.date.slice(0, 7);
    let mo = months.get(ym);
    if (!mo) months.set(ym, (mo = { kwh: 0, days: new Set(), tou: 0, ulo: 0 }));
    mo.kwh += r.kwh; mo.days.add(r.date); mo.tou += tc; mo.ulo += uc;
  }

  // Tiered: the lower price covers a monthly threshold (1,000 kWh in winter,
  // 600 in summer), prorated when the data only covers part of a month.
  const tiered = { total: 0, tier1: { kwh: 0, cost: 0 }, tier2: { kwh: 0, cost: 0 } };
  const monthList = [];
  for (const [ym, mo] of [...months].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const full = isWinter(`${ym}-01`) ? rates.tiered.winterThreshold : rates.tiered.summerThreshold;
    const threshold = (full * mo.days.size) / daysInMonth(ym);
    const t1 = Math.min(mo.kwh, threshold), t2 = mo.kwh - t1;
    const c1 = (t1 * rates.tiered.tier1) / 100, c2 = (t2 * rates.tiered.tier2) / 100;
    tiered.tier1.kwh += t1; tiered.tier1.cost += c1;
    tiered.tier2.kwh += t2; tiered.tier2.cost += c2;
    tiered.total += c1 + c2;
    monthList.push({ month: ym, days: mo.days.size, kwh: mo.kwh, tou: mo.tou, ulo: mo.ulo, tiered: c1 + c2 });
  }

  return { kwh, tou, ulo, tiered, months: monthList };
}

export function winner(p) {
  const list = [["tou", p.tou.total], ["ulo", p.ulo.total], ["tiered", p.tiered.total]].sort((a, b) => a[1] - b[1]);
  return { plan: list[0][0], ranked: list };
}

const ULO_ORDER = { on: 4, mid: 3, weekend: 2, overnight: 0 };

// Move up to `perDay` kWh each day out of the day's priciest ULO hours and spread
// it over that day's 11 p.m.–7 a.m. hours. Each hour keeps at least the day's
// lowest hourly reading, since fridges and furnaces can't move. Returns new rows
// and how much actually moved (less than asked when a day has little to spare).
export function shiftLoad(rows, perDay) {
  const out = rows.map((r) => ({ ...r }));
  if (!(perDay > 0)) return { rows: out, moved: 0, days: 0 };
  const byDay = new Map();
  for (const r of out) {
    let list = byDay.get(r.date);
    if (!list) byDay.set(r.date, (list = []));
    list.push(r);
  }
  let moved = 0, days = 0;
  for (const [date, list] of byDay) {
    const night = list.filter((r) => uloPeriod(date, r.hour) === "overnight");
    const day = list.filter((r) => uloPeriod(date, r.hour) !== "overnight");
    if (!night.length || !day.length) continue;
    const floor = Math.min(...list.map((r) => r.kwh));
    day.sort((a, b) => ULO_ORDER[uloPeriod(date, b.hour)] - ULO_ORDER[uloPeriod(date, a.hour)] || b.kwh - a.kwh);
    let want = perDay, took = 0;
    for (const r of day) {
      if (want <= 1e-9) break;
      const take = Math.min(want, Math.max(0, r.kwh - floor));
      r.kwh -= take; want -= take; took += take;
    }
    if (took > 0) {
      for (const r of night) r.kwh += took / night.length;
      moved += took; days++;
    }
  }
  return { rows: out, moved, days };
}

// Smallest daily shift (in 0.5 kWh steps, up to `max`) that changes which plan is cheapest.
export function findFlip(rows, max = 30) {
  const base = winner(priceAll(rows)).plan;
  for (let x = 0.5; x <= max + 1e-9; x += 0.5) {
    const w = winner(priceAll(shiftLoad(rows, x).rows)).plan;
    if (w !== base) return { perDay: x, from: base, to: w };
  }
  return null;
}

// Smallest daily shift that makes a given plan the cheapest one (null if never within `max`).
export function findWin(rows, plan, max = 30) {
  if (winner(priceAll(rows)).plan === plan) return { perDay: 0 };
  for (let x = 0.5; x <= max + 1e-9; x += 0.5) {
    if (winner(priceAll(shiftLoad(rows, x).rows)).plan === plan) return { perDay: x };
  }
  return null;
}

export function coverage(rows) {
  const days = new Set(rows.map((r) => r.date)).size;
  return { days, hours: rows.length, expected: days * 24, ratio: days ? rows.length / (days * 24) : 0 };
}
