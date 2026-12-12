# Lumber Valley: Environment Layout

| Field | Value |
|---|---|
| Owner | Environment Designer |
| Inputs | `docs/GDD.md` (World Design), `docs/ARCHITECTURE.md`, `assets/registry.json` |
| Data | `game/src/shared/WorldLayout.luau` (pure table, Lune-testable) |
| Builder | `game/src/server/WorldBuilder.server.luau` (runs at server start) |
| Tests | `game/tests/worldlayout.spec.luau` (`lune run tests/run` from `game/`) |
| Layout version | 1 |

Rojo owns all of these files. Edit them on disk, never through Roblox Studio MCP.

## Coordinates and conventions

- The units are studs and +Y is up. **North is −Z** and east is +X. The map is centered on the origin.
- The playable footprint is **800 × 800**, from x −400 to 400 and z −400 to 400. Invisible collidable boundary walls stand at the edges, 160 studs high.
- The baseplate top is at y = 0 and uses dark-foliage grass. Each zone is an axis-aligned slab whose top sits at the zone elevation. Its bottom sinks to y = −1.
- Colors are `{ r, g, b }` values from 0 to 255, taken from the GDD palette. Rotation is `rotationY` in degrees.
- `props[*].position` is the point where the base of the prop sits (pivot at base center).
- `paths[*].from` and `to` give the height of the top surface at each end, so a sloped path is a ramp.

## Map overview

```
                    z = -400 (north)
        ┌──────────────────────────────────────────────┐
        │              [ Maple Falls  y=20 ]            │
        │   waterfall ▸ pond ▸ shrine ▸ gate (0,-156)   │
        │ [ Birch Hollow y=4 ]      │ ramp      ~ river  │
        │  stream + footbridge      │ x=0       ~ x=60   │
        │  gate (-180,-8)  ╲ ramp   │           ~        │
        │                   ╲       │       [ Pine Ridge y=12 ]
        │                    ╲______│           ~  summit y=20 (snow)
        │ [ Meadow Grove y=0.2 ]    │           ~  gate (162,200)
        │  ════ path ════ [ VILLAGE y=0.2 ] ═ ramp ═╝    │
        │                  plaza, spawn, pond            │
        └──────────────────────────────────────────────┘
                    z = +400 (south)
```

| Area | Kind | zoneId | Bounds (x / z) | Ground top (y) | Ground color |
|---|---|---|---|---|---|
| Village | hub (safe, no trees) | none | −90..90 / 140..300 | 0.2 | Grass #7BC950 |
| Spawn Plaza | area | none | −30..30 / 190..250 | 0.4 | Stone #A3A8AD (Cobblestone) |
| Meadow Grove | zone | 1 | −350..−150 / 90..310 | 0.2 | Grass #7BC950 |
| Birch Hollow | zone | 2 | −340..−140 / −200..0 | 4 | Birch leaves #B5D96B |
| Pine Ridge | zone | 3 | 150..350 / 0..240 | 12 | Dark foliage #3E8E41 |
| Pine Ridge Summit | area (zone 3) | 3 | 272..348 / 4..80 | 20 | UI cream #FFF4DC (Snow) |
| Maple Falls | zone | 4 | −120..120 / −350..−150 | 20 | Maple gold #F2A541 |

Elevation rises with progression: 0.2 → 4 → 12 → 20. From the village you can see the higher zones, which gives players something to aim for (GDD).

### Water (visual only: `CanCollide = false`, `CanQuery = false`)
- **Village Pond** at (60, 160), with the village `bridge_wood` across it.
- **Valley River** at x = 60, running from the foot of the Maple Falls cliff (z −150) south to the village pond. It runs between Pine Ridge and Maple Falls, as in the GDD map sketch.
- **River Falls**, a vertical water sheet on the Maple Falls south cliff, above the river.
- **Birch Stream**, running north–south through Birch Hollow at x = −240. A `bridge_wood` footbridge crosses it at z −100.
- **Maple Pond** and **Maple Waterfall** at the north end of Maple Falls, in front of the `waterfall` cliff.

## Paths and ramps

All connecting paths are 14 studs wide, which meets the GDD minimum of 12. In-zone trails are 10 studs wide. The surface is dirt #C9A66B. Lamp posts stand every 40 studs on alternating sides of every flat path. Ramps have no lamps.

