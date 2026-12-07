import { describe, expect, it } from "vitest";
import {
  buildUsageProfile,
  buyUpOption,
  calculate,
  groupByYear,
  monthlyCostAt,
  prorationFraction,
  reconcileCredits,
  roundMoney,
  thresholdEffects,
  tierSchedule,
  unitPriceFor,
  type Scenario,
  type Tier,
} from "./model";
import { PRESETS } from "./presets";

const breaks = [
  { minSeats: 250, unitPrice: 27 },
  { minSeats: 500, unitPrice: 24 },
];

function tier(overrides: Partial<Tier> = {}): Tier {
  return { id: "t", name: "Test", seats: 100, listPrice: 30, breaks, additions: [], ...overrides };
}

describe("volume thresholds", () => {
  it("uses list price below the first break", () => {
    expect(unitPriceFor(30, breaks, 1)).toBe(30);
    expect(unitPriceFor(30, breaks, 249)).toBe(30);
  });

  it("reprices every seat once a threshold is reached", () => {
    expect(unitPriceFor(30, breaks, 250)).toBe(27);
    expect(unitPriceFor(30, breaks, 499)).toBe(27);
    expect(unitPriceFor(30, breaks, 500)).toBe(24);
    expect(monthlyCostAt(30, breaks, 249)).toBe(7470);
    expect(monthlyCostAt(30, breaks, 250)).toBe(6750);
  });

  it("does not depend on the order the breaks are entered in", () => {
    const reversed = [...breaks].reverse();
    expect(unitPriceFor(30, reversed, 300)).toBe(27);
    expect(unitPriceFor(30, reversed, 600)).toBe(24);
  });

  it("ignores breaks with no usable threshold", () => {
    expect(unitPriceFor(30, [{ minSeats: 0, unitPrice: 1 }], 50)).toBe(30);
    expect(unitPriceFor(30, [{ minSeats: Number.NaN, unitPrice: 1 }], 50)).toBe(30);
  });

  it("reports cost just below and just above each threshold", () => {
    const [first, second] = thresholdEffects(30, breaks);
    expect(first).toMatchObject({
      minSeats: 250,
      priceBelow: 30,
      priceAt: 27,
      monthlyCostBelow: 7470,
      monthlyCostAt: 6750,
    });
    expect(second).toMatchObject({
      minSeats: 500,
      priceBelow: 27,
      priceAt: 24,
      monthlyCostBelow: 13473,
      monthlyCostAt: 12000,
    });
  });

  it("finds the break-even seat count", () => {
    const [first, second] = thresholdEffects(30, breaks);
    // 225 seats at 30 costs exactly 6750, the same as 250 seats at 27.
    // A tie is not a saving, so the first count that costs more is 226.
    expect(first.breakEvenSeats).toBe(226);
    expect(monthlyCostAt(30, breaks, 225)).toBe(monthlyCostAt(30, breaks, 250));
    expect(monthlyCostAt(30, breaks, 226)).toBeGreaterThan(monthlyCostAt(30, breaks, 250));
    // 500 * 24 = 12000. 12000 / 27 = 444.4, so 445 seats is the first dearer count.
    expect(second.breakEvenSeats).toBe(445);
    expect(monthlyCostAt(30, breaks, 444)).toBeLessThan(12000);
    expect(monthlyCostAt(30, breaks, 445)).toBeGreaterThan(12000);
  });

  it("returns no break-even when the break does not lower the bill", () => {
    const [effect] = thresholdEffects(30, [{ minSeats: 250, unitPrice: 30 }]);
    expect(effect.breakEvenSeats).toBeNull();
  });

  it("keeps the break-even inside the price band it belongs to", () => {
    // The second break is so deep that every seat count in the band costs more.
    const [, second] = thresholdEffects(30, [
      { minSeats: 100, unitPrice: 29 },
      { minSeats: 110, unitPrice: 10 },
    ]);
    expect(second.breakEvenSeats).toBe(100);
  });

  it("shows when buying up to the next break lowers the bill", () => {
    expect(buyUpOption(tier({ seats: 235 }))).toEqual({
      threshold: 250,
      extraSeats: 15,
      monthlyCostNow: 7050,
      monthlyCostAtThreshold: 6750,
      monthlyDelta: -300,
    });
    expect(buyUpOption(tier({ seats: 180 }))?.monthlyDelta).toBe(1350);
    expect(buyUpOption(tier({ seats: 500 }))).toBeNull();
  });
});

