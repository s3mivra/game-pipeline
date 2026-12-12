# Lumber Valley: Optimization Report

| Field | Value |
|---|---|
| Owner | QA Engineer |
| Date | 2026-12-12 |
| Inputs | `assets/registry.json` (generatedAt 2026-12-12T12:21:50.304Z), `assets/export/*.obj`, `game/src/**`, `game/default.project.json`, `docs/ARCHITECTURE.md` § Performance Budgets (lines 340-359), `docs/asset-manifest.json`, `reports/*.txt` |
| Method | Static review of code and data only |

## Evidence limits (read first)

- **Runtime profiling: not run.** `reports/playtest.txt` contains `NOT RUN: run-in-roblox not installed`, and no MicroProfiler or Developer Console captures exist. **No FPS, server Heartbeat Hz, memory, draw-call or KB/s figure in this report was measured.** Every rate below is an upper bound worked out from the code.
- **Prop counts were checked by hand, not by script.** I wrote a Lune script to count `WorldLayout.props`. Running `lune` needed approval, so it did not run. I counted from the layout code instead (method below). Only the tree total of 126 is also confirmed by a test (`game/tests/worldlayout.spec.luau`), which is part of `56 passed, 0 failed` in `reports/unit-tests.txt`.
- **Triangle counts come from `assets/registry.json`.** I re-derived one asset from its OBJ: `tree-oak.obj` has 28 faces (20 triangles, 6 quads, 2 hexagons), which gives 20 + 12 + 8 = **40 tris** and matches the registry. I did not re-derive the other nine.
- Static checks are clean: `reports/selene.txt` shows `0 errors / 0 warnings / 0 parse errors`, and `reports/stylua.txt` shows `exit 0`.

---

## Models

### Registry assets: triangles placed vs. budget

Budgets: `ARCHITECTURE.md:349` (map ≤ 150k; trees 300–450, ancient ≤ 900; buildings 700–1,200; props ≤ 300). Per-asset caps come from `docs/asset-manifest.json`.

| Asset id | triCount | Registry dims x × y × z | Placed | Tris placed | Budget (manifest cap) | Status |
|---|---:|---|---:|---:|---|---|
| tree-oak-074e5017 | 40 | 1.82 × 1.84 × 3.61 | 31 (1 ancient) | 1,240 | 300–450 (≤ 400) | under the range |
| tree-birch-9bc3189e | 40 | 1.99 × 2.07 × 3.70 | 31 (1 ancient) | 1,240 | 300–450 (≤ 350) | under the range |
| tree-pine-221368af | 56 | 2.53 × 2.47 × 4.10 | 34 (2 ancient) | 1,904 | 300–450 (≤ 300) | under the range |
| tree-maple-6a6e1281 | 40 | 1.87 × 1.89 × 3.61 | 30 (2 ancient) | 1,200 | 300–450 (≤ 450) | under the range |
| house-cottage-a-6a438bd3 | 68 | 5.1 × 4.6 × 5.0 | 6 | 408 | 700–1,200 (≤ 800) | under the range |
| rock-medium-4b5142e7 | 20 | 2.46 × 1.58 × 1.47 | 16 | 320 | 40–200 | **below the 40 minimum** |
| bush-round-e6ff66f0 | 60 | 2.41 × 2.51 × 1.75 | 21 | 1,260 | ≤ 200 | OK |
| crate-wood-b6b9d6ee | 36 | 1.12 × 1.12 × 1.10 | 4 | 144 | ≤ 100 | OK |
| fence-straight-a3b89dac | 48 | 2.36 × 0.12 × 1.00 | 22 | 1,056 | ≤ 120 | OK |
| lamp-post-3f080380 | 66 | 0.50 × 0.50 × 4.05 | 33 (4 plaza + 29 path) | 2,178 | ≤ 250 | OK |
| **Total** | 474 (10 unique) | | **228** | **10,950** | ≤ 150,000 | **7.3 % of budget** |

How I counted placements (`game/src/shared/WorldLayout.luau`):
- **Trees, 126 total (6 ancient):**
  - Meadow: 3 × (5×2) + 1 ancient (lines 382-385).
  - Birch: (2×5) + (5×2) + (5×2) + 1 ancient (lines 395-398).
  - Pine: 4 × (4×2) + 2 ancient (lines 412-417).
  - Maple: 2 × (4×2) + 2 × (3×2) + 2 ancient (lines 432-437).
