# Seat Cost Model

A one-page calculator that answers a simple question: what does an enterprise AI seat agreement cost over its term, once volume breaks, mid-term seat additions and a prepaid usage-credit pool are taken into account?

**This is an illustrative model.** Every number in it is an invented, editable default. No vendor names, no real price lists and no real contract terms appear anywhere in the code or on the page.

![The calculator with the "Just under a break" scenario loaded](docs/screenshot-summary.jpg)

![The monthly bill chart and the volume threshold table](docs/screenshot-chart.jpg)

## What it does

You enter:

- **Seat tiers** (for example Standard and Premium), each with a seat count and a monthly list price per seat.
- **Volume price breaks** for each tier. Reaching a break reprices every seat in the tier, not only the seats above the threshold.
- **Seats added mid-term**, with a start month and start day. The first, partial month is prorated.
- **A prepaid usage-credit pool**, the usage in month 1, a monthly growth rate for usage, and a multiplier for usage beyond the pool.
- **Term length** in months.

You get:

- Cost by tier and in total, for each contract year and for the full term.
- The effect of each volume threshold: the monthly cost one seat below it, the monthly cost at it, and the break-even seat count from which buying up to the threshold is cheaper than staying put.
- A month by month credit reconciliation: opening balance, usage, amount drawn from the pool, closing balance, overage billed, and the unused credit forfeited at term end.
- One chart: the monthly bill over the term, stacked by tier, with usage overage on top.

Three preset scenarios load with one click: a steady team that forfeits credit, a team sitting just under a price break, and a fast growing team that crosses a break and runs its credit pool dry.

## How the model works, in plain language

**Volume breaks reprice everything.** If the price drops from 30 to 27 at 250 seats, then 249 seats cost 249 x 30 = 7,470 a month and 250 seats cost 250 x 27 = 6,750. Adding one seat lowered the bill by 720. Because of that cliff, there is a range of seat counts just under each break where it is cheaper to buy seats you do not need. In this example 225 seats cost exactly what 250 do, so from 226 seats upward, buying up to 250 saves money. The page calls 226 the break-even seat count.

**Mid-term additions are prorated.** Seats that start on day 16 of a month are billed for days 16 to 30, which is 15 of 30 days, or half a month. From the next month on they are billed in full. If an addition takes a tier across a break, the whole tier gets the lower price from that month onward.

**Prepaid credits draw down, then overage starts.** The pool is paid for up front. Each month, usage is taken out of the pool. Once the pool is empty, further usage is billed in the month it happens at the overage multiplier. If the term ends with credit still in the pool, that credit is lost. A pool that is too small costs overage, and a pool that is too large costs forfeited credit, so the reconciliation table shows which way a scenario leans.

## Assumptions

These are the rules the model applies. Each one is marked with a `RULE:` comment in `src/model.ts`, so it can be changed in one place.

1. Volume breaks reprice all seats in the tier (a cliff, not a marginal band).
2. The price for a month is set by the seat count at the end of that month. An addition that crosses a break reprices the whole tier for that entire month and all later months.
3. Breaks are judged per tier. Seats in one tier do not count toward another tier's breaks.
4. Proration uses a 30 day month. Seats starting on day D are billed for 30 minus D plus 1 days out of 30, so the start day itself is billed.
5. Seat counts only go up during the term. There are no mid-term reductions.
6. The usage profile is a month 1 figure that changes by a fixed percentage each month.
7. Usage draws down the pool first. Usage beyond the pool is billed in the month it occurs, at usage times the overage multiplier.
8. Credit left in the pool at term end is forfeited. There is no rollover and no refund.
9. The prepaid amount is billed in full in month 1, so it lands in year 1 of the yearly breakdown.
10. Contract years are blocks of 12 months from the start of the term. The last year can be shorter.
11. Each monthly line is rounded to whole cents before it is added up.
12. No tax, no discounts beyond the volume breaks, no price uplift at anniversaries, no currency conversion. The dollar sign is a stand-in for any currency.
13. The term is limited to 120 months. The page allows up to 4 tiers, 5 breaks per tier and 6 additions per tier.

## Project layout

| Path | What it holds |
| --- | --- |
| `src/model.ts` | All of the math. Pure functions, no page code. |
| `src/model.test.ts` | Unit tests for thresholds, proration, overage, forfeiture and totals. |
| `src/presets.ts` | The three preset scenarios, all invented. |
| `src/main.ts` | Page wiring: reads inputs, calls the model, draws the results. |
| `src/chart.ts` | The stacked bar chart, drawn as SVG with no chart library. |
| `src/style.css` | Styles. |
| `wrangler.jsonc` | Cloudflare static assets config. |
| `public/_headers` | A few security headers served with the static files. |

## Run it locally

Needs Node 20 or later.

```
npm install
npm run dev
```

The dev server prints the local address (port 5183).

```
npm test
npm run build
```

`npm test` runs the unit tests. `npm run build` type checks and writes the static site to `dist/`.

## Deploy

The site is plain static files, so the simplest current path on Cloudflare is a Worker that serves static assets only, with no Worker script. `wrangler.jsonc` already points at the build output:

```jsonc
{
  "name": "seat-cost-model",
  "compatibility_date": "2026-12-01",
  "assets": { "directory": "./dist" }
}
```

There is no `main` entry because no server code runs. To deploy:

```
npm run build
npx wrangler@latest login
npx wrangler@latest deploy
```

`wrangler deploy` uploads `dist/` and publishes the site on a `workers.dev` address. A custom domain can be attached afterwards in the Cloudflare dashboard. The `_headers` file is copied into `dist/` by the build and is applied by Cloudflare automatically.

This repository has not been deployed. The steps above follow the Cloudflare Workers static assets documentation as of December 2026.

## Accessibility

- Every input has a visible label. Rows of related inputs sit inside labeled groups.
- Everything works with the keyboard alone. Adding or removing a row moves focus to a sensible place. The chart can be focused and read month by month with the arrow keys.
- Text contrast is at least 4.5 to 1 against its background, and chart colors are at least 4.5 to 1 against white.
- The layout is a single column on phones. Wide tables scroll sideways inside their own frame, with the row label kept in view.

## Authorship

The code in this repository was written by Claude Code, an AI coding tool from Anthropic, under the direction of the repository owner, who set the requirements, chose the modeling rules and reviewed the result.

## Disclaimer

This is a teaching and portfolio model. It is not pricing guidance, legal advice or financial advice, and it does not describe any real product or agreement.
