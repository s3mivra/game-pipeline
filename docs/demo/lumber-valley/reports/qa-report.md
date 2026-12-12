# Lumber Valley — QA Report

Date: 2026-12-12
Code under test: HEAD `4d2c6ec` ("unit-tests: Unit tests (Lune)")
Evidence: `reports/selene.txt`, `reports/stylua.txt`, `reports/unit-tests.txt`, `reports/playtest.txt`, `reports/playtest.skipped.md`, plus the QA reruns noted below. There are no `reports/*.json` test result files. The machine-readable test result is the `SEMIVRA_TESTS` line in `unit-tests.txt`.

## Summary

| Check | Status | Evidence |
|---|---|---|
| Lint (Selene) | **Passed**: 0 errors, 0 warnings, 0 parse errors | `reports/selene.txt`; QA reran `selene .` in `game/` at HEAD with the same result |
| Formatting (StyLua) | **Passed**: exit 0, no diffs | `reports/stylua.txt`; QA reran `stylua --check src tests` at HEAD: exit 0, no output |
| Unit Tests (Lune) | **Passed (recorded)**: 56 passed, 0 failed | `reports/unit-tests.txt`. The QA rerun of `lune run tests/run.luau` was **not run** because the command was not approved in this session. |
| Playtest (Roblox Studio) | **Not run**: `run-in-roblox` not installed | `reports/playtest.txt`, `reports/playtest.skipped.md` |

**Important caveat:** commit `91968b5` ("demo: deliberately introduce a currency bug") changed `Currency.spend` to *add* the cost instead of subtracting it. Commit `4d2c6ec` reverted the change, and at HEAD `game/src/shared/StudioCore/Currency.luau:38` is correct again (`wallet[kind] = current - cost`; verified by reading the file). However, the test suite has **no test for a successful spend**, so the bug would have passed all 56 tests. A green test run does not prove that spending works. See Open Issue 1.

Nothing has been checked at runtime inside Roblox, because the playtest did not run. That includes DataStore, Remote round-trips, physics, UI and WorldBuilder output.

## Lint

Tool: Selene, configured by `game/selene.toml`. Recorded output (`reports/selene.txt`), which matches the QA rerun:

```
Results:
0 errors
0 warnings
0 parse errors
```

Scope and limits, taken from the config:
- `std = "semivra"` (`game/selene.toml:3`, defined in `game/semivra.yml`) is an offline std. It is the Luau builtins plus Roblox globals declared as `{ any: true }`. It is not the full Roblox API, so Selene cannot catch wrong member or property names on Roblox APIs.
- `exclude = ["tests/*"]` (`game/selene.toml:4`) means test specs are not linted.
- Lints set: `global_usage = "deny"`, `unused_variable = "warn"`, `shadowing = "warn"`.

## Formatting

Tool: StyLua, configured by `game/stylua.toml` (column width 110, tabs, Unix line endings). Recorded output (`reports/stylua.txt`):

```
(exit 0, no output)
```

That file holds a recorded summary, not raw stdout. QA reran `stylua --check src tests` in `game/` at HEAD and got no output and a successful exit, which confirms there are no formatting differences.

## Unit Tests

Runner: Lune (`game/tests/run.luau` with `MiniSpec`). Specs: `config`, `currency`, `logic`, `remoteguard`, `worldlayout`. Recorded output (`reports/unit-tests.txt`):

```
56 passed, 0 failed
SEMIVRA_TESTS {"failed":0,"failures":{},"passed":56}
```

- The recorded run reports 56 passed and 0 failed. QA could not rerun it independently in this session (the command was not approved), so this result rests only on the recorded file.
- The tests cover pure Luau modules. They do not exercise services that depend on the Roblox engine (DataStoreService, Players, RemoteEvents).
- Coverage gap: `game/tests/currency.spec.luau` has 4 tests (`starts empty`, `adds and floors amounts`, `refuses overspend without mutating`, `rejects negative and NaN amounts`). None of them calls `Currency.spend` with enough funds and then checks the new balance. The success branch at `Currency.luau:38` is therefore untested.

## Playtest

**Not run.** `reports/playtest.txt` says `NOT RUN: run-in-roblox not installed`, and `reports/playtest.skipped.md` confirms that no result is claimed. No playtest pass or fail is reported.

## Open Issues

1. **Successful `Currency.spend` is untested, so a regression went unnoticed**
   - Component: StudioCore Currency / unit test suite
   - Responsible role: Gameplay Programmer (add the test); QA Engineer (verify)
   - File:line: `game/src/shared/StudioCore/Currency.luau:38` (untested branch); `game/tests/currency.spec.luau:13-18` (only the overspend path is tested)
   - Reproduction: Change line 38 to `wallet[kind] = current + cost`, as commit `91968b5` did, and run `lune run tests/run.luau` in `game/`. No currency test asserts the balance after a successful spend, so the suite still passes. Fix: add a test such as `add 10, spend 4 → returns true and balance == 6`, and a test that spending the exact balance leaves 0.
   - Severity: High. Spending currency is core to the economy, and a bug here would hand out free or extra currency.

2. **Unit tests not independently rerun on the final HEAD**
   - Component: QA pipeline
   - Responsible role: QA Engineer
   - File:line: `reports/unit-tests.txt:1-2`
   - Reproduction: Run `lune run tests/run.luau` in `game/` at `4d2c6ec` and compare with the recorded `56 passed, 0 failed`. The QA rerun was not approved in this session, so it was not run.

3. **In-engine playtest not executed**
   - Component: QA pipeline / runtime verification (server services, client UI, WorldBuilder)
   - Responsible role: Build/DevOps Engineer (install tooling); QA Engineer (run the playtest)
   - File:line: `reports/playtest.txt:1`
   - Reproduction: Run the playtest step on this machine. It reports `NOT RUN: run-in-roblox not installed`. Install `run-in-roblox` or use a Roblox Studio host, rerun the playtest, then regenerate this report.

4. **Lint does not check against the full Roblox API**
   - Component: Lint configuration
   - Responsible role: Build/DevOps Engineer
   - File:line: `game/selene.toml:3`; `game/semivra.yml:4-36` (globals declared `{ any: true }`)
   - Reproduction: Misspell a Roblox API member (for example `game:GetServce("Players")`) and run `selene .`. It still reports 0 warnings. Fix: run `selene generate-roblox-std` with network access and set `std = "roblox"`.

5. **Test specs are excluded from lint**
   - Component: Lint configuration
   - Responsible role: Build/DevOps Engineer
   - File:line: `game/selene.toml:4`
   - Reproduction: Run `selene .` in `game/`. Nothing under `game/tests/` is analysed. Low severity.
