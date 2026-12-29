package com.homecontrol.dashboard;

import java.util.Locale;

/**
 * ابزار سادهٔ نرمال‌سازی متن فارسی برای گیت بیدارباش «هی خانه» در لایهٔ نیتیو.
 */
final class VoiceTextParser {

    private VoiceTextParser() {
    }

    /** فرم فشردهٔ حروف/ارقام فارسی بدون فاصله، اعراب و تفاوت‌های ي/ك. */
    static String compact(String text) {
        if (text == null) return "";
        String normalized = text
                .replace('ي', 'ی')
                .replace('ك', 'ک')
                .replace('ة', 'ه')
                .replace('آ', 'ا')
                .toLowerCase(Locale.ROOT);
        return normalized.replaceAll("[^\\p{L}\\p{N}]", "");
    }
}
