import "./tt.js";
import { h, clear } from "./dom.js";
import { RATES, PLAN_NAMES, PLAN_SHORT, PERIOD_LABELS, PERIOD_HOURS } from "./rates.js";
import { parseUsage, MAX_BYTES } from "./parse.js";
import { priceAll, winner, shiftLoad, findWin, coverage } from "./calc.js";
import { sampleRows } from "./sample.js";

if (window.top !== window.self) {
  document.body.textContent = "RateFlip ON can't run inside a frame.";
  throw new Error("framed");
}

const view = document.getElementById("view");
document.getElementById("rates-chip").textContent = "OEB prices from Nov 1, 2026";

const PLANS = ["tou", "ulo", "tiered"];
const MIN_ANNUAL_DAYS = 28;
const PRESETS = [
  { label: "Dishwasher", kwh: 1.5 },
  { label: "Washer + dryer", kwh: 3 },
  { label: "EV, ~60 km/day", kwh: 10 },
];

const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
const money2 = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
const num = new Intl.NumberFormat("en-CA", { maximumFractionDigits: 0 });
const num1 = new Intl.NumberFormat("en-CA", { maximumFractionDigits: 1 });
const cents = (dollars, kwh) => (kwh > 0 ? `${num1.format((dollars / kwh) * 100)}¢/kWh avg` : "");

let data = null; // { rows, format, first, last, days, trimmed }
let base = null; // priceAll(data.rows)
let shift = 0;
let cash = money; // formatter for plan totals

// ---------- upload screen ----------

function renderStart(error) {
  clear(view);
  const input = h("input", { type: "file", accept: ".csv,.xml,.txt,text/csv,application/xml,text/xml", class: "visually-hidden", id: "file" });
  input.addEventListener("change", () => input.files[0] && load(input.files[0]));
  const drop = h("label", { class: "drop", for: "file" },
    h("strong", {}, "Choose your Green Button file"),
    h("span", { class: "muted small" }, "CSV or XML with hourly use. Or drop it here."),
    input);
  for (const ev of ["dragenter", "dragover"]) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); });
  for (const ev of ["dragleave", "drop"]) drop.addEventListener(ev, () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); const f = e.dataTransfer?.files?.[0]; if (f) load(f); });

  view.append(...[
    h("section", { class: "intro" },
      h("h1", {}, "Which Ontario electricity plan is cheapest for your home?"),
      h("p", {}, "Load your utility's Green Button export. RateFlip ON prices every hour of your last year on Time-of-Use, Ultra-Low Overnight and Tiered at today's prices, then shows how much use you'd have to move to 11 p.m.–7 a.m. to change the answer."),
      h("p", { class: "privacy" }, "Your file is read on this device and never uploaded or stored. This page isn't allowed to make network requests at all.")),
    error ? h("p", { class: "error", role: "alert" }, error) : null,
    drop,
    h("div", { class: "row" },
      h("button", { class: "btn ghost", type: "button", onclick: () => use(sampleRows()) }, "Try a sample year instead")),
    help(),
  ].filter(Boolean));
}

function help() {
  return h("details", { class: "help" },
    h("summary", {}, "How do I get my Green Button file?"),
    h("ol", {},
      h("li", {}, "Sign in to your electric utility's website (Hydro One, Toronto Hydro, Alectra, Hydro Ottawa, Enova and most others)."),
      h("li", {}, "Look for “Green Button”, “Download My Data” or “Usage history → Export”."),
      h("li", {}, "Pick hourly (or 15-minute) data for the past 12 months. Either CSV or XML works."),
      h("li", {}, "Load the file here.")),
    h("p", { class: "muted small" }, "Daily or monthly totals won't work, because plans differ by hour of day. Less than a year works: from 4 weeks up, totals are scaled to a year as an estimate. A full year is the most reliable, because use changes with the seasons."));
}

async function load(file) {
  if (file.size > MAX_BYTES) return renderStart("That file is over 60 MB. Export a single year of hourly data instead.");
  view.setAttribute("aria-busy", "true");
  try {
    use(parseUsage(await file.text()));
  } catch (e) {
    renderStart(e instanceof Error ? e.message : "Couldn't read that file.");
  } finally {
    view.removeAttribute("aria-busy");
  }
}

function use(d) {
  data = d;
  base = priceAll(d.rows);
  shift = 0;
  renderResults();
  view.focus();
}

// ---------- results ----------

