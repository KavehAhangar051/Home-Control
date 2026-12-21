const MESSAGES: Record<string, string> = {
  "common.save": "ذخیره",
  "common.cancel": "انصراف",
  "common.delete": "حذف",
  "common.close": "بستن",
  "common.retry": "تلاش مجدد",
  "common.loading": "در حال بارگذاری...",
};

export function useMessages(): (key: string, fallback?: string) => string {
  return (key: string, fallback?: string) => MESSAGES[key] ?? fallback ?? key;
}
