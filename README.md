# SAM Seat Calculator

A one-page calculator that answers a simple question: what does an enterprise AI seat agreement cost over its term, once volume breaks, mid-term seat additions and a prepaid usage-credit pool are taken into account?

**Try it live: https://sam-seat-calculator.cfray.workers.dev**

**This is an illustrative model.** Every number in it is an invented, editable default. No real vendor names, no real price lists and no real contract terms appear anywhere in the code or on the page. Larkfield Group and Ostrava AI, which appear in the first preset, are fictional.

The calculator is part of the SAM family, a set of linked software asset management demos that share one fictional company, Larkfield Group. It is the zero-install front door to the family: a single static page with nothing to set up. Its spending cap panel uses the same seat rules as the AI licensing view in SAM Runway, the family's renewals dashboard.

![The calculator with the Larkfield Group scenario loaded](docs/screenshot-summary.jpg)

![The spending cap panel](docs/screenshot-spending-cap.jpg)

![The monthly bill chart and the volume threshold table](docs/screenshot-chart.jpg)

## What it does

You enter:

- **Seat tiers** (for example Standard and Premium), each with a seat count and a monthly list price per seat.
- **Volume price breaks** for each tier. Reaching a break reprices every seat in the tier, not only the seats above the threshold.
- **Seats added mid-term**, with a start month and start day. The first, partial month is prorated.
- **A prepaid usage-credit pool**, the usage in month 1, a monthly growth rate for usage, and a multiplier for usage beyond the pool.
- **Term length** in months.
- **Spending cap settings**: the cap, the percent of the cap that triggers a change order, the amount invoiced to date, seats already invoiced per tier, days left to term end, optional extra usage, and a waste check (seats on disabled accounts and people holding two licenses).

You get:

- A spending cap panel: monthly run rate, projected spend at term end, room under the cap, room before a change order, a flag when either runs out, and the cost that the waste check could recover.
- Cost by tier and in total, for each contract year and for the full term.
- The effect of each volume threshold: the monthly cost one seat below it, the monthly cost at it, and the break-even seat count from which buying up to the threshold is cheaper than staying put.
- A month by month credit reconciliation: opening balance, usage, amount drawn from the pool, closing balance, overage billed, and the unused credit forfeited at term end.
- One chart: the monthly bill over the term, stacked by tier, with usage overage on top.

Four preset scenarios load with one click: Larkfield Group, the shared fictional company of the SAM family, then a steady team that forfeits credit, a team sitting just under a price break, and a fast growing team that crosses a break and runs its credit pool dry.

## How the model works, in plain language

**Volume breaks reprice everything.** If the price drops from 30 to 27 at 250 seats, then 249 seats cost 249 x 30 = 7,470 a month and 250 seats cost 250 x 27 = 6,750. Adding one seat lowered the bill by 720. Because of that cliff, there is a range of seat counts just under each break where it is cheaper to buy seats you do not need. In this example 225 seats cost exactly what 250 do, so from 226 seats upward, buying up to 250 saves money. The page calls 226 the break-even seat count.

**Mid-term additions are prorated.** Seats that start on day 16 of a month are billed for days 16 to 30, which is 15 of 30 days, or half a month. From the next month on they are billed in full. If an addition takes a tier across a break, the whole tier gets the lower price from that month onward.

**Prepaid credits draw down, then overage starts.** The pool is paid for up front. Each month, usage is taken out of the pool. Once the pool is empty, further usage is billed in the month it happens at the overage multiplier. If the term ends with credit still in the pool, that credit is lost. A pool that is too small costs overage, and a pool that is too large costs forfeited credit, so the reconciliation table shows which way a scenario leans.

**The spending cap panel projects where spend will land.** It starts from what has been invoiced so far. Seats in use beyond the invoiced count are treated as added mid-term and billed upfront through the end of the term. Add any extra usage and you have the projection. Compare it with the cap, and with the lower point (for example 90% of the cap) where a change order has to be raised. If 50 seats at 24 a month are added with 200 days left, they cost 50 x 24 x (200 / 30.44) = 7,884.36.

