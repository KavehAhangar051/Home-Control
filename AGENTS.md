# دستورالعمل‌های توسعه بخش سخت‌افزار

## ۱. اجرای دستورات
- برای اجرای دستورات ترمینال از `bun run r -- <cmd>` (یا `npm run r -- <cmd>`) استفاده کن.
- این wrapper در صورت پشتیبانی، دستورات را از طریق RTK در حالت Lite اجرا می‌کند؛ دستورات دیگر را مستقیم اجرا می‌کند.
- برای اجرای مستقیم و بدون بازنویسی RTK از `bun run r -- --raw <cmd>` استفاده کن.

## ۲. کامپایل و تست فریم‌ور با PlatformIO
- داده‌ها، محیط مجازی پایتون، پلتفرم‌ها و پکیج‌های PlatformIO در `.agent-state/platformio/` نگهداری می‌شوند.
- تست‌های بومی: `bun run r -- pio test -e native` (و `native_core3`)
- بیلد ESP32 Core v2: `bun run r -- pio run -e esp32dev`
- بیلد ESP32 Core v3: `bun run r -- pio run -e esp32dev_core3`
- نصب/بروزرسانی محیط‌ها و کتابخانه‌ها: `bun run pio:setup`

## ۳. ابزارهای Format، Lint، تایپ‌چک و تحلیل استاتیک C/C++
- ابزارهای C/C++ در `.agent-state/cpp-tools/` و تنظیمات آن‌ها در فایل‌های `.clang-format`، `.clang-tidy` و `.clangd` قرار دارند (راهنمای کامل: `docs/CLANG_TOOLING_GUIDE.md`).
- تولید `compile_commands.json` با تزریق خودکار `--target=xtensa-esp32-elf` و فیلتر فلگ‌های اختصاصی GCC: `bun run r -- bash ./tools/cpp.sh compiledb esp32dev` (یا `esp32dev_core3` برای Core v3).
- بررسی فرمت: `bun run r -- bash ./tools/cpp.sh format:check` (یا `format`؛ پوشه‌های `test/mocks/` و بکاپ‌های `*/original/` به‌صورت خودکار مستثنی هستند).
- تحلیل استاتیک (`cppcheck`): `bun run r -- bash ./tools/cpp.sh lint`
- تحلیل عمیق (`clang-tidy`): `bun run r -- bash ./tools/cpp.sh tidy` (بررسی خودکار تمام فایل‌های فعال `firmware/` و `lib/` در `compile_commands.json`) یا `bun run r -- bash ./tools/cpp.sh tidy <file.cpp>`
- تایپ‌چک معنایی و بررسی هدرهای اضافه (`clangd` با `UnusedIncludes: Strict`): `bun run r -- bash ./tools/cpp.sh typecheck <file.cpp>`
- نصب/تعمیر ابزارها: `bun run cpp:setup`

## ۴. نگهداری داده‌ها
- پیکربندی و تاریخچه RTK در `.agent-state/rtk/` نگهداری می‌شوند.
- محیط PlatformIO در `.agent-state/platformio/` و ابزارهای C/C++ در `.agent-state/cpp-tools/` نگهداری می‌شوند.
- فایل‌های محلی و محیطی مانند `.env` را حذف یا بازنویسی نکن.

## ۵. استاندارد کار
- خلاصه، دقیق و صادق باش؛ از تکرار و توضیحات اضافه پرهیز کن.
- برای ویرایش‌های محدود، کل فایل را بی‌دلیل بازنویسی نکن.
- کارهای مستقل خواندن و ویرایش را موازی انجام بده.
- پیش از تحویل تغییرات کد، lint، typecheck و build مرتبط را اجرا و نتیجه را بررسی کن.


## Cross-repository development

- `Hardware/` in the parent `Home-Control` repository and this repository are synchronized bidirectionally through Git subtree history.
- A change committed to `main` in either repository is propagated automatically. Do not manually copy the same change into both repositories.
- Read the parent repository's `SYNC_ARCHITECTURE.md` before modifying synchronization. Never resolve conflicts by blindly selecting the parent or child version.
- Use Conventional Commits and group related changes into meaningful commits. Run the PlatformIO, C/C++ format, lint, typecheck, and build checks relevant to the changed code.
- Do not use `git pull`, force-push, rewrite history, or work outside `main`.

## Mandatory AI workflow: read, classify, implement, verify, synchronize
Before any task, read this file first. If working in the parent repository, also read its root AGENTS.md and SYNC_ARCHITECTURE.md. Inspect only files relevant to the task.
### Change and release classification
- Identify whether the change affects firmware/hardware behavior, Dashboard runtime behavior, Android Native code, Database/Cloudflare runtime behavior, or multiple modules.
- This repository currently has no independent SemVer release track or tag-triggered firmware release contract documented here. Do not invent Hardware version fields or tags.
- A Hardware-only change must be committed to main, validated with relevant PlatformIO and C/C++ checks, and synchronized to Home-Control/Hardware. Report exact firmware build environments and results.
- If a Hardware change also requires a Dashboard protocol/UI change or Native change, classify and release those affected product tracks according to the Dashboard repository's VERSIONING.md. Read that file before cross-track release decisions.
- Documentation-only, test-only, CI-only, or tooling-only changes that do not alter a shipped runtime artifact do not require a product release.
### Authorization and completion
- A user request to implement/fix and complete the work authorizes the required commit, synchronization, and any explicitly defined downstream product release, unless the user asks for analysis/planning only, code-only/no-publish, or explicitly says not to publish.
- Do not ask for a second confirmation for routine steps already authorized. Do not create a Hardware tag or claim a firmware release pipeline exists when none is defined.
- Inspect current branch/commit and relevant synchronization workflow. Work only on main; never use git pull, force-push, rewrite history, or delete tags.
- Do not edit both parent and child copies independently. Commit one authoritative change, wait for subtree synchronization, and verify the same content exists in both repositories.
- Run relevant PlatformIO tests/builds, format, lint, and typecheck. If a check cannot run, state that explicitly.
- Group related work into meaningful Conventional Commits. Report changed modules, synchronization result, validation results, and any required Dashboard/Native release action.

## راهنمای ابزارهای Si Agent Coder
برای استفاده ابزارمحور از Graphify، Context7، CodSpeed، Exa و Agentic Atlas، راهنمای [docs/SI-AGENT-CODER-TOOLS.md](docs/SI-AGENT-CODER-TOOLS.md) را بخوان. این راهنما مکمل قواعد Firmware همین فایل است.