| Path | From → To | Notes |
|---|---|---|
| Path_Meadow | plaza (−30, 220) → Meadow well (−240, 220) | flat |
| Path_North | plaza (0, 190) → (0, −60) | flat, through the valley center |
| Ramp_Maple | (0, −60) → (0, −146), y 0.4 → 20.2 | about 13° |
| Trail_Maple | gate → pond (0, −290) | |
| Path_Birch | branches off Path_North at (0, 120) → (−180, 46) | |
| Ramp_Birch | (−180, 46) → (−180, −2), y 0.4 → 4.2 | |
| Trail_Birch_N / _W | gate → (−180, −100) → across the footbridge → (−300, −100) | |
| Path_Pine | plaza (30, 200) → (112, 200) | |
| Ramp_Pine | (112, 200) → (156, 200), y 0.4 → 12.2 | about 15° |
| Trail_Pine_E / _N | gate → (250, 200) → (250, 120) | |
| Ramp_PineSummit | (300, 118) → (300, 78), y 12.2 → 20.2 | up to the lookout tower |

## Gameplay anchors (tags and attributes)

The builder applies tags and attributes to the top-level instance of each prop, whether it is a placeholder Part or a cloned Model. This lets services find them through CollectionService, as `ARCHITECTURE.md` requires.

| Tag | Instance(s) | Attributes |
|---|---|---|
| `Tree` | 126 trees | `TreeType` (`Oak`/`Birch`/`Pine`/`Maple`), `ZoneId` (1–4), `IsAncient` |
| `SellPoint` | `market_stall` (32, 170); `sell_cart` ×3 | `SellPointId` = `market`, `cart_2`, `cart_3`, `cart_4` |
| `ZoneGate` | `zone_gate` at Birch (−180, −8), Pine (162, 200), Maple (0, −156) | `ZoneId` = 2, 3, 4 |
| `Signpost` | `signpost` in each zone (teleport home) | `ZoneId` = 1..4 |
| `ShopForge` | `forge_smithy` (−55, 188) | |
| `ShopTent` | `tailor_tent` (58, 240) | |
| `Lectern` | `lumber_lectern` (−22, 200) | |
| `NoticeBoard` | `notice_board` (22, 200) | |
| `VillageSpawn` | SpawnLocation `VillageSpawn` at (0, 0.9, 240), 12×1×12, Neutral, no forcefield | |
| `ZoneArea` | zone ground slabs | `ZoneId`, `ZoneKind` |
| `Lamp` | lamp posts (a `PointLight` named `LampLight`, `Shadows = false`, off at 16:30) | |

Every prop also gets the attributes `AssetId` and `Placeholder` (boolean). Meadow Grove (zone 1) is free, so it has no gate. When the build finishes, `Workspace` gets the attribute `WorldBuilt = true`.

## Trees (GDD counts, 126 total, ≤ 130 budget)

| Zone | Normal | Ancient (2.5× scale) | Clusters |
|---|---|---|---|
| Meadow Grove | 30 Oak | 1 at (−310, 200) | three 5×2 groves (SW, NW, SE corners) |
| Birch Hollow | 30 Birch | 1 at (−300, −125) | east 2×5 strip and two west 5×2 groves on either side of the stream |
| Pine Ridge | 32 Pine | 2 at (250, 62) and (335, 118) | four 4×2 groves |
| Maple Falls | 28 Golden Maple | 2 at (−50, −255) and (50, −255) | two 4×2 groves at the back and two 3×2 groves by the gate |

- Trees sit on a 15-stud grid with a deterministic jitter of ±1.4 studs, with no `math.random`. Every pair of trees is at least 12 studs apart, and the spec checks this.
- Walkways (gate → trail → landmark) are kept clear of trees.
- Ancient Trees reuse the base tree asset with `scale = 2.5`, because `tree_ancient_*` is not in the registry yet.

## Landmarks and decor

- **Village:** the Spawn Plaza with a well, notice board and lectern; the Market Stall with crates; Tinker's Forge; Tailor's Tent; a windmill as the main landmark (−62, 280); 6 cottages (`house-cottage-a`); a pond with a bridge; lamps at the plaza corners; a south fence line (22 × 8-stud segments); hedges (`bush-round`).
- **Meadow Grove:** an old stone well, a picnic table, the tutorial/teleport signpost, bushes and a rock.
- **Birch Hollow:** the stream footbridge, a mushroom ring, rocks and bushes.
- **Pine Ridge:** a log cabin, the lookout tower on the snowy summit, and boulders (`rock-medium`).
- **Maple Falls:** the waterfall cliff and pond, golden shrine stones, rocks and bushes.
- **Backdrop:** 12 `mountain_backdrop` blocks ring the valley just outside the boundary walls. They are non-walkable scenery.

## Assets: registry vs placeholders

The builder resolves each prop as follows:

1. It looks for a `Model` or `BasePart` named after the **assetId**, anywhere under `ServerStorage.Assets` (recursive).
2. If it finds none, it looks for one named after the registry **name** (for example `tree_oak`).
3. If one is found, the builder clones it, anchors it, scales it uniformly so its height matches the layout target height (× `scale`), rotates it, and sets its base on the position.
4. If none is found, it places an **anchored placeholder Part** named after the assetId. The Part uses the target size and palette color from `WorldLayout.assets`.