function renderResults() {
  clear(view);
  const cov = coverage(data.rows);
  // Under 4 weeks there's too little to scale to a year (one weekend or one
  // heat wave would dominate), so show the totals for just those days.
  const short = data.days < MIN_ANNUAL_DAYS;
  cash = short ? money2 : money; // short periods are only a few dollars: show cents
  const scale = !short && data.days < 360 ? 365 / data.days : 1;
  const w = winner(base);
  const [best, second, third] = w.ranked;
  const caveat = short
    ? `This file covers only ${num.format(data.days)} day${data.days === 1 ? "" : "s"}, too few to judge a whole year, so the totals below are for those days only. Load at least ${MIN_ANNUAL_DAYS} days, ideally a full year, for a reliable answer.`
    : scale > 1
      ? `Yearly totals are estimated from ${num.format(data.days)} days. Use changes with the seasons (summer air conditioning, winter heating), so a full year of data gives a more reliable answer.`
      : null;

  view.append(...[
    h("div", { class: "row spread" },
      h("p", { class: "muted small" },
        `${data.format}: ${fmtDate(data.first)} to ${fmtDate(data.last)}, ${num.format(data.days)} days, ${num.format(base.kwh)} kWh.`,
        data.trimmed ? " Only the latest 365 days are used." : "",
        cov.ratio < 0.97 ? ` ${num.format(cov.expected - cov.hours)} hourly readings are missing, so totals are a little low.` : ""),
      h("button", { class: "btn ghost small", type: "button", onclick: () => { data = base = null; renderStart(); } }, "Load another file")),
    caveat ? h("p", { class: `caveat${short ? " strong" : ""}`, role: short ? "alert" : null }, caveat) : null,
    h("section", { class: "verdict", "aria-live": "polite" },
      h("h1", {}, short ? `${PLAN_NAMES[best[0]]} was cheapest for these ${num.format(data.days)} days` : `${PLAN_NAMES[best[0]]} is cheapest for you`),
      h("p", {},
        `It would have cost ${cash.format(best[1] * scale)}${scale > 1 ? " a year (estimated)" : short ? " over those days" : ""} for electricity, `,
        `${cash.format((second[1] - best[1]) * scale)} less than ${PLAN_NAMES[second[0]]} and `,
        `${cash.format((third[1] - best[1]) * scale)} less than ${PLAN_NAMES[third[0]]}.`)),
    h("div", { class: "plans" }, PLANS.map((p) => planCard(p, base, scale, p === best[0]))),
    whatIf(scale),
    monthsTable(),
    h("p", { class: "muted small note" },
      `These are the electricity charges only. Delivery and regulatory charges are the same on every plan. On your bill, HST (${RATES.hstPercent}%) is added and the Ontario Electricity Rebate (${RATES.oerPercent}%) taken off, so multiply any difference by about ${(1 + RATES.hstPercent / 100 - RATES.oerPercent / 100).toFixed(2)}. `,
      "Prices are today's, applied to all of last year's hours. Retailer contracts aren't covered."),
  ].filter(Boolean));
}

function planCard(plan, p, scale, isBest) {
  const total = p[plan].total;
  let lines;
  if (plan === "tiered") {
    lines = [
      ["Lower price", p.tiered.tier1, RATES.tiered.tier1, `First ${num.format(RATES.tiered.winterThreshold)} kWh a month in winter, ${num.format(RATES.tiered.summerThreshold)} in summer`],
      ["Higher price", p.tiered.tier2, RATES.tiered.tier2, "Everything above that"],
    ];
  } else {
    lines = Object.keys(PERIOD_LABELS[plan]).map((k) => [PERIOD_LABELS[plan][k], p[plan].periods[k], RATES[plan][k], PERIOD_HOURS[plan][k]]);
  }
  return h("article", { class: `card plan${isBest ? " best" : ""}` },
    h("div", { class: "card-head" }, h("h2", {}, PLAN_NAMES[plan]), isBest ? h("span", { class: "chip good" }, "Cheapest") : null),
    h("p", { class: "big" }, cash.format(total * scale), scale > 1 ? h("span", { class: "muted small" }, " /yr est.") : null),
    h("p", { class: "muted small" }, cents(total, p.kwh)),
    h("table", { class: "periods" },
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Period"), h("th", { scope: "col", class: "num" }, "kWh"), h("th", { scope: "col", class: "num" }, "Cost"))),
      h("tbody", {}, lines.map(([label, v, price, hours]) => h("tr", {},
        h("th", { scope: "row", title: hours }, label, h("span", { class: "muted small" }, ` ${price}¢`)),
        h("td", { class: "num" }, `${num.format(v.kwh * scale)}`),
        h("td", { class: "num" }, cash.format(v.cost * scale)))))));
}

// ---------- what-if ----------