## Assumptions

The page holds two sets of rules that use different conventions on purpose. Each rule is marked with a `RULE:` comment in `src/model.ts`, so it can be changed in one place.

### Cost model (volume breaks, monthly proration, prepaid credits)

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

### Spending cap projection (the SAM Runway seat rules)

These live in their own section at the end of `src/model.ts` and do not change the cost model above.

1. Monthly run rate is the sum over tiers of seats times monthly rate.
2. Seats added mid-term are billed upfront through the term end, prorated from the day they are added: added seats x rate x (days from add date to term end / 30.44).
3. Projection to term end is the amount invoiced to date, plus the upfront cost of seats added beyond the invoiced seat counts, plus optional extra usage.
4. Room under the cap is the cap minus the projection. Room before a change order is the cap times the trigger percent, minus the projection. A flag is raised when either is negative. Landing exactly on a limit does not raise it.
5. The waste check prices a seat on a disabled account at the average rate across all seats, because the input does not say which tier it is in. A person holding two licenses is assumed to keep the dearer one, so the recoverable license is priced at the lowest tier rate. Term-remaining cost is the monthly cost times days left / 30.44.
6. One add date applies to all added seats. The same days figure is used as the time left in the term for the waste check.
7. The monthly rate for a tier is the price it pays today for its starting seat count, which is the list price unless a volume break already applies.

### Where the two conventions differ

| Topic | Cost model | Spending cap projection |
| --- | --- | --- |
| Length of a month | 30 days | 30.44 days (average month) |
| Seats added mid-term | Billed month by month, first month prorated | Billed once, upfront, through term end |
| Volume breaks | Reprice the tier when crossed | Not applied to future months |
| Prepaid credit pool | Drawn down, overage billed, remainder forfeited | Not included. Extra usage is a single optional amount |
| Starting point | Day one of the term | What has been invoiced to date |

### The Larkfield Group preset

The tier names, monthly rates, seat counts, spending cap and change-order trigger come from the SAM family's shared demo company, copied into `src/company.ts`. The price breaks, credit pool, invoiced seat counts, invoiced amount, days left and waste counts are invented for this page only.

## Project layout

| Path | What it holds |
| --- | --- |
| `src/model.ts` | All of the math. Pure functions, no page code. The spending cap projection is a separate section at the end. |
| `src/model.test.ts` | Unit tests for thresholds, proration, overage, forfeiture, totals and the spending cap projection. |
| `src/presets.ts` | The four preset scenarios, all invented. |
| `src/company.ts` | The fictional company shared across the SAM family. |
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
  "name": "sam-seat-calculator",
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

The live copy at https://sam-seat-calculator.cfray.workers.dev was deployed with exactly these steps on 2026-12-07. The security headers in `_headers` (`nosniff`, `X-Frame-Options: DENY`, `no-referrer`) were checked on the live site after the deploy.

## Accessibility

- Every input has a visible label. Rows of related inputs sit inside labeled groups.
- Everything works with the keyboard alone. Adding or removing a row moves focus to a sensible place. The chart can be focused and read month by month with the arrow keys.
- Text contrast is at least 4.5 to 1 against its background, and chart colors are at least 4.5 to 1 against white.
- The layout is a single column on phones. Wide tables scroll sideways inside their own frame, with the row label kept in view.

## Authorship

The code in this repository was written by Claude Code, an AI coding tool from Anthropic, under the direction of Connor Fray, who set the requirements, chose the modeling rules and reviewed the result.

## Disclaimer

This is a teaching and portfolio model. It is not pricing guidance, legal advice or financial advice, and it does not describe any real product or agreement.

## License

MIT, copyright Connor Fray. See [LICENSE](LICENSE).
