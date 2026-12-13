# ترجیحات کلی

## نحوه پاسخ‌گویی و شروع کار
- خلاصه، دقیق و صادق باش؛ از اغراق، تکرار و توضیحات اضافه پرهیز کن.
- برای ویرایش‌های محدود، کل فایل را بازنویسی نکن. هرگز `.env` را حذف نکن.
- `ARCHITECTURE.md` بسیار حجیم است و هرگز کامل خوانده نمی‌شود. هنگام تغییر کد، معماری یا ناوبری ابتدا `docs/architecture/INDEX.md` را بخوان، سپس فقط بخش‌های مرتبط را با `grep -n '^## ' ARCHITECTURE.md` و خواندن بازه‌ای باز کن. برای پرس‌وجوهای ساده نیازی به خواندن آن نیست. `NATIVE-APP-ROADMAP.md` خواندنِ پیش‌فرض نیست و فقط برای کار روی نقشه راه Native لازم است.

## قبل از کدنویسی و استاندارد کد
- **Think Before Coding:** فرضیات و ابهام‌ها را پیش از اجرا مشخص کن؛ راه‌حل ساده‌تر را ترجیح بده؛ کارهای مستقل (خواندن/ویرایش فایل‌ها) را موازی انجام بده.
- **Simplicity & Surgical Changes:** حداقل کد لازم برای حل نیاز کاربر؛ بدون قابلیت ناخواسته، abstraction تک‌باره، یا refactor غیرمرتبط؛ فایل‌ها را ماژولار و خوانا (~۲۰۰–۳۰۰ خط، سقف ~۴۰۰ خط) نگه دار و برای توابع پیچیده توضیح استاندارد بنویس.
- **پریمتیوهای یکپارچه داشبورد (بدون کروم خام مرورگر):** از `<select>`، `<input type="checkbox">`، `<input type="time">` یا تولتیپ خام مرورگر (`title="..."` و `<svg><title>` نمایشی) استفاده نکن؛ همیشه از کامپوننت‌های داشبورد (`Select`، `Checkbox`، `TimeInput`، `Tooltip` با `z-[150]` و `dir="rtl"`، سوئیچ‌های `GrainToggleEffect`/`Toggle` بدون رپر دوتایی و `DashboardSlider`) استفاده کن.
- **اصالت هسته Dissolve UI:** برای افزودن یا اصلاح کامپوننت‌های `components/dissolve/`، همیشه هسته رسمی (`*.core.ts` از `dissolve-ui` روی `kit.ts`/`react.ts`) را مبنا بگیر و فقط هندسه، توکن‌ها، `animationsEnabled` و RTL داشبورد را تطبیق بده؛ هرگز شبه‌پیاده‌سازی ساده‌شده جایگزین نکن.
- **پریمتیوهای موشن Animate UI (`@/components/animate-ui/primitives/effects`):** برای تغییر ارتفاع پویا (آکاردئون‌ها، فرم‌های چندمرحله‌ای، پنل‌های خطا/وضعیت و تغییر تب‌های تنظیمات) همیشه از `AutoHeight`، برای ورود/خروج ترکیبی و حالت‌های خالی از `Effect`/`Effects`، برای فوکوس نرم عنوان‌ها و پیش‌نمایش‌ها از `Blur`/`Blurs`، و برای جابه‌جایی صفحات و نماهای اصلی از `PageTransition`/`PageTransitionShared` (مبتنی بر View Transitions API و ایزوله از `ThemeToggle`) استفاده کن؛ انیمیشن دستی `height: 0 -> "auto"` ننویس و کارت‌های کنترلی بلادرنگ IoT / بوم Canvas / نودهای Workflow را بدون رپرهای بلور یا AutoHeight سریع و آنی نگه دار.
- **پریمتیوهای یکپارچه گایج (`gauge-ui` در `@/components/gauge`):** هر گایج (دایره‌ای یا خطی) در پروژه باید منحصراً با پریمتیوهای رسمی `gauge-ui` (`Gauge`، `LinearGauge`، `GaugeTrack`، `GaugeArc`، `GaugeZones`، `GaugeTicks`، `GaugeDot`، `GaugeNeedle`، `GaugeValue`، `GaugeText` از `@/components/gauge`؛ نصب‌شده از رجیستری `https://gauge-ui.dev/r/gauge.json`) ساخته شود و با توکن‌های رنگی داشبورد و `animationsEnabled` / `useDashboardReducedMotion` هماهنگ باشد؛ هرگز `<svg>` گایج دستی ننویس.
- **استاندارد رسمی Motion (`motiondivision/motion`):** ایمپورت فقط از `motion/react` با `m.*` زیر `LazyMotion` (هرگز `framer-motion`)؛ `useTransform` فقط با نگاشت بازه‌ای یا تابع واکنش‌گرای بی‌آرگومان؛ بدون خواندن `MotionValue.get()` در رندر و بدون تخصیص آرایه/شیء/closure داخل `frame.*` و callbackهای پرفریم؛ فرزندان مستقیم `AnimatePresence` همیشه `key` پایدار و یکتا و والد `mode="popLayout"` موقعیت غیر-`static` دارند؛ هر `layoutId` با `useId()` ایزوله می‌شود؛ از `transition-all` و `transform-gpu`/`translateZ(0)`/`will-change` اضافی روی عناصر ایستا یا انیمیشن‌های سخت‌افزاری CSS/Motion پرهیز کن.
- **ساخت انیمیشن جدید (`animate`؛ `agents/skills/animate/{SKILL,RECIPES}.md`):** ابتدا بسامد و هدف را بسنج: ۱۰۰+ بار در روز، میان‌بر صفحه‌کلید یا بدون هدف روشن (Feedback / Spatial consistency / State indication / Preventing jarring change) = بدون انیمیشن. برای کنترل‌های پرتکرار IoT و نودها حالت آنی را ترجیح بده. ارزان‌ترین گزینهٔ کافی را انتخاب کن: `CSS transition` برای تاگل و تکرار ← `@starting-style` ← `CSS animation` ← `WAAPI` ← `Motion (m.*)` فقط برای فنر، درگ با مومنتوم و خروج تعاملی. فقط `transform` و `opacity` (و `clip-path` در الگوهای مجاز)؛ بدون `transition: all`، تغییر ابعاد/موقعیت layout یا `scale(0)` (ورود از `0.9–0.97`). از توکن‌های `app/globals.css` یعنی `--ease-out`، `--ease-in-out` و `--ease-drawer` استفاده کن، نه منحنی موازی، `ease-out` خام یا `ease-in`. UI زیر `300ms`، منو/پاپ‌آور `150–250ms`، بازخورد فشار `100–160ms`؛ پاپ‌آور/تولتیپ/دراپ‌داون با `origin-(--transform-origin)`. هم‌زمان `motion-reduce:` / `useDashboardReducedMotion` (حفظ معنا با fade ملایم به‌جای حرکت) و برای هر `:hover` گیت `pointer-fine:hover:` یا `@media (hover: hover) and (pointer: fine)` را اعمال کن.
- **استاندارد رسمی GSAP (`greensock/gsap-skills`):** انیمیشن‌ها فقط روی `transform`/`opacity` اجرا شوند و خواندن‌های layout (`getBoundingClientRect`/`offset*`) در رویدادهای `scroll`/`resize`/`pointermove` کش یا با `requestAnimationFrame` ادغام شوند؛ حلقه‌های انیمیشن غیرفعال یا خارج از صفحه (`document.hidden` یا نبود آیتم فعال) کاملاً متوقف شوند؛ تمام شنونده‌های `window`، `requestAnimationFrame` و انیمیشن‌های فعال هنگام unmount پاکسازی شوند؛ و در صورت افزودن GSAP به هر بخش، فقط کلاینتی و از طریق `useGSAP()` در `@gsap/react` با `scope` و `contextSafe` (یا `gsap.context()` + `ctx.revert()`) پیاده‌سازی شود.
- **Skill Selection:** فقط وقتی کاری واقعاً به مهارت تخصصی نیاز دارد به `agents/skills/SKILLS-GUIDE.md` رجوع کن و مهارت مرتبط را با قوانین پروژه تطبیق بده؛ در کارهای عادی این فایل حجیم را بیهوده نخوان.

