// Ontario Regulated Price Plan (RPP) prices, set by the Ontario Energy Board.
// Effective November 1, 2026 to October 31, 2027. Source: oeb.ca electricity
// rates page and the OEB news release of October 16, 2026.
// Prices are cents per kWh for the electricity line of the bill only.
// Delivery, regulatory charges, HST and the Ontario Electricity Rebate are left
// out because they don't depend on which of these three plans you pick.

export const RATES = Object.freeze({
  effective: "2026-11-01",
  until: "2027-10-31",
  source: "Ontario Energy Board, prices effective November 1, 2026",
  tou: Object.freeze({ off: 9.1, mid: 14.6, on: 18.9 }),
  ulo: Object.freeze({ overnight: 3.7, weekend: 9.1, mid: 14.6, on: 37.7 }),
  tiered: Object.freeze({
    tier1: 11.2,
    tier2: 13.2,
    // Residential monthly threshold for the lower price, in kWh.
    winterThreshold: 1000, // November 1 to April 30
    summerThreshold: 600, // May 1 to October 31
  }),
  oerPercent: 15.7,
  hstPercent: 13,
});

export const PLAN_NAMES = Object.freeze({ tou: "Time-of-Use", ulo: "Ultra-Low Overnight", tiered: "Tiered" });

export const PLAN_SHORT = Object.freeze({ tou: "TOU", ulo: "ULO", tiered: "Tiered" });

export const PERIOD_LABELS = Object.freeze({
  tou: { off: "Off-peak", mid: "Mid-peak", on: "On-peak" },
  ulo: { overnight: "Ultra-low overnight", weekend: "Weekend off-peak", mid: "Mid-peak", on: "On-peak" },
});

export const PERIOD_HOURS = Object.freeze({
  tou: {
    off: "Weekdays 7 p.m.–7 a.m., all day on weekends and holidays",
    mid: "Winter: weekdays 11 a.m.–5 p.m. Summer: weekdays 7–11 a.m. and 5–7 p.m.",
    on: "Winter: weekdays 7–11 a.m. and 5–7 p.m. Summer: weekdays 11 a.m.–5 p.m.",
  },
  ulo: {
    overnight: "Every day 11 p.m.–7 a.m.",
    weekend: "Weekends and holidays 7 a.m.–11 p.m.",
    mid: "Weekdays 7 a.m.–4 p.m. and 9–11 p.m.",
    on: "Weekdays 4–9 p.m.",
  },
});
