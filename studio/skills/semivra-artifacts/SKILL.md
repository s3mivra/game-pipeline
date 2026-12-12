---
name: semivra-artifacts
description: Semivra task contract. Use when completing any Semivra pipeline task to know where artifacts go and how to report failure.
---
Every Semivra task lists required artifact paths. The platform verifies each exists and is non-empty and hashes it; a task without them fails.

- Write only inside the project root. Never touch `.git/`, `logs/`, or another project's files.
- Planning docs: `docs/`. Code: `game/src/{server,client,shared}`. Tests: `game/tests/*.spec.luau`. Reports: `reports/`.
- If blocked, write `reports/<task-key>.failure.md` with: what you tried, the exact error, the missing input or tool. The platform treats this as a failed attempt.
- Do not fabricate test results, screenshots, or tool output.