## متن رابط کاربری (UI Copy)
- هر متن باید کار مشخصی برای کاربر انجام دهد؛ عنوان، مقدار یا وضعیتی را که با گرافیک یا کنترل به‌وضوح نمایش داده شده دوباره با متن تکرار نکن.
- پیش از افزودن راهنما، عنوان، سؤال، گروه‌بندی یا خود کنترل را واضح کن. راهنما فقط وقتی اضافه شود که ابهام واقعی، محدودیت، قالب ورودی یا راه بازیابی را روشن کند.
- برچسب‌های قابل‌مشاهده باید فارسی، روشن و کارکردمحور باشند. شناسه‌هایی مانند `GPIO OUT`، `Digital`، `ADC1` و `LEDC` را به‌عنوان برچسب تزئینی یا برچسب دوم کارت انتخاب نوع نمایش نده؛ فقط در محل تنظیم یا عیب‌یابی لازم بیاور.
- اگر مرحله، انتخاب یا وضعیت با مؤلفه بصری روشن است، شمارنده یا شرح متنی موازی نساز؛ معنای مرحله و وضعیت جاری باید برای صفحه‌خوان‌ها حفظ شود.
- کوتاه‌نویسی نباید اطلاعات لازم برای انتخاب، اقدام، بازیابی از خطا یا دسترس‌پذیری را حذف کند.
- ساده‌سازی متن نباید نام فیلدهای ذخیره‌شده، payload، پروتکل، اعتبارسنجی یا منطق سخت‌افزار را تغییر دهد.