- **Cottages:** 5 + 1 (lines 363-367).
- **Crates:** 4 (lines 351-354).
- **Fence:** `for x = -84, 84, 8`, which gives 22 segments (line 373).
- **Bushes:** 7 Village, 6 Meadow, 4 Birch, 4 Maple, for 21.
- **Rocks:** 1 Meadow, 4 Birch, 7 Pine, 4 Maple, for 16.
- **Lamps:** 4 at the plaza (line 369), plus `floor(len/40)` on each lit path (lines 464-480):
  - Meadow 210 → 5, North 250 → 6, Trail_Maple 144 → 3, Path_Birch 194.6 → 4
  - Birch_N 98 → 2, Birch_W 120 → 3, Pine 82 → 2, Pine_E 94 → 2, Pine_N 80 → 2
  - Path lamps total 29.
- **Non-registry props (always placeholders), 38 total:** Village 8, Meadow 3, Birch 5, Pine 5, Maple 5, and 12 `mountain_backdrop` (lines 483-488).
- **All props:** 228 + 38 = **266**.

### Findings

1. **Triangle budget: no risk.** The registry assets use 10,950 tris in total, 7.3 % of the 150k budget. Ancient trees reuse the base asset at `scale = 2.5` (`WorldLayout.luau:304`), so they add no new meshes.
2. **Asset fidelity is far below budget.** All 4 trees are 5–8× below the 300-tri floor, and the cottage is about 10× below 700. `rock-medium` (20) is below the manifest's 40-tri minimum. This is not a performance cost. It is an art-review item, and the budget has about 139k tris of headroom. Owner: 3D Artist.
3. **Axis and scale mismatch: likely, but not verified.** The registry dimensions are Z-up: the tallest axis is z, for example 3.61 for the oak against a 14-stud target at `WorldLayout.luau:123`. `WorldBuilder.placeClone` fits height using `GetBoundingBox()` Y (`WorldBuilder.server.luau:278-280`). If a model is imported without re-orienting it, the oak would scale by 14 / 1.84 ≈ 7.6 instead of 14 / 3.61 ≈ 3.9, which makes it about 2× too large and lying on its side. This cannot be checked until a model is imported (see 4).
4. **No imported meshes reach runtime.** `default.project.json` declares `ServerStorage.Assets` as an empty `Folder`, and nothing in `game/src` fills it. As a result, `findTemplate` (`WorldBuilder.server.luau:228-245`) always misses, and **all 266 props are placeholder `Part`s**. The triangle and draw-call budgets cannot be measured in-engine until the FBX files are imported.
5. **No stump assets exist.** `TreeConfig` refers to `stump_oak`, `stump_birch`, `stump_pine` and `stump_maple`. None of them is in the registry. `TreeService.placeStump` (`TreeService.luau:80-112`) therefore creates a new 3×3×3 `Part` on every fell and destroys it on respawn (`TreeService.luau:127-129`). The budget asks for "one shared stump MeshPart per wood type" (`ARCHITECTURE.md:348`).

## Scripts

### Server: no per-frame loops (meets `ARCHITECTURE.md:345`)

| Location | Pattern | Frequency | Assessment |
|---|---|---|---|
| `ServerNet.luau:146` | `Heartbeat:Once(flush)` | only on frames with queued items | OK |
| `PlayerDataService.luau:236` | `Heartbeat:Once(flushDeltas)` | only on frames with dirty keys | OK |
| `PlayerDataService.luau:107-120` | per-player loop with `task.wait(120)`, random 0–120 s first offset | 12 players → 6 saves/min | OK, matches the DataStore budget (`ARCHITECTURE.md:356`) |
| `LeaderboardService.luau:138-146` | `while true` + `task.wait(300)` | writes ≤ 12 + 1 read every 5 min | OK |
| `TreeService.luau:160,165` | `task.delay` for hide (0.8 s) and respawn (15/20/25/30 s, ancient 90 s) | per fell | OK, guarded by `generation` |
| `SafeDataStore.luau:11,19` | backoff and budget waits | only on failure or low budget | OK |

**Server hot path: `RequestChop`** (`ChopService.luau:65-106`). Each chop does:
- an ancestor walk of up to 5 hops (`TreeService.luau:220-233`)
- a range check and `ChopRules`
- `setDurableAttributes`, which sets 3 attributes (`TreeService.luau:61-65`)
- two `markDirty` calls (`InventoryService.luau:55`, `LumberLogService.luau:136`)
- one `queueNear`, which scans every player (`ServerNet.luau:98-107`)

