/**
 * Dashboard locale rule: Persian language and calendar, Latin digits.
 *
 * Every numeric readout on this dashboard prints Latin numerals, while dates stay on the
 * Persian calendar and copy stays in Persian. `Intl` gives no direct switch for that, so
 * the locale is pinned to `fa-IR` and the numbering system to `latn` in one place; a bare
 * `new Intl.NumberFormat("fa-IR")` would print ۱٬۲۳۴٫۸ instead of 1,234.8.
 *
 * Callers build their formatters once at module scope, as they did before, and pass the
 * per-surface options (`maximumFractionDigits`, `hour`/`minute`, …) through these helpers.
 */
const PERSIAN_LOCALE = "fa-IR";

/** Persian locale with Latin numerals, which also swaps in Latin grouping separators. */
const LATIN_DIGITS = { numberingSystem: "latn" } as const;

/** Number formatter for Persian copy that must print Latin digits. */
export function createPersianNumberFormat(options: Intl.NumberFormatOptions = {}) {
  return new Intl.NumberFormat(PERSIAN_LOCALE, { ...LATIN_DIGITS, ...options });
}

/** Date/time formatter on the Persian calendar that must print Latin digits. */
export function createPersianDateTimeFormat(options: Intl.DateTimeFormatOptions = {}) {
  return new Intl.DateTimeFormat(PERSIAN_LOCALE, { ...LATIN_DIGITS, ...options });
}

/** One-off number formatting for values that are not rendered in a hot path. */
export function formatPersianNumber(value: number, options: Intl.NumberFormatOptions = {}) {
  return createPersianNumberFormat(options).format(value);
}