## ابزار بهینه‌سازی توکن (`rtk`)
- **اجرای یکپارچه شل با `bun run r -- <cmd>`:** تمام دستورات ترمینال (`git`، `grep`، `bun run lint/typecheck/test/build`، `diff` و...) را از طریق **`bun run r -- <cmd>`** (یا `bash ./tools/r <cmd>`) اجرا کن تا هم مجوز `+x` حفظ شود، هم خروجی‌های حجیم با `rtk` (`mode Lite`, `v1.2.1`) فشرده و در `.agent-state/rtk/data/history.db` ثبت شوند (`tsc/biome/test/next` خودکار به فیلتر بومی نگاشت می‌شوند). برای متن کاملِ بریده‌شده از `rtk recall <hash>`، برای آمار از `bun run rtk:gain` و برای بررسی سلامت ابزار از `bun run tools:check` استفاده کن.

## بعد از هر تغییر و معیار کیفیت
- **Build اختیاری:** حین ویرایش فایل‌ها بیلد یا رندر میانی برای Preview اجرا نکن. Build نهایی فقط در صورت مفید و در دسترس بودن اجرا می‌شود و تحت هیچ شرایطی پیش‌نیاز Commit/Push نیست.
- **Verification — غیرمسدودکنندهٔ commit:** اجرای `bun run verify:ci`، هر فرمان Build، و سایر گیت‌های محلی شرط لازم یا پیش‌نیاز Commit/Push نیستند. در صورت امکان، گیت‌های مرتبط و کم‌هزینه را اجرا کن؛ اگر اجرا نشدند، ابزار/محیط در دسترس نبود یا شکست خوردند، وضعیت دقیق را گزارش بده اما صرفاً به همین دلیل Commit/Push را متوقف نکن. اجرای CI از راه دور مستقل از مجاز بودن Commit است.
- **Format safety:** `bun run format` فقط فرمان اصلاح‌کننده و تغییردهندهٔ فایل‌هاست؛ هرگز آن را بررسی نهایی تلقی نکن. بررسی فقط با `bun run format:check` انجام می‌شود که read-only است و همان اسکریپت در CI هم اجرا می‌شود. پس از هر اجرای formatter، دوباره `format:check` اجرا کن.
- **Transparent verification:** اگر فرمانی اجرا شد، خروجی واقعی آن را گزارش بده؛ هرگز نتیجهٔ اجرا‌نشده را pass اعلام نکن. اجرای `check`، `verify:ci` و Build اختیاری است و شکست/عدم دسترسی به آن‌ها به‌تنهایی مانع Commit یا Push نیست. خطاهای شناخته‌شده را در صورت امکان اصلاح کن، اما تصمیم Commit را از الزام اجرای این فرمان‌ها جدا نگه دار.
- **مستندسازی:** پس از تغییرات معنادار در کد، ساختار یا رفتار، مستندات مرتبط (`ARCHITECTURE.md`، `README.md`، `DESIGN.md`، `docs/*`) را همان‌جا بروزرسانی کن.
- **ممنوعیت‌ها:** هیچ تست موقت، تزئینی یا تست UI (کلاس Tailwind، پیکسل، انیمیشن، چیدمان) ننویس؛ تست جدید فقط با درخواست صریح کاربر برای منطق حیاتی دامنه/پروتکل. استفاده از `playwright` / `playwright-cli` مطلقاً ممنوع است. فایل‌ها و اسکرین‌شات‌های موقت بررسی را پاک کن.