The rate limit is 1 per 0.8 s per player (`Remotes.luau:16`). The worst case is 12 × 1.25 = **15 chops/s server-wide**, which is 15 × 12 = 180 distance checks/s. This is negligible.

**Minor server-side churn:**
- `LeaderboardService.render` (`LeaderboardService.luau:93-115`) destroys and recreates 11 `TextLabel`s per NoticeBoard every 300 s. That is low frequency, but updating the text of existing labels would avoid it.
- `displayName` caches names, but the cache is never trimmed (`LeaderboardService.luau:48-59`). It is bounded by the number of distinct top-10 users, so this is low risk.

### Client loops

| Location | Interval | Work per tick | Assessment |
|---|---|---|---|
| `InputController.luau:142-147` → `findTarget` (lines 56-80) | **0.1 s** | `CollectionService:GetTagged("Tree")` allocates a new 126-entry array. For each tree: 2 attribute reads (`choosable`, lines 48-54) and a `treeBase` (lines 38-46) | **1,260 tree checks/s and 10 array allocations/s.** Cheap while trees are Parts. Once trees are imported as Models, `treeBase` calls `Model:GetBoundingBox()` 1,260×/s. **This is the largest avoidable client cost.** Trees never move on the server, so the bases can be cached. |
| `ChopFXController.luau:407-417` (leaves) | 0.5 s | `GetTagged("ZoneArea")` (4 slabs) + an OBB point test | OK |
| `Router.luau:130-131` | 0.5 s | proximity check | OK |
| `Tutorial.luau:342-346` | `TARGET_INTERVAL` | arrow update, stops when the tutorial is finished | OK |
| `HUD.luau:210-211` | 0.25 s | only while the Helping Hands badge is visible | OK |

### FX (`ChopFXController.luau`) against the budget (`ARCHITECTURE.md:352-353,359`)

- **Meets the budget:**
  - Chips use one shared emitter that emits 12 per burst (lines 113-139).
  - Floating numbers are pooled, max 20 (lines 249-270).
  - At most 8 sounds play at once (lines 20, 85-107).
  - The progress ring uses `MaxDistance = 40` and is removed after 3 s idle (lines 294-355).
  - Low graphics turns off chips and leaves (lines 114, 411).
- **Leaves can exceed the ≤ 30 live budget.** `Rate = 6` with `Lifetime = 4–5 s` (lines 397-398) gives up to **30 live** particles, which is exactly at the cap. Any increase to the rate breaks the budget.
- **Allocations per chop:**
  - `animate()` (lines 141-153) creates a `NumberValue` + `Tween` + `Changed` connection for every wobble, fell and regrow.
  - The wobble calls `PivotTo` on every tween step for 0.35 s (lines 169-172).
  - Each new ring creates 7 instances: Attachment, BillboardGui, 2 Frames, 2 UICorners and a TextLabel (lines 300-323).
  - Each hit also schedules a `task.delay` (line 350).
  - A client near 12 choppers receives at most 15 entries/s. That means up to 15 NumberValue/Tween allocations/s, plus ring churn.

## Instances

The counts below are what the server builds at start, worked out from `WorldBuilder.server.luau` and `WorldLayout.luau`. No imported templates exist, so every prop is a `Part`.

| Group | Source | Count |
|---|---|---:|
| Baseplate | `WorldBuilder.server.luau:128-138` | 1 |
| Boundary walls (Transparency 1, CanQuery/CanTouch off) | `:140-160` | 4 |
| Zone slabs (7) + water (6) | `:162-188`, `WorldLayout.luau:213-218` | 13 |
| Paths and ramps | `:192-204`, `WorldLayout.luau:236-251` | 13 |
| SpawnLocation | `:206-219` | 1 |
| Props (all placeholder Parts) | `:317-365` | 266 |
| **BaseParts total** | | **298** |
| Folders (root, Ground, Boundary, Zones, Paths, Props) | `:386-398` | 6 |
| Zone `Model` containers (Village, Meadow Grove, Birch Hollow, Pine Ridge, Maple Falls, Paths, Backdrop) | `:321-325` | 7 |
| `PointLight` (one per lamp) | `:296-315` | 33 |
| **World instances at start** | | **344** |

