package com.homecontrol.dashboard;

/**
 * واسط JNI به موتور tinyasr (مسیر سریع Silero VAD + ContextGraph تک‌مرحله‌ای).
 *
 * همهٔ فراخوانی‌ها روی رشتهٔ اختصاصی صدا انجام می‌شوند؛ اشیا thread-safe نیستند.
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

    /** چفت‌کردن رشتهٔ صدا به هسته‌های بزرگ/اصلی؛ تعداد هسته‌های بزرگ را برمی‌گرداند. */
    public static native int nativePinBigCores();

    /** تنظیم تعداد رشته‌های موازی پردازش مدل. */
    public static native void nativeSetThreads(long models, int threads);

    /** آزادسازی مدل لودشده. */
    public static native void nativeFreeModels(long models);

    /** ساخت دیکودر سریع فارسی با beam مشخص (حداقل ۲ برای فعال‌ماندن ContextGraph). */
    public static native long nativeFastNew(long models, int beam);

    /** ساخت گراف بایاس عبارات از روی متن چندخطی فرمان‌ها. */
    public static native void nativeFastSetContext(long fast, String phrasesNewline, float score);

    /** تشخیص گفتار فریم ۳۲ms با Silero VAD (خروجی ۱ = گفتار، ۰ = سکوت). */
    public static native int nativeFastVad(long fast, float[] pcm);

    /** بازنشانی وضعیت Silero VAD. */
    public static native void nativeFastResetVad(long fast);

    /** دیکد تک‌مرحله‌ای یک فرمان کامل و بازگشت مستقیم متن UTF-8. */
    public static native String nativeFastDecode(long fast, float[] pcm);

    /** آزادسازی دیکودر سریع. */
    public static native void nativeFastFree(long fast);
}