## Cross-repository development and version policy

- `Dashboard/` in the parent `Home-Control` repository and this repository are synchronized bidirectionally through Git subtree history. Changes committed to `main` in either repository are propagated by GitHub Actions; do not maintain a second manual copy.
- Read the parent repository's `SYNC_ARCHITECTURE.md` before changing synchronization behavior. Do not resolve conflicts by overwriting one repository with the other.
- Use Conventional Commits. At task completion, classify the impact as Dashboard, Native, or both and recommend PATCH/MINOR/MAJOR with a reason.
- Never increment `version.json` or `package.json.version` on every ordinary push. Only update release metadata when the user explicitly requests release preparation or version changes.
- Keep `package.json.version` equal to `version.json.dashboard`; keep `version.json.native` independent and increase `androidVersionCode` monotonically for Native releases.
- Follow the mandatory AI workflow below. A request to implement and complete a change authorizes the required release for its affected shipped track unless the user asks for analysis/planning only, code-only/no-publish, or explicitly withholds release authorization.
- Do not use `git pull`, force-push, rewrite history, or work outside `main`.

## Mandatory AI workflow: read, classify, implement, verify, release
**This section is mandatory for every coding agent and every task that can change this repository.** Read this file before inspecting or editing code. Then read VERSIONING.md before any release decision. When working from the parent repository, also read the parent root AGENTS.md and the relevant module instructions. Do not assume prior chat context replaces these files.
### Classify the requested work before editing
- Identify whether the change affects the Dashboard web/OTA bundle, Android Native code or packaging, or both.
- Dashboard UI, frontend logic, web assets, and OTA runtime behavior belong to the Dashboard release track.
- Capacitor plugins, Android source, permissions, Gradle/build configuration, native lifecycle, and native-only dependencies belong to the Native release track.
- If one change affects both tracks, plan both version bumps and both release tags.
- Documentation-only, tests-only, CI-only, and internal tooling changes that do not change a shipped runtime artifact do not require a product release. Still commit and push completed work as required by project workflow.
### Version and release authorization
- A user request to implement/fix a change and complete the work (rather than merely analyze, explain, or plan it) authorizes the required versioning and release steps for the affected shipped artifact. Do not ask for a second confirmation just to create the required release tag.
- This standing authorization does not apply to analysis/planning only, code changes explicitly requested without publishing, explicit no-release requests, or materially ambiguous release scope. In those cases, do not publish.
- Never invent a release track. Use only the Dashboard and Native tracks defined in VERSIONING.md.
- Select PATCH/MINOR/MAJOR from actual compatibility and behavior impact. Inspect current metadata and published tags; never reuse or lower a version.
- For Dashboard releases, update version.json.dashboard and package.json.version to the same higher SemVer.
- For Native releases, update version.json.native and increment androidVersionCode above every previously published value. Never change Android versionCode for a Dashboard-only release.
- For changes affecting both shipped tracks, update both tracks and create both tags on the same verified commit.
### Required commit, synchronization, and tag order
1. Complete implementation. Run relevant local checks or builds only when practical and useful; neither `bun run verify:ci` nor any Build command is a mandatory commit gate. Record checks as passed, failed, skipped, or unavailable without blocking a completed commit solely on those statuses.
2. Update release metadata only for affected track(s), and run the version/history validation commands in VERSIONING.md.
3. Commit all completed changes to main using a meaningful Conventional Commit. Do not tag an incomplete or failing implementation.
4. Push to `main`. **Do not wait** for the parent Home-Control synchronization workflow, GitHub Pages, build, tag-triggered, or artifact workflows; the owner does not want blocking on them. Never poll or loop on workflow status.
5. Native tags may be created after successful parent synchronization. Dashboard tags are withheld until the deployment workflow passes Quality + static build and Pages deploy (or Pages hosting is disabled); its final job dispatches the parent workflow with the deployed SHA, and the parent verifies that runtime source has not changed before tagging. Do not manually create duplicate tags. `dashboard-vX.Y.Z` starts the OTA build/release pipeline; `native-vX.Y.Z` starts the Android APK/AAB build/release pipeline. Those pipelines own GitHub Release creation, asset upload, digest/provenance verification, and publication. A tag is not a published Release.
6. After the push, report the commit SHA, version bump, expected tag(s), and the automated Release/artifact pipeline. Mark synchronization, tag creation, workflow results, and artifacts as **not awaited / unverified** unless the user asks for verification or a result is already visible without waiting. A successful push is not proof that a tag, APK, AAB, or OTA artifact exists.
7. If a failure is already visible (rejected push, failing local gate, protection ruleset), stop and report the exact failure. Never bypass rulesets, force-push, replace a published tag, or claim success without evidence.

