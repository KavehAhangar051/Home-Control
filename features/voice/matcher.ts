/**
 * تطبیق متن شنیده‌شده با فرمان‌های تعریف‌شدهٔ کاربر.
 *
 * اول تطبیق دقیق روی فرم فشرده، وگرنه نزدیک‌ترین عبارت با شباهت حداقل ۰٫۸۸ و حاشیهٔ
 * ابهام حداقل ۰٫۰۵ نسبت به گزینهٔ دوم. فرمان‌های با حالت «دقیق» فقط با تطبیق دقیق اجرا می‌شوند.
 */

import type { VoiceCommand } from "@/features/iot/hooks/store/types";
import { compactVoiceText, voiceTextSimilarity } from "./normalize";

/** نتیجهٔ موفق تطبیق: فرمان، امتیاز شباهت و دقیق‌بودن تطبیق. */
export interface VoiceMatch {
  command: VoiceCommand;
  score: number;
  exact: boolean;
}

/** حداقل شباهت برای پذیرش تطبیق غیر‌دقیق. */
export const VOICE_MATCH_THRESHOLD = 0.88;

/** حداقل فاصلهٔ امتیاز بهترین گزینه با گزینهٔ دوم. */
export const VOICE_MATCH_MARGIN = 0.05;

/** آیا متن فقط عبارت بیدارباش است (بدون فرمان)؟ */
export function isWakeOnlyText(text: string, wakeWord: string): boolean {
  const compact = compactVoiceText(text);
  return compact.length > 0 && compact === compactVoiceText(wakeWord);
}

/**
 * پیشوند بیدارباش را از متن حذف می‌کند تا بخش فرمان بماند.
 * ورودی: متن شنیده‌شده و عبارت بیدارباش. خروجی: فرم فشردهٔ بخش فرمان (یا کل متن).
 */
function stripWakePrefix(text: string, wakeWord: string): string {
  const compact = compactVoiceText(text);
  const wake = compactVoiceText(wakeWord);
  if (wake.length > 0 && compact.startsWith(wake)) {
    return compact.slice(wake.length);
  }
  return compact;
}

/**
 * بهترین فرمان برای متن شنیده‌شده را پیدا می‌کند.
 * ورودی: متن ASR، فهرست فرمان‌ها و عبارت بیدارباش.
 * خروجی: فرمان برنده با امتیاز، یا null اگر هیچ‌کدام به آستانه نرسیدند.
 */
export function matchVoiceText(
  text: string,
  commands: readonly VoiceCommand[],
  wakeWord: string,
): VoiceMatch | null {
  const candidate = stripWakePrefix(text, wakeWord);
  if (candidate.length === 0) return null;

  const scored: Array<VoiceMatch & { exactOnly: boolean }> = [];
  for (const command of commands) {
    const phrase = compactVoiceText(command.phrase);
    if (phrase.length === 0) continue;
    const score = voiceTextSimilarity(candidate, phrase);
    scored.push({
      command,
      score,
      exact: score === 1,
      exactOnly: command.matchingMode === "exact",
    });
  }
  if (scored.length === 0) return null;

  scored.sort((left, right) => right.score - left.score);
  const best = scored[0]!;
  if (best.exact) return { command: best.command, score: 1, exact: true };
  if (best.exactOnly || best.score < VOICE_MATCH_THRESHOLD) return null;

  // گزینهٔ دومِ غیرهم‌ارزش: اگر حاشیه کافی نبود، حدس نزن.
  const second = scored[1];
  if (second && best.score - second.score < VOICE_MATCH_MARGIN) return null;

  return { command: best.command, score: best.score, exact: false };
}
