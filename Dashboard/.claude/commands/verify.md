Run the narrowest relevant verification checks for the current changes, or `bun run verify:ci` when broad verification is warranted, per `AGENTS.md` and `docs/TESTING.md`.

Available narrow checks:
- `bun run typecheck`
- `bun run lint`
- `bun run lint:ox`
- `bun run format:check`
- `bun run test`
- `bun run docs:check`

Constraints:
- Do not run checks against live devices, brokers, or production credentials.
- Report exact pass, fail, and skipped output without hiding errors or calling an unavailable check successful.