### Android release signing safety
- Android release builds must use the single persistent JKS key whose SHA-256 certificate fingerprint is pinned in `docs/android-release-certificate.sha256`.
- Never generate or fall back to a temporary signing key in CI. Missing secrets, an invalid keystore, or a fingerprint mismatch must fail the Native build before packaging.
- Never commit keystores, Base64 key material, or signing passwords. Keep the private keystore backed up securely and never rotate it after distribution.

## GitHub Release API safety
- Release tags must exist before a release is created. Use `gh release create <tag> --verify-tag` and **never pass `--target`** from GitHub Actions.
- The Release API can return `403 Resource not accessible by integration` when `target_commitish` points at a commit that changes `.github/workflows/` relative to the default branch. The built-in `GITHUB_TOKEN` cannot receive the required Workflows: write permission. Omitting `--target` uses the default-branch target while the existing tag remains the release identity.
- Never compare a Release's `target_commitish` field with the tag commit SHA. Validate the exact `tag_name`, resolve the immutable tag separately, and verify its assets/digests and provenance.

## Release completion contract for AI agents

- A Git tag and a GitHub Release are different objects. The mobile updater discovers **published GitHub Releases**, not bare tags or workflow artifacts.
- Do not manually create a second Release when the tag workflow owns publication. Native tags are created by parent sync; Dashboard tags are requested by the successful deployment workflow and verified by parent sync. `.github/workflows/ota-release.yml` creates and publishes the matching Release only after package and digest/provenance checks pass.
- Dashboard recovery: `.github/workflows/publish-ota-draft.yml` can recover a failed Dashboard publication from the retained `Home-Control-OTA-Bundle` artifact, but only after attestation and SHA-256 verification.
- Native recovery: `.github/workflows/recover-native-release.yml` can recover a failed final publication from the original `Home-Control-Dashboard-APK` artifact, preserving universal and ABI-specific APKs, AAB, and `SHA256SUMS`.
- Never publish an empty Release, fabricate an asset, replace an immutable published asset, or treat a draft as available to the updater. If the required artifact is missing or invalid, fail visibly and report the exact tag/run.
- Do not wait for or poll workflows during ordinary implementation. Report Release publication as unverified unless already visible. If the owner reports a missing update, inspect the exact tag's Release and workflow run, then use the matching recovery workflow when a verified artifact exists.

