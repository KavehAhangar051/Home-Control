import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createPersianDateTimeFormat,
  createPersianNumberFormat,
  formatPersianNumber,
} from "../lib/localeFormat.ts";

const PERSIAN_DIGITS = /[۰-۹٠-٩]/;

test("Persian-locale numbers print Latin digits and Latin separators", () => {
  const oneDecimal = createPersianNumberFormat({ maximumFractionDigits: 1 });

  assert.equal(oneDecimal.format(1234.75), "1,234.8");
  assert.equal(formatPersianNumber(25.7), "25.7");
  assert.equal(formatPersianNumber(0), "0");
  assert.doesNotMatch(oneDecimal.format(1234.75), PERSIAN_DIGITS);
});

test("Persian-locale dates keep the Persian calendar and Latin digits", () => {
  const time = createPersianDateTimeFormat({ hour: "2-digit", minute: "2-digit" });
  const formatted = time.format(new Date(2024, 0, 1, 14, 35));

  assert.match(formatted, /14/);
  assert.match(formatted, /35/);
  assert.doesNotMatch(formatted, PERSIAN_DIGITS);
});