Prop part breakdown: 126 trees, 102 registry decor, 38 greybox placeholders. Runtime additions on top of this: one stump Part per currently felled tree (at most 126), leaderstats (3 instances per player), and the ProximityPrompts created by ShopService, EconomyService, ZoneService and LumberLogService.

### Findings

1. **`StreamingEnabled` is not set anywhere in the repo.** `default.project.json` sets only `Workspace.FilteringEnabled`. The budget requires `StreamingEnabled = true`, `StreamingTargetRadius 256` and `StreamingMinRadius 96`, with zone Models set to `ModelStreamingMode = Atomic` for trees (`ARCHITECTURE.md:346`). WorldBuilder creates zone Models (`:323`) but never sets `ModelStreamingMode`. If the place file sets streaming outside the repo, I could not see it.
2. **All 33 PointLights are permanently disabled.** `Enabled` is computed once at build time from `Lighting.ClockTime < 6.5 or > 18` (`WorldBuilder.server.luau:312`). The layout fixes `clockTime = 16.5` (`WorldLayout.luau:501`), and no script reads the `Lamp` tag (grep: the only hit is `WorldBuilder.server.luau:314`). The result is 33 instances that never light up. Either add a day/night toggle or skip creating them.
3. **Mountain backdrop placeholders are large colliders.** There are 12 Parts of 270 × 90 × 60 studs at ±430, outside the 800-stud boundary walls (`WorldLayout.luau:483-488`). They have `collide = true` (`WorldLayout.luau:151`) and default `CastShadow`, `CanQuery` and `CanTouch`. Nobody can reach them, so the collision and query cost is wasted.
4. **Decor stays queryable.** `setCollision` turns off `CanQuery` only when `collide` is false (`WorldBuilder.server.luau:258-269`). The result is 117 non-tree props with `CanQuery = true` (266 − 126 trees − 23 non-colliding bushes, mushroom ring and shrine). The budget says decor should be `CanQuery = false` unless it is walkable (`ARCHITECTURE.md:351`). The impact is low today because no client code raycasts, but it should match the budget.
5. **Felling causes replicated property churn.** `hideTree` (`TreeService.luau:114-124`) writes Transparency, CanCollide and CanQuery on every part of the tree, and creates a stump. `showTree` restores them. Each of these replicates to every client, because streaming is off.

## Network

There are no measurements: the playtest did not run. The target is < 20 KB/s per client S→C (`ARCHITECTURE.md:355`). This is not verified.

### C→S (`Remotes.luau`, enforced by `RemoteGuard` through `ServerNet.bind`)

| Remote | Rate | Max events/s per player |
|---|---|---:|
| RequestChop | 1 / 0.8 s | 1.25 |
| RequestSell | 2 / 1 s | 2 |
| RequestBuyAxe / RequestBuyBackpack | 3 / 1 s each | 3 each |
| RequestUnlockZone, SetTitle | 2 / 1 s each | 2 each |
| RequestTeleportHome | 1 / 3 s | 0.33 |
| TutorialDone | 1 / 5 s | 0.2 |

All 8 request remotes have rules and token buckets, and buckets are cleared on leave (`ServerNet.luau:30-43`). The budget's "about 2 events/s" holds during normal play, which is chopping. The theoretical maximum if a client spams every remote is about 16.8 events/s, and all of the excess is dropped by the guard.

**Possible lost chops from jitter:** the client throttle (`InputController.luau:103`) and the server bucket (capacity 1, `RemoteGuard.luau:84`) both use exactly 0.8 s. If two legitimate swings arrive less than 0.8 s apart because of latency jitter, the server silently drops the second one. This is a gameplay-feel issue, not a bandwidth one. Owner: Gameplay Programmer.

### S→C

| Event | Path | Scope | Upper bound per client |
|---|---|---|---|
| TreeChopped | `ChopService.luau:96` → `ServerNet.queueNear` | players within 120 studs (`EconomyConfig.chopFxRadius`) of the tree base, batched once per Heartbeat | 15 entries/s (12 choppers × 1.25). Each entry has 5 fields: an Instance ref, 3 numbers and a bool |
| TreeFelled / TreeRespawned | `TreeService.luau:149,156` → `fireNear` | within 200 studs, not batched | one each per fell and respawn |
| StateUpdate | `PlayerDataService.luau:92-104` | owner only, coalesced per Heartbeat | ≤ 1.25 deltas/s from chopping, plus felling bonuses. Each delta resends the whole `backpack` and `lifetimeWood` tables (`snapshot`, lines 76-90) |
| Notify | `ServerNet.notify`, `ZoneService.luau:54` (`fireAll`) | owner, or everyone on a zone unlock | event-driven |
| **Attribute replication** | `TreeService.luau:61-65` on every chop | **all clients, no distance filter** (streaming is off) | 15 `ChopsLeft` attribute updates/s server-wide, sent to every client |

