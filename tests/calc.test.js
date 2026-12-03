import test from "node:test";
import assert from "node:assert/strict";
import { priceAll, shiftLoad, winner, findWin } from "../js/calc.js";
import { sampleRows } from "../js/sample.js";

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

function fullMonth(ym, days, kwhPerHour) {
  const rows = [];
  for (let d = 1; d <= days; d++) for (let h = 0; h < 24; h++) rows.push({ date: `${ym}-${String(d).padStart(2, "0")}`, hour: h, kwh: kwhPerHour });
  return rows;
}

test("single hours price at the right rate", () => {
  const p = priceAll([{ date: "2026-12-02", hour: 17, kwh: 1 }]);
  near(p.tou.total, 0.189);
  near(p.ulo.total, 0.377);
  near(p.tiered.total, 0.112 * 0 + (1 * 11.2) / 100); // under the prorated threshold
});

test("tiered threshold: 1,000 kWh in winter, 600 in summer, full months", () => {
  const jan = priceAll(fullMonth("2026-01", 31, 2)); // 1,488 kWh
  near(jan.tiered.tier1.kwh, 1000);
  near(jan.tiered.total, (1000 * 11.2 + 488 * 13.2) / 100);
  const jul = priceAll(fullMonth("2026-07", 31, 2));
  near(jul.tiered.tier1.kwh, 600);
});

test("tiered threshold is prorated for partial months", () => {
  const p = priceAll(fullMonth("2026-06", 15, 5)); // 15 of 30 days, 1,800 kWh
  near(p.tiered.tier1.kwh, 300);
});

test("shifting conserves energy and never goes below the day's floor", () => {
  const { rows } = sampleRows();
  const total = rows.reduce((s, r) => s + r.kwh, 0);
  const s = shiftLoad(rows, 5);
  near(s.rows.reduce((a, r) => a + r.kwh, 0), total, 1e-6);
  assert.ok(s.moved > 0);
  assert.ok(s.rows.every((r) => r.kwh >= 0));
  // original rows are untouched
  assert.equal(rows.reduce((a, r) => a + r.kwh, 0), total);
});

test("shifting lowers ULO and TOU, leaves tiered unchanged", () => {
  const { rows } = sampleRows();
  const a = priceAll(rows), b = priceAll(shiftLoad(rows, 3).rows);
  assert.ok(b.ulo.total < a.ulo.total);
  assert.ok(b.tou.total < a.tou.total);
  near(b.tiered.total, a.tiered.total, 1e-6);
});

test("sample year: evening-heavy home, ULO loses until load moves", () => {
  const { rows } = sampleRows();
  const p = priceAll(rows);
  assert.notEqual(winner(p).plan, "ulo");
  const f = findWin(rows, "ulo", 20);
  assert.ok(f && f.perDay > 0 && f.perDay <= 20);
  assert.equal(winner(priceAll(shiftLoad(rows, f.perDay).rows)).plan, "ulo");
});

test("a flat-use home charging an EV overnight picks ULO", () => {
  const rows = sampleRows().rows.map((r) => ({ ...r, kwh: 0.5 + (r.hour >= 23 || r.hour < 3 ? 2.5 : 0) }));
  assert.equal(winner(priceAll(rows)).plan, "ulo");
});

test("the evening-heavy sample home still loses on ULO with 10 kWh of overnight EV charging added", () => {
  // ULO's 37.7¢ on-peak outweighs the overnight savings for this profile.
  const ev = sampleRows().rows.map((r) => ({ ...r, kwh: r.kwh + (r.hour >= 23 || r.hour < 3 ? 2.5 : 0) }));
  assert.notEqual(winner(priceAll(ev)).plan, "ulo");
});