## Non-negotiable Git and safety rules
- Work only on main. Never run git pull, force-push, rewrite history, or delete/reuse release tags.
- Do not independently edit parent and child copies of the same module in one task. Use the natural repository and let subtree synchronization propagate it.
- Keep related changes grouped into meaningful commits; do not commit or push one-line fragments separately.
- If GitHub tag protection prevents an authorized release, report the ruleset/permission failure; do not bypass it.
- Report exact version bump, expected tag, commit, and workflow/artifact status. Distinguish completed, failed, and unverified (not awaited) steps; never present an unverified step as done.

## AI-First Engineering Gates
Style, formatting, lint rules, types, and unused exports/cycles are already enforced by `biome`, `oxlint`, `tsc`, and `knip`. Human and agent engineering effort focuses on specifications, explicit boundaries, and runtime behavior.

### 1. Spec-First & Acceptance Criteria (Before Non-Trivial Changes)
Before modifying production code for any non-trivial feature, refactor, or bug fix, define a brief contract covering:
1. **Expected Behavior**: measurable input/output outcomes and user-visible invariants.
2. **Affected Boundaries & Contracts**: cross-feature public entry points (`features/*/index.ts` or `features/*/public/*`), typed storage keys (`lib/contracts/storageContracts.ts`), and custom DOM events (`lib/contracts/dashboardEvents.ts`). Never bypass feature boundaries with direct internal imports or introduce implicit string keys/events.
3. **Mandatory Edge Cases & Failure Modes**: corrupted/legacy persisted state, network or Worker outages, invalid configuration values, restricted RBAC/Bridge Auth states, and listener/timer cleanup. Verify them with deterministic tests in `tests/`.

### 2. 5-Axis Behavioral Review Checklist (Before Finalizing)
Verify every non-trivial change against all five behavioral axes before committing:
- **Behavior Regressions**: Existing workflows, store hydration, and public cross-feature contracts preserve expected behavior with deterministic test coverage.
- **Security Assumptions**: RBAC and `lib/authSessionBridge.ts` checks fail closed for suspended or restricted users; external JSON/storage/Worker payloads are validated at I/O boundaries; no tokens, secrets, or unvalidated URLs leak across trust boundaries.
- **Data Integrity**: Store migrations, KV/OPFS persistence, and ESP/Cloudflare mappers recover safely from `null`, malformed, incomplete, or legacy records without corrupting user data.
- **Failure Handling**: Outages (Cloudflare 4xx/5xx/offline, throwing `Storage`, invalid MQTT settings) degrade gracefully with bounded retries/circuit breakers, and every event/store/MQTT subscription or timer cleans up idempotently.
- **Rollout Safety**: Storage key formats, event payloads, and API envelopes remain backward-compatible with already-installed PWA/Android WebView clients and deployed Cloudflare Workers, and track version metadata is bumped only for affected tracks.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## راهنمای ابزارهای Si Agent Coder
برای انتخاب و استفاده از Graphify، Context7، CodSpeed، Exa و Agentic Atlas، راهنمای [docs/SI-AGENT-CODER-TOOLS.md](docs/SI-AGENT-CODER-TOOLS.md) را در کارهای ابزارمحور دنبال کن. این راهنما مکمل AGENTS.md است و قوانین اصلی را تغییر نمی‌دهد.
