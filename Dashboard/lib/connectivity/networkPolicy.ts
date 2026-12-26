export type RuntimePlatformKind = "mobile" | "desktop";

export type ConnectivityMode =
  | "local_device"
  | "local_offline"
  | "global_online"
  | "global_offline_fallback"
  | "global_reconnected_ready";

export interface ConnectivityInput {
  isOnline: boolean;
  hasWorkerUrl: boolean;
  isMobile: boolean;
  isLocalOnly: boolean;
  isOfflineFallback?: boolean;
  workerReachable?: boolean | null;
}

export interface ConnectivitySnapshot {
  mode: ConnectivityMode;
  platform: RuntimePlatformKind;
  platformLabel: string;
  badgeLabel: string;
  title: string;
  description: string;
  recommendedAction: "none" | "sync_global" | "configure_worker" | "stay_local";
  canControlLocally: boolean;
  canSyncGlobally: boolean;
  isWarningTone: boolean;
}

export function shouldAutoProbeWorker(input: {
  isOnline: boolean;
  hasWorkerUrl: boolean;
  isLocalOnly: boolean;
  isAuthenticated?: boolean;
}): boolean {
  if (!input.isOnline || !input.hasWorkerUrl) return false;
  // Never interrupt an active local-only session automatically on reconnect;
  // probe only when on the gate or when the user already opted into Global sync.
  if (input.isLocalOnly && input.isAuthenticated) return false;
  return true;
}

export function resolveConnectivitySnapshot(input: ConnectivityInput): ConnectivitySnapshot {
  const platform: RuntimePlatformKind = input.isMobile ? "mobile" : "desktop";
  const platformLabel = input.isMobile ? "اپ موبایل" : "وب / کامپیوتر";

  // Worker configured and currently offline (or fell back to cached remote vault)
  if (input.hasWorkerUrl && (!input.isOnline || input.isOfflineFallback)) {
    return {
      mode: "global_offline_fallback",
      platform,
      platformLabel,
      badgeLabel: "آفلاین (حالت محلی فعال)",
      title: "اینترنت قطع است — کنترل محلی فعال ماند",
      description: input.isMobile
        ? "اپ موبایل بدون اینترنت از حساب و کش ذخیره‌شده روی گوشی استفاده می‌کند. برای کنترل دستگاه‌ها به Wi-Fi خانه (LocalWS) یا BLE وصل شو."
        : "ارتباط با سرور Cloudflare برقرار نیست. می‌توانی بدون انتظار با حساب محلی و دستگاه‌های کش‌شده کار کنی.",
      recommendedAction: "stay_local",
      canControlLocally: true,
      canSyncGlobally: false,
      isWarningTone: true,
    };
  }

  // Device was working locally/offline and internet is back with a Worker URL configured
  if (input.hasWorkerUrl && input.isOnline && input.isLocalOnly) {
    return {
      mode: "global_reconnected_ready",
      platform,
      platformLabel,
      badgeLabel: "اینترنت وصل شد",
      title: "اینترنت برقرار است — آماده همگام‌سازی با سرور",
      description:
        "نشست محلی شما قطع نشده است. هر زمان آماده بودی، می‌توانی با حفظ تنظیمات محلی به سرور Cloudflare (Global) متصل شوی.",
      recommendedAction: "sync_global",
      canControlLocally: true,
      canSyncGlobally: true,
      isWarningTone: false,
    };
  }

  // Worker configured and online (global mode)
  if (input.hasWorkerUrl && input.isOnline && input.workerReachable !== false) {
    return {
      mode: "global_online",
      platform,
      platformLabel,
      badgeLabel: "آنلاین (Global)",
      title: "متصل به سرویس Cloudflare (همگام‌سازی فعال)",
      description:
        "حساب کاربری، مجوزها و چیدمان داشبورد بین موبایل و کامپیوتر همگام هستند.",
      recommendedAction: "none",
      canControlLocally: true,
      canSyncGlobally: true,
      isWarningTone: false,
    };
  }

  // No Worker URL configured and offline
  if (!input.isOnline) {
    return {
      mode: "local_offline",
      platform,
      platformLabel,
      badgeLabel: "محلی و آفلاین",
      title: input.isMobile
        ? "حالت محلی موبایل (بدون اینترنت)"
        : "حالت آفلاین روی مرورگر",
      description: input.isMobile
        ? "همه سگمنت‌ها و تنظیمات روی گوشی ذخیره شده‌اند. کنترل محلی با LocalWS یا BLE بدون اینترنت کار می‌کند."
        : "برای کار بدون اینترنت می‌توانی حساب محلی بسازی و پس از اتصال اینترنت در صورت نیاز سرور Cloudflare را اضافه کنی.",
      recommendedAction: "stay_local",
      canControlLocally: true,
      canSyncGlobally: false,
      isWarningTone: true,
    };
  }

  // No Worker URL configured, online (standard first-time setup!)
  return {
    mode: "local_device",
    platform,
    platformLabel,
    badgeLabel: "حالت محلی (آماده استفاده)",
    title: input.isMobile
      ? "شروع محلی روی موبایل (اختیاری: اتصال گلوبال)"
      : "راه‌اندازی سریع روی وب / کامپیوتر",
    description:
      "اینترنت وصل است اما هنوز سرور Cloudflare تنظیم نشده. می‌توانید همین الان با حساب محلی وارد داشبورد شوید و سگمنت‌ها را ببینید، یا بعداً در بخش تنظیمات سرور گلوبال را متصل کنید.",
    recommendedAction: "configure_worker",
    canControlLocally: true,
    canSyncGlobally: false,
    isWarningTone: false,
  };
}

export interface PlatformBehaviorRow {
  platform: RuntimePlatformKind;
  title: string;
  offlineBehavior: string;
  reconnectBehavior: string;
}

export function getPlatformBehaviorGuide(): readonly PlatformBehaviorRow[] {
  return [
    {
      platform: "mobile",
      title: "اپ موبایل (آفلاین-محور)",
      offlineBehavior:
        "وقتی اینترنت قطع است، بدون انتظار با حساب ذخیره‌شده روی گوشی باز می‌شود و از LocalWS (شبکه خانه) یا BLE استفاده می‌کند.",
      reconnectBehavior:
        "وقتی اینترنت وصل شد، شما را از حساب خارج نمی‌کند؛ فقط پیشنهاد همگام‌سازی و اتصال به سرور Cloudflare نمایش داده می‌شود.",
    },
    {
      platform: "desktop",
      title: "وب / کامپیوتر (ورود و مدیریت)",
      offlineBehavior:
        "فرم راه‌اندازی محلی فوراً نمایش داده می‌شود تا بدون گیر کردن روی صفحه بارگذاری، سگمنت‌ها و تنظیمات در دسترس باشند.",
      reconnectBehavior:
        "اگر نشانی Cloudflare Worker ذخیره شده باشد، با بازگشت اینترنت می‌توانید تنظیمات محلی را با یک کلیک به سرور منتقل و همگام کنید.",
    },
  ];
}