describe("proration of mid-term additions", () => {
  it("bills the days left in the month on a 30 day basis", () => {
    expect(prorationFraction(1)).toBe(1);
    expect(prorationFraction(16)).toBe(0.5);
    expect(prorationFraction(30)).toBeCloseTo(1 / 30, 10);
  });

  it("clamps days that fall outside the month", () => {
    expect(prorationFraction(0)).toBe(1);
    expect(prorationFraction(45)).toBeCloseTo(1 / 30, 10);
  });

  it("charges nothing before the start month, a part month, then full months", () => {
    const months = tierSchedule(
      tier({ breaks: [], additions: [{ month: 3, day: 16, seats: 10 }] }),
      4,
    );
    expect(months.map((m) => m.cost)).toEqual([3000, 3000, 3150, 3300]);
    expect(months.map((m) => m.billableSeats)).toEqual([100, 100, 105, 110]);
    expect(months.map((m) => m.seatsAtEnd)).toEqual([100, 100, 110, 110]);
  });

  it("reprices the whole tier from the month an addition crosses a break", () => {
    const months = tierSchedule(
      tier({ seats: 240, additions: [{ month: 2, day: 16, seats: 20 }] }),
      3,
    );
    expect(months[0]).toMatchObject({ unitPrice: 30, cost: 7200 });
    // 240 full seats plus 20 seats for half a month, all at the lower price.
    expect(months[1]).toMatchObject({ unitPrice: 27, billableSeats: 250, cost: 6750 });
    expect(months[2]).toMatchObject({ unitPrice: 27, cost: 7020 });
  });

  it("ignores additions that start after the term ends", () => {
    const months = tierSchedule(tier({ additions: [{ month: 13, day: 1, seats: 500 }] }), 12);
    expect(months.every((m) => m.cost === 3000)).toBe(true);
  });

  it("stacks several additions", () => {
    const months = tierSchedule(
      tier({
        breaks: [],
        additions: [
          { month: 1, day: 1, seats: 10 },
          { month: 2, day: 1, seats: 10 },
          { month: 2, day: 16, seats: 10 },
        ],
      }),
      2,
    );
    expect(months[0].cost).toBe(3300);
    expect(months[1].billableSeats).toBe(125);
    expect(months[1].cost).toBe(3750);
  });
});

