/**
 * نرمال‌سازی متن گفتار فارسی برای تطبیق سریع و دقیق فرمان صوتی.
 *
 * تبدیل ارقام و حروف معادل عربی/فارسی، اصلاح محاوره («خونه» ← «خانه»)، حذف تکرار متوالی
 * کلمات («روشن روشن» ← «روشن») و پاک‌سازی افعال کمکی/کلمات پرکننده («بشه»، «بشود»، «کن»، «را»).
 */

const FILLER_WORDS = new Set([
  "بشه",
  "بشود",
  "شه",
  "شود",
  "کن",
  "بکن",
  "کنه",
  "بکنه",
  "کرد",
  "را",
  "رو",
  "لطفا",
  "بفرما",
  "الان",
  "فورا",
  "دیگه",
  "میخوام",
  "میخواهم",
  "میشه",
  "بزن",
  "بده",
]);

/** تبدیل ارقام فارسی و عربی به ارقام لاتین. */
function toEnglishDigits(text: string): string {
  return text
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

/**
 * متن خام ASR یا عبارت کاربر را نرمال می‌کند و کلمات تکراری پشت‌سرهم را یکی می‌کند.
 * ورودی: متن خام. خروجی: متن نرمال‌شده با فاصلهٔ تکی بین کلمه‌ها.
 */
export function normalizeVoiceText(input: string): string {
  const cleaned = toEnglishDigits(input)
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/ة/g, "ه")
    .replace(/آ/g, "ا")
    .replace(/[ً-ْٰ]/g, "")
    .replace(/‌/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .toLowerCase()
    .replace(/خونه(?=\s|$)/g, "خانه")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "";
  const words = cleaned.split(" ");
  const deduped: string[] = [];
  for (const word of words) {
    if (deduped.length === 0 || deduped[deduped.length - 1] !== word) {
      deduped.push(word);
    }
  }
  return deduped.join(" ");
}

/**
 * حذف کلمات پرکننده و افعال کمکی («بشه»، «بشود»، «کن»، «را»، ...) تا هستهٔ قصد فرمان بماند.
 * اگر بعد از حذف چیزی نماند، متن اصلی نرمال‌شده را برمی‌گرداند.
 */
export function normalizeVoiceIntent(input: string): string {
  const normalized = normalizeVoiceText(input);
  if (!normalized) return "";
  const kept = normalized.split(" ").filter((word) => !FILLER_WORDS.has(word));
  return kept.length > 0 ? kept.join(" ") : normalized;
}

/** فرم فشرده (بدون فاصله) برای مقایسهٔ دقیق و محاسبهٔ شباهت. */
export function compactVoiceText(input: string): string {
  return normalizeVoiceText(input).replace(/ /g, "");
}

/** فرم فشردهٔ هستهٔ قصد فرمان (بدون کلمات پرکننده و بدون فاصله). */
export function compactVoiceIntent(input: string): string {
  return normalizeVoiceIntent(input).replace(/ /g, "");
}

/** تشخیص قطبیت صریح «روشن» در برابر «خاموش» برای جلوگیری از اشتباه گرفتن دو فرمان متضاد. */
export function detectVoicePolarity(input: string): "on" | "off" | "both" | "none" {
  const words = new Set(normalizeVoiceText(input).split(" ").filter(Boolean));
  const hasOn = words.has("روشن");
  const hasOff = words.has("خاموش");
  if (hasOn && hasOff) return "both";
  if (hasOn) return "on";
  if (hasOff) return "off";
  return "none";
}

/**
 * فاصلهٔ Damerau-Levenshtein (با جابه‌جایی دو حرف مجاور هم یک خطا شمرده می‌شود).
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
