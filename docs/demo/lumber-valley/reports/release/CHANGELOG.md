# Changelog

All notable changes to Lumber Valley. Built from the git history on `main`.

## [Unreleased] - Release Candidate 1 (2026-12-12, commit `f497182`)

First release candidate. It has not been published or tagged. See `VALIDATION.md` for check status and blocking items.

### Added
- **Game design and planning:** Game Design Document, architecture, task plan and asset manifest (`361d3ad`, `da1132f`).
- **Assets:** 10 low-poly meshes generated from the manifest. Each has an FBX/OBJ export and a PNG preview: 4 trees (oak, birch, pine, maple), a cottage, a rock, a bush, a crate, a fence and a lamp post (`d748953`).
- **World:** data-driven `WorldLayout` and server `WorldBuilder`. They build a village hub and 4 forest zones (Meadow Grove, Birch Hollow, Pine Ridge, Maple Falls), with paths, water, boundary walls and 126 choppable trees, 6 of them Ancient Trees (`c34581a`).
- **Gameplay (server-authoritative)** (`b00547d`):
  - Chopping with a rate limit and range checks. Trees fell, leave stumps and respawn.
  - Per-type wood backpack with 5 capacity tiers.
  - Selling at the village Market, and at zone Sell Carts that pay 0.8× value.
  - 6 axe tiers (Rusty to Crystal) that increase wood per chop.
  - Zone unlocks that need both coins and a minimum axe tier.
  - Helping Hands co-op bonus: ×1.25 wood when 2 or more players chop nearby.
  - Lumber Log collection, with milestone titles.
  - Server leaderboard for total wood chopped.
  - Player data saved through `StudioCore.SafeDataStore`, with autosave every 120 s.
  - All 8 client request remotes are validated and rate-limited through `StudioCore.RemoteGuard`.
- **Client:** input (mouse, touch and gamepad), and chop effects: chips, wobble, floating numbers, progress ring and leaves (`b00547d`).
- **UI:** HUD with next-goal tracking, shop panel, zone gate panel, Lumber Log, profile and titles, settings (including low graphics), toasts and a tutorial (`a0fbb3b`).
- **Tooling:** Rojo sourcemap, Selene lint config, StyLua format config, and a Lune unit test suite with 56 tests across config, currency, logic, remoteguard and world layout specs (`bff1534`, `c1f0065`, `8c66a29`, `de6694a`).
- **Reports:** QA report and optimization report (`70938b4`, `f497182`).

### Fixed
- `StudioCore.Currency.spend` added the cost to the wallet instead of subtracting it. A demo commit introduced this bug (`91968b5`), and it was reverted in `4d2c6ec`. No unit test covers this path yet (QA Open Issue 1).

### Known issues
- Not yet verified in Roblox: no playtest has been run.
- World props are placeholder Parts. The exported meshes are not yet imported into the place.
- See `VALIDATION.md` → Known issues for the full list.
