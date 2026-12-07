/**
 * Seat cost model. All of the math lives in this file.
 *
 * Nothing here touches the page. Every function takes plain data in and
 * returns plain data out, so the rules can be replaced without touching the
 * user interface. The rules that are most likely to differ from one real
 * agreement to the next are marked with "RULE:" comments.
 *
 * Every number that flows through here is an invented, illustrative default.
 */

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

/** A volume price break: at or above `minSeats`, every seat costs `unitPrice`. */
export interface PriceBreak {
  minSeats: number;
  /** Monthly price per seat once the threshold is reached. */
  unitPrice: number;
}

/** Seats added part way through the term. */
export interface SeatAddition {
  /** Term month in which the seats start, 1 = first month. */
  month: number;
  /** Day of that month on which the seats start, 1 to DAYS_PER_MONTH. */
  day: number;
  seats: number;
}

export interface Tier {
  id: string;
  name: string;
  /** Seats active from day one of the term. */
  seats: number;
  /** Monthly price per seat before any volume break. */
  listPrice: number;
  breaks: PriceBreak[];
  additions: SeatAddition[];
  /**
   * Seats already covered by invoices. Only the spending cap projection at
   * the bottom of this file reads it. When absent it equals `seats`.
   */
  invoicedSeats?: number;
}

export interface CreditPool {
  /** Usage credit bought up front, in currency units. */
  prepaid: number;
  /** Usage in month 1, in currency units at the prepaid rate. */
  startUsage: number;
  /** Month over month change in usage, in percent. 0 means flat. */
  monthlyGrowthPct: number;
  /** Usage beyond the pool is billed at usage times this multiplier. */
  overageMultiplier: number;
}

export interface Scenario {
  termMonths: number;
  tiers: Tier[];
  credits: CreditPool;
}

// ---------------------------------------------------------------------------
// Outputs
// ---------------------------------------------------------------------------

export interface TierMonth {
  month: number;
  /** Seats active at the end of the month. This count sets the price. */
  seatsAtEnd: number;
  /** Seat-months billed. Seats added mid month count as a fraction. */
  billableSeats: number;
  unitPrice: number;
  cost: number;
}

export interface ThresholdEffect {
  minSeats: number;
  /** Price per seat one seat below the threshold. */
  priceBelow: number;
  /** Price per seat at the threshold. */
  priceAt: number;
  /** Monthly cost of (minSeats - 1) seats. */
  monthlyCostBelow: number;
  /** Monthly cost of exactly minSeats seats. */
  monthlyCostAt: number;
  /**
   * Smallest seat count below the threshold that costs more per month than
   * buying exactly `minSeats` seats. From this count upward it is cheaper to
   * buy up to the threshold. Null when no such count exists.
   */
  breakEvenSeats: number | null;
}

export interface BuyUpOption {
  threshold: number;
  extraSeats: number;
  monthlyCostNow: number;
  monthlyCostAtThreshold: number;
  /** Negative means buying up to the threshold lowers the monthly bill. */
  monthlyDelta: number;
}

export interface TierResult {
  id: string;
  name: string;
  months: TierMonth[];
  /** Cost per contract year. The last year can be shorter than 12 months. */
  byYear: number[];
  total: number;
  thresholds: ThresholdEffect[];
  /** Where the starting seat count sits against the next break, if any. */
  buyUp: BuyUpOption | null;
}

export interface CreditMonth {
  month: number;
  openingBalance: number;
  usage: number;
  /** Usage paid for out of the pool. */
  drawn: number;
  closingBalance: number;
  /** Usage that the pool could not cover. */
  overageUsage: number;
  /** What that uncovered usage costs after the overage multiplier. */
  overageBilled: number;
}

export interface CreditResult {
  months: CreditMonth[];
  prepaid: number;
  totalUsage: number;
  totalOverageBilled: number;
  /** Credit left in the pool at term end. It is lost. */
  forfeited: number;
  /** First month in which the pool ran out, or null if it never did. */
  exhaustedInMonth: number | null;
  /** Prepaid plus overage, per contract year. Prepaid lands in year 1. */
  byYear: number[];
  /** Prepaid plus overage across the term. */
  total: number;
}

