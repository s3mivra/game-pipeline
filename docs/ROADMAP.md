# Semivra Game Studio roadmap

Status key: done = implemented and verified by automated tests or a real run; partial = implemented, verification limited by environment; open = not started.

| Phase | Scope | Status | Evidence |
|---|---|---|---|
| 1 Foundation | Workspaces (server/client/desktop), config, Express + Socket.IO, Electron shell with sandboxed renderer and token IPC | done | `server/test/*`, client build, `desktop/main.cjs` |
| 2 Projects + storage | 13 Mongoose models with indexes/enums, isolated project dirs, Git init + checkpoints, archive/duplicate/edit, history | done | `engine.test.js` (isolation, git), e2e |
| 3 Claude Code runtime | Detection, auth status (non-secret fields only), headless `claude -p --agent <role> --output-format stream-json`, per-role tool allowlists, logs, heartbeats, stop, timeout, restart recovery | done | runner tests (stub CLI), real runs in `docs/DEMO_REPORT.md` |
| 4 Workflow + monitoring | Persistent DAG, dependencies, parallelism with per-project write locks, leases, bounded retries with backoff, timeouts, cancel/resume, approvals, artifact verification (exists, non-empty, sha256), failure reports, live socket feed | done | `engine.test.js` |
| 5 Blender + Roblox | Blender via executable or `bpy` module; Rojo build/sourcemap; Roblox Studio + MCP detection | partial | Blender + Rojo verified. Roblox Studio and both MCP servers need Windows/macOS with Studio; adapters report "missing" |
| 6 Assets + library | 12 procedural low-poly generators, validation (tri budget, loose/degenerate geometry), convex-hull collision, OBJ/FBX/.blend, PNG previews, fingerprint dedupe, versions, approval-gated delete | done | generator sweep, e2e |
| 7 Automated production | 9-stage workflow, 8 Claude Code subagents + task contract skill | done (stub) / see demo | e2e with stub CLI; real-CLI demo report |
| 8 QA, recovery, release | Selene, StyLua, Lune-run TestEZ-style specs, repair loop (record, assign, fix, re-run, record), release-candidate build, publish approval gate | partial | Studio playtest (`run-in-roblox`) is skipped with an explicit "not run" report when Studio is unavailable |

## Next work
1. Roblox Studio MCP integration: on a Windows machine with Studio, inspect the MCP server's tool list at runtime (`claude mcp list`, then the agent's `system/init` event) and add an `environment-capture` task that imports `assets/export/*.fbx` into `ServerStorage.Assets` and saves viewport screenshots to `screenshots/`. Tool names must be read from the installed server, not hard-coded.
2. Playtest harness: ship `tests/playtest.server.luau` (TestEZ runner + world smoke checks) for `run-in-roblox`.
3. Open Cloud publishing behind the existing `publish` approval, with the API key stored in the OS credential vault (keytar/DPAPI), never in MongoDB.
4. Packaging: `npm run dist -w desktop` (electron-builder NSIS) with a bundled Node runtime check and MongoDB service detection.
5. Workflow editor: definitions are versioned documents already; add UI to clone and edit them.
