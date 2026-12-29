package com.homecontrol.dashboard;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Locale;

/**
 * پارس رویدادهای JSON موتور و ابزارهای متن/صدای ساده برای سرویس شنود.
 *
 * ورودی‌ها خروجی خام tinyasr هستند؛ خروجی‌ها متن تمیز برای تطبیق و ماشه‌های سکوت‌اند.
 */
final class VoiceTextParser {

    private VoiceTextParser() {
    }

    /** نتیجهٔ پارس رویدادهای partial. */
    static final class Parsed {
        boolean hasPartial = false;
        String openText = "";
        String heardText = "";
        boolean tailEmpty = true;
    }

    /** پارس آرایهٔ JSON رویدادهای push و استخراج آخرین partial. */
    static Parsed parseEvents(String json) {
        Parsed parsed = new Parsed();
        try {
            JSONArray events = new JSONArray(json == null ? "[]" : json);
            for (int i = 0; i < events.length(); i++) {
                JSONObject event = events.optJSONObject(i);
                if (event == null || !"partial".equals(event.optString("type"))) continue;
                String open = joinWords(event.optJSONArray("open"));
                String tail = joinWords(event.optJSONArray("tail"));
                parsed.hasPartial = true;
                parsed.openText = open;
                parsed.heardText = tail.isEmpty() ? open : (open + " " + tail).trim();
                parsed.tailEmpty = tail.isEmpty();
            }
        } catch (Exception ignored) {
        }
        return parsed;
    }

    /** پارس commit نهایی از خروجی finish و چسباندن کلمه‌ها. */
    static String parseCommit(String json) {
        StringBuilder text = new StringBuilder();
        try {
            JSONArray events = new JSONArray(json == null ? "[]" : json);
            for (int i = 0; i < events.length(); i++) {
                JSONObject event = events.optJSONObject(i);
                if (event == null || !"commit".equals(event.optString("type"))) continue;
                String words = joinWords(event.optJSONArray("words"));
                if (!words.isEmpty()) {
                    if (text.length() > 0) text.append(' ');
                    text.append(words);
                }
            }
        } catch (Exception ignored) {
        }
        return text.toString().trim();
    }

    /** چسباندن متن کلمه‌های آرایهٔ JSON با فاصله. */
    private static String joinWords(JSONArray words) {
        if (words == null) return "";
        StringBuilder text = new StringBuilder();
        for (int i = 0; i < words.length(); i++) {
            JSONObject word = words.optJSONObject(i);
            if (word == null) continue;
            String value = word.optString("text", "").trim();
            if (value.isEmpty()) continue;
            if (text.length() > 0) text.append(' ');
            text.append(value);
        }
        return text.toString().trim();
    }

    /** فرم فشرده برای مقایسهٔ بیدارباش: فقط حرف و رقم، بی‌فاصله و بی‌اعراب. */
    static String compact(String text) {
        if (text == null) return "";
        return text.toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]", "");
    }

    /** ریشهٔ میانگین مربعات یک فریم (برای گیت صدای خودمان، کنار VAD سیلرو خود موتور). */
    static float rms(float[] frame) {
        double sum = 0;
        for (float sample : frame) {
            double value = sample;
            sum += value * value;
        }
        return (float) Math.sqrt(sum / Math.max(1, frame.length));
    }
}
