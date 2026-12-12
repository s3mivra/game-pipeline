# Demonstration report: Lumber Valley

Generated 2026-12-12 13:09:01 UTC from the Semivra API and the project directory. Real Claude Code CLI (2.1.346 (Claude Code)), real Blender (bpy 5.3.1), Rojo, Selene, StyLua and Lune, on Linux (no Roblox Studio).

## What happened

1. Project "Lumber Valley" was created through `POST /api/projects` with `startPipeline: true` (directory + Git repo + 19-task pipeline).
2. Real Claude Code subagents wrote the GDD (454 lines, all 9 required sections verified), architecture, task plan and a 10-asset manifest.
3. The asset stage generated all 10 assets in Blender (bpy 5.3.1): `.blend` source, OBJ/FBX, convex-hull collision, PNG preview, registered in MongoDB and copied into the project.
4. Environment, gameplay (9 server services, 56 Luau specs) and UI (12 client modules) were written by agents; Rojo built the place file; Selene, StyLua and the Lune spec run all passed.
5. A deliberate bug was introduced into `StudioCore/Currency.spend` (`current - cost` changed to `current + cost`). The demo watcher polled too slowly and injected it after QA had already passed, so the server was restarted with a new "re-run stage" feature and QA was re-run from the API. The restart also exercised crash recovery: the in-flight optimization agent run was marked `interrupted` and its task re-queued as attempt 2/2.
6. On the re-run, the unit-test task failed (55 passed / 1 failed, caught by an agent-written spec). The platform recorded the failure, assigned it to `gameplay-programmer`, Claude made a one-line fix (diff: `current + cost` back to `current - cost`, no test changes), and the re-run passed 56/0. Both results are stored as TestResults.
7. QA report, optimization report, release build (`builds/release-candidate.rbxlx`) and release docs were produced. The pipeline is parked at the **publish approval gate**, left for the owner to decide.

## Acceptance criteria

| # | Criterion | Result |
|---|---|---|
| 1-6 | Open app, create project, submit concept, GDD, task plan, start pipeline | Done (via the same HTTP API the UI uses; UI verified in Chromium) |
| 7 | Launch Claude Code | Done: 12 real headless runs, logged as stream-json |
| 8-9 | Procedural Blender asset, saved and registered | Done: 10 assets |
| 10 | Synchronise scripts using Rojo | Partial: `rojo build` + `rojo sourcemap` from the filesystem. Live `rojo serve` sync into Studio needs Studio |
| 11 | Integrate the asset into Roblox Studio | **Not done**: needs Roblox Studio + Studio MCP (Windows/macOS) |
| 12-13 | Roblox playtest, screenshot | **Not run**: `run-in-roblox` and Studio unavailable; recorded as skipped with a "not run" report. Screenshots exist for assets and the dashboard only |
| 14 | Read and report test results | Done (Selene, StyLua, Lune specs, QA report) |
| 15-16 | Fix a deliberately introduced failure, re-test | Done |
| 17 | Release candidate | Done; publish approval pending owner |
| 18 | Results on dashboard | Done (`docs/demo/screenshots/`) |

Costs below are the `total_cost_usd` values Claude Code reports in its result events (API-equivalent pricing); on a subscription they count toward usage limits rather than being billed.

## Integrations at run time

| Integration | Status | Version |
|---|---|---|
| Blender | connected | bpy 5.3.1 |
| Blender MCP | missing |  |
| Claude Code | connected | 2.1.346 (Claude Code) |
| Git | connected | git version 2.43.0 |
| MongoDB | connected | connected |
| Roblox Studio | missing |  |
| Roblox Studio MCP | missing |  |
| Rojo | connected | Rojo 7.6.1 |
| Selene | connected | selene 0.29.0 |
| StyLua | connected | stylua 2.3.1 |

## Pipeline

Project status: **in_production**, pipeline: **running**, progress 18/19 tasks (95%).

