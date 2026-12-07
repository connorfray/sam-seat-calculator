import type { Scenario } from "./model";

/**
 * Preset scenarios. Every figure is invented for illustration.
 * None of it is taken from a real vendor, price list or contract.
 */
export interface Preset {
  id: string;
  label: string;
  summary: string;
  scenario: Scenario;
}

export const PRESETS: Preset[] = [
  {
    id: "steady",
    label: "Steady team",
    summary:
      "One year, no mid-term changes, and a credit pool that is larger than the team uses. Shows forfeited credit.",
    scenario: {
      termMonths: 12,
      tiers: [
        {
          id: "standard",
          name: "Standard",
          seats: 180,
          listPrice: 30,
          breaks: [
            { minSeats: 250, unitPrice: 27 },
            { minSeats: 500, unitPrice: 24 },
          ],
          additions: [],
        },
        {
          id: "premium",
          name: "Premium",
          seats: 40,
          listPrice: 75,
          breaks: [
            { minSeats: 50, unitPrice: 68 },
            { minSeats: 100, unitPrice: 60 },
          ],
          additions: [],
        },
      ],
      credits: { prepaid: 60000, startUsage: 4000, monthlyGrowthPct: 2, overageMultiplier: 1.25 },
    },
  },
  {
    id: "under-break",
    label: "Just under a break",
    summary:
      "235 standard seats sit just below the 250 seat break. Buying 15 more seats lowers the monthly bill.",
    scenario: {
      termMonths: 24,
      tiers: [
        {
          id: "standard",
          name: "Standard",
          seats: 235,
          listPrice: 30,
          breaks: [
            { minSeats: 250, unitPrice: 27 },
            { minSeats: 500, unitPrice: 24 },
          ],
          additions: [],
        },
        {
          id: "premium",
          name: "Premium",
          seats: 46,
          listPrice: 75,
          breaks: [
            { minSeats: 50, unitPrice: 68 },
            { minSeats: 100, unitPrice: 60 },
          ],
          additions: [],
        },
      ],
      credits: { prepaid: 100000, startUsage: 5000, monthlyGrowthPct: 0, overageMultiplier: 1.25 },
    },
  },
  {
    id: "growth",
    label: "Fast growth",
    summary:
      "Three years with seats added mid-term. An addition crosses a break and reprices the tier, and rising usage runs the credit pool dry.",
    scenario: {
      termMonths: 36,
      tiers: [
        {
          id: "standard",
          name: "Standard",
          seats: 200,
          listPrice: 30,
          breaks: [
            { minSeats: 250, unitPrice: 27 },
            { minSeats: 500, unitPrice: 24 },
          ],
          additions: [
            { month: 7, day: 16, seats: 60 },
            { month: 19, day: 1, seats: 120 },
          ],
        },
        {
          id: "premium",
          name: "Premium",
          seats: 30,
          listPrice: 75,
          breaks: [
            { minSeats: 50, unitPrice: 68 },
            { minSeats: 100, unitPrice: 60 },
          ],
          additions: [{ month: 13, day: 11, seats: 25 }],
        },
      ],
      credits: { prepaid: 150000, startUsage: 3000, monthlyGrowthPct: 4, overageMultiplier: 1.25 },
    },
  },
];

export function clonePreset(id: string): Scenario {
  const preset = PRESETS.find((p) => p.id === id) ?? PRESETS[0];
  return structuredClone(preset.scenario);
}
