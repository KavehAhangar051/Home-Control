/**
 * تطبیق متن شنیده‌شده با فرمان‌های تعریف‌شدهٔ کاربر.
 *
 * اول تطبیق دقیق روی هستهٔ قصد (بعد از حذف بیدارباش «هی خانه» و افعال کمکی مثل «بشه/بشود»)،
 * وگرنه نزدیک‌ترین عبارت با شباهت حداقل ۰٫۸۶ و حاشیهٔ ابهام حداقل ۰٫۰۵ و رعایت قطبیت روشن/خاموش.
 */

import type { VoiceCommand } from "@/features/iot/hooks/store/types";
import {
  compactVoiceIntent,
  compactVoiceText,
  detectVoicePolarity,
  voiceTextSimilarity,
} from "./normalize";

/** عبارت بیدارباش ثابت سیستم. */
export const VOICE_WAKE_WORD = "هی خانه";

/** نتیجهٔ موفق تطبیق: فرمان، امتیاز شباهت و دقیق‌بودن تطبیق. */
export interface VoiceMatch {
  command: VoiceCommand;
  score: number;
  exact: boolean;
}

/** حداقل شباهت برای پذیرش تطبیق غیر‌دقیق روی هستهٔ فرمان. */
export const VOICE_MATCH_THRESHOLD = 0.86;

/** حداقل فاصلهٔ امتیاز بهترین گزینه با گزینهٔ دوم. */
export const VOICE_MATCH_MARGIN = 0.05;

/** آیا متن فقط عبارت بیدارباش «هی خانه» است (بدون فرمان)؟ */
export function isWakeOnlyText(text: string): boolean {
  const compact = compactVoiceText(text);
  return compact.length > 0 && compact === compactVoiceText(VOICE_WAKE_WORD);
}

/**
 * پیشوند بیدارباش «هی خانه» را از متن حذف می‌کند تا بخش فرمان بماند.
 */
function stripWakePrefix(text: string): string {
  const compact = compactVoiceText(text);
  const wake = compactVoiceText(VOICE_WAKE_WORD);
  if (wake.length > 0 && compact.startsWith(wake)) {
    return compact.slice(wake.length);
  }
  return compact;
}

function stripWakePrefixFromSpaced(text: string): string {
  const trimmed = text.trim();
  const compact = compactVoiceText(trimmed);
  const wake = compactVoiceText(VOICE_WAKE_WORD);
  if (!compact.startsWith(wake)) return trimmed;
  // حذف کلمات پیشوند «هی خانه» / «هی خونه» با حفظ فاصلهٔ بقیه کلمات برای تحلیل پرکننده و قطبیت.
  return trimmed.replace(/^\s*هی[\s\u200c]*(?:خانه|خونه)\s*/u, "").trim();
}

/**
 * بهترین فرمان برای متن شنیده‌شده را پیدا می‌کند.
 * ورودی: متن ASR و فهرست فرمان‌ها.
 * خروجی: فرمان برنده با امتیاز، یا null اگر هیچ‌کدام به آستانه نرسیدند.
 */
export function matchVoiceText(
  text: string,
  commands: readonly VoiceCommand[],
): VoiceMatch | null {
  const rawWithoutWake = stripWakePrefix(text);
  if (rawWithoutWake.length === 0) return null;

  const spacedWithoutWake = stripWakePrefixFromSpaced(text);
  const candidateIntent = compactVoiceIntent(spacedWithoutWake);
  const candidatePolarity = detectVoicePolarity(spacedWithoutWake);

  const scored: Array<VoiceMatch & { exactOnly: boolean }> = [];
  for (const command of commands) {
    const phraseRaw = compactVoiceText(command.phrase);
    const phraseIntent = compactVoiceIntent(command.phrase);
    if (phraseRaw.length === 0 || phraseIntent.length === 0) continue;

    // گارد قطبیت: فرمان «روشن» هرگز نباید با گفتار «خاموش» اجرا شود (و برعکس).
    const phrasePolarity = detectVoicePolarity(command.phrase);
    if (
      (candidatePolarity === "on" && phrasePolarity === "off") ||
      (candidatePolarity === "off" && phrasePolarity === "on")
    ) {
      continue;
    }

    const isExactMatch =
      command.matchingMode === "exact"
        ? rawWithoutWake === phraseRaw
        : rawWithoutWake === phraseRaw || candidateIntent === phraseIntent;
    const score = isExactMatch ? 1 : voiceTextSimilarity(candidateIntent, phraseIntent);
    scored.push({
      command,
      score,
      exact: isExactMatch,
      exactOnly: command.matchingMode === "exact",
    });
  }
  if (scored.length === 0) return null;

  scored.sort((left, right) => right.score - left.score);
  const best = scored[0]!;
  if (best.exact) return { command: best.command, score: 1, exact: true };
  if (best.exactOnly || best.score < VOICE_MATCH_THRESHOLD) return null;

  const second = scored[1];
  if (second && best.score - second.score < VOICE_MATCH_MARGIN) return null;

  return { command: best.command, score: best.score, exact: false };
}
