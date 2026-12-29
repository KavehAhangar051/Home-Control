package com.homecontrol.dashboard;

/**
 * واسط JNI به موتور tinyasr (مسیر مجزای Silero VAD برای ترد ضبط + ContextGraph برای ترد دیکد).
 *
 * هر شیء باید فقط روی یک ترد اختصاصی استفاده شود؛ Models فقط‌خواندنی و بین دو ترد مشترک است.
 */
public final class TinyAsrJni {
    private static boolean loaded;

    static {
        try {
            System.loadLibrary("voiceasr");
            loaded = true;
        } catch (UnsatisfiedLinkError error) {
            loaded = false;
        }
    }

    private TinyAsrJni() {
    }

    /** کتابخانهٔ نیتیو بارگذاری شده است؟ */
    public static boolean isLoaded() {
        return loaded;
    }

    /** بارگذاری مدل ASR و Silero VAD از مسیر فایل؛ صفر یعنی خطا. */
    public static native long nativeLoad(String asrPath, String vadPath);

    /** آخرین خطای موتور. */
    public static native String nativeLastError();

    /** نسخهٔ API موتور. */
    public static native int nativeVersion();

    /** چفت‌کردن تردِ دیکد به هسته‌های بزرگ/اصلی؛ تعداد هسته‌های بزرگ را برمی‌گرداند. */
    public static native int nativePinBigCores();

    /** تنظیم تعداد تردهای موازی پردازش مدل. */
    public static native void nativeSetThreads(long models, int threads);

    /** آزادسازی مدل لودشده. */
    public static native void nativeFreeModels(long models);

    /** ساخت نمونهٔ Silero VAD اختصاصی برای ترد ضبط صدا. */
    public static native long nativeVadNew(long models);

    /** تشخیص گفتار فریم ۳۲ms با Silero VAD (خروجی ۱ = گفتار، ۰ = سکوت). */
    public static native int nativeVadPush(long vad, float[] pcm);

    /** بازنشانی وضعیت Silero VAD. */
    public static native void nativeVadReset(long vad);

    /** آزادسازی Silero VAD. */
    public static native void nativeVadFree(long vad);

    /** ساخت دیکودر سریع فارسی با beam مشخص (۰ یا >=۲ برای فعال‌ماندن ContextGraph). */
    public static native long nativeFastNew(long models, int beam);

    /** ساخت گراف بایاس عبارات از روی متن چندخطی فرمان‌ها. */
    public static native void nativeFastSetContext(long fast, String phrasesNewline, float score);

    /** دیکد تک‌مرحله‌ای یک فرمان کامل و بازگشت مستقیم متن UTF-8. */
    public static native String nativeFastDecode(long fast, float[] pcm);

    /** آزادسازی دیکودر سریع. */
    public static native void nativeFastFree(long fast);
}
