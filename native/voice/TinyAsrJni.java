package com.homecontrol.dashboard;

/**
 * واسط JNI به موتور tinyasr (کتابخانهٔ استاتیک Rust که با scripts/build-voice-engine.mjs ساخته می‌شود).
 *
 * همهٔ فراخوانی‌ها باید از یک رشتهٔ ثابت (رشتهٔ صدا) انجام شوند؛ اشیا thread-safe نیستند.
 */
public final class TinyAsrJni {
    private static boolean loaded;

    static {
        try {
            System.loadLibrary("voiceasr");
            loaded = true;
        } catch (UnsatisfiedLinkError error) {
            // بیلد بدون libvoiceasr (اسکریپت موتور اجرا نشده) همچنان باید بالا بیاید و خطا بدهد.
            loaded = false;
        }
    }

    private TinyAsrJni() {
    }

    /** کتابخانهٔ نیتیو بارگذاری شده است؟ */
    public static boolean isLoaded() {
        return loaded;
    }

    /** بارگذاری مدل از مسیر فایل؛ هندل صفر یعنی خطا (دلیل در خطای آخر). */
    public static native long nativeLoad(String asrPath, String vadPath);

    /** آخرین خطای موتور (متن انگلیسی موتور). */
    public static native String nativeLastError();

    /** نسخهٔ API موتور. */
    public static native int nativeVersion();

    /** طول chunk استریمینگ مدل (ms)؛ فقط برای گزارش. */
    public static native int nativeChunkMs(long models);

    /**
     * چفت‌کردن رشتهٔ جاری به هسته‌های بزرگ؛ تعداد هسته‌های بزرگ را برمی‌گرداند (۰ = ناموفق).
     * باید روی همان رشته‌ای صدا زده شود که بعداً tinyasr_set_threads فراخوانی می‌شود.
     */
    public static native int nativePinBigCores();

    /** تعداد رشته‌های موازی موتور (۱ = فقط رشتهٔ جاری). */
    public static native void nativeSetThreads(long models, int threads);

    /** ساخت نشست فارسی با beam=۱ (سریع‌ترین)؛ هندل صفر یعنی خطا. */
    public static native long nativeNewSession(long models);

    /** فرستاد فریم صدای ۱۶k مونو؛ خروجی آرایهٔ JSON رویدادهاست. */
    public static native String nativePush(long session, float[] pcm);

    /** پایان اجباری و گرفتن متن commit؛ خروجی آرایهٔ JSON رویدادهاست. */
    public static native String nativeFinish(long session);

    /** آزادسازی نشست. */
    public static native void nativeFreeSession(long session);

    /** آزادسازی مدل لودشده. */
    public static native void nativeFreeModels(long models);
}
