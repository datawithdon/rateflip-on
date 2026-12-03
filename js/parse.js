// Reads Green Button usage exports (ESPI XML or a utility's CSV) into hourly kWh.
// Everything here is pure, so it runs the same in the browser and under node --test.
// File content is untrusted: values are parsed strictly and junk rows are skipped.

export const MAX_BYTES = 60 * 1024 * 1024;
const TZ = "America/Toronto";

const localFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
});

// Readings must fall in this window (2000-01-01 to 2100-01-01 UTC).
const MIN_EPOCH = 946684800, MAX_EPOCH = 4102444800;

// Every regex below runs only on strings capped at these lengths, so a crafted
// file can't make one backtrack for minutes (ReDoS).
const MAX_LINE = 4096; // CSV line
const MAX_FIELD = 64; // date, time or number field
const MAX_BLOCK = 4096; // one XML IntervalReading / ReadingType element

// UTC epoch seconds → Ontario local { date: "YYYY-MM-DD", hour }, or null if out of range.
export function toLocal(epochSeconds) {
  if (!Number.isInteger(epochSeconds) || epochSeconds < MIN_EPOCH || epochSeconds >= MAX_EPOCH) return null;
  const parts = Object.fromEntries(localFmt.formatToParts(new Date(epochSeconds * 1000)).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

export function parseUsage(text) {
  if (typeof text !== "string" || !text.trim()) throw new Error("The file is empty.");
  const head = text.slice(0, 2000).replace(/^\uFEFF/, "").trimStart();
  return head.startsWith("<") ? parseXml(text) : parseCsv(text);
}

// ---------- ESPI / Green Button XML ----------

// Yields the inner text of each <name>…</name> element (any namespace prefix).
// One forward pass: open and close tags are found with sticky-free global regexes
// whose lastIndex only moves forward, so the work is linear in the file size.
// Elements longer than MAX_BLOCK are skipped.
export function* elements(text, name) {
  const open = new RegExp(`<(?:[\\w-]{1,32}:)?${name}\\b[^>]{0,512}>`, "g");
  const close = new RegExp(`</(?:[\\w-]{1,32}:)?${name}>`, "g");
  for (;;) {
    const o = open.exec(text);
    if (!o) return;
    close.lastIndex = open.lastIndex;
    const c = close.exec(text);
    if (!c) return; // no closing tag anywhere after this point: nothing more to read
    if (c.index - open.lastIndex <= MAX_BLOCK) yield text.slice(open.lastIndex, c.index);
    open.lastIndex = close.lastIndex;
  }
}

// Text of the first <name>…</name> in a (short) block, trimmed. Bounded quantifiers only.
function tagValue(block, name) {
  const m = new RegExp(`<(?:[\\w-]{1,32}:)?${name}\\b[^>]{0,256}>([^<]{0,${MAX_FIELD}})</`).exec(block);
  return m ? m[1].trim() : null;
}

export function parseXml(text) {
  // ReadingType: unit (72 = Wh, 169 = kWh in some exports) and power-of-ten multiplier.
  const types = [];
  for (const block of elements(text, "ReadingType")) {
    types.push({
      uom: Number(tagValue(block, "uom") ?? 72),
      mult: Number(tagValue(block, "powerOfTenMultiplier") ?? 0),
      flow: Number(tagValue(block, "flowDirection") ?? 1),
    });
    if (types.length >= 50) break;
  }
  const usable = types.filter((t) => t.flow === 1 || !Number.isFinite(t.flow));
  const rt = usable[0] || types[0] || { uom: 72, mult: 0 };
  if (types.length && rt.uom !== 72 && rt.uom !== 169) throw new Error("This Green Button file doesn't hold electricity use in Wh or kWh.");
  const toKwh = (rt.uom === 169 ? 1 : 1 / 1000) * 10 ** (Number.isFinite(rt.mult) ? Math.max(-9, Math.min(9, Math.trunc(rt.mult))) : 0);

  const acc = new Map();
  let readings = 0;
  for (const block of elements(text, "IntervalReading")) {
    const startText = tagValue(block, "start"), valueText = tagValue(block, "value");
    if (!startText || !valueText) continue;
    const start = Number(startText);
    const duration = Number(tagValue(block, "duration") ?? 3600);
    const value = Number(valueText);
    if (!Number.isFinite(value) || value < 0) continue;
    if (!(duration > 0 && duration <= 3600)) continue; // daily/monthly totals can't be priced by hour
    const at = toLocal(start);
    if (!at) continue;
    add(acc, at, value * toKwh);
    readings++;
  }
  if (!readings) throw new Error("No hourly readings found in this XML file. Is it a Green Button usage export?");
  return finish(acc, "Green Button XML");
}

// ---------- CSV ----------

export function splitCsvLine(line) {
  const out = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { out.push(cur.trim()); cur = ""; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

// Returns { y, m, d, hour|null, minute } or null. `order` resolves a/b/yyyy dates.
export function parseDateTime(s, order = "mdy") {
  s = String(s).trim();
  if (!s || s.length > MAX_FIELD) return null;
  // Drop a range's end: "2026-01-01 00:00 to 2026-01-01 01:00", "00:00 - 01:00".
  s = s.split(/\s+(?:to|-|–)\s+/i)[0];
  let y, m, d, rest;
  let r;
  if ((r = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]+(.*))?$/.exec(s))) [, y, m, d, rest] = r;
  else if ((r = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[T\s]+(.*))?$/.exec(s))) {
    const [a, b] = [r[1], r[2]];
    [m, d] = order === "dmy" ? [b, a] : [a, b];
    y = r[3]; rest = r[4];
  } else if ((r = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})(?:[\s,]+(.*))?$/.exec(s)) && MONTHS[r[1].toLowerCase()]) {
    m = MONTHS[r[1].toLowerCase()]; d = r[2]; y = r[3]; rest = r[4];
  } else if ((r = /^(\d{1,2})[\s-]([A-Za-z]{3})[a-z]*[\s-](\d{4})(?:[\s,]+(.*))?$/.exec(s)) && MONTHS[r[2].toLowerCase()]) {
    d = r[1]; m = MONTHS[r[2].toLowerCase()]; y = r[3]; rest = r[4];
  } else return null;
  [y, m, d] = [Number(y), Number(m), Number(d)];
  if (y < 2000 || y > 2099 || m < 1 || m > 12 || d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null;
  const t = rest ? parseTime(rest) : null;
  return { y, m, d, hour: t ? t.hour : null, minute: t ? t.minute : 0 };
}