### Findings

1. Batching and radius filtering are in place for the FX events. This meets the design in `ARCHITECTURE.md:355`.
2. The tree attributes `ChopsLeft`, `ChopsMax` and `IsStump` replicate to every client on every chop, which bypasses the 120-stud filter. `ChopsMax` never changes after registration, and `IsStump` only changes on fell and respawn. Rewriting them on every chop is likely a no-op on the wire (unchanged value), but I have not measured this.
3. Bytes per second were not measured. A real figure needs a 12-player stress test with Developer Console → Network.

## Recommendations

Ordered by expected impact. Every item is a change to files on disk: the Rojo-owned scripts must not be edited through Studio MCP.

| # | Recommendation | Evidence | Owner |
|---|---|---|---|
| 1 | Import the 10 registry FBX files into `ServerStorage.Assets` (for example a `.rbxm` under `game/` mapped in `default.project.json`), re-oriented to Y-up. Then re-check the auto-fit heights. | 266/266 props are placeholders; the registry dims are Z-up (Models §3-4) | 3D Artist / Technical Artist |
| 2 | Enable streaming in `default.project.json`: `StreamingEnabled = true`, `StreamingTargetRadius = 256`, `StreamingMinRadius = 96`. Set `ModelStreamingMode` on the zone Models in `WorldBuilder.server.luau:323`. | Not set anywhere (Instances §1); attributes replicate globally (Network §2) | Level Designer / Optimization Engineer |
| 3 | Cache tree bases client-side in `InputController` (build them from `GetInstanceAddedSignal("Tree")`), and stop calling `GetTagged` every 0.1 s. Optionally drop the scan to 0.15–0.2 s. | 1,260 checks/s; GetBoundingBox once Models are imported (`InputController.luau:38-80,142-147`) | Gameplay Programmer (client) |
| 4 | Add `stump_*` assets to the registry, or pool one stump Part per tree instead of creating and destroying one on every fell. | `TreeService.luau:80-112,127-129`; `ARCHITECTURE.md:348` | 3D Artist / Gameplay Programmer |
| 5 | Mountain backdrop and unreachable decor: set `CanCollide = false`, `CanQuery = false` and `CanTouch = false`. Apply `CanQuery = false` to all non-tree decor in `setCollision`. | 12 × 270×90×60 colliders outside the walls; 117 queryable decor parts (Instances §3-4) | Level Designer |
| 6 | Either add a dusk toggle that reads the `Lamp` tag, or stop creating `PointLight`s while `clockTime` is fixed at 16.5. | 33 permanently disabled lights (Instances §2) | Level Designer |
| 7 | Replace `animate()`'s NumberValue/Tween per call with a single shared `RunService.RenderStepped` driver, or with `TweenService:GetValue` over a time loop. Reuse ring GUIs from a small pool. | up to 15 NumberValue+Tween/s and 7 instances per new ring (`ChopFXController.luau:141-153,294-336`) | Gameplay Programmer (client) |
| 8 | Write `ChopsMax` once at registration, and `IsStump` only on fell and respawn. | `TreeService.luau:61-65,244` | Gameplay Programmer (server) |
| 9 | Give the RequestChop bucket a small burst allowance (for example `rate = 2, per = 1.6`, which keeps the same average), or set the client throttle slightly above 0.8 s. | jitter can drop legitimate chops (Network C→S) | Gameplay Programmer |
| 10 | Raise asset fidelity toward the triangle ranges (trees 300–450, cottage 700–1,200, rock ≥ 40). The headroom is about 139k tris. | Models §2 | 3D Artist |
| 11 | Run the missing measurements: install `run-in-roblox`, or do a manual Studio session, and capture a 12-player stress test (server Heartbeat Hz, client FPS on mobile, Network KB/s, memory, draw calls) against `ARCHITECTURE.md:344-357`. | Everything in this report is static only | QA Engineer |
