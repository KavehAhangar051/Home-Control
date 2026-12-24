# راهنمای ابزارهای Si Agent Coder — Home-Control-DB

این راهنما مکمل `AGENTS.md` است؛ مستندات رسمی Cloudflare، محدودیت‌ها، schemaها و قواعد همگام‌سازی بر هر خلاصه‌ای مقدم‌اند.

## 1) قرارداد MCP
- در شروع نشست، فهرست live ابزارهای MCP و schema ورودی ابزارهای مرتبط را بررسی کن؛ نام یا پارامتر را حدس نزن.
- خروجی ابزارها شواهد کمکی هستند و باید با سورس Database، مستندات رسمی Cloudflare و تست تطبیق داده شوند.
- فقط ابزارهای مرتبط را فراخوانی کن. Secret، Token، داده شخصی یا کد خصوصی را به Exa یا Graphify Memory نفرست.

## 2) انتخاب ابزار
| ابزار | کاربرد |
|---|---|
| Graphify | کشف کد، وابستگی، مسیر فراخوانی، impact و تست‌های مرتبط |
| Context7 | مستندات جاری Cloudflare Workers/D1/KV/R2/DO/Queues/Vectorize/AI/Agents |
| CodSpeed | benchmark و پروفایلینگ repoهای فعال در حساب |
| Exa | پژوهش جاری، منابع اولیه Cloudflare و استخراج صفحات |
| Agentic Atlas | الگوهای طراحی/معماری read-only |

## 3) Graphify — محدودیت و روش ویژه این مخزن
مخزن `KavehAhangar051/Home-Control-DB` در workspace فعلی Graphify مستقل index نشده است؛ پلن Free حداکثر سه مخزن را index می‌کند. اتصال Graphify این Agent به گراف parent یعنی `KavehAhangar051/Home-Control` تغییر کرده تا کد Database همگام‌شده از مسیر `Database/` قابل بررسی باشد.

- در تمام فراخوانی‌ها `repository_id: "KavehAhangar051/Home-Control"` را صریح بفرست.
- برای کار DB همه پرس‌وجوها، فایل‌ها و مسیرها را به `Database/` محدود کن. برای query عمومی حتماً نام مسیر را در سؤال بیاور.
- قبل از edit، `recall` با repository_id والد، query مشخص، paths زیر `Database/`، `profile: "agent"`، `include_candidates: false` و `include_turns: false`.
- `graphify_rank_files` برای کشف فایل و `query_graph` برای رفتار؛ سپس `graphify_impact({target, repository_id, include_risk: true})` و `graphify_tests_for({target, repository_id})`.
- در صورت نیاز `graphify_node`، `graphify_callers`، `graphify_trace`، `graphify_file_neighbors`، `graphify_imports_exports` و `graphify_patterns`.
- گراف والد ممکن است کد Dashboard و Hardware را نیز ببیند؛ فقط وقتی قرارداد integration واقعاً نیاز دارد از مرز `Database/` خارج شو.
- `remember` فقط برای تصمیم پایدار، غیرمحرمانه و مرتبط با Database؛ repository_id والد را صریح بده و مسیر `Database/` را در متن note ذکر کن.

## 4) Context7 — الزام Cloudflare
برای هر تغییر در Workers، D1، KV، R2، Durable Objects، Queues، Vectorize، Workers AI یا Agents SDK:
1. `resolve_library_id({libraryName, query})` برای مستندات رسمی Cloudflare را اجرا کن.
2. library ID معتبر را انتخاب کن.
3. `query_docs({libraryId, query, language: "TypeScript", version})` را با نسخه واقعی Wrangler/SDK و یک سؤال محدود اجرا کن.
4. برای limits/quotas، مستندات رسمی صفحه limits همان محصول را پیدا کن؛ اعداد را از حافظه مدل حدس نزن.
5. خطاهای 404، 429، redirect و نسخه نزدیک را گزارش کن؛ مستندات قدیمی را به‌عنوان نسخه جاری معرفی نکن.

