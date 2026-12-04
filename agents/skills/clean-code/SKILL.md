---
name: clean-code
description: Apply Robert C. Martin-inspired clean code rules when improving readability, naming, function design, responsibilities, or testable everyday code.
license: MIT
---

# Clean Code Skill

Use this skill when a task involves everyday implementation quality, naming, small functions, readable control flow, responsibilities, comments, errors, or tests.

Before making design or code decisions, read and apply [clean-code.md](clean-code.md). Use [clean-code.md](clean-code.md) only as a deeper reference when the mini rules are not enough for the current code-quality tradeoff.


## Home-Control Dashboard Add Segment overlay

Clean touched presentation code without changing observable behavior. Keep the existing feature hook as the sole owner of hardware validation, pin occupancy/capacity, draft submission, payloads and store actions. Prefer small explicit helpers, no duplicated state or Effects, semantic tokens and existing UI primitives. Keep the diff scoped to the Add Segment flow and directly consumed pickers. Do not delete focus containment, inert background, scroll locking, reduced-motion gates, RTL handling, or visible explanations of disabled pins.
