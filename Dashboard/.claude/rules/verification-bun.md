---
paths:
  - "package.json"
  - "bun.lock"
  - "tests/**"
  - ".github/**"
---

# Package Manager & Verification (Bun 1.5.0)

Follow the verification policy in [`AGENTS.md`](../../AGENTS.md) and [`docs/TESTING.md`](../../docs/TESTING.md):

- Use **Bun 1.5.0** and install from the committed lockfile with `bun ci` (matching `packageManager` in `package.json`, `netlify.toml`, and workflows).
- Do **not** mix package managers (`npm install` / `npm ci`) or re-add `package-lock.json`.
- Run the narrowest relevant check first (`typecheck`, `lint`, `lint:ox`, `format:check`, `test`, `docs:check`) and broaden as warranted. Report exact pass, fail, and skipped output.