export interface Result {
  termMonths: number;
  years: number;
  tiers: TierResult[];
  credits: CreditResult;
  seatsByYear: number[];
  seatsTotal: number;
  totalByYear: number[];
  total: number;
  /** Full-term total spread evenly over 12 months. */
  averagePerYear: number;
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

/** RULE: every month is treated as 30 days when prorating. */
export const DAYS_PER_MONTH = 30;

export const MAX_TERM_MONTHS = 120;

/** Round to whole cents. Every billed line is rounded before it is summed. */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function sum(values: number[]): number {
  return roundMoney(values.reduce((a, b) => a + b, 0));
}

function wholeNumber(value: number, min: number, max = Number.MAX_SAFE_INTEGER): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function amount(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** Breaks sorted by threshold, with unusable rows dropped. */
export function sortedBreaks(breaks: PriceBreak[]): PriceBreak[] {
  const byThreshold = new Map<number, PriceBreak>();
  for (const b of breaks) {
    const minSeats = wholeNumber(b.minSeats, 0);
    if (minSeats < 2) continue;
    byThreshold.set(minSeats, { minSeats, unitPrice: amount(b.unitPrice) });
  }
  return [...byThreshold.values()].sort((a, b) => a.minSeats - b.minSeats);
}

/**
 * RULE: volume breaks reprice ALL seats in the tier, not only the seats above
 * the threshold. The price is the one attached to the highest threshold that
 * the seat count has reached, or the list price if it has reached none.
 */
export function unitPriceFor(listPrice: number, breaks: PriceBreak[], seats: number): number {
  let price = amount(listPrice);
  for (const b of sortedBreaks(breaks)) {
    if (seats >= b.minSeats) price = b.unitPrice;
  }
  return price;
}

/** Monthly cost of a given seat count in a tier, with no additions. */
export function monthlyCostAt(listPrice: number, breaks: PriceBreak[], seats: number): number {
  return roundMoney(seats * unitPriceFor(listPrice, breaks, seats));
}

/**
 * RULE: seats that start on day D of a month are billed for the days left in
 * that month, counting day D itself, out of 30. Day 1 is a full month.
 */
export function prorationFraction(day: number): number {
  const d = wholeNumber(day, 1, DAYS_PER_MONTH);
  return (DAYS_PER_MONTH - d + 1) / DAYS_PER_MONTH;
}

/** Split a list of monthly amounts into contract years of up to 12 months. */
export function groupByYear(monthly: number[]): number[] {
  const years: number[] = [];
  for (let i = 0; i < monthly.length; i += 12) {
    years.push(sum(monthly.slice(i, i + 12)));
  }
  return years;
}

/**
 * Month by month seat cost for one tier.
 *
 * RULE: the price for a month is set by the seat count at the END of that
 * month. If an addition crosses a threshold, every seat in the tier gets the
 * new price for that whole month and every month after it.
 */
export function tierSchedule(tier: Tier, termMonths: number): TierMonth[] {
  const term = wholeNumber(termMonths, 1, MAX_TERM_MONTHS);
  const baseSeats = wholeNumber(tier.seats, 0);
  const additions = tier.additions
    .map((a) => ({
      month: wholeNumber(a.month, 1),
      day: wholeNumber(a.day, 1, DAYS_PER_MONTH),
      seats: wholeNumber(a.seats, 0),
    }))
    .filter((a) => a.seats > 0 && a.month <= term);

  const months: TierMonth[] = [];
  for (let month = 1; month <= term; month++) {
    let fullSeats = baseSeats;
    let partialSeats = 0;
    let addedThisMonth = 0;
    for (const a of additions) {
      if (a.month < month) fullSeats += a.seats;
      if (a.month === month) {
        addedThisMonth += a.seats;
        partialSeats += a.seats * prorationFraction(a.day);
      }
    }
    const seatsAtEnd = fullSeats + addedThisMonth;
    const billableSeats = fullSeats + partialSeats;
    const unitPrice = unitPriceFor(tier.listPrice, tier.breaks, seatsAtEnd);
    months.push({
      month,
      seatsAtEnd,
      billableSeats,
      unitPrice,
      cost: roundMoney(billableSeats * unitPrice),
    });
  }
  return months;
}

/**
 * What happens to the monthly bill around each volume threshold.
 *
 * Because a break reprices every seat, the bill can DROP when a seat is
 * added. The break-even seat count is the first count, below the threshold,
 * where staying put costs more than buying up to the threshold.
 */
export function thresholdEffects(listPrice: number, breaks: PriceBreak[]): ThresholdEffect[] {
  const sorted = sortedBreaks(breaks);
  return sorted.map((b, index) => {
    const bandStart = index === 0 ? 1 : sorted[index - 1].minSeats;
    const priceBelow = unitPriceFor(listPrice, breaks, b.minSeats - 1);
    const monthlyCostBelow = roundMoney((b.minSeats - 1) * priceBelow);
    const monthlyCostAtThreshold = roundMoney(b.minSeats * b.unitPrice);

    let breakEvenSeats: number | null = null;
    if (priceBelow > 0 && monthlyCostBelow > monthlyCostAtThreshold) {
      // Work in whole cents so that an exact tie is not misread as a saving.
      const centsAt = Math.round(monthlyCostAtThreshold * 100);
      const centsPerSeat = Math.round(priceBelow * 100);
      const firstDearer = Math.floor(centsAt / centsPerSeat) + 1;
      breakEvenSeats = Math.max(bandStart, firstDearer);
    }

    return {
      minSeats: b.minSeats,
      priceBelow,
      priceAt: b.unitPrice,
      monthlyCostBelow,
      monthlyCostAt: monthlyCostAtThreshold,
      breakEvenSeats,
    };
  });
}

/** How far the starting seat count is from the next break, and what it costs. */
export function buyUpOption(tier: Tier): BuyUpOption | null {
  const seats = wholeNumber(tier.seats, 0);
  const next = sortedBreaks(tier.breaks).find((b) => b.minSeats > seats);
  if (!next) return null;
  const monthlyCostNow = monthlyCostAt(tier.listPrice, tier.breaks, seats);
  const monthlyCostAtThreshold = monthlyCostAt(tier.listPrice, tier.breaks, next.minSeats);
  return {
    threshold: next.minSeats,
    extraSeats: next.minSeats - seats,
    monthlyCostNow,
    monthlyCostAtThreshold,
    monthlyDelta: roundMoney(monthlyCostAtThreshold - monthlyCostNow),
  };
}

/**
 * RULE: the draw-down profile is a starting monthly usage that changes by a
 * fixed percentage each month. Replace this function to use any other shape.
 */
export function buildUsageProfile(
  startUsage: number,
  monthlyGrowthPct: number,
  termMonths: number,
): number[] {
  const term = wholeNumber(termMonths, 1, MAX_TERM_MONTHS);
  const growth = Number.isFinite(monthlyGrowthPct) ? Math.max(-100, monthlyGrowthPct) : 0;
  const factor = 1 + growth / 100;
  const profile: number[] = [];
  let usage = amount(startUsage);
  for (let i = 0; i < term; i++) {
    profile.push(roundMoney(usage));
    usage *= factor;
  }
  return profile;
}

/**
 * Month by month reconciliation of a prepaid usage-credit pool.
 *
 * RULE: usage draws the pool down first. Usage the pool cannot cover is
 * billed in the month it happens, at usage times the overage multiplier.
 * RULE: credit still in the pool at term end is forfeited. No rollover.
 * RULE: the prepaid amount is billed in full in month 1.
 */
export function reconcileCredits(
  prepaid: number,
  usageByMonth: number[],
  overageMultiplier: number,
): CreditResult {
  const pool = roundMoney(amount(prepaid));
  const multiplier = amount(overageMultiplier);
  const months: CreditMonth[] = [];
  let balance = pool;
  let exhaustedInMonth: number | null = null;

  usageByMonth.forEach((rawUsage, index) => {
    const usage = roundMoney(amount(rawUsage));
    const openingBalance = balance;
    const drawn = Math.min(openingBalance, usage);
    const closingBalance = roundMoney(openingBalance - drawn);
    const overageUsage = roundMoney(usage - drawn);
    const overageBilled = roundMoney(overageUsage * multiplier);
    if (exhaustedInMonth === null && closingBalance === 0 && (pool > 0 || usage > 0)) {
      exhaustedInMonth = index + 1;
    }
    months.push({
      month: index + 1,
      openingBalance,
      usage,
      drawn,
      closingBalance,
      overageUsage,
      overageBilled,
    });
    balance = closingBalance;
  });

  const billedByMonth = months.map((m, i) => roundMoney(m.overageBilled + (i === 0 ? pool : 0)));
  const totalOverageBilled = sum(months.map((m) => m.overageBilled));
  return {
    months,
    prepaid: pool,
    totalUsage: sum(months.map((m) => m.usage)),
    totalOverageBilled,
    forfeited: balance,
    exhaustedInMonth,
    byYear: groupByYear(billedByMonth),
    total: roundMoney(pool + totalOverageBilled),
  };
}

/** Run the whole model for one scenario. */
export function calculate(scenario: Scenario): Result {
  const termMonths = wholeNumber(scenario.termMonths, 1, MAX_TERM_MONTHS);
  const years = Math.ceil(termMonths / 12);

  const tiers: TierResult[] = scenario.tiers.map((tier) => {
    const months = tierSchedule(tier, termMonths);
    const costs = months.map((m) => m.cost);
    return {
      id: tier.id,
      name: tier.name,
      months,
      byYear: groupByYear(costs),
      total: sum(costs),
      thresholds: thresholdEffects(tier.listPrice, tier.breaks),
      buyUp: buyUpOption(tier),
    };
  });

  const c = scenario.credits;
  const credits = reconcileCredits(
    c.prepaid,
    buildUsageProfile(c.startUsage, c.monthlyGrowthPct, termMonths),
    c.overageMultiplier,
  );

  const seatsByYear: number[] = [];
  const totalByYear: number[] = [];
  for (let y = 0; y < years; y++) {
    const seatCost = sum(tiers.map((t) => t.byYear[y] ?? 0));
    seatsByYear.push(seatCost);
    totalByYear.push(roundMoney(seatCost + (credits.byYear[y] ?? 0)));
  }
  const seatsTotal = sum(tiers.map((t) => t.total));
  const total = roundMoney(seatsTotal + credits.total);

  return {
    termMonths,
    years,
    tiers,
    credits,
    seatsByYear,
    seatsTotal,
    totalByYear,
    total,
    averagePerYear: roundMoney((total / termMonths) * 12),
  };
}

// ===========================================================================
// Spending cap projection
// ===========================================================================
//
// This part is separate from the cost model above and follows its own
// conventions. It answers a different question: given what has been invoiced
// so far, where will spend land by term end, and how much room is left under
// the agreement's spending cap?
//
// It shares only two helpers with the model above (roundMoney, unitPriceFor).
// The volume-break and prepaid-credit rules above are not used here.

/** RULE: the projection prorates on an average month of 30.44 days. */
export const AVERAGE_DAYS_PER_MONTH = 30.44;

export interface CapSettings {
  /** The most the agreement allows to be spent over the term. */
  spendingCap: number;
  /** A change order is needed once spend passes this percent of the cap. */
  changeOrderTriggerPct: number;
  /** Total of the invoices received so far. */
  invoicedToDate: number;
  /** Days from the day seats are added to the last day of the term. */
  daysToTermEnd: number;
  /** Optional extra usage expected before term end. */
  extraUsage: number;
  /** Waste check: seats assigned to accounts that are disabled. */
  disabledAccountSeats: number;
  /** Waste check: people who hold two licenses. */
  duplicateLicenseHolders: number;
}

export interface ProjectionTier {
  name: string;
  /** Seats in use now. */
  seats: number;
  /** Seats already covered by invoices. */
  invoicedSeats: number;
  monthlyRate: number;
}

export interface ProjectionInput extends CapSettings {
  tiers: ProjectionTier[];
}

export interface ProjectionTierResult {
  name: string;
  seats: number;
  monthlyRate: number;
  /** seats x monthly rate. */
  monthlyCost: number;
  /** Seats in use beyond the invoiced count. Never negative. */
  addedSeats: number;
  /** What the added seats cost, billed upfront through term end. */
  addedSeatsCost: number;
}

export interface WasteCheck {
  disabledAccountSeats: number;
  duplicateLicenseHolders: number;
  /** Rate used for a seat on a disabled account. */
  disabledSeatRate: number;
  /** Rate used for the spare license of a person who holds two. */
  duplicateSeatRate: number;
  /** Monthly cost that could be recovered. */
  monthly: number;
  /** The same cost over what is left of the term. */
  termRemaining: number;
}

export interface ProjectionResult {
  tiers: ProjectionTierResult[];
  monthlyRunRate: number;
  /** daysToTermEnd expressed in average months. */
  monthsRemaining: number;
  invoicedToDate: number;
  addedSeatsCost: number;
  extraUsage: number;
  /** Projected spend at term end. */
  projection: number;
  spendingCap: number;
  roomUnderCap: number;
  /** cap x trigger percent. */
  changeOrderThreshold: number;
  roomBeforeChangeOrder: number;
  /** True when the projection is above the cap. */
  overCap: boolean;
  /** True when the projection is above the change order threshold. */
  changeOrderNeeded: boolean;
  waste: WasteCheck;
}

/**
 * RULE: seats added mid-term are billed upfront through the term end,
 * prorated from the day they are added:
 * added seats x monthly rate x (days from add date to term end / 30.44).
 */
export function addedSeatsUpfrontCost(
  addedSeats: number,
  monthlyRate: number,
  daysToTermEnd: number,
): number {
  const months = amount(daysToTermEnd) / AVERAGE_DAYS_PER_MONTH;
  return roundMoney(wholeNumber(addedSeats, 0) * amount(monthlyRate) * months);
}

/** RULE: monthly run rate = sum over tiers of seats x monthly rate. */
export function monthlyRunRate(tiers: ProjectionTier[]): number {
  return sum(tiers.map((t) => wholeNumber(t.seats, 0) * amount(t.monthlyRate)));
}

/**
 * Seats and rates that could be recovered.
 *
 * RULE: a seat on a disabled account is priced at the average rate across
 * all seats, because the check does not say which tier it sits in.
 * RULE: a person with two licenses keeps the dearer one, so the license that
 * can be recovered is priced at the lowest tier rate.
 */
export function wasteCheck(
  tiers: ProjectionTier[],
  disabledAccountSeats: number,
  duplicateLicenseHolders: number,
  daysToTermEnd: number,
): WasteCheck {
  const disabled = wholeNumber(disabledAccountSeats, 0);
  const duplicates = wholeNumber(duplicateLicenseHolders, 0);
  const totalSeats = tiers.reduce((a, t) => a + wholeNumber(t.seats, 0), 0);
  const disabledSeatRate = totalSeats > 0 ? monthlyRunRate(tiers) / totalSeats : 0;
  const rates = tiers.map((t) => amount(t.monthlyRate));
  const duplicateSeatRate = rates.length > 0 ? Math.min(...rates) : 0;
  const monthly = roundMoney(disabled * disabledSeatRate + duplicates * duplicateSeatRate);
  const months = amount(daysToTermEnd) / AVERAGE_DAYS_PER_MONTH;
  return {
    disabledAccountSeats: disabled,
    duplicateLicenseHolders: duplicates,
    disabledSeatRate: roundMoney(disabledSeatRate),
    duplicateSeatRate,
    monthly,
    termRemaining: roundMoney(monthly * months),
  };
}

/**
 * RULE: projection to term end = amount invoiced to date
 *   + upfront cost of seats added beyond the invoiced seat counts
 *   + optional extra usage.
 * RULE: room under the cap = cap minus projection.
 * RULE: room before a change order = cap x trigger percent minus projection.
 * Either figure going negative raises its flag.
 */
export function projectSpend(input: ProjectionInput): ProjectionResult {
  const days = amount(input.daysToTermEnd);
  const tiers: ProjectionTierResult[] = input.tiers.map((t) => {
    const seats = wholeNumber(t.seats, 0);
    const monthlyRate = amount(t.monthlyRate);
    const addedSeats = Math.max(0, seats - wholeNumber(t.invoicedSeats, 0));
    return {
      name: t.name,
      seats,
      monthlyRate,
      monthlyCost: roundMoney(seats * monthlyRate),
      addedSeats,
      addedSeatsCost: addedSeatsUpfrontCost(addedSeats, monthlyRate, days),
    };
  });
  const invoicedToDate = roundMoney(amount(input.invoicedToDate));
  const extraUsage = roundMoney(amount(input.extraUsage));
  const addedSeatsCost = sum(tiers.map((t) => t.addedSeatsCost));
  const projection = roundMoney(invoicedToDate + addedSeatsCost + extraUsage);
  const spendingCap = roundMoney(amount(input.spendingCap));
  const triggerPct = Math.min(100, amount(input.changeOrderTriggerPct));
  const changeOrderThreshold = roundMoney((spendingCap * triggerPct) / 100);
  const roomUnderCap = roundMoney(spendingCap - projection);
  const roomBeforeChangeOrder = roundMoney(changeOrderThreshold - projection);
  return {
    tiers,
    monthlyRunRate: monthlyRunRate(input.tiers),
    monthsRemaining: days / AVERAGE_DAYS_PER_MONTH,
    invoicedToDate,
    addedSeatsCost,
    extraUsage,
    projection,
    spendingCap,
    roomUnderCap,
    changeOrderThreshold,
    roomBeforeChangeOrder,
    overCap: roomUnderCap < 0,
    changeOrderNeeded: roomBeforeChangeOrder < 0,
    waste: wasteCheck(
      input.tiers,
      input.disabledAccountSeats,
      input.duplicateLicenseHolders,
      days,
    ),
  };
}

/**
 * Build the projection input from the calculator's own tiers. The monthly
 * rate is the price the tier pays today for its starting seat count.
 */
export function projectionInput(scenario: Scenario, cap: CapSettings): ProjectionInput {
  return {
    ...cap,
    tiers: scenario.tiers.map((t) => ({
      name: t.name,
      seats: t.seats,
      invoicedSeats: t.invoicedSeats ?? t.seats,
      monthlyRate: unitPriceFor(t.listPrice, t.breaks, wholeNumber(t.seats, 0)),
    })),
  };
}