| # | Stage | Task | Type / agent | Status | Attempts | Verified artifacts |
|---|---|---|---|---|---|---|
| 1 | Game Planning | Write the Game Design Document | game-director | succeeded | 1/2 | `docs/GDD.md` |
| 1 | Game Planning | Verify GDD completeness | verify | succeeded | 1/2 |  |
| 2 | Technical Design | Architecture, task plan and asset manifest | technical-architect | succeeded | 1/2 | `docs/ARCHITECTURE.md`, `docs/task-plan.json`, `docs/asset-manifest.json` |
| 2 | Technical Design | Verify plan and manifest | verify | succeeded | 1/2 |  |
| 3 | Asset Generation | Generate/reuse Blender assets from manifest | blender | succeeded | 1/2 | `assets/registry.json`, `assets/export/bush-round.obj`, `assets/export/crate-wood.obj`, `assets/export/fence-straight.obj`, `assets/export/house-cottage-a.obj`, `assets/export/lamp-post.obj`, `assets/export/rock-medium.obj`, `assets/export/tree-birch.obj`, `assets/export/tree-maple.obj`, `assets/export/tree-oak.obj`, `assets/export/tree-pine.obj`, `assets/preview/bush-round_preview.png`, `assets/preview/crate-wood_preview.png`, `assets/preview/fence-straight_preview.png`, `assets/preview/house-cottage-a_preview.png`, `assets/preview/lamp-post_preview.png`, `assets/preview/rock-medium_preview.png`, `assets/preview/tree-birch_preview.png`, `assets/preview/tree-maple_preview.png`, `assets/preview/tree-oak_preview.png`, `assets/preview/tree-pine_preview.png` |
| 4 | Environment Generation | Build world layout and world builder | environment-designer | succeeded | 1/2 | `game/src/shared/WorldLayout.luau`, `game/src/server/WorldBuilder.server.luau`, `docs/environment.md` |
| 5 | Game Programming | Implement gameplay systems | gameplay-programmer | succeeded | 1/2 | `game/src/server/Services/ChopService.luau`, `game/src/server/Services/EconomyService.luau`, `game/src/server/Services/InventoryService.luau`, `game/src/server/Services/LeaderboardService.luau`, `game/src/server/Services/LumberLogService.luau`, `game/src/server/Services/PlayerDataService.luau`, `game/src/server/Services/ShopService.luau`, `game/src/server/Services/TreeService.luau`, `game/src/server/Services/ZoneService.luau`, `game/tests/config.spec.luau`, `game/tests/currency.spec.luau`, `game/tests/logic.spec.luau`, `game/tests/remoteguard.spec.luau`, `game/tests/worldlayout.spec.luau` |
| 5 | Game Programming | Implement HUD and menus | ui-designer | succeeded | 1/2 | `game/src/client/UI/HUD.luau`, `game/src/client/UI/LumberLog.luau`, `game/src/client/UI/Profile.luau`, `game/src/client/UI/Router.luau`, `game/src/client/UI/Screen.luau`, `game/src/client/UI/Settings.luau`, `game/src/client/UI/ShopPanel.luau`, `game/src/client/UI/Strings.luau`, `game/src/client/UI/Theme.luau`, `game/src/client/UI/Toasts.luau`, `game/src/client/UI/Tutorial.luau`, `game/src/client/UI/ZoneGate.luau` |
| 6 | Integration | Build place file with Rojo | command | succeeded | 1/2 | `builds/game.rbxlx` |
| 6 | Integration | Generate Rojo sourcemap | command | succeeded | 1/2 | `game/sourcemap.json` |
| 7 | Automated QA | StyLua format check | command | succeeded | 1/3 | `reports/stylua.txt` |
| 7 | Automated QA | Selene lint | command | succeeded | 1/3 | `reports/selene.txt` |
| 7 | Automated QA | Roblox Studio playtest | command | skipped (run-in-roblox not installed) | 1/2 |  |
| 7 | Automated QA | QA report | qa-engineer | succeeded | 1/2 | `reports/qa-report.md` |
| 7 | Automated QA | Unit tests (Lune) | command | succeeded | 1/3 | `reports/unit-tests.txt` |
| 8 | Optimization | Optimization report | qa-engineer | succeeded | 1/2 | `reports/optimization.md` |
| 9 | Release Preparation | Owner approval to publish | approval | waiting_approval | 1/2 |  |
| 9 | Release Preparation | Build release candidate place | command | succeeded | 1/2 | `builds/release-candidate.rbxlx` |
| 9 | Release Preparation | Release notes, validation, inventory | build-engineer | succeeded | 1/2 | `reports/release/VALIDATION.md`, `reports/release/CHANGELOG.md`, `reports/release/DESCRIPTION.md`, `reports/release/ASSET_INVENTORY.md` |

## Agent runs (Claude Code)