function whatIf(scale) {
  const out = h("div", { class: "whatif-out", "aria-live": "polite" });
  const value = h("output", { for: "shift", class: "shift-val" });
  const slider = h("input", { type: "range", id: "shift", min: "0", max: "20", step: "0.5", value: String(shift), "aria-describedby": "shift-help" });
  const update = () => {
    shift = Number(slider.value);
    value.textContent = `${num1.format(shift)} kWh/day`;
    renderShift(out, scale);
  };
  slider.addEventListener("input", update);
  const presets = h("div", { class: "row" },
    h("span", { class: "muted small" }, "Add:"),
    PRESETS.map((pr) => h("button", { type: "button", class: "btn ghost small", onclick: () => { slider.value = String(Math.min(20, shift + pr.kwh)); update(); } }, `${pr.label} (${pr.kwh} kWh)`)),
    h("button", { type: "button", class: "btn ghost small", onclick: () => { slider.value = "0"; update(); } }, "Reset"));

  const flipUlo = findWin(data.rows, "ulo", 20);
  const flipTou = findWin(data.rows, "tou", 20);
  const flips = h("ul", { class: "flips" },
    flipLine("Ultra-Low Overnight", flipUlo),
    flipLine("Time-of-Use", flipTou));

  const section = h("section", { class: "card whatif" },
    h("h2", {}, "What if you ran more at night?"),
    h("p", { class: "muted small", id: "shift-help" }, "Moves this much of each day's use out of the priciest daytime hours into 11 p.m.–7 a.m., using delay-start or a charging timer. Each hour keeps at least the day's lowest reading (fridge, furnace fan), so a low-use day may move less."),
    h("label", { class: "slider", for: "shift" }, h("span", {}, "Move per day"), slider, value),
    presets,
    out,
    h("h3", {}, "Where the answer flips"),
    flips);
  update();
  return section;
}

function flipLine(name, f) {
  if (!f) return h("li", {}, `${name} doesn't become cheapest even moving 20 kWh a day.`);
  if (f.perDay === 0) return h("li", {}, `${name} is already cheapest.`);
  return h("li", {}, h("strong", {}, name), ` becomes cheapest if you move ${num1.format(f.perDay)} kWh a day overnight.`);
}

function renderShift(out, scale) {
  clear(out);
  if (shift === 0) {
    out.append(h("p", { class: "muted small" }, "Slide or tap a preset to see the new totals."));
    return;
  }
  const s = shiftLoad(data.rows, shift);
  const p = priceAll(s.rows);
  const w = winner(p).plan;
  const avg = s.days ? s.moved / data.days : 0;
  out.append(...[
    h("div", { class: "scroll" }, h("table", { class: "shift-table" },
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Plan"), h("th", { scope: "col", class: "num" }, "Now"), h("th", { scope: "col", class: "num" }, "After moving"), h("th", { scope: "col", class: "num" }, "Change"))),
      h("tbody", {}, PLANS.map((pl) => {
        const d = (p[pl].total - base[pl].total) * scale;
        return h("tr", { class: pl === w ? "best" : "" },
          h("th", { scope: "row" }, h("abbr", { title: PLAN_NAMES[pl] }, PLAN_SHORT[pl]), pl === w ? h("span", { class: "chip good" }, "Cheapest") : null),
          h("td", { class: "num" }, cash.format(base[pl].total * scale)),
          h("td", { class: "num" }, cash.format(p[pl].total * scale)),
          h("td", { class: `num ${d < -0.5 ? "good-t" : ""}` }, Math.abs(d) < 0.5 ? "no change" : d < 0 ? `saves ${cash.format(-d)}` : `+${cash.format(d)}`));
      })))),
    avg < shift * 0.95 ? h("p", { class: "muted small" }, `On average only ${num1.format(avg)} kWh a day could move, since some days don't use that much outside the overnight hours.`) : null,
  ].filter(Boolean));
}

// ---------- months ----------

function monthsTable() {
  return h("details", { class: "help" },
    h("summary", {}, "Month by month"),
    h("p", { class: "muted small" }, "TOU = Time-of-Use, ULO = Ultra-Low Overnight. The cheapest plan each month is in green."),
    h("div", { class: "scroll" },
      h("table", { class: "months" },
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Month"), h("th", { scope: "col", class: "num" }, "kWh"), PLANS.map((p) => h("th", { scope: "col", class: "num" }, h("abbr", { title: PLAN_NAMES[p] }, PLAN_SHORT[p]))))),
        h("tbody", {}, base.months.map((m) => {
          const lo = Math.min(m.tou, m.ulo, m.tiered);
          return h("tr", {},
            h("th", { scope: "row", class: "nowrap" }, fmtMonth(m.month), m.days < 28 ? h("span", { class: "muted small" }, ` (${m.days} days)`) : null),
            h("td", { class: "num" }, num.format(m.kwh)),
            PLANS.map((p) => h("td", { class: `num${Math.abs(m[p] - lo) < 0.005 ? " low" : ""}` }, money2.format(m[p]))));
        })))));
}

function fmtDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-CA", { timeZone: "UTC", year: "numeric", month: "short", day: "numeric" });
}
function fmtMonth(ym) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-CA", { timeZone: "UTC", year: "numeric", month: "short" });
}

renderStart();

if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
