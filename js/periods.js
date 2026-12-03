// Which price period an hour falls in, for Time-of-Use and Ultra-Low Overnight.
// All dates here are Ontario local calendar dates: "YYYY-MM-DD" strings, and
// `hour` is the local hour the reading starts in (0–23).

const holidayCache = new Map();

export function weekday(date) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
}

function iso(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toISOString().slice(0, 10);
}

function addDays(date, n) {
  const [y, m, d] = date.split("-").map(Number);
  return iso(y, m, d + n);
}

// nth weekday (0 = Sunday) of a month; n = -1 means the last one.
function nthWeekday(y, m, dow, n) {
  if (n > 0) {
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    return iso(y, m, 1 + ((dow - first + 7) % 7) + (n - 1) * 7);
  }
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const last = new Date(Date.UTC(y, m - 1, lastDay)).getUTCDay();
  return iso(y, m, lastDay - ((last - dow + 7) % 7));
}

// Gregorian Easter Sunday (anonymous Gregorian algorithm).
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(y, month, day);
}

// The ten holidays the OEB prices at off-peak all day. A fixed-date holiday that
// lands on a weekend moves to the next weekday that isn't already a holiday
// (so Christmas on a Saturday gives Monday the 27th, and Boxing Day Tuesday the 28th).
export function holidays(y) {
  if (holidayCache.has(y)) return holidayCache.get(y);
  const set = new Set([
    nthWeekday(y, 2, 1, 3), // Family Day: third Monday of February
    addDays(easter(y), -2), // Good Friday
    victoriaDay(y), // Victoria Day
    nthWeekday(y, 8, 1, 1), // Civic Holiday: first Monday of August
    nthWeekday(y, 9, 1, 1), // Labour Day
    nthWeekday(y, 10, 1, 2), // Thanksgiving: second Monday of October
  ]);
  for (const [m, d] of [[1, 1], [7, 1], [12, 25], [12, 26]]) {
    let day = iso(y, m, d);
    const dow = weekday(day);
    if (dow === 0 || dow === 6) {
      do day = addDays(day, 1); while ([0, 6].includes(weekday(day)) || set.has(day));
    }
    set.add(day);
  }
  holidayCache.set(y, set);
  return set;
}

// Victoria Day: the Monday before May 25.
function victoriaDay(y) {
  const may24 = new Date(Date.UTC(y, 4, 24)).getUTCDay();
  return iso(y, 5, 24 - ((may24 - 1 + 7) % 7));
}

export function isOffDay(date) {
  const dow = weekday(date);
  return dow === 0 || dow === 6 || holidays(Number(date.slice(0, 4))).has(date);
}

// Winter runs November 1 to April 30.
export function isWinter(date) {
  const m = Number(date.slice(5, 7));
  return m >= 11 || m <= 4;
}

export function touPeriod(date, hour) {
  if (isOffDay(date) || hour < 7 || hour >= 19) return "off";
  const peakBlock = (hour >= 7 && hour < 11) || (hour >= 17 && hour < 19);
  if (isWinter(date)) return peakBlock ? "on" : "mid";
  return peakBlock ? "mid" : "on";
}

export function uloPeriod(date, hour) {
  if (hour >= 23 || hour < 7) return "overnight";
  if (isOffDay(date)) return "weekend";
  if (hour >= 16 && hour < 21) return "on";
  return "mid";
}
