---
name: fast-anything
description: Speed up a slow Python, Node.js/TypeScript, Ruby, Java, Kotlin, Go, PHP, C, C++, C#, R or PowerShell workload by profiling hot paths, porting only the hottest pure functions to Rust, and proving identical behavior on real recorded calls. Use when profiling scripts/tooling or Android ART methods, hunting CPU bottlenecks, or porting hot pure functions to Rust.
metadata:
  version: 1.5.0
  upstream: EL4CTEO/fast-anything@c0b520ef58103b157b4e2b0e933baf596750b981
---

# fast-anything

The `fast-anything` CLI measures, records, builds, checks and swaps. You write the Rust.

(The same steps are MCP tools: `fast_scan`, `fast_port`, `fast_verify`, `fast_enable`, `fast_bench`, `fast_report`; `fast_languages` and `fast_doctor` say what it speaks and what is installed.)

See also:
- Command template: `references/fast-command.md`
- Supported languages & roadmap: `references/languages.md`

## Loop

1. **Scan**: `fast-anything scan -- node script.mjs` (or `python app.py` / `bun run ...`), using the command that exercises a representative workload (not the test suite). Pick the top function marked "port it".
   Skip anything under 2% of the run: porting it can't make a visible difference.
2. **Port**: `fast-anything port <id>`. It re-runs the app, records up to 500 real calls, and creates
   `.fast/ports/<id>/` with a stub and a `TASK.md`. Read `TASK.md` fully: it names the editable file and can
   contain real argument and return values from the workload. If the workload has sensitive data, record with a
   representative workload using synthetic or sanitized values.
3. **Write the Rust** in the editable file `TASK.md` names (`src/lib.rs`, or `src/port.rs` for Ruby, Java, Kotlin, Go, PHP, C, C++, C#, R, PowerShell; the other file is generated glue):
   - Same semantics: Unicode code points (`.chars()`; JavaScript compares UTF-16 units), integer ranges, float operation order, error cases.
   - Fast: borrow, no needless allocation, ASCII fast paths, `with_capacity`.
   - Keep the function and module names. Run `cargo check` in the crate.
4. **Verify**: `fast-anything verify <id>` builds in release mode and replays every recorded call.
   On mismatch, read the failing call, fix, verify again. Never edit the recordings.
5. **Enable**: `fast-anything enable <id>`, then `fast-anything bench` and `fast-anything report`.
6. Tell the user the end-to-end speedup, the per-call speedup, and how to undo
   (`fast-anything disable <id>`, or `FAST_ANYTHING_DISABLE=1` for a single run).

## Don't

- Don't edit the original host function: the block appended to its module does the swap.
- Don't enable a port that hasn't passed `verify`.
- If a function shows ✗ (I/O, randomness, globals, lives in the entry script), say why it can't be ported yet.
  Suggest moving pure logic into its own module when that's the blocker.

## Home-Control-Dashboard Project Integration & Guardrails

- **Installed CLI wrapper:** Run via `bun run fast-anything -- <args>` (or `bash ./tools/fast-anything.sh <args>` / `fast-anything <args>`). Check toolchain readiness with `bun run fast-anything:doctor`. The native binary is cached persistently in `.agent-state/fast-anything/bin/fast-anything` and symlinked to `/usr/local/bin/fast-anything` by `tools/fast-anything.sh` and `tools/agent-bridge.py`.
- **Toolchain note:** `scan`, `languages`, `doctor`, `status`, and `report` run immediately with Node 22 / Bun / Python. Compiling Rust ports (`port` -> `verify` -> `enable`) requires Rust/Cargo >= 1.85 (`rustup`), and `scan --android` requires `adb` connected to a profileable/debuggable Android device.
- **Static-export architecture boundary:** This dashboard ships as a browser/Capacitor WebView static Next.js export (`output: "export"`). Native Node `napi-rs` binaries **cannot** run inside browser client bundles (`app/`, `components/`, `features/`, `lib/`).
  - Use `fast-anything` for **Node.js / Bun / Python build & CLI scripts** (`scripts/*.mjs`, `tools/*.py`, local processing) and **Android ART method ranking** (`fast-anything scan --android <app-id> --duration 10` — ranking only, never ported).
  - For **browser/React UI hot paths**, use `optimize-javascript`, `performance-optimization`, `web-performance-auditor`, and `react-best-practices` instead.
- **Safety & cleanliness (`AGENTS.md`):**
  - Never alter ESP32 MQTT binary/JSON wire contracts, Cloudflare Worker API schemas, or persisted store shapes.
  - Never capture secrets, `.env` values, Cloudflare Worker URLs, or MQTT credentials into `.fast/` recordings — always use sanitized/synthetic workloads.
  - Do not leave temporary `.fast/` scratch recordings behind when finished, and never use `playwright`.
