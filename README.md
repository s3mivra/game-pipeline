# Semivra Game Studio

Local-first desktop platform that runs an automated Roblox game production pipeline. Claude Code (your existing subscription, via the official CLI) does the planning and programming as role-specific subagents; Blender generates low-poly assets procedurally; Rojo, Selene, StyLua and Lune build and check the game. The app persists every task, run, asset, test and build in MongoDB and shows it live.

## Architecture

```
desktop/ (Electron)          client/ (React + Vite + Tailwind)       server/ (Node + Express + Socket.IO)
  main.cjs  ── forks ──────────────────────────────────────────────▶  src/index.js
  per-launch token ── preload IPC ──▶ fetch /api (Bearer) ─────────▶  routes/api.js  ─▶ services, workflow engine
                                       socket.io (token auth) ◀────  events bus
                                                                     │
          MongoDB (metadata) ◀───────────────────────────────────────┤
          ~/SemivraStudio/projects/<slug>/  (git repo per project) ◀─┤ claude -p --agent <role> (stream-json)
          ~/SemivraStudio/asset-library/<assetId>/v<N>/ ◀────────────┤ blender / python+bpy  semivra_generate.py
                                                                     └ rojo, selene, stylua, lune (allowlisted argv)
studio/
  agents/*.md            Claude Code subagent definitions (copied into each project's .claude/agents)
  skills/                task-contract skill
  templates/roblox/      Rojo project, selene/stylua config, Lune spec runner
  studio-core/           reusable Luau: RemoteGuard, SafeDataStore, Currency
  blender/semivra_generate.py   12 procedural generators + validation/export/preview
```

### Workflow engine (`server/src/workflow/engine.js`)
- A workflow definition (versioned, stored in MongoDB) expands into `PipelineStage` and `Task` documents with dependency edges, validated as a DAG.
- The loop promotes `blocked` tasks whose dependencies are `succeeded`/`skipped`, then claims `queued` tasks atomically (`findOneAndUpdate` on status) with a lease, up to `SEMIVRA_MAX_CONCURRENT_TASKS`.
- Every write task takes `project:<id>:write` in the `Lock` collection, so one project never has two writers; Blender invocations are additionally serialized by the asset service. Verify/approval tasks run lock-free in parallel.
- Before and after each write task the project directory is committed to Git (checkpoint + rollback point).
- A task succeeds only if all declared artifacts exist, are non-empty and are hashed into `verifiedArtifacts`. Otherwise it is retried with exponential backoff up to `maxAttempts`; the final failure writes `reports/<task>.failure.md` and blocks the pipeline.
- Approval tasks park in `waiting_approval` until decided in the Approvals page.
- On startup, tasks whose lease belongs to a dead process are re-queued (or failed if out of attempts) and stale locks dropped; agent runs left `running` are marked `interrupted`.
- Progress = (succeeded + skipped) / total tasks. Skipped is used only when a check could not run, with a report saying so.

### Claude Code runtime (`server/src/runtime/claudeRunner.js`)
`claude -p <prompt> --agent <role> --output-format stream-json --verbose --permission-mode acceptEdits --allowedTools <role allowlist>` in the project directory, no shell. The stream is logged to `logs/agents/<runId>.jsonl`, parsed for session id, tool calls and the final `result`, and streamed to the UI. A run is healthy only if it produces a `result` event without `is_error` and exits 0. Auth is checked with `claude auth status --json`; only `loggedIn`, `authMethod` and `apiProvider` are kept.

### Security
- Server binds `127.0.0.1`, rejects foreign `Host`/`Origin` (DNS rebinding, CSRF), and requires a per-launch bearer token that only the Electron main process holds and hands to the sandboxed renderer via `contextBridge`. Socket.IO uses the same token.
- Renderer: `contextIsolation`, `sandbox`, no Node, navigation and `window.open` blocked, permission requests denied.
- Subprocesses: allowlist per binary with argv validators, never a shell (`server/src/lib/safeSpawn.js`).
- File API: reads only under whitelisted project subfolders, traversal-checked; the asset endpoint serves only PNG previews.
- Shared asset deletion and publishing require approval; asset versions are append-only.

## Requirements (Windows)
- Node.js 20+, Git, MongoDB Community Server (service on `127.0.0.1:27017`)
- Claude Code CLI, signed in (`claude` once in a terminal)
- Blender 4.x (or Python with `pip install bpy`)
- Rojo 7, Selene, StyLua, Lune (e.g. via Rokit/Aftman), Roblox Studio + Rojo plugin
- Optional: Blender MCP and Roblox Studio MCP servers registered with `claude mcp add`

## Run
```bash
npm install
```
```bash
npm start
```
`npm start` builds the client and launches Electron, which starts the server with a fresh token. Data lives in `%USERPROFILE%\SemivraStudio` (override with `SEMIVRA_DATA_ROOT`); MongoDB URI via `SEMIVRA_MONGO_URI`.

Browser development: start the server with a fixed token, then Vite with the same token.
```bash
SEMIVRA_API_TOKEN=dev-token npm run dev:server
```
```bash
VITE_SEMIVRA_DEV_TOKEN=dev-token npm run dev:client
```

## Tests
```bash
SEMIVRA_TEST_BLENDER_PYTHON=/path/to/python-with-bpy npm test
```
or, with a Blender install instead of a bpy-enabled Python:
```bash
SEMIVRA_TEST_BLENDER="/path/to/blender" npm test
```
Unit tests always run. Engine/runner/API tests need MongoDB on `127.0.0.1:27017` (`SEMIVRA_TEST_MONGO_URI`). The end-to-end test also needs rojo, selene, stylua, lune on PATH and a bpy-enabled Python or a Blender executable; it drives all nine stages through the HTTP API with a stub `claude` that speaks the real stream-json protocol, including the deliberate-bug repair loop.

See `docs/ROADMAP.md` for phase status and `docs/DEMO_REPORT.md` for the real-CLI demonstration.

## Known limits
- Roblox Studio does not run on Linux; Studio playtests, MCP-driven model import and in-world screenshots need Windows/macOS. Those tasks report "not run" rather than pass.
- Blender units are metres; Roblox imports FBX at 1 unit = 1 stud unless rescaled in the importer. Generators target stud-scale sizes.
- Selene uses an offline std (`semivra.yml`: Luau + Roblox globals). Run `selene generate-roblox-std` and switch to `std = "roblox"` for full API checking.