| Agent | Task | Status | Turns | Reported cost (USD) | Duration |
|---|---|---|---|---|---|
| game-director | gdd | succeeded | 7 | 0.49 | 147 s |
| technical-architect | architecture | succeeded | 20 | 1.08 | 258 s |
| environment-designer | environment | succeeded | 65 | 3.18 | 658 s |
| gameplay-programmer | gameplay | succeeded | 80 | 3.94 | 769 s |
| ui-designer | ui | succeeded | 79 | 3.50 | 687 s |
| qa-engineer | qa-report | succeeded | 16 | 0.21 | 46 s |
| qa-engineer | optimization | interrupted |  |  | 62 s |
| qa-engineer | optimization | succeeded | 26 | 1.39 | 198 s |
| gameplay-programmer | unit-tests | succeeded | 10 | 0.10 | 20 s |
| qa-engineer | qa-report | succeeded | 22 | 0.26 | 64 s |
| qa-engineer | optimization | succeeded | 32 | 1.41 | 194 s |
| build-engineer | release-docs | succeeded | 32 | 0.74 | 111 s |

## Assets generated in Blender

| Asset | Category | Tris | Dimensions (m) | Warnings |
|---|---|---|---|---|
| lamp-post-3f080380 | decorations | 66 | 0.5 x 0.5 x 4.045 | 0 |
| fence-straight-a3b89dac | environment | 48 | 2.36 x 0.12 x 1 | 0 |
| crate-wood-b6b9d6ee | props | 36 | 1.12 x 1.12 x 1.1 | 0 |
| bush-round-e6ff66f0 | nature | 60 | 2.4088 x 2.5138 x 1.7546 | 0 |
| rock-medium-4b5142e7 | nature | 20 | 2.4555 x 1.582 x 1.4726 | 0 |
| house-cottage-a-6a438bd3 | buildings | 68 | 5.1 x 4.6 x 5 | 0 |
| tree-maple-6a6e1281 | nature | 40 | 1.867 x 1.8857 x 3.6085 | 0 |
| tree-pine-221368af | nature | 56 | 2.5348 x 2.4713 x 4.1 | 0 |
| tree-birch-9bc3189e | nature | 40 | 1.992 x 2.0671 x 3.6983 | 0 |
| tree-oak-074e5017 | nature | 40 | 1.8181 x 1.8355 x 3.6131 | 0 |

## QA results (chronological)

| Time | Suite | Kind | Result | Passed | Failed | First failure |
|---|---|---|---|---|---|---|
| 2026-12-12 12:57:05 | selene | lint | passed | 1 | 0 |  |
| 2026-12-12 12:57:05 | stylua | format | passed | 1 | 0 |  |
| 2026-12-12 12:57:05 | lune specs | unit | passed | 56 | 0 |  |
| 2026-12-12 13:02:19 | selene | lint | passed | 1 | 0 |  |
| 2026-12-12 13:02:19 | stylua | format | passed | 1 | 0 |  |
| 2026-12-12 13:02:19 | lune specs | unit | failed | 55 | 1 | logic.spec.luau > InventoryMath > empties in place and returns what was removed: /root/SemivraStudio/projects/lumber-valley/game/tests/logic.spec:203: expected  |
| 2026-12-12 13:02:39 | lune specs (after fix) | unit | passed | 56 | 0 |  |

## Builds

| Label | Status | File | Bytes | Commit | Publish approval |
|---|---|---|---|---|---|
| release-candidate | release_candidate | builds/release-candidate.rbxlx | 273440 | f497182363 | none |
| integration | succeeded | builds/game.rbxlx | 273440 | bff153461e | none |

## Approvals

- publish: pending  

## Dashboard totals at report time

```json
{
  "projects": {
    "total": 1,
    "active": 1,
    "completed": 0,
    "byStatus": {
      "in_production": 1
    }
  },
  "tasks": {
    "total": 19,
    "pending": 1,
    "running": 0,
    "failed": 0,
    "byStatus": {
      "succeeded": 17,
      "skipped": 1,
      "waiting_approval": 1
    }
  },
  "assets": 10,
  "progress": 95
}
```

## Project Git history (19 commits)

```
eb49ff2 release-docs: Release notes, validation, inventory
f497182 optimization: Optimization report
70938b4 qa-report: QA report
4d2c6ec unit-tests: Unit tests (Lune)
2f36cd7 optimization: Optimization report
91968b5 demo: deliberately introduce a currency bug
1869c48 qa-report: QA report
27cb071 checkpoint: before qa-report (attempt 1)
de6694a unit-tests: Unit tests (Lune)
8c66a29 format: StyLua format check
c1f0065 lint: Selene lint
bff1534 rojo-sourcemap: Generate Rojo sourcemap
a0fbb3b ui: Implement HUD and menus
b00547d gameplay: Implement gameplay systems
c34581a environment: Build world layout and world builder
d748953 generate-assets: Generate/reuse Blender assets from manifest
da1132f architecture: Architecture, task plan and asset manifest
361d3ad gdd: Write the Game Design Document
2989987 Initialize project scaffold
```
