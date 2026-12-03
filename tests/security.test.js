import test from "node:test";
import assert from "node:assert/strict";
import { parseUsage, parseTime, parseDateTime, toLocal, elements } from "../js/parse.js";

// Crafted files must not freeze the tab. Each case was quadratic before the fix
// (an 80 KB field took 2–6 s; a 60 MB file would take hours). Budgets are generous.
function fast(name, fn, ms = 1500) {
  test(`linear time: ${name}`, () => {
    const t = performance.now();
    try { fn(); } catch { /* rejecting the file is fine; hanging is not */ }
    const took = performance.now() - t;
    assert.ok(took < ms, `${name} took ${took.toFixed(0)} ms`);
  });
}

const MB = 1024 * 1024;
const spaces = " ".repeat(4 * MB);
fast("CSV value cell full of spaces", () => parseUsage(`Date,Time,kWh\n2026-01-01,01:00,1${spaces}x\n`));
fast("CSV date cell full of spaces", () => parseUsage(`Date,Time,kWh\n2026${spaces}x,01:00,1\n`));
fast("parseTime on a huge string", () => parseTime(`1${spaces}x`));
fast("parseDateTime on a huge string", () => parseDateTime(`2026-01-01${spaces}x`));
fast("XML with 1M unclosed IntervalReading tags", () => parseUsage("<feed>" + "<IntervalReading>".repeat(1_000_000)));
fast("XML with 1M unclosed ReadingType tags", () => parseUsage("<feed>" + "<ReadingType>".repeat(1_000_000)));
fast("XML value full of spaces", () => parseUsage(`<feed><IntervalReading><value>1${spaces}x</value><start>1767243600</start></IntervalReading></feed>`));
fast("XML 1M tiny well-formed readings", () => parseUsage("<feed>" + "<IntervalReading><timePeriod><duration>900</duration><start>1767243600</start></timePeriod><value>1</value></IntervalReading>".repeat(200_000) + "</feed>"), 3000);
fast("CSV 4 MB single line", () => parseUsage("Date,Time,kWh\n" + "1,".repeat(2 * MB)));

test("elements() skips oversized blocks and stops at an unclosed tag", () => {
  const big = "x".repeat(10000);
  assert.deepEqual([...elements(`<a>1</a><a>${big}</a><a>2</a><a>3`, "a")], ["1", "2"]);
  assert.deepEqual([...elements(`<p:a x="1">ok</p:a>`, "a")], ["ok"]);
});

test("impossible dates are rejected", () => {
  assert.equal(parseDateTime("2026-02-31 01:00"), null);
  assert.equal(parseDateTime("2026-02-29 01:00"), null);
  assert.ok(parseDateTime("2028-02-29 01:00"));
  assert.equal(parseDateTime("2026-04-31"), null);
  assert.throws(() => parseUsage("Date,Time,kWh\n2026-02-31,01:00,1\n"), /no hourly readings/);
});

test("out-of-range XML timestamps are skipped, not thrown", () => {
  assert.equal(toLocal(99999999999999999), null);
  assert.equal(toLocal(0), null);
  assert.equal(toLocal(1.5e9 + 0.5), null);
  const xml = (start) => `<feed><IntervalReading><timePeriod><duration>3600</duration><start>${start}</start></timePeriod><value>5</value></IntervalReading></feed>`;
  assert.throws(() => parseUsage(xml("99999999999999999")), /No hourly readings/);
  assert.throws(() => parseUsage(xml("")), /No hourly readings/);
  assert.throws(() => parseUsage(xml("-1")), /No hourly readings/);
});

test("hostile numbers can't produce Infinity, NaN or negative usage", () => {
  const csv = "Date,Time,kWh\n2026-01-01,01:00,1e400\n2026-01-01,02:00,NaN\n2026-01-01,03:00,-5\n2026-01-01,04:00,Infinity\n2026-01-01,05:00,0.5\n";
  const r = parseUsage(csv);
  assert.deepEqual(r.rows.map((x) => x.kwh), [0.5]);
  const xml = `<feed><ReadingType><uom>72</uom><powerOfTenMultiplier>999</powerOfTenMultiplier></ReadingType><IntervalReading><start>1767243600</start><value>1</value></IntervalReading></feed>`;
  // The multiplier is clamped to 10^9, which makes 1 Wh a million kWh: implausible, so dropped.
  assert.throws(() => parseUsage(xml), /No usable readings/);
});

test("markup in a CSV is treated as data, never as a tag", () => {
  const r = parseUsage('Date,Time,kWh\n"<img src=x onerror=alert(1)>",01:00,1\n2026-01-01,01:00,1\n');
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].date, "2026-01-01");
});