## 5) CodSpeed
این مخزن فعلاً در حساب CodSpeed فعال نیست. ابتدا `list_repositories` را بررسی کن؛ اگر DB در فهرست نیست، benchmark یا نتیجه‌ای برای آن ادعا نکن.
در صورت فعال‌شدن: `list_runs`، `get_run`، `compare_runs`، `get_benchmark_result`، `query_flamegraph`، `list_threads` و `list_findings`/`get_finding` را متناسب با نیاز به‌کار ببر.
WallTime، Simulation و Memory هم‌ارز نیستند و Environment Differences باید بررسی شود. برای finding اجراشده، `fixes COD-<id>` را در commit message بیاور.

## 6) Exa
- `web_search_exa({query, objective, numResults})`: جست‌وجوی منابع رسمی/اولیه؛ objective دقیق و متمرکز بنویس.
- `web_fetch_exa({urls})`: خواندن URL مشخص و استخراج Markdown.
- `web_search_advanced_exa`: فقط اگر در tools/list موجود است و فیلتر تاریخ/دامنه لازم است.
- `agent_run`: پژوهش چندمرحله‌ای یا structured output؛ metered است و فقط پس از تأیید صریح کاربر درباره هزینه/بودجه اجرا شود. اجرای جاری را با `agent_run_status({runId})` پیگیری کن.
برای claimهای حساس به نسخه/limit، نتیجه Exa را با docs رسمی و Context7 تطبیق بده.

## 7) Agentic Atlas
- `atlas_orient` برای کشف الگوی مناسب؛ `atlas_cards` برای مقایسه حداکثر 8 شناسه؛ `atlas_read` برای متن کامل/بخش دقیق؛ `atlas_links` برای روابط (cursor تا پایان)؛ `atlas_navigate` برای مرور کل درخت/tour.
- coherence و ID/slug برگشتی را حفظ کن. Atlas فقط read-only است و جایگزین مستندات رسمی Cloudflare نیست.

## 8) گردش‌کار DB
1. خواندن `AGENTS.md` و تعیین اینکه تغییر فقط DB است یا قرارداد Dashboard/Hardware/Native را هم تحت‌تأثیر قرار می‌دهد.
2. Graphify recall و جست‌وجو فقط در `Database/`؛ impact و تست‌های مرتبط قبل از تغییر.
3. Context7 برای docs و limits جاری Cloudflare؛ Exa برای پژوهش بیرونی و Atlas برای تصمیم معماری غیرساده.
4. تغییر schema/migration/query را با حفظ سازگاری و idempotency طراحی کن.
5. تست/typecheck مرتبط و `wrangler types` در صورت تغییر binding را اجرا کن.
6. Deploy فقط طبق رویه مستند و مجوز درخواست کاربر؛ commit یا sync به معنی deploy موفق Worker نیست.
7. فقط نسخه canonical را در مخزن فرزند ویرایش کن و sync parent را طبق `SYNC_ARCHITECTURE.md` بررسی کن.

## 9) وضعیت فعلی دسترسی
- Graphify: این Agent از گراف parent Home-Control استفاده می‌کند و باید به `Database/` محدود بماند؛ DB مستقل index نشده است.
- CodSpeed: این repo در حساب فعلی فعال نیست.
- Exa: اتصال برای `web_search_exa`، `web_fetch_exa`، `web_search_advanced_exa` و `agent_run` تنظیم شده؛ ابزارهای اختیاری فقط اگر tools/list نشان دهد قابل فراخوانی‌اند.
- Graphify Free حداکثر سه مخزن indexشده دارد؛ Home-Control، Dashboard و Hardware فعلاً سه جایگاه را پر کرده‌اند.

## 10) تحویل
- فقط `main`؛ branch و PR ممنوع؛ `git pull`، force-push و بازنویسی تاریخ ممنوع.
- تغییرات مرتبط را در commit معنادار Conventional گروه‌بندی کن.
- نسخه canonical را تغییر بده و sync را verify کن؛ sync به‌تنهایی اثبات deploy نیست.
- هیچ تست، wrangler check، sync یا deploy را بدون اجرای واقعی موفق اعلام نکن.