describe("prepaid credit pool", () => {
  it("builds a flat or growing usage profile", () => {
    expect(buildUsageProfile(1000, 0, 3)).toEqual([1000, 1000, 1000]);
    expect(buildUsageProfile(1000, 10, 3)).toEqual([1000, 1100, 1210]);
    expect(buildUsageProfile(1000, -50, 3)).toEqual([1000, 500, 250]);
  });

  it("draws the pool down and forfeits what is left at term end", () => {
    const r = reconcileCredits(10000, [2000, 2000, 2000], 1.25);
    expect(r.months.map((m) => m.openingBalance)).toEqual([10000, 8000, 6000]);
    expect(r.months.map((m) => m.closingBalance)).toEqual([8000, 6000, 4000]);
    expect(r.totalOverageBilled).toBe(0);
    expect(r.forfeited).toBe(4000);
    expect(r.exhaustedInMonth).toBeNull();
    expect(r.total).toBe(10000);
  });

  it("bills overage at the multiplier once the pool runs out", () => {
    const r = reconcileCredits(5000, [2000, 2000, 2000, 2000], 1.25);
    expect(r.months[2]).toMatchObject({
      openingBalance: 1000,
      usage: 2000,
      drawn: 1000,
      closingBalance: 0,
      overageUsage: 1000,
      overageBilled: 1250,
    });
    expect(r.months[3]).toMatchObject({ openingBalance: 0, drawn: 0, overageBilled: 2500 });
    expect(r.totalOverageBilled).toBe(3750);
    expect(r.forfeited).toBe(0);
    expect(r.exhaustedInMonth).toBe(3);
    expect(r.total).toBe(8750);
  });

  it("never shows overage and forfeiture in the same term", () => {
    for (const preset of PRESETS) {
      const { credits } = calculate(preset.scenario);
      expect(credits.totalOverageBilled === 0 || credits.forfeited === 0).toBe(true);
    }
  });

  it("uses the pool exactly with nothing over and nothing lost", () => {
    const r = reconcileCredits(6000, [2000, 2000, 2000], 1.25);
    expect(r.totalOverageBilled).toBe(0);
    expect(r.forfeited).toBe(0);
    expect(r.exhaustedInMonth).toBe(3);
  });

  it("treats every unit of usage as overage when nothing is prepaid", () => {
    const r = reconcileCredits(0, [100, 100], 1.5);
    expect(r.totalOverageBilled).toBe(300);
    expect(r.forfeited).toBe(0);
  });

  it("reconciles: prepaid plus overage usage equals usage plus forfeited", () => {
    for (const preset of PRESETS) {
      const { credits } = calculate(preset.scenario);
      const overageUsage = credits.months.reduce((a, m) => a + m.overageUsage, 0);
      expect(roundMoney(credits.prepaid + overageUsage)).toBe(
        roundMoney(credits.totalUsage + credits.forfeited),
      );
      credits.months.slice(1).forEach((m, i) => {
        expect(m.openingBalance).toBe(credits.months[i].closingBalance);
      });
    }
  });

  it("puts the prepaid amount in year 1 and overage in the year it happens", () => {
    const usage = Array.from({ length: 24 }, () => 1000);
    const r = reconcileCredits(12000, usage, 2);
    expect(r.byYear).toEqual([12000, 24000]);
  });
});

describe("totals", () => {
  const scenario: Scenario = {
    termMonths: 18,
    tiers: [
      tier({ id: "a", seats: 100, breaks: [] }),
      tier({ id: "b", seats: 10, listPrice: 80, breaks: [] }),
    ],
    credits: { prepaid: 12000, startUsage: 1000, monthlyGrowthPct: 0, overageMultiplier: 1.5 },
  };

  it("splits a term into contract years, with a short last year", () => {
    expect(groupByYear(Array.from({ length: 18 }, () => 10))).toEqual([120, 60]);
    const r = calculate(scenario);
    expect(r.years).toBe(2);
    expect(r.tiers[0].byYear).toEqual([36000, 18000]);
    expect(r.tiers[1].byYear).toEqual([9600, 4800]);
  });

  it("adds tiers and credits into yearly and full-term totals", () => {
    const r = calculate(scenario);
    expect(r.seatsByYear).toEqual([45600, 22800]);
    // Pool covers months 1 to 12. Months 13 to 18 are overage at 1.5 times.
    expect(r.credits.byYear).toEqual([12000, 9000]);
    expect(r.totalByYear).toEqual([57600, 31800]);
    expect(r.total).toBe(89400);
    expect(r.averagePerYear).toBe(59600);
  });

  it("yearly totals add up to the full-term total for every preset", () => {
    for (const preset of PRESETS) {
      const r = calculate(preset.scenario);
      expect(roundMoney(r.totalByYear.reduce((a, b) => a + b, 0))).toBe(r.total);
      for (const t of r.tiers) {
        expect(roundMoney(t.byYear.reduce((a, b) => a + b, 0))).toBe(t.total);
      }
    }
  });

  it("survives empty and nonsense input", () => {
    const r = calculate({
      termMonths: Number.NaN,
      tiers: [tier({ seats: -5, listPrice: Number.NaN })],
      credits: {
        prepaid: -1,
        startUsage: Number.NaN,
        monthlyGrowthPct: Number.NaN,
        overageMultiplier: -2,
      },
    });
    expect(r.termMonths).toBe(1);
    expect(r.total).toBe(0);
  });
});
