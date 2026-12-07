/** Display helpers. The dollar sign is a stand-in for any currency. */

const whole = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const cents = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const compact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});
const plain = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/** Whole amounts show no cents. Anything else shows two decimals. */
export function money(value: number): string {
  return Number.isInteger(value) ? whole.format(value) : cents.format(value);
}

export function moneyCompact(value: number): string {
  return compact.format(value);
}

export function num(value: number): string {
  return plain.format(value);
}
