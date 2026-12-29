package com.homecontrol.dashboard;

import java.util.Locale;

/**
 * ابزار نرمال‌سازی متن فارسی برای گیت بیدارباش «هی خانه» در لایهٔ نیتیو.
 */
final class VoiceTextParser {
    private static final int MAX_LEADING_NOISE_CHARS = 6;

    private VoiceTextParser() {
    }

    /** فرم فشردهٔ حروف/ارقام فارسی بدون فاصله، نیم‌فاصله، اعراب، محاورهٔ «خونه» و تفاوت‌های ي/ك. */
    static String compact(String text) {
        if (text == null) return "";
        String normalized = text
                .replace('ي', 'ی')
                .replace('ك', 'ک')
                .replace('ة', 'ه')
                .replace('آ', 'ا')
                .replace('\u200c', ' ')
                .replaceAll("[\u064B-\u0652\u0670]", "")
                .toLowerCase(Locale.ROOT)
                .replaceAll("خونه(?=\\s|$)", "خانه");
        return normalized.replaceAll("[^\\p{L}\\p{N}]", "");
    }

    /**
     * یافتن موقعیت شروع «هی خانه» در متن فشرده (ابتدای جمله یا با حداکثر چند نویز کوتاه پیش‌ضبط).
     * اگر پیدا نشود -۱ برمی‌گرداند.
     */
    static int findWakeIndex(String compactText, String compactWake) {
        if (compactText.isEmpty() || compactWake.isEmpty()) return -1;
        int idx = compactText.indexOf(compactWake);
        if (idx >= 0 && idx <= MAX_LEADING_NOISE_CHARS) {
            return idx;
        }
        return -1;
    }
}
