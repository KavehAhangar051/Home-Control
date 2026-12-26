# Home-Control-DB

[![CodSpeed](https://img.shields.io/endpoint?url=https://codspeed.io/badge.json)](https://app.codspeed.io/KavehAhangar051/Home-Control-DB?utm_source=badge)

Cloudflare Worker backend of Home-Control: Durable Objects for pin state and authentication,
dashboard configuration storage, ESP32 configuration generation and automation rules.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run the local Node.js server |
| `npm run typecheck` | Type-check the Worker and benchmarks |
| `npm test` | Run the unit tests |
| `npm run bench` | Run the benchmarks in `bench/` |
| `npm run deploy` | Deploy to Cloudflare with Wrangler |

## Benchmarks

The benchmarks in `bench/` cover ESP_CFG_V2 configuration generation, RBAC filtering and
authorization, Valibot validation of HTTP bodies and ESP WebSocket frames, automation
scheduling, and segment-condition evaluation. CodSpeed runs them on pushes to `main`,
pull requests targeting `main`, and manual backtests.

Run the benchmark suite locally with `npm run bench`.
