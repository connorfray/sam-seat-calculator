import "./style.css";
import { createChart, type Series } from "./chart";
import { money, num } from "./format";
import {
  AVERAGE_DAYS_PER_MONTH,
  DAYS_PER_MONTH,
  MAX_TERM_MONTHS,
  calculate,
  projectSpend,
  projectionInput,
  type CapSettings,
  type ProjectionResult,
  type Result,
  type Scenario,
} from "./model";
import { PRESETS, cloneCap, clonePreset } from "./presets";

/**
 * Page wiring only. No cost math happens in this file: it reads the inputs
 * into a Scenario, hands it to calculate() in model.ts, and draws the Result.
 */

const MAX_TIERS = 4;
const MAX_BREAKS = 5;
const MAX_ADDITIONS = 6;
// Each color has at least 4.5 to 1 contrast against the white card background.
const TIER_COLORS = ["#1d4ed8", "#0f766e", "#7c3aed", "#9d174d"];
const OVERAGE_COLOR = "#b45309";

let scenario: Scenario = clonePreset(PRESETS[0].id);
let cap: CapSettings = cloneCap(PRESETS[0].id);
let activePreset: string | null = PRESETS[0].id;
let uid = 0;

// ---------------------------------------------------------------------------
// Small DOM helpers
// ---------------------------------------------------------------------------

type Child = Node | string | number | null | false | undefined;
type Attr = string | number | boolean | ((event: Event) => void);

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, Attr> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (typeof value === "function") el.addEventListener(key.slice(2), value);
    else if (value === false) continue;
    else if (key === "class") el.className = String(value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children) {
    if (child === null || child === false || child === undefined) continue;
    el.append(typeof child === "number" ? String(child) : child);
  }
  return el;
}

function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el;
}

interface NumberOptions {
  min: number;
  max?: number;
  integer?: boolean;
  key?: string;
  hint?: string;
}

function numberField(
  label: string,
  get: () => number,
  set: (value: number) => void,
  options: NumberOptions,
): HTMLElement {
  const id = `f${++uid}`;
  const input = h("input", {
    id,
    type: "number",
    inputmode: options.integer ? "numeric" : "decimal",
    min: options.min,
    step: options.integer ? 1 : "any",
    value: get(),
  });
  if (options.max !== undefined) input.max = String(options.max);
  if (options.key) input.dataset.key = options.key;
  let hint: HTMLElement | null = null;
  if (options.hint) {
    hint = h("span", { class: "hint", id: `${id}-hint` }, options.hint);
    input.setAttribute("aria-describedby", hint.id);
  }
  input.addEventListener("input", () => {
    let value = input.valueAsNumber;
    if (!Number.isFinite(value)) value = Math.max(options.min, 0);
    if (options.integer) value = Math.floor(value);
    value = Math.max(options.min, value);
    if (options.max !== undefined) value = Math.min(options.max, value);
    set(value);
    edited();
  });
  // When the visitor leaves the field, show the value the model actually used.
  input.addEventListener("change", () => {
    input.value = String(get());
  });
  return h("div", { class: "field" }, h("label", { for: id }, label), input, hint);
}

function button(label: string, onClick: () => void, attrs: Record<string, Attr> = {}): HTMLElement {
  return h("button", { type: "button", onclick: onClick, ...attrs }, label);
}

// ---------------------------------------------------------------------------
// Presets
// ---------------------------------------------------------------------------

function renderPresets(): void {
  byId("presets").replaceChildren(
    ...PRESETS.map((preset) =>
      button(
        preset.label,
        () => {
          scenario = clonePreset(preset.id);
          cap = cloneCap(preset.id);
          activePreset = preset.id;
          renderPresets();
          renderInputs();
          renderOutputs();
        },
        { class: "preset", "aria-pressed": String(activePreset === preset.id) },
      ),
    ),
  );
  const active = PRESETS.find((p) => p.id === activePreset);
  byId("preset-summary").textContent = active
    ? active.summary
    : "Custom scenario. You have edited the inputs. Pick a scenario above to reset them.";
}

