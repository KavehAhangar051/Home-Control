---
name: refactoring
description: Apply Martin Fowler-inspired refactoring rules when improving existing code structure while preserving observable behavior.
license: MIT
---

# Refactoring Skill

Use this skill when a task involves behavior-preserving code improvement, code smells, small refactoring steps, test-backed cleanup, or separating refactoring from feature changes.

Before making design or code decisions, read and apply [refactoring.md](refactoring.md).


## Home-Control Dashboard policy override

Follow `AGENTS.md` and `docs/TESTING.md` first. Do not add tests as routine refactoring work; new tests require the project owner's explicit request and must be limited to critical domain/protocol logic. Never use Playwright or add temporary/UI-detail tests. Keep refactoring behavior-preserving and do not alter hardware payloads, validation, persistence, Worker/DB contracts, or static-export behavior.
