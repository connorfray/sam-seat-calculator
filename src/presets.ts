import { COMPANY } from "./company";
import type { CapSettings, Scenario } from "./model";

/**
 * Preset scenarios. Every figure is invented for illustration.
 * None of it is taken from a real vendor, price list or contract.
 */
export interface Preset {
  id: string;
  label: string;
  summary: string;
  scenario: Scenario;
  /** Settings for the spending cap panel. */
  cap: CapSettings;
}

const license = COMPANY.aiSeatLicense;
const [larkStandard, larkPremium] = license.tiers;

export const PRESETS: Preset[] = [
  {
    id: "larkfield",
    label: COMPANY.name,
    summary: `${COMPANY.name}, the fictional company used across the SAM family, and its ${license.product} agreement with ${license.vendor}. Rates, seat counts, spending cap and change-order trigger match the SAM Runway demo. The price breaks, credit pool and invoice figures are invented for this page.`,
    scenario: {
      termMonths: 12,
      tiers: [
        {
          id: "standard",
          name: larkStandard.name,
          seats: larkStandard.seats,
          listPrice: larkStandard.monthlyRate,
          // The break sits above today's seat count, so the shared rate holds.
          breaks: [{ minSeats: 1500, unitPrice: 22 }],
          additions: [],
          invoicedSeats: 1130,
        },
        {
          id: "premium",
          name: larkPremium.name,
          seats: larkPremium.seats,
          listPrice: larkPremium.monthlyRate,
          breaks: [{ minSeats: 250, unitPrice: 55 }],
          additions: [],
          invoicedSeats: 128,
        },
      ],
      credits: { prepaid: 36000, startUsage: 2400, monthlyGrowthPct: 3, overageMultiplier: 1.25 },
    },
    cap: {
      spendingCap: license.spendingCap,
      changeOrderTriggerPct: license.changeOrderTriggerPct,
      // 1,130 Standard and 128 Premium seats invoiced for 12 months.
      invoicedToDate: 417600,
      daysToTermEnd: 200,
      extraUsage: 0,
      disabledAccountSeats: 22,
      duplicateLicenseHolders: 9,
    },
  },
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
    cap: {
      spendingCap: 115000,
      changeOrderTriggerPct: 90,
      invoicedToDate: 100800,
      daysToTermEnd: 180,
      extraUsage: 0,
      disabledAccountSeats: 6,
      duplicateLicenseHolders: 3,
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
    cap: {
      spendingCap: 270000,
      changeOrderTriggerPct: 90,
      invoicedToDate: 252000,
      daysToTermEnd: 300,
      extraUsage: 0,
      disabledAccountSeats: 9,
      duplicateLicenseHolders: 4,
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
          invoicedSeats: 170,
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
    cap: {
      spendingCap: 100000,
      changeOrderTriggerPct: 90,
      invoicedToDate: 88200,
      daysToTermEnd: 150,
      extraUsage: 0,
      disabledAccountSeats: 4,
      duplicateLicenseHolders: 2,
    },
  },
];

export function clonePreset(id: string): Scenario {
  const preset = PRESETS.find((p) => p.id === id) ?? PRESETS[0];
  return structuredClone(preset.scenario);
}

export function cloneCap(id: string): CapSettings {
  const preset = PRESETS.find((p) => p.id === id) ?? PRESETS[0];
  return { ...preset.cap };
}
