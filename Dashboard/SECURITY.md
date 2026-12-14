# Security Policy — Home-Control-Dashboard

## 1. Hardware & Smart-Home Action Safety
- Follow `docs/AI-HARDWARE-ACTION-BOUNDARY.md` for all live hardware commands, device bridges, and physical or high-impact state changes.
- Default to safe read/simulation/dry-run behavior and require explicit user confirmation before executing live physical or production actions.

## 2. Secrets, Credentials & Isolation
- Never commit secrets, API keys, tokens, or private signing material; use `.env.example` as a non-secret template.
- Keep test, preview, and automation runs isolated from live hardware endpoints and real credentials.