| Asset (registry id) | Target size in studs (w × h × d) | Collide |
|---|---|---|
| tree-oak-074e5017 | 10 × 14 × 10 | yes |
| tree-birch-9bc3189e | 7 × 18 × 7 | yes |
| tree-pine-221368af | 8 × 20 × 8 | yes |
| tree-maple-6a6e1281 | 11 × 16 × 11 | yes |
| house-cottage-a-6a438bd3 | 16 × 14 × 16 | yes |
| rock-medium-4b5142e7 | 6 × 4 × 5 | yes |
| bush-round-e6ff66f0 | 5 × 4 × 5 | no (decor: `CanQuery = false`) |
| crate-wood-b6b9d6ee | 3 × 3 × 3 | yes |
| fence-straight-a3b89dac | 8 × 4 × 0.6 | yes |
| lamp-post-3f080380 | 1.5 × 12 × 1.5 | yes |

These GDD assets are **not in the registry**. They are always placeholders until someone imports them under the same name: `market_stall`, `forge_smithy`, `tailor_tent`, `windmill`, `notice_board`, `well`, `lumber_lectern`, `zone_gate`, `sell_cart`, `signpost`, `bridge_wood`, `picnic_table`, `mushroom_ring`, `lookout_tower`, `log_cabin`, `shrine_stones`, `waterfall`, `mountain_backdrop`.

## Lighting (warm late afternoon)

| Setting | Value |
|---|---|
| ClockTime | 16.5 |
| GeographicLatitude | 35 |
| Brightness | 2.2 |
| GlobalShadows | true |
| Ambient | 120, 108, 96 |
| OutdoorAmbient | 150, 135, 120 |
| ColorShift_Top | 255, 214, 160 |
| EnvironmentDiffuseScale | 0.4 |
| EnvironmentSpecularScale | 0.1 |
| ExposureCompensation | 0.1 |
| Fog | color 240, 222, 196; start 300; end 1100 |
| Technology | ShadowMap |

The builder wraps each property write in `pcall` and logs a warning if the write fails.

## Builder behaviour

- The builder creates `Workspace.Valley`, a Folder with the attribute `BuiltBy = "WorldBuilder"`. It contains these children:
  - `Ground`: the baseplate.
  - `Boundary`: four walls.
  - `Zones`: the slabs and water.
  - `Paths`.
  - `VillageSpawn`.
  - `Props/<zone>`: one Model per zone, plus `Paths` (lamps) and `Backdrop`.
- If a `Workspace.Valley` that the builder did not create already exists (for example a future `world/Valley.rbxm`), the builder **leaves the geometry alone**. It still applies the lighting.
- All geometry is anchored. Water and decor props do not collide and cannot be queried, as the architecture's physics budget requires.
- The whole build is wrapped in `pcall`. When it finishes, the builder prints a summary: the number of props, how many were imported, and how many are placeholders.

## Known issues and follow-ups

1. **Scale mismatch in the registry.** The registry `dimensions` are Z-up and about 4× smaller than the GDD stud sizes. For example, `tree_oak` is 1.8 × 1.8 × 3.6, while the GDD says 14 studs tall. The builder auto-fits imported models to the target heights above, so the world scale stays correct either way. Re-exporting the assets at GDD scale would still be cleaner.
2. **`Lighting.Technology` and `Workspace.StreamingEnabled` cannot be set from game scripts.** Set them in `default.project.json` (the Workspace and Lighting `$properties`) or in the place file:
   - `Technology = ShadowMap`
   - `StreamingEnabled = true`
   - `StreamingTargetRadius = 256`
   - `StreamingMinRadius = 96`

   I did not change `default.project.json` in this task.
3. **Birch Hollow is only 4 studs above the valley,** so a player can jump onto it beside the gate. This is acceptable: `ChopService` rejects chops in locked zones, so bypassing the gate gains nothing (GDD M5). Pine Ridge (12) and Maple Falls (20) are too high to jump.
4. **The GDD is inconsistent about Birch Hollow.** The zone table places it to the north-west, but the ASCII sketch shows it on the east. The layout follows the table: Birch Hollow is north-west, Pine Ridge is east, and Maple Falls is north.
5. **Placeholder trees are single Parts,** tagged `Tree` directly. When the real tree models are imported, the Model carries the tag instead. `TreeService` should accept both a `Model` and a `BasePart` as the tagged instance, or wait for the imported models.
6. **Shared names.** Several props share the name of their assetId, so look them up by tag, never by path.
