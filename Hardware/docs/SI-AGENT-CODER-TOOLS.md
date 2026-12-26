# راهنمای ابزارهای Si Agent Coder — Home-Control-Hardwar-Codes

این راهنما مکمل `AGENTS.md` است؛ قواعد PlatformIO، C/C++ tooling، firmware و همگام‌سازی همان فایل اولویت دارند.

## 1) قرارداد MCP
- در شروع نشست فهرست live ابزارها و schema ورودی هر ابزار را بررسی کن؛ نام/پارامتر را حدس نزن.
- خروجی MCP فقط شواهد کمکی است؛ با سورس، مستندات رسمی، تست، اندازه‌گیری و در صورت نیاز سخت‌افزار واقعی اعتبارسنجی کن.
- ابزارهای غیرمرتبط را فراخوانی نکن. Secret، Token، داده شخصی یا کد خصوصی را در Exa یا Graphify Memory قرار نده.

## 2) انتخاب ابزار
| ابزار | کاربرد |
|---|---|
| Graphify | کشف symbol، مسیر فراخوانی، وابستگی، impact، تست و الگوهای موجود Firmware |
| Context7 | مستندات جاری PlatformIO، ESP-IDF، Arduino، کتابخانه‌ها، API و CLI |
| CodSpeed | benchmarkهای ثبت‌شده و flamegraph؛ فقط برای repoهای فعال حساب |
| Exa | پژوهش وب جاری، datasheet، منابع رسمی و استخراج صفحات |
| Agentic Atlas | الگوهای معماری و طراحی read-only |

## 3) Graphify
مخزن هدف: `KavehAhangar051/Home-Control-Hardwar-Codes`. در تمام فراخوانی‌ها `repository_id` را صریح بفرست.
1. `list_repositories` و `graph_stats` برای وضعیت index.
2. پیش از edit، `recall` با repository_id، query، paths/symbols مرتبط، `profile: "agent"`، `include_candidates: false` و `include_turns: false`.
3. `graphify_rank_files` برای یافتن فایل، `query_graph` برای فهم رفتار، `graphify_find` برای fragment symbol و `graphify_node` برای definition/neighbors.
4. پیش از تغییر مهم: `graphify_impact({target, repository_id, include_risk: true})` و `graphify_tests_for({target, repository_id})`.
5. برای تحلیل بیشتر: `graphify_callers`، `graphify_trace`، `graphify_file_neighbors`، `graphify_imports_exports` و `graphify_patterns`.
6. impact فقط ارتباطات مستقیم و محدود را نشان می‌دهد؛ تست‌های لینک‌شده پوشش کامل نیستند. کد و test folder را واقعاً بررسی کن.
7. `remember` فقط برای تصمیم پایدار و غیرمحرمانه و با repository_id صریح؛ حافظه workspace-backed است.

## 4) Context7
برای API/SDK/CLI خارجی، اول `resolve_library_id({libraryName, query})` و سپس `query_docs({libraryId, query, language, version})`.
نسخه واقعی PlatformIO، ESP-IDF، Arduino Core یا کتابخانه را از فایل‌های پیکربندی بخوان؛ سؤال مستندات را به یک موضوع مشخص محدود کن. مستندات جاری رسمی بر حافظه مدل اولویت دارند.

## 5) CodSpeed
این repo فعلاً در حساب CodSpeed فعال نیست. ابتدا `list_repositories` را بررسی کن؛ اگر Hardware در فهرست نبود، benchmark یا نتیجه CodSpeed ادعا نکن.
در صورت فعال‌شدن، `list_runs`، `get_run`، `compare_runs`، `get_benchmark_result`، `query_flamegraph` و `list_threads` را متناسب با نیاز استفاده کن؛ `list_findings`/`get_finding` برای پیشنهادها.
Simulation، WallTime و Memory را با هم مقایسه نکن و هشدار اختلاف CPU/toolchain را رعایت کن. برای Firmware، تست PlatformIO و اندازه‌گیری روی برد واقعی معیار اصلی‌اند. اگر finding اجرا شد، `fixes COD-<id>` را در commit message بنویس.

## 6) Exa
- `web_search_exa({query, objective, numResults})`: query طبیعی و objective دقیق؛ datasheet و منابع رسمی سازنده/پروژه را در اولویت قرار بده.
- `web_fetch_exa({urls})`: استخراج صفحه شناخته‌شده.
- `web_search_advanced_exa`: فقط اگر ابزار در tools/list وجود دارد و فیلتر تاریخ/دامنه لازم است.
- `agent_run`: فقط برای پژوهش چندمرحله‌ای یا خروجی ساخت‌یافته و پس از تأیید صریح کاربر درباره هزینه. برای پیگیری `agent_run_status({runId})`.
نتایج را با نسخه واقعی قطعه، دیتاشیت سازنده و محدودیت سخت‌افزار تطبیق بده.

## 7) Agentic Atlas
- `atlas_orient` برای کشف الگوی مناسب؛ `atlas_cards` برای مقایسه تا ۸ ID؛ `atlas_read` برای متن کامل یا بخش دقیق؛ `atlas_links` برای روابط (cursor تا انتها)؛ `atlas_navigate` برای مرور کل درخت/tour.
- coherence و ID/slug برگشتی را حفظ کن؛ چیزی را حدس نزن. Atlas فقط read-only است و جایگزین دیتاشیت یا docs نیست.

## 8) گردش‌کار Firmware
1. خواندن `AGENTS.md` و راهنمای Skill مرتبط.
2. Graphify recall، کشف کد، impact و تست‌های مرتبط.
3. Context7 برای API/SDK؛ Exa برای datasheet و پژوهش خارجی؛ Atlas برای تصمیم معماری غیرساده.
4. حفظ قراردادهای GPIO/ADC، پروتکل، timing، RAM و سازگاری Core v2/v3.
5. فقط بیلدهای مرتبط (`esp32s3` / `esp32s3_core3` / `esp32dev` / `esp32dev_core3`) و C/C++ format و lint (`cppcheck`/`clang-tidy`) مطابق AGENTS؛ نیازی به اجرای تست‌ها و `typecheck` (`clangd`) نیست.
6. نتیجه ابزارها و تست‌ها را با سورس و محدودیت سخت‌افزار تطبیق بده.
7. تغییرات را گروهی روی main commit کن و sync والد را بررسی کن.

## 9) محدودیت‌های فعلی
- Graphify: این مخزن مستقل index شده و قابل query است.
- CodSpeed: Hardware فعلاً در حساب ثبت/فعال نیست.
- Graphify Free سه مخزن را index می‌کند؛ Home-Control-DB مستقل index نشده و Agent آن از گراف والد با scope `Database/` استفاده می‌کند.
- Exa برای search، fetch، advanced search و agent_run پیکربندی شده؛ ابزارهای اختیاری فقط در صورت حضور در tools/list قابل استفاده‌اند.

## 10) تحویل
- فقط `main`؛ Branch و PR ممنوع؛ `git pull`، force-push و بازنویسی تاریخ ممنوع.
- تغییرات مرتبط را با Conventional Commit معنادار گروه‌بندی کن.
- یک نسخه canonical را ویرایش کن؛ کپی parent/child را جداگانه تغییر نده. برای تغییر sync، `SYNC_ARCHITECTURE.md` والد را بخوان.
- هیچ تست، build، benchmark، flash یا نتیجه سخت‌افزاری را بدون اجرای واقعی موفق اعلام نکن.