/** Called after any input changes. */
function edited(): void {
  if (activePreset !== null) {
    activePreset = null;
    renderPresets();
  }
  renderOutputs();
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

/** Rebuild the form after rows are added or removed, then restore focus. */
function structureChanged(focusKey: string): void {
  renderInputs();
  edited();
  byId("inputs").querySelector<HTMLElement>(`[data-key="${focusKey}"]`)?.focus();
}

function renderInputs(): void {
  const form = byId("inputs");
  const blocks: HTMLElement[] = [];

  blocks.push(
    h(
      "fieldset",
      {},
      h("legend", {}, "Term"),
      numberField(
        "Term length in months",
        () => scenario.termMonths,
        (v) => (scenario.termMonths = v),
        { min: 1, max: MAX_TERM_MONTHS, integer: true, hint: `1 to ${MAX_TERM_MONTHS} months.` },
      ),
    ),
  );

  scenario.tiers.forEach((tier, t) => {
    const legend = h("legend", {}, `Seat tier: ${tier.name || "unnamed"}`);
    const nameId = `f${++uid}`;
    const nameInput = h("input", {
      id: nameId,
      type: "text",
      maxlength: 24,
      autocomplete: "off",
      value: tier.name,
      "data-key": `t${t}-name`,
    });
    nameInput.addEventListener("input", () => {
      tier.name = nameInput.value.trim();
      legend.textContent = `Seat tier: ${tier.name || "unnamed"}`;
      edited();
    });

    const breakRows = tier.breaks.map((b, i) =>
      h(
        "div",
        { class: "row" },
        numberField("At or above (seats)", () => b.minSeats, (v) => (b.minSeats = v), {
          min: 2,
          integer: true,
          key: `t${t}-b${i}`,
        }),
        numberField("Monthly price per seat", () => b.unitPrice, (v) => (b.unitPrice = v), { min: 0 }),
        button(
          "Remove",
          () => {
            tier.breaks.splice(i, 1);
            structureChanged(`t${t}-addbreak`);
          },
          { class: "quiet", "aria-label": `Remove volume break ${i + 1} from ${tier.name}` },
        ),
      ),
    );

    const additionRows = tier.additions.map((a, i) =>
      h(
        "div",
        { class: "row" },
        numberField("Start month", () => a.month, (v) => (a.month = v), {
          min: 1,
          max: MAX_TERM_MONTHS,
          integer: true,
          key: `t${t}-a${i}`,
        }),
        numberField("Start day", () => a.day, (v) => (a.day = v), {
          min: 1,
          max: DAYS_PER_MONTH,
          integer: true,
        }),
        numberField("Seats added", () => a.seats, (v) => (a.seats = v), { min: 0, integer: true }),
        button(
          "Remove",
          () => {
            tier.additions.splice(i, 1);
            structureChanged(`t${t}-addseats`);
          },
          { class: "quiet", "aria-label": `Remove seat addition ${i + 1} from ${tier.name}` },
        ),
      ),
    );

    blocks.push(
      h(
        "fieldset",
        { class: "tier", style: `--tier-color: ${TIER_COLORS[t % TIER_COLORS.length]}` },
        legend,
        h(
          "div",
          { class: "row" },
          h("div", { class: "field" }, h("label", { for: nameId }, "Tier name"), nameInput),
          numberField("Seats at start", () => tier.seats, (v) => (tier.seats = v), {
            min: 0,
            integer: true,
          }),
          numberField("Monthly list price", () => tier.listPrice, (v) => (tier.listPrice = v), {
            min: 0,
          }),
        ),
        h(
          "div",
          { class: "row" },
          numberField(
            "Seats already invoiced",
            () => tier.invoicedSeats ?? tier.seats,
            (v) => (tier.invoicedSeats = v),
            {
              min: 0,
              integer: true,
              hint: "Used by the spending cap panel. Seats above this count are treated as added mid-term.",
            },
          ),
        ),
        h("h3", {}, "Volume price breaks"),
        h("p", { class: "hint" }, "Reaching a break reprices every seat in the tier."),
        ...breakRows,
        tier.breaks.length < MAX_BREAKS &&
          button(
            "Add a price break",
            () => {
              const last = tier.breaks[tier.breaks.length - 1];
              tier.breaks.push(
                last
                  ? { minSeats: last.minSeats * 2, unitPrice: Math.round(last.unitPrice * 0.9) }
                  : { minSeats: 100, unitPrice: Math.round(tier.listPrice * 0.9) },
              );
              structureChanged(`t${t}-b${tier.breaks.length - 1}`);
            },
            { class: "add", "data-key": `t${t}-addbreak` },
          ),
        h("h3", {}, "Seats added mid-term"),
        h(
          "p",
          { class: "hint" },
          `Seats that start part way through a month are billed for the days left in it, on a ${DAYS_PER_MONTH} day month. Additions after the last month of the term are ignored.`,
        ),
        ...additionRows,
        tier.additions.length < MAX_ADDITIONS &&
          button(
            "Add seats mid-term",
            () => {
              tier.additions.push({
                month: Math.min(scenario.termMonths, 7),
                day: 1,
                seats: 10,
              });
              structureChanged(`t${t}-a${tier.additions.length - 1}`);
            },
            { class: "add", "data-key": `t${t}-addseats` },
          ),
        scenario.tiers.length > 1 &&
          button(
            "Remove this tier",
            () => {
              scenario.tiers.splice(t, 1);
              structureChanged("addtier");
            },
            { class: "quiet danger", "aria-label": `Remove tier ${tier.name}` },
          ),
      ),
    );
  });

  blocks.push(
    h(
      "div",
      { class: "actions" },
      scenario.tiers.length < MAX_TIERS
        ? button(
            "Add a seat tier",
            () => {
              scenario.tiers.push({
                id: `tier-${Date.now()}`,
                name: `Tier ${scenario.tiers.length + 1}`,
                seats: 25,
                listPrice: 50,
                breaks: [],
                additions: [],
              });
              structureChanged(`t${scenario.tiers.length - 1}-name`);
            },
            { class: "add", "data-key": "addtier" },
          )
        : h("p", { class: "hint", "data-key": "addtier", tabindex: -1 }, `Up to ${MAX_TIERS} tiers.`),
    ),
  );

  const c = scenario.credits;
  blocks.push(
    h(
      "fieldset",
      {},
      h("legend", {}, "Prepaid usage credits"),
      h(
        "div",
        { class: "row" },
        numberField("Credit bought up front", () => c.prepaid, (v) => (c.prepaid = v), { min: 0 }),
        numberField("Usage in month 1", () => c.startUsage, (v) => (c.startUsage = v), { min: 0 }),
      ),
      h(
        "div",
        { class: "row" },
        numberField(
          "Usage change per month (%)",
          () => c.monthlyGrowthPct,
          (v) => (c.monthlyGrowthPct = v),
          { min: -100, max: 100, hint: "0 is flat. 5 grows usage 5% each month." },
        ),
        numberField(
          "Overage multiplier",
          () => c.overageMultiplier,
          (v) => (c.overageMultiplier = v),
          { min: 0, max: 10, hint: "1.25 bills usage beyond the pool at 125%." },
        ),
      ),
    ),
  );

  blocks.push(
    h(
      "fieldset",
      {},
      h("legend", {}, "Spending cap"),
      h(
        "div",
        { class: "row" },
        numberField("Spending cap", () => cap.spendingCap, (v) => (cap.spendingCap = v), { min: 0 }),
        numberField(
          "Change-order trigger (%)",
          () => cap.changeOrderTriggerPct,
          (v) => (cap.changeOrderTriggerPct = v),
          { min: 0, max: 100 },
        ),
      ),
      h(
        "div",
        { class: "row" },
        numberField("Invoiced to date", () => cap.invoicedToDate, (v) => (cap.invoicedToDate = v), {
          min: 0,
        }),
        numberField(
          "Extra usage (optional)",
          () => cap.extraUsage,
          (v) => (cap.extraUsage = v),
          { min: 0 },
        ),
      ),
      numberField(
        "Days from add date to term end",
        () => cap.daysToTermEnd,
        (v) => (cap.daysToTermEnd = v),
        {
          min: 0,
          max: 3660,
          integer: true,
          hint: "Counted from the day the added seats start. Also used as the time left in the term for the waste check.",
        },
      ),
      h("h3", {}, "Waste check"),
      h(
        "div",
        { class: "row" },
        numberField(
          "Seats on disabled accounts",
          () => cap.disabledAccountSeats,
          (v) => (cap.disabledAccountSeats = v),
          { min: 0, integer: true },
        ),
        numberField(
          "People holding two licenses",
          () => cap.duplicateLicenseHolders,
          (v) => (cap.duplicateLicenseHolders = v),
          { min: 0, integer: true },
        ),
      ),
    ),
  );

  form.replaceChildren(...blocks);
}

// ---------------------------------------------------------------------------
// Outputs
// ---------------------------------------------------------------------------

function table(
  caption: string,
  head: string[],
  rows: Array<{ cells: Array<string | Node>; class?: string }>,
  foot: Array<{ cells: Array<string | Node>; class?: string }> = [],
  wrapClass = "",
): HTMLElement {
  const row = (r: { cells: Array<string | Node>; class?: string }) =>
    h(
      "tr",
      r.class ? { class: r.class } : {},
      ...r.cells.map((cell, i) => (i === 0 ? h("th", { scope: "row" }, cell) : h("td", {}, cell))),
    );
  return h(
    "div",
    { class: `table-wrap ${wrapClass}`, tabindex: 0, role: "region", "aria-label": caption },
    h(
      "table",
      {},
      h("caption", { class: "sr-only" }, caption),
      h("thead", {}, h("tr", {}, ...head.map((text) => h("th", { scope: "col" }, text)))),
      h("tbody", {}, ...rows.map(row)),
      foot.length > 0 && h("tfoot", {}, ...foot.map(row)),
    ),
  );
}

function stat(label: string, value: string, detail: string, alert = false): HTMLElement {
  return h(
    "div",
    { class: alert ? "stat alert" : "stat" },
    h("dt", {}, label),
    h("dd", {}, h("span", { class: "stat-value" }, value), h("span", { class: "stat-detail" }, detail)),
  );
}

function yearLabels(result: Result): string[] {
  return Array.from({ length: result.years }, (_, y) => {
    const months = Math.min(12, result.termMonths - y * 12);
    return months < 12 ? `Year ${y + 1} (${months} mo)` : `Year ${y + 1}`;
  });
}

function renderSummary(result: Result): void {
  const credits = result.credits;
  const creditStat =
    credits.forfeited > 0
      ? stat(
          "Credit forfeited",
          money(credits.forfeited),
          "Prepaid credit still unused at term end. It is lost.",
        )
      : stat(
          "Overage billed",
          money(credits.totalOverageBilled),
          credits.exhaustedInMonth === null
            ? "The pool was never used up."
            : `The pool ran out in month ${credits.exhaustedInMonth}.`,
        );
  byId("summary").replaceChildren(
    h(
      "dl",
      { class: "stats" },
      stat("Full-term cost", money(result.total), `${result.termMonths} months, seats plus usage.`),
      stat("Average per 12 months", money(result.averagePerYear), "Full-term cost spread evenly."),
      stat("Seat cost", money(result.seatsTotal), "All tiers, after breaks and proration."),
      stat(
        "Usage cost",
        money(credits.total),
        `${money(credits.prepaid)} prepaid plus ${money(credits.totalOverageBilled)} overage.`,
      ),
      creditStat,
    ),
  );
}

function renderCost(result: Result): void {
  const years = yearLabels(result);
  const line = (label: string, byYear: number[], total: number, cls?: string) => ({
    cells: [label, ...years.map((_, y) => money(byYear[y] ?? 0)), money(total)],
    class: cls,
  });
  byId("cost").replaceChildren(
    table(
      "Cost by tier for each contract year and for the full term",
      ["", ...years, "Full term"],
      [
        ...result.tiers.map((t) => line(`${t.name || "Unnamed"} seats`, t.byYear, t.total)),
        line("All seats", result.seatsByYear, result.seatsTotal, "subtotal"),
        line("Usage (prepaid plus overage)", result.credits.byYear, result.credits.total),
      ],
      [line("Total", result.totalByYear, result.total)],
    ),
    h(
      "p",
      { class: "muted small" },
      "The prepaid credit amount is counted in year 1, when it is paid. Overage is counted in the year it happens.",
    ),
  );
}

function renderThresholds(result: Result): void {
  const blocks: HTMLElement[] = [];
  result.tiers.forEach((t, index) => {
    const seats = Math.max(0, Math.floor(scenario.tiers[index].seats));
    const name = t.name || "Unnamed";
    blocks.push(h("h3", {}, name));
    if (t.thresholds.length === 0) {
      blocks.push(h("p", { class: "muted" }, "No volume breaks are set for this tier."));
      return;
    }
    blocks.push(
      table(
        `Volume threshold effect for ${name}`,
        [
          "Break at",
          "Price just below",
          "Price at break",
          "Monthly cost just below",
          "Monthly cost at break",
          "Change",
          "Cheaper to buy up from",
        ],
        t.thresholds.map((e) => {
          const delta = e.monthlyCostAt - e.monthlyCostBelow;
          return {
            cells: [
              `${num(e.minSeats)} seats`,
              money(e.priceBelow),
              money(e.priceAt),
              `${money(e.monthlyCostBelow)} for ${num(e.minSeats - 1)}`,
              `${money(e.monthlyCostAt)} for ${num(e.minSeats)}`,
              delta < 0 ? `Lower by ${money(-delta)}` : delta > 0 ? `Higher by ${money(delta)}` : "No change",
              e.breakEvenSeats === null ? "No saving" : `${num(e.breakEvenSeats)} seats`,
            ],
          };
        }),
      ),
    );
    const buyUp = t.buyUp;
    let message: string;
    let saving = false;
    if (!buyUp) {
      message = `With ${num(seats)} seats at the start, this tier is already past its last break.`;
    } else if (buyUp.monthlyDelta < 0) {
      saving = true;
      message = `${num(seats)} seats at the start. Buying ${num(buyUp.extraSeats)} more to reach ${num(buyUp.threshold)} lowers the monthly bill by ${money(-buyUp.monthlyDelta)}, from ${money(buyUp.monthlyCostNow)} to ${money(buyUp.monthlyCostAtThreshold)}.`;
    } else {
      message = `${num(seats)} seats at the start. The next break is at ${num(buyUp.threshold)} seats. Buying the ${num(buyUp.extraSeats)} extra seats would raise the monthly bill by ${money(buyUp.monthlyDelta)}, so it only pays off if the seats are needed.`;
    }
    blocks.push(h("p", { class: saving ? "callout" : "muted" }, message));
  });
  byId("thresholds").replaceChildren(...blocks);
}

function renderRecon(result: Result): void {
  const credits = result.credits;
  const drawn = credits.months.reduce((a, m) => a + m.drawn, 0);
  const outcome =
    credits.forfeited > 0
      ? `Usage never caught up with the pool. ${money(credits.forfeited)} of prepaid credit is unused at term end and is forfeited.`
      : credits.exhaustedInMonth !== null && credits.totalOverageBilled > 0
        ? `The pool ran out in month ${credits.exhaustedInMonth}. Usage after that point was billed as overage, ${money(credits.totalOverageBilled)} in total.`
        : "The pool was used up exactly, with no overage and nothing forfeited.";
  byId("recon").replaceChildren(
    h("p", { class: credits.forfeited > 0 || credits.totalOverageBilled > 0 ? "callout" : "muted" }, outcome),
    table(
      "Month by month prepaid credit reconciliation",
      ["Month", "Opening balance", "Usage", "Drawn from pool", "Closing balance", "Overage billed"],
      credits.months.map((m) => ({
        cells: [
          String(m.month),
          money(m.openingBalance),
          money(m.usage),
          money(m.drawn),
          money(m.closingBalance),
          money(m.overageBilled),
        ],
        class: m.overageBilled > 0 ? "over" : undefined,
      })),
      [
        {
          cells: [
            "Term",
            money(credits.prepaid),
            money(credits.totalUsage),
            money(Math.round(drawn * 100) / 100),
            money(credits.forfeited),
            money(credits.totalOverageBilled),
          ],
        },
        {
          cells: ["Unused credit forfeited at term end", "", "", "", money(credits.forfeited), ""],
          class: "forfeit",
        },
      ],
      "tall",
    ),
  );
}

function renderCap(p: ProjectionResult): void {
  const days = Math.round(p.monthsRemaining * AVERAGE_DAYS_PER_MONTH);
  const months = num(Math.round(p.monthsRemaining * 100) / 100);
  const status = p.overCap
    ? `Over the cap. The projection is ${money(-p.roomUnderCap)} above the spending cap of ${money(p.spendingCap)}.`
    : p.changeOrderNeeded
      ? `Change order needed. The projection is ${money(-p.roomBeforeChangeOrder)} past the change-order trigger of ${money(p.changeOrderThreshold)}, with ${money(p.roomUnderCap)} left under the cap.`
      : `Within limits. The projection leaves ${money(p.roomBeforeChangeOrder)} before a change order and ${money(p.roomUnderCap)} under the cap.`;
  const added = p.tiers.filter((t) => t.addedSeats > 0);
  const w = p.waste;
  byId("cap").replaceChildren(
    h(
      "p",
      { class: p.overCap || p.changeOrderNeeded ? "callout warn" : "callout", role: "status" },
      status,
    ),
    h(
      "dl",
      { class: "stats" },
      stat("Monthly run rate", money(p.monthlyRunRate), "Seats times monthly rate, all tiers."),
      stat(
        "Projection to term end",
        money(p.projection),
        "Invoiced to date, plus added seats, plus extra usage.",
      ),
      stat(
        "Room under the cap",
        money(p.roomUnderCap),
        p.overCap ? "Over the cap." : `Cap of ${money(p.spendingCap)} minus the projection.`,
        p.overCap,
      ),
      stat(
        "Room before a change order",
        money(p.roomBeforeChangeOrder),
        p.changeOrderNeeded
          ? "Past the trigger. A change order is needed."
          : `Trigger of ${money(p.changeOrderThreshold)} minus the projection.`,
        p.changeOrderNeeded,
      ),
    ),
    table(
      "How the projection to term end is built",
      ["Line", "Detail", "Amount"],
      [
        { cells: ["Invoiced to date", "", money(p.invoicedToDate)] },
        ...added.map((t) => ({
          cells: [
            `${t.name || "Unnamed"} seats added`,
            `${num(t.addedSeats)} seats x ${money(t.monthlyRate)} x ${months} months`,
            money(t.addedSeatsCost),
          ],
        })),
        ...(added.length === 0
          ? [{ cells: ["Seats added", "No seats beyond the invoiced counts", money(0)] }]
          : []),
        { cells: ["Extra usage", "", money(p.extraUsage)] },
      ],
      [{ cells: ["Projection to term end", "", money(p.projection)] }],
    ),
    h("h3", {}, "Waste check"),
    h(
      "p",
      {},
      w.monthly > 0
        ? `${num(w.disabledAccountSeats)} seats on disabled accounts and ${num(w.duplicateLicenseHolders)} people holding two licenses cost ${money(w.monthly)} a month. Recovering them would save ${money(w.termRemaining)} over the ${num(days)} days left in the term.`
        : "No seats on disabled accounts and no duplicate licenses entered.",
    ),
    h(
      "p",
      { class: "muted small" },
      `This panel uses its own rules. Added seats are billed upfront through term end on a ${AVERAGE_DAYS_PER_MONTH} day average month. A disabled-account seat is priced at the average rate across all seats (${money(w.disabledSeatRate)}), and a duplicate license at the lowest tier rate (${money(w.duplicateSeatRate)}). Volume breaks later in the term and the prepaid credit pool are not part of this projection.`,
    ),
  );
}

const chart = createChart(byId("chart"));

function renderOutputs(): void {
  const result = calculate(scenario);
  renderSummary(result);
  renderCap(projectSpend(projectionInput(scenario, cap)));
  renderCost(result);
  renderThresholds(result);
  renderRecon(result);
  const series: Series[] = result.tiers.map((t, i) => ({
    name: `${t.name || "Unnamed"} seats`,
    color: TIER_COLORS[i % TIER_COLORS.length],
    values: t.months.map((m) => m.cost),
  }));
  series.push({
    name: "Usage overage",
    color: OVERAGE_COLOR,
    values: result.credits.months.map((m) => m.overageBilled),
  });
  chart.update(series);
}

renderPresets();
renderInputs();
renderOutputs();
