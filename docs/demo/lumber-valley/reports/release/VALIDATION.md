# Lumber Valley: Release Candidate Validation

| Field | Value |
|---|---|
| Prepared by | Build Engineer |
| Date | 2026-12-12 |
| Candidate commit | `f4971823638d5c26d43cf22d49cb08005e53569f` (`f497182`, "optimization: Optimization report"), branch `main`, working tree clean |
| Game code identical to | `de6694a` (`git diff de6694a HEAD -- game` is empty). The bug added in `91968b5` was reverted in `4d2c6ec`. |
| Version tag | None. The repo has no git tags. |
| Publish status | **Not published.** Publishing is done only by the platform, after explicit owner approval. |

## Readiness verdict

**Not ready to recommend for publish.** No check failed. However, nothing has been run inside Roblox, and one open High-severity QA issue remains (see Blocking items). The owner decides whether to publish. This document records only the evidence.

## What was built

- **Source candidate:** the Rojo project at `game/default.project.json`, which maps:
  - `src/shared` → ReplicatedStorage.Shared
  - `src/server` → ServerScriptService.Server
  - `src/client` → StarterPlayerScripts.Client
  - 13 RemoteEvents
  - an empty `ServerStorage.Assets` folder
- **Sourcemap:** `game/sourcemap.json`, generated in commit `bff1534` ("rojo-sourcemap").
- **Place file (`.rbxl`): NOT built for this candidate.** I tried to run `rojo build` to produce one, but running commands needed approval in this session and it was not granted. No place file exists, so none is claimed.
- **Assets:** 10 registry meshes exported as FBX/OBJ, plus PNG previews (see `ASSET_INVENTORY.md`). These meshes are **not imported** into the place. `ServerStorage.Assets` is empty, so WorldBuilder places all 266 props as placeholder `Part`s (`reports/optimization.md`, Models §4).

## Checks

The statuses below are real. "Recorded" means the result comes from a report file committed by an earlier pipeline step. Those files apply to the candidate because the `game/` tree at HEAD matches `de6694a` byte for byte.

| Check | Status | Evidence | Rerun by Build Engineer at HEAD? |
|---|---|---|---|
| Lint (Selene) | **Passed (recorded):** 0 errors, 0 warnings, 0 parse errors | `reports/selene.txt`; QA also reran it at `4d2c6ec` with the same result (`reports/qa-report.md`) | **No.** `selene` is installed, but the command needed approval and was not run. |
| Formatting (StyLua) | **Passed (recorded):** exit 0, no diffs | `reports/stylua.txt`; QA reran `stylua --check src tests` at `4d2c6ec`: exit 0 | **No.** Needed approval and was not run. |
| Unit tests (Lune) | **Passed (recorded):** 56 passed, 0 failed | `reports/unit-tests.txt` (`SEMIVRA_TESTS {"failed":0,"failures":{},"passed":56}`) | **No.** Needed approval and was not run. QA could not rerun it either. |
| Rojo sourcemap | **Generated (recorded)** | `game/sourcemap.json` (commit `bff1534`) | No |
| Rojo place build (`.rbxl`) | **Not run** | Tried, but the command was not approved | Not run |
| Playtest (Roblox Studio) | **Not run:** `run-in-roblox` not installed | `reports/playtest.txt`, `reports/playtest.skipped.md` | Not run |
| Runtime performance (FPS, Heartbeat, network KB/s, memory) | **Not measured** | `reports/optimization.md` is a static review only | Not run |
| DataStore / RemoteEvent round-trips in engine | **Not verified** | No in-engine run took place | Not run |
| Registry file presence | **Passed:** all 30 files listed in `assets/registry.json` exist and are non-empty | Directory listing of `assets/export` and `assets/preview` | Yes (file listing only) |
| Currency regression (`91968b5`) | **Reverted.** `Currency.luau:38` reads `wallet[kind] = current - cost` | Read the file at HEAD; `git show 4d2c6ec` | Yes (code read) |

## Blocking items (recommended before publish)

1. **No in-engine verification.** No playtest has run, so nothing has been tested inside Roblox: DataStore saves, remotes, UI, WorldBuilder output and physics. Fix: install `run-in-roblox` or run a manual Studio session, then rerun the playtest. Owners: Build/DevOps Engineer and QA Engineer.
2. **QA Open Issue 1 (High): a successful `Currency.spend` is untested.** The deliberate bug in `91968b5`, which made spending *add* coins, would have passed all 56 tests. The code is correct at HEAD, but no test guards it. Fix: add tests to `game/tests/currency.spec.luau`, for example "add 10, spend 4 → true, balance 6" and "spend exact balance → 0". Owner: Gameplay Programmer.
3. **No place file has been built.** Run `rojo build default.project.json -o <out>.rbxl` in `game/` and record its hash here.

## Known issues (non-blocking, from QA and Optimization reports)

- All world props are placeholder Parts. The FBX files are not imported, and the registry meshes are Z-up, so they may scale wrongly when imported. (Optimization: Models §3-4)
- No stump assets exist. `TreeService` creates and destroys a Part on every fell.
- `StreamingEnabled` is not set in the repo. This differs from `ARCHITECTURE.md:346`.
- All 33 lamp `PointLight`s are permanently disabled, because `clockTime` is fixed at 16.5.
- The 12 mountain backdrop Parts are colliders outside the play area, and decor stays queryable.
- The client scans every tree every 0.1 s in `InputController`, the largest avoidable client cost.
- Latency jitter can drop legitimate chops, because the client throttle and the server bucket both use exactly 0.8 s.
- Selene uses an offline std with `any` Roblox globals, so misspelled Roblox API members are not caught. Tests are excluded from lint.
- Asset triangle counts are far below the art budget ranges, and `rock-medium` (20 tris) is below its 40-tri minimum.

## Source reports

- `reports/qa-report.md` (QA at `4d2c6ec`)
- `reports/optimization.md` (static review)
- `reports/selene.txt`, `reports/stylua.txt`, `reports/unit-tests.txt`, `reports/playtest.txt`, `reports/playtest.skipped.md`
