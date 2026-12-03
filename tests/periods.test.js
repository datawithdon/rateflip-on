import test from "node:test";
import assert from "node:assert/strict";
import { holidays, easter, touPeriod, uloPeriod, isOffDay, isWinter } from "../js/periods.js";

test("Easter dates", () => {
  assert.equal(easter(2026), "2026-04-05");
  assert.equal(easter(2027), "2027-03-28");
  assert.equal(easter(2025), "2025-04-20");
});

test("OEB holidays 2026 and weekend substitution", () => {
  assert.deepEqual([...holidays(2026)].sort(), ["2026-01-01", "2026-02-16", "2026-04-03", "2026-05-18", "2026-07-01", "2026-08-03", "2026-09-07", "2026-10-12", "2026-12-25", "2026-12-28"]);
  // 2027: Christmas Saturday → Mon 27, Boxing Day Sunday → Tue 28
  const h27 = holidays(2027);
  assert.ok(h27.has("2027-12-27") && h27.has("2027-12-28"));
  assert.ok(!h27.has("2027-12-25"));
  // 2028: Canada Day Saturday → Monday July 3
  assert.ok(holidays(2028).has("2028-07-03"));
  // Victoria Day 2027 is May 24 (a Monday)
  assert.ok(h27.has("2027-05-24"));
});

test("seasons", () => {
  assert.ok(isWinter("2026-11-01") && isWinter("2027-04-30"));
  assert.ok(!isWinter("2026-05-01") && !isWinter("2026-10-31"));
});

test("TOU periods, winter weekday", () => {
  const d = "2026-12-02"; // Wednesday
  assert.equal(touPeriod(d, 6), "off");
  assert.equal(touPeriod(d, 7), "on");
  assert.equal(touPeriod(d, 10), "on");
  assert.equal(touPeriod(d, 11), "mid");
  assert.equal(touPeriod(d, 16), "mid");
  assert.equal(touPeriod(d, 17), "on");
  assert.equal(touPeriod(d, 18), "on");
  assert.equal(touPeriod(d, 19), "off");
});

test("TOU periods, summer weekday flips mid and on", () => {
  const d = "2026-07-15"; // Wednesday
  assert.equal(touPeriod(d, 8), "mid");
  assert.equal(touPeriod(d, 12), "on");
  assert.equal(touPeriod(d, 18), "mid");
  assert.equal(touPeriod(d, 20), "off");
});

test("weekends and holidays are off-peak all day", () => {
  assert.ok(isOffDay("2026-12-05")); // Saturday
  assert.equal(touPeriod("2026-12-05", 18), "off");
  assert.equal(touPeriod("2026-12-28", 18), "off"); // Boxing Day substitute
  assert.equal(uloPeriod("2026-12-28", 18), "weekend");
});

test("ULO periods", () => {
  const d = "2026-12-02";
  assert.equal(uloPeriod(d, 23), "overnight");
  assert.equal(uloPeriod(d, 0), "overnight");
  assert.equal(uloPeriod(d, 6), "overnight");
  assert.equal(uloPeriod(d, 7), "mid");
  assert.equal(uloPeriod(d, 15), "mid");
  assert.equal(uloPeriod(d, 16), "on");
  assert.equal(uloPeriod(d, 20), "on");
  assert.equal(uloPeriod(d, 21), "mid");
  assert.equal(uloPeriod("2026-12-06", 12), "weekend");
  assert.equal(uloPeriod("2026-12-06", 2), "overnight");
});
