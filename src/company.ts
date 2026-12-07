/**
 * The fictional company shared by every demo in the SAM family.
 *
 * This is a copy of the parts of the family's shared company file that the
 * calculator needs, kept here so the repository stands on its own.
 * Everything is invented. Any resemblance to a real company, product or
 * person is unintended.
 */
export const COMPANY = {
  name: "Larkfield Group",
  short: "Larkfield",
  description: "A fictional mid-size professional services and logistics company.",
  aiSeatLicense: {
    vendor: "Ostrava AI",
    product: "Ostrava Assistant Enterprise",
    tiers: [
      { name: "Standard", monthlyRate: 24, seats: 1180 },
      { name: "Premium", monthlyRate: 60, seats: 140 },
    ],
    spendingCap: 520000,
    changeOrderTriggerPct: 90,
  },
} as const;
