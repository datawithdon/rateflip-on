import test from "node:test";
import assert from "node:assert/strict";
import { parseUsage, toLocal, parseDateTime } from "../js/parse.js";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test("toLocal handles EST and EDT", () => {
  assert.deepEqual(toLocal(Date.UTC(2026, 0, 15, 5) / 1000), { date: "2026-01-15", hour: 0 }); // EST = UTC-5
  assert.deepEqual(toLocal(Date.UTC(2026, 6, 15, 4) / 1000), { date: "2026-07-15", hour: 0 }); // EDT = UTC-4
});

function espi(readings, { mult = 0, uom = 72, dur = 3600 } = {}) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:espi="http://naesb.org/espi">
<entry><content><espi:ReadingType><espi:flowDirection>1</espi:flowDirection><espi:powerOfTenMultiplier>${mult}</espi:powerOfTenMultiplier><espi:uom>${uom}</espi:uom></espi:ReadingType></content></entry>
<entry><content><espi:IntervalBlock>
${readings.map(([s, v]) => `<espi:IntervalReading><espi:timePeriod><espi:duration>${dur}</espi:duration><espi:start>${s}</espi:start></espi:timePeriod><espi:value>${v}</espi:value></espi:IntervalReading>`).join("\n")}
</espi:IntervalBlock></content></entry></feed>`;
}

test("ESPI XML in Wh", () => {
  const t0 = Date.UTC(2026, 0, 15, 5) / 1000; // local midnight
  const r = parseUsage(espi([[t0, 500], [t0 + 3600, 1250]]));
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rows[0], { date: "2026-01-15", hour: 0, kwh: 0.5 });
  near(r.rows[1].kwh, 1.25);
});

test("ESPI XML with multiplier and no namespace prefix, 15-minute readings summed", () => {
  const t0 = Date.UTC(2026, 6, 1, 4) / 1000;
  const xml = espi([[t0, 1], [t0 + 900, 2], [t0 + 1800, 3], [t0 + 2700, 4]], { mult: 2, dur: 900 }).replace(/espi:/g, "");
  const r = parseUsage(xml);
  assert.equal(r.rows.length, 1);
  near(r.rows[0].kwh, 1.0); // (1+2+3+4)*100 Wh
});

test("ESPI daily readings are rejected", () => {
  assert.throws(() => parseUsage(espi([[1767225600, 20000]], { dur: 86400 })), /No hourly readings/);
});

test("CSV with date, start time, kWh", () => {
  const csv = "Account,123\n\nDate,Start Time,End Time,Usage (kWh)\n2026-03-02,00:00,01:00,0.42\n2026-03-02,01:00,02:00,0.38\n2026-03-02,17:00,18:00,\"1,2\"\n";
  const r = parseUsage(csv);
  assert.equal(r.rows.length, 3);
  assert.deepEqual(r.rows[1], { date: "2026-03-02", hour: 1, kwh: 0.38 });
  assert.equal(r.rows[2].kwh, 1.2); // decimal comma
});

test("CSV with combined start datetime and 12-hour clock", () => {
  const csv = "Interval Start,Interval End,Consumption kWh\n03/02/2026 12:00 AM,03/02/2026 1:00 AM,0.5\n03/02/2026 1:00 PM,03/02/2026 2:00 PM,0.7\n";
  const r = parseUsage(csv);
  assert.deepEqual(r.rows.map((x) => [x.date, x.hour]), [["2026-03-02", 0], ["2026-03-02", 13]]);
});

test("CSV hour ending 1–24 shifts to start hours", () => {
  const rows = ["Date,Hour Ending,kWh"];
  for (let h = 1; h <= 24; h++) rows.push(`2026-02-10,${h},0.1`);
  const r = parseUsage(rows.join("\n"));
  assert.equal(r.rows.length, 24);
  assert.equal(r.rows[0].hour, 0);
  assert.equal(r.rows[23].hour, 23);
});

test("CSV day-first dates are detected from the data", () => {
  const csv = "Date,Time,Usage kWh\n25/12/2026,08:00,1\n01/12/2026,08:00,2\n";
  const r = parseUsage(csv);
  assert.deepEqual(r.rows.map((x) => x.date), ["2026-12-01", "2026-12-25"]);
});

test("CSV values in Wh and with units in cells", () => {
  const csv = "Start,Value (Wh)\n2026-05-01T10:00:00-04:00,1500\n";
  near(parseUsage(csv).rows[0].kwh, 1.5);
  const csv2 = "Start,Usage\n2026-05-01 10:00,1.5 kWh\n";
  near(parseUsage(csv2).rows[0].kwh, 1.5);
});

test("CSV with daily totals only is rejected", () => {
  assert.throws(() => parseUsage("Date,Usage (kWh)\n2026-01-01,20\n2026-01-02,22\n"), /no hourly readings/);
});

test("non-usage CSV is rejected", () => {
  assert.throws(() => parseUsage("name,email\nx,y\n"), /Couldn't find/);
  assert.throws(() => parseUsage(""), /empty/);
});

test("only the latest 365 days are kept", () => {
  const rows = ["Date,Time,kWh"];
  for (let i = 0; i < 400; i++) rows.push(`${new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10)},12:00,1`);
  const r = parseUsage(rows.join("\n"));
  assert.equal(r.days, 365);
  assert.ok(r.trimmed);
});

test("parseDateTime month names", () => {
  assert.deepEqual(parseDateTime("Mar 2, 2026 5:00 PM"), { y: 2026, m: 3, d: 2, hour: 17, minute: 0 });
});
