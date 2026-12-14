# Security Policy — Home-Control-Dashboard

## Reporting Vulnerabilities
If you discover a security vulnerability or unsafe hardware/control behavior in **Home-Control-Dashboard**, report it privately to the repository maintainer rather than opening a public issue with exploit details or sensitive credentials.

## Hardware & Smart-Home Safety Alignment
- All AI/SI agents, automation scripts, and contributors must follow `docs/AI-HARDWARE-ACTION-BOUNDARY.md`.
- Treat physical actuators, power/relay/contactor switching, locks, HVAC/safety interlocks, and live device/network mutations as high-impact actions requiring explicit confirmation and safe boundaries.
- Never commit secrets, tokens, private keys, or live device credentials into the repository.

## Verification & Disclosure
- Include clear reproduction steps, affected modules/protocols, and observed test/verification results when reporting or patching security issues.
