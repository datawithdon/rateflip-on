# RateFlip ON

**Which Ontario electricity price plan is cheapest for *your* home?**

Load the Green Button export from your utility. RateFlip ON prices every hour of your last year on the three Regulated Price Plan options, at today's prices:

- **Time-of-Use (TOU)**
- **Ultra-Low Overnight (ULO)**
- **Tiered**

It then shows what happens if you move some use (dishwasher, laundry, EV charging) to 11 p.m.–7 a.m., and how many kWh a day you'd need to move before a different plan wins.

Live: https://datawithdon.github.io/rateflip-on/

## Why

The OEB and utility calculators work from a typical household profile or numbers you type in. ULO's spread is huge (3.7¢ overnight vs 37.7¢ on weekday evenings), so whether it pays depends on *when* your home uses power, not just how much. Your smart-meter data answers that directly.

## Privacy

The file is read and processed in your browser. Nothing is uploaded or saved. The page's Content-Security-Policy blocks all network requests (`connect-src 'none'`). See [SECURITY.md](SECURITY.md).

## Prices used

Ontario Energy Board RPP prices effective **November 1, 2026** (to October 31, 2027), in `js/rates.js`:

| Plan | Period | ¢/kWh |
|---|---|---|
| TOU | Off-peak (weekdays 7 p.m.–7 a.m., weekends, holidays) | 9.1 |
| TOU | Mid-peak | 14.6 |
| TOU | On-peak (winter 7–11 a.m. & 5–7 p.m., summer 11 a.m.–5 p.m.) | 18.9 |
| ULO | Ultra-low overnight (every day 11 p.m.–7 a.m.) | 3.7 |
| ULO | Weekend off-peak (weekends/holidays 7 a.m.–11 p.m.) | 9.1 |
| ULO | Mid-peak (weekdays 7 a.m.–4 p.m., 9–11 p.m.) | 14.6 |
| ULO | On-peak (weekdays 4–9 p.m.) | 37.7 |
| Tiered | First 1,000 kWh/month (winter) or 600 (summer) | 11.2 |
| Tiered | Above that | 13.2 |

Winter is November 1 – April 30. The ten OEB holidays are priced as weekends; a fixed-date holiday on a weekend moves to the next weekday.

When the OEB publishes new prices (each November 1), update `js/rates.js`.

## What it doesn't do

- Costs are the **electricity line only**. Delivery and regulatory charges don't change between these plans. HST and the 15.7% Ontario Electricity Rebate scale all three about equally (×0.97).
- Today's prices are applied to all of last year's hours.
- Retailer fixed-price contracts aren't compared.
- Tiered thresholds are applied per calendar month; your utility applies them per billing period.

## Supported files

- Green Button **XML** (ESPI), hourly or 15-minute readings, Wh or kWh with any power-of-ten multiplier. Times are converted to Ontario time.
- Utility **CSV** exports with a header row: a date (or start date-time) column, an optional time / hour / hour-ending column, and a kWh (or Wh) column. Day-first dates, 12-hour clocks, hour-ending 1–24 and decimal commas are detected.
- Daily or monthly totals are rejected, because they can't be priced by time of day.
- Only the latest 365 days are used. Files with 4 weeks or more are scaled to a yearly estimate; shorter files show totals for just those days, with a warning.

## Deploy with security headers (Cloudflare Pages)

GitHub Pages can't send HTTP headers and shares one origin across all `datawithdon.github.io` apps. For real headers and an origin of its own:

1. In the Cloudflare dashboard: **Workers & Pages → Create → Pages → Connect to Git**, and give the Cloudflare GitHub app access to **this repository only**.
2. Pick `rateflip-on`, production branch `main`. Framework preset **None**, build command **empty**, build output directory **`/`**.
3. Deploy. The site is at `https://rateflip-on.pages.dev` and redeploys on every push. `_headers` is applied automatically.

## Run locally

```sh
npm start   # python3 -m http.server on 127.0.0.1:8000
npm test    # node --test
```

No build step and no dependencies.

## Disclaimer

Estimates, not a bill. Not affiliated with the Ontario Energy Board or any utility. The sample year is synthetic.

## License

MIT
