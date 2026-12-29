/**
 * نرمال‌سازی متن گفتار فارسی برای تطبیق فرمان صوتی.
 *
 * خروجی مدل نقطه‌گذاری، ارقام فارسی و نیم‌فاصله دارد؛ تطبیق باید روی متنی انجام شود که
 * از این تفاوت‌های نمایشی مستقل است. دو فرم برمی‌گردد:
 * - spaced: کلمه‌ها با یک فاصله و ارقام لاتین (برای نمایش)
 * - compact: همان متن بدون فاصله (برای مقایسهٔ دقیق)
 */

/** تبدیل ارقام فارسی و عربی به ارقام لاتین. */
function toEnglishDigits(text: string): string {
  return text
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

/**
 * متن خام ASR یا عبارت کاربر را نرمال می‌کند.
 * ورودی: متن خام. خروجی: متن نرمال‌شده با فاصلهٔ تکی بین کلمه‌ها.
 */
export function normalizeVoiceText(input: string): string {
  return toEnglishDigits(input)
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/ة/g, "ه")
    .replace(/آ/g, "ا")
    .replace(/[ً-ْٰ]/g, "")
    .replace(/‌/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** فرم فشرده (بدون فاصله) برای مقایسهٔ دقیق و محاسبهٔ شباهت. */
export function compactVoiceText(input: string): string {
  return normalizeVoiceText(input).replace(/ /g, "");
}

/**
 * فاصلهٔ Damerau-Levenshtein (با جابه‌جایی دو حرف مجاور هم یک خطا شمرده می‌شود).
 * ورودی: دو رشتهٔ فشرده. خروجی: تعداد ویرایش لازم برای تبدیل اولی به دومی.
 */
export function damerauDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const dist: number[][] = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dist[i]![j] = Math.min(
        dist[i - 1]![j]! + 1,
        dist[i]![j - 1]! + 1,
        dist[i - 1]![j - 1]! + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dist[i]![j] = Math.min(dist[i]![j]!, dist[i - 2]![j - 2]! + 1);
      }
    }
  }
  return dist[a.length]![b.length]!;
}

/** شباهت کاراکتری بین صفر (بی‌ربط) تا یک (دقیقاً یکسان). */
export function voiceTextSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - damerauDistance(a, b) / maxLen;
}
