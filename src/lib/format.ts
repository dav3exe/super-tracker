const SUBSCRIPT_DIGITS = "₀₁₂₃₄₅₆₇₈₉";

const toSubscript = (n: number) =>
  String(n)
    .split("")
    .map((d) => SUBSCRIPT_DIGITS[Number(d)])
    .join("");

const COMPACT_UNITS = [
  { value: 1, symbol: "" },
  { value: 1e3, symbol: "K" },
  { value: 1e6, symbol: "M" },
  { value: 1e9, symbol: "B" },
  { value: 1e12, symbol: "T" },
];

/** 1_250_000 → "1.25M". Returns "N/A" for missing values. */
export const formatCompact = (amount: number | null | undefined): string => {
  if (amount == null || Number.isNaN(amount)) return "N/A";

  const abs = Math.abs(amount);
  let index = COMPACT_UNITS.findLastIndex((unit) => abs >= unit.value);
  if (index < 0) index = 0;

  let scaled = parseFloat((amount / COMPACT_UNITS[index].value).toFixed(2));
  // 999,999 rounds to 1000K; show that as 1M instead.
  if (Math.abs(scaled) >= 1000 && index < COMPACT_UNITS.length - 1) {
    index += 1;
    scaled = parseFloat((amount / COMPACT_UNITS[index].value).toFixed(2));
  }
  return `${scaled}${COMPACT_UNITS[index].symbol}`;
};

/** 1234.5 → "$1,234.50" */
export const formatUsd = (value: number): string =>
  `$${value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

/** 1234.5 → "+$1,234.50", -12 → "−$12.00" */
export const formatSignedUsd = (value: number): string =>
  `${value >= 0 ? "+" : "−"}${formatUsd(Math.abs(value))}`;

/** 12.345 → "+12.35%" */
export const formatSignedPct = (value: number, digits = 2): string =>
  `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(digits)}%`;

/** 52000 → "$52.0K", 4_200_000 → "$4.20M" */
export const formatMarketCap = (usd: number): string => {
  if (usd >= 1_000_000_000) return `$${(usd / 1_000_000_000).toFixed(2)}B`;
  if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(2)}M`;
  if (usd >= 1_000) return `$${(usd / 1_000).toFixed(1)}K`;
  return `$${usd.toFixed(0)}`;
};

/**
 * Memecoin prices often have many leading zeros. Collapse them into a
 * subscript count so they stay readable: 0.00000123 → "0.0₅123".
 */
export const formatTokenPrice = (price: number, significant = 4): string => {
  if (!Number.isFinite(price) || price === 0) return "0";
  if (price >= 1) {
    return price.toLocaleString("en-US", { maximumFractionDigits: 4 });
  }
  // Round first, then read the exponent, so a carry (0.00099996 → 0.001)
  // lands in the right place instead of dropping a digit.
  const [mantissa, exponent] = price.toExponential(significant - 1).split("e");
  const leadingZeros = -Number(exponent) - 1;
  if (leadingZeros < 3) return Number(`${mantissa}e${exponent}`).toPrecision(significant);

  const digits = mantissa.replace(".", "").replace(/0+$/, "") || "0";
  return `0.0${toSubscript(leadingZeros)}${digits}`;
};

export const shortenAddress = (address: string, chars = 4): string =>
  `${address.slice(0, chars)}…${address.slice(-chars)}`;