export function parseTime(s) {
  s = String(s).trim();
  if (!s || s.length > MAX_FIELD) return null;
  s = s.split(/\s+(?:to|-|–)\s+/i)[0];
  const r = /^(\d{1,2})(?::(\d{2}))?(?::\d{2}(?:\.\d+)?)?\s*([ap]\.?m\.?)?\s*(?:Z|[+-]\d{2}:?\d{2}|E[SD]T)?$/i.exec(s);
  if (!r) return null;
  let hour = Number(r[1]);
  const minute = r[2] ? Number(r[2]) : 0;
  if (r[3]) {
    const pm = /^p/i.test(r[3]);
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (pm ? 12 : 0);
  }
  if (hour > 24 || minute > 59) return null;
  return { hour, minute };
}

function pad(n) { return String(n).padStart(2, "0"); }

function shiftDate(y, m, d, days) {
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function parseCsv(text) {
  const lines = text.replace(/^﻿/, "").split(/\r\n|\n|\r/);
  let hi = -1, cols = null;
  for (let i = 0; i < Math.min(lines.length, 60); i++) {
    if (lines[i].length > MAX_LINE) continue;
    const cells = splitCsvLine(lines[i]).map((c) => c.toLowerCase());
    const valueIdx = cells.findIndex((c) => /kwh|\bwh\b|usage|consumption|\bvalue\b|reading|quantity/.test(c) && !/cost|\$|price|rate|charge|unit$|uom|^units?$/.test(c));
    const dateIdx = cells.findIndex((c) => /date|time|start|period|interval|day/.test(c));
    if (valueIdx >= 0 && dateIdx >= 0 && valueIdx !== dateIdx) { hi = i; cols = cells; break; }
  }
  if (hi < 0) throw new Error("Couldn't find the date and kWh columns in this CSV. Green Button exports have a header row with a date/time column and a usage (kWh) column.");

  const valueIdx = cols.findIndex((c) => /kwh/.test(c) && !/cost|\$|price|rate|charge/.test(c)) >= 0
    ? cols.findIndex((c) => /kwh/.test(c) && !/cost|\$|price|rate|charge/.test(c))
    : cols.findIndex((c) => /\bwh\b|usage|consumption|\bvalue\b|reading|quantity/.test(c) && !/cost|\$|price|rate|charge|unit$|uom|^units?$/.test(c));
  const scale = /kwh/.test(cols[valueIdx]) ? 1 : /\bwh\b/.test(cols[valueIdx]) ? 1 / 1000 : 1;
  const pick = (re) => cols.findIndex((c, i) => i !== valueIdx && re.test(c) && !/end/.test(c));
  let dateIdx = pick(/date/);
  if (dateIdx < 0) dateIdx = pick(/start/);
  if (dateIdx < 0) dateIdx = pick(/period|interval|day|^time$/);
  const timeIdx = cols.findIndex((c, i) => i !== dateIdx && i !== valueIdx && /^(start )?time$|start time|^hour|hour ending|^he$|time period|^interval$|from/.test(c) && !/end time|^to$/.test(c));
  const hourEndingHeader = timeIdx >= 0 && /ending|^he$/.test(cols[timeIdx]);

  // First pass: collect raw rows, and work out d/m/y order and hour-ending from the data.
  const raw = [];
  let maxA = 0, maxB = 0, sawZero = false, saw24 = false;
  for (let i = hi + 1; i < lines.length; i++) {
    if (!lines[i].trim() || lines[i].length > MAX_LINE) continue;
    const cells = splitCsvLine(lines[i]);
    if (String(cells[valueIdx] ?? "").length > MAX_FIELD) continue;
    let cell = String(cells[valueIdx] ?? "").replace(/\s*k?wh$/i, "").trim();
    // Hourly values are always under 1,000, so a lone comma is a decimal comma ("1,25").
    cell = /^\d+,\d+$/.test(cell) ? cell.replace(",", ".") : cell.replace(/,/g, "");
    const val = Number(cell);
    if (cell === "" || !Number.isFinite(val) || val < 0) continue;
    const ds = cells[dateIdx] ?? "";
    const slash = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{4}/.exec(ds.trim());
    if (slash) { maxA = Math.max(maxA, Number(slash[1])); maxB = Math.max(maxB, Number(slash[2])); }
    raw.push({ ds, ts: timeIdx >= 0 ? cells[timeIdx] ?? "" : "", val: val * scale });
  }
  const order = maxA > 12 && maxB <= 12 ? "dmy" : "mdy";

  const parsed = [];
  for (const r of raw) {
    const dt = parseDateTime(r.ds, order);
    if (!dt) continue;
    let hour = dt.hour, minute = dt.minute;
    if (timeIdx >= 0 && r.ts !== "") {
      const t = /^\d{1,2}$/.test(r.ts.trim()) ? { hour: Number(r.ts), minute: 0 } : parseTime(r.ts);
      if (!t) continue;
      hour = t.hour; minute = t.minute;
    }
    if (hour === null) continue; // daily totals: no hour, can't price by period
    if (hour === 0) sawZero = true;
    if (hour === 24) saw24 = true;
    parsed.push({ ...dt, hour, minute, val: r.val });
  }
  if (!parsed.length) throw new Error("This CSV has no hourly readings this app can read. Daily or monthly totals can't be priced by time of day.");
  const hourEnding = hourEndingHeader || (saw24 && !sawZero);

  const acc = new Map();
  for (const p of parsed) {
    let { y, m, d, hour } = p;
    if (hourEnding) hour -= 1;
    let date = `${y}-${pad(m)}-${pad(d)}`;
    if (hour === 24) { hour = 0; date = shiftDate(y, m, d, 1); }
    if (hour < 0 || hour > 23) continue;
    add(acc, { date, hour }, p.val);
  }
  return finish(acc, "CSV");
}

// ---------- shared ----------

function add(acc, { date, hour }, kwh) {
  const key = `${date}|${hour}`;
  acc.set(key, (acc.get(key) || 0) + kwh);
}

// Keep the most recent 365 days, sorted, as [{ date, hour, kwh }].
function finish(acc, format) {
  let rows = [...acc].map(([k, kwh]) => {
    const [date, hour] = k.split("|");
    return { date, hour: Number(hour), kwh };
  }).filter((r) => r.kwh < 1000);
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.hour - b.hour));
  if (!rows.length) throw new Error("No usable readings found.");
  const last = rows[rows.length - 1].date;
  const [y, m, d] = last.split("-").map(Number);
  const cutoff = shiftDate(y, m, d, -364);
  const trimmed = rows.length > 0 && rows[0].date < cutoff;
  if (trimmed) rows = rows.filter((r) => r.date >= cutoff);
  const days = new Set(rows.map((r) => r.date)).size;
  return { rows, format, first: rows[0].date, last, days, trimmed };
}
