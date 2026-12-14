# AI Architect — Project Context

This file summarizes the active technical context of **Home-Control-Dashboard** for AI/SI agents.

## 1. System Overview
- **Home-Control-Dashboard** is a smart-home and device control platform combining a web dashboard (Next.js / TypeScript), mobile capabilities (Capacitor), real-time device protocols (WebSocket / MQTT / hardware bridges), voice/AI workflows, and spatial/3D views.
- Supporting modules and experiments exist across the repository (`app/`, `components/`, `features/`, `lib/`, `docs/`, `agents/`, `rust/`, `assemblyscript/`).

## 2. Priority Order on Conflict
1. Safety & hardware action boundaries (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`)
2. Architecture contract & repository conventions (`.ai-architect/architecture-contract.yaml` and `AGENTS.md`)
3. Project context & task-specific skills (`agents/skills/`)

## 3. Working Rules for Agents
- Verify actual paths, symbols, and scripts in the repository rather than relying on memory or assumptions.
- Keep changes modular, typed, and aligned with existing boundaries across UI, state/protocol layers, and hardware interfaces.
- Follow `docs/AI-HARDWARE-ACTION-BOUNDARY.md` for all physical or high-impact hardware actions.
- Report exact verification results and any unexecuted checks before concluding.
