# Lumber Valley: Technical Architecture

| Field | Value |
|---|---|
| Owner | Technical Architect |
| Inputs | `docs/GDD.md` v1.0, `project.json`, `game/default.project.json`, `game/src/shared/StudioCore/*` |
| Companion docs | `docs/task-plan.json`, `docs/asset-manifest.json` |
| Status | v1.0, for M0 sign-off |

Guiding rules (from the GDD and `CLAUDE.md`):

- The server is the authority. Clients send intents with no amounts, prices or positions, and they play effects.
- Every remote payload goes through `StudioCore.RemoteGuard`. All DataStore access goes through `StudioCore.SafeDataStore`. All coin math goes through `StudioCore.Currency`. If one of these is missing a feature, extend the StudioCore module (see *Reused StudioCore Modules → Required extensions*). Do not fork or re-implement it.
- Tunable numbers live only in the data-only modules under `Shared/Config`. Rules live in pure modules under `Shared/Logic`, which Lune can test like `Currency`. Services and controllers are thin glue between Roblox APIs and those pure modules.
- Scripts under `game/src` are owned by Rojo. Edit the files on disk, never through Roblox Studio MCP.

---

## Systems

### Runtime layering

```
┌──────────────────────── Client (StarterPlayerScripts.Client) ────────────────────────┐
│ Controllers (Start())  ──reads──► ClientState (mirror of profile via StateUpdate)      │
│   InputController → fires RequestChop                    UI/Theme + UI/Components     │
│   HUD / Shop / ZoneGate / Tutorial / LumberLog / Settings / Toast / ChopFX            │
└───────────────▲──────────────────────────────────────────────┬────────────────────────┘
                │ S→C: StateUpdate, TreeChopped (batched),     │ C→S: Request* (intents only)
                │      TreeFelled, TreeRespawned, Notify       ▼
┌───────────────┴─────────────── Server (ServerScriptService.Server) ────────────────────┐
│ Services/ (Start())    every OnServerEvent is wrapped by RemoteGuard:wrap(rules, fn)   │
│   PlayerDataService ◄── Inventory, Economy, Shop, Zone, LumberLog, Leaderboard, Chop   │
│   TreeService ◄── ChopService                                                         │
├───────────────────────────────────────────────────────────────────────────────────────┤
│ Shared/Logic (pure, Lune-tested)   Shared/Config (data only)   Shared/StudioCore       │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

### Bootstrap contract

The bootstrap scripts already exist and must not be replaced:

- `server/init.server.luau` requires every ModuleScript directly inside `Server/Services` and calls `task.spawn(service.Start, service)`.
- `client/init.client.luau` does the same for `Client/Controllers`.

Start order is therefore **undefined**. Every service and controller must follow these rules:

1. Do nothing at require time except build tables. Connect events and create state only in `Start()`.
2. Call other services directly (`require(script.Parent.PlayerDataService)`). Never assume their `Start()` has run. Any API that needs a loaded profile goes through `PlayerDataService:waitForProfile(player)`, which yields up to 30 s and returns `nil` if the player left.
3. Keep the dependency graph acyclic. Only these edges are allowed (A → B means A requires B):
   - `ChopService` → `TreeService`, `InventoryService`, `LumberLogService`, `PlayerDataService`
   - `EconomyService` → `InventoryService`, `PlayerDataService`
   - `ShopService`, `ZoneService`, `LumberLogService`, `LeaderboardService`, `InventoryService` → `PlayerDataService`
   - `TreeService` → nothing on the server. It owns world state only.
4. Non-service server helpers go in `Server/Modules`, which the bootstrap does not auto-start.

### Server services

| Service | Responsibility | Remotes handled | Pure modules used |
|---|---|---|---|
| `PlayerDataService` | Owns the single `SafeDataStore` profile store. Load on join, with session-lock retry and kick on failure. Reconcile and migrate through `ProfileSchema`. Autosave every 120 s with staggered per-player timers. `save(userId, true)` on `PlayerRemoving`. Creates `leaderstats` (`Coins`, `Total Wood`). Coalesces profile changes into one `StateUpdate` delta per player per Heartbeat. Exposes `getProfile`, `waitForProfile`, `markDirty(player, key)`. | (none) | `ProfileSchema` |
| `TreeService` | Registers models tagged `Tree` (CollectionService) with attributes `TreeType`, `ZoneId`, `IsAncient`, plus a server-assigned `TreeId`. Keeps server-side state `{ remaining, felledUntil, contributors[userId] = lastChopTime }`. Mirrors durable state to the attributes `ChopsLeft` and `IsStump` so streamed-in and late-joining clients render correctly. Felling swaps the canopy and trunk for the shared stump mesh. Respawn uses `task.delay`, with no per-frame loops. Exposes `getTree(instance)`, `applyChop(tree, userId) → result`. | (none) | `HelpingHands`, `TreeConfig` |
| `ChopService` | Handles `RequestChop`. Checks in this order: the RemoteGuard rate limit (1 per 0.8 s), that the tree is registered, distance ≤ 12 studs (10 plus 2 for latency), the zone is unlocked, the axe tier is high enough, and the tree is not a stump. Then calls `TreeService.applyChop`, computes wood with `ChopRules` and `HelpingHands`, and grants it through `InventoryService.addWood` (clamped to capacity). When the tree falls, pays the Felling Bonus to every contributor. Batches `TreeChopped` FX events per Heartbeat to players within 120 studs. | `RequestChop` | `ChopRules`, `HelpingHands` |
| `InventoryService` | Backpack contents (a Currency wallet keyed by wood type), capacity from `BackpackConfig`, and the full/80 % state used to raise the "Backpack full" `Notify`. | (none) | `Currency`, `InventoryMath` |
| `EconomyService` | Selling. Verifies that the `sellPointId` is known and the player is within prompt range plus 4 studs. Computes the payout with `SellMath` (Market 100 %, Cart 80 %, floor). Empties the backpack and adds coins with `Currency.add(profile.coins, "Coins", n)`. Hosts the ProximityPrompts on the Market Stall and Sell Carts. | `RequestSell` | `SellMath`, `Currency` |
| `ShopService` | Axe and backpack purchases, next tier only, paid with `Currency.spend`. The best owned axe is auto-equipped: it builds the `Tool` from `ServerStorage.Assets.Axes`. Welds the backpack accessory from `ServerStorage.Assets.Backpacks` on `CharacterAdded`. | `RequestBuyAxe`, `RequestBuyBackpack` | `ShopRules`, `Currency` |
| `ZoneService` | Zone unlocks: the previous zone must be owned, the axe tier met and the coins paid. Fires the server-wide celebration `Notify`. Handles the teleport-home signposts (3 s cooldown, enforced by a dedicated RemoteGuard). Gate state is per player and lives in `profile.zonesUnlocked`. The server never moves gate parts per player. | `RequestUnlockZone`, `RequestTeleportHome` | `ZoneRules`, `Currency` |
| `LumberLogService` | Updates `lifetimeWood`. Detects milestones (100 / 1,000 / 10,000 per type) and unlocks titles. Handles `SetTitle` (the title must be earned). Renders the name-tag title as a BillboardGui on the character head. Handles `TutorialDone`. | `SetTitle`, `TutorialDone` | `LumberLogRules` |
| `LeaderboardService` | Writes Total Wood to an OrderedDataStore through the `SafeDataStore` ordered extension when the player leaves and every 5 min (only if the value changed). Reads the top 10 every 5 min and renders them on the Valley Notice Board SurfaceGui. | (none) | (none) |

The GDD lists 8 services. **`LumberLogService` is an architectural addition.** It keeps the titles, lifetime-wood and tutorial-flag logic out of `PlayerDataService`, so that service stays focused on persistence. `RequestTeleportHome` is assigned to `ZoneService`, because signposts are zone features.

### Client controllers

| Controller | Responsibility |
|---|---|
| `InputController` | Chop input on all three platforms: mouse `Button1`, an on-screen button through `ContextActionService` (mobile), and `ButtonR2` (console). Picks the target: the nearest `Tree` within 10 studs and inside the camera-forward cone. Applies the Highlight outline. Throttles locally to 0.8 s, which is cosmetic only because the server is authoritative. Fires `RequestChop(treeModel)`. |
| `ChopFXController` | Swing animation, thunk SFX with random pitch, wood-chip burst (≤ 12 particles, coloured per wood type), wobble tween, pooled floating "+N" numbers (max 20), and the progress ring (BillboardGui, shown within 40 studs only). Fell and respawn tweens. Falling leaves in Maple Falls. Respects low-graphics mode. |
| `HUDController` | Coins with a roll-up animation and abbreviated numbers (`NumberFormat`), the backpack meter (green → orange → red with pulse), the equipped axe badge, the Next Goal tracker (`GoalRules.nextGoal`), the Helping Hands badge, and the left-edge menu buttons. |
| `ToastController` | Toast queue (max 3 visible) driven by `Notify` message keys and the localized strings in `UIStrings`. |
| `ShopUIController` | Axe shop and backpack shop panels opened by the Forge and Tent ProximityPrompts. Renders owned / next / locked states. Fires `RequestBuyAxe` and `RequestBuyBackpack`. Also renders the read-only shop preview. |
| `ZoneGateController` | Per-player gates. Opens the doors locally (CFrame tween, `CanCollide = false` on the local copy) for zones in `ClientState.zonesUnlocked`. Shows the Zone Unlock dialog with ✔ / ✖ requirement checks. Draws the gate sign SurfaceGui. |
| `TutorialController` | Four arrow-guided steps driven by ClientState changes. Skip and finish both fire `TutorialDone`. |
| `LumberLogController` | The four-page collection book opened from the lectern or the menu. Equips titles with `SetTitle`. |
| `SettingsController` | Music and SFX volume (SoundGroups), hide other players' numbers, low-graphics toggle. Stored client-side only for v1, as `Player` attributes for the session. Not persisted. |

Shared client modules (these are not controllers and have no `Start()`):

- `Client/State/ClientState.luau`: the profile mirror plus a `changed` signal.
- `Client/UI/Theme.luau`: palette, fonts, corner radius, outline.
- `Client/UI/Components/*`: Panel, Button, ProgressBar, Icon. The UI is built in code, uses `UIScale`, and every touch target is at least 44 px.

### Pure shared logic (`Shared/Logic`, no Roblox services, Lune-testable)

| Module | Contents |
|---|---|
| `ProfileSchema` | `DEFAULTS` (the v1 schema), `reconcile(data)` (deep-fills nested defaults, because `SafeDataStore.load` only fills top-level keys), and `migrate(data)` (version ladder `1 → n`). |
| `ChopRules` | `canChop(profile, treeInfo) → ok, reasonKey`. `woodForChop(axeTier, isAncient, helpers) → n`. |
| `HelpingHands` | `activeHelpers(contributors, now, window = 5)`. `bonus(base) = max(floor(base * 0.25), base >= 2 and 1 or 0)` when helpers ≥ 2. |
| `InventoryMath` | `total(backpack)`. `addClamped(backpack, type, n, capacity) → granted`, which uses `Currency.add`. `isFull`. `fillRatio`. |
| `SellMath` | `payout(backpack, sellValues, multiplier) → coins` (floored). |
| `ShopRules` | `canBuy(kind, ownedTier, requestedTier, coins) → ok, reasonKey`. |
| `ZoneRules` | `canUnlock(profile, zoneId) → ok, reasonKey`. |
| `LumberLogRules` | `newMilestones(before, after) → { titleId }`. `earnedTitles(lifetimeWood)`. |
| `GoalRules` | `nextGoal(profile) → { kind, id, price, progress }`. Returns the cheapest unaffordable next item. |
| `NumberFormat` | `abbreviate(n)` → "1.2K", "3.4M". |

### Shared config (`Shared/Config`, data only)

| Module | Contents |
|---|---|
| `AxeConfig` | 6 tiers: `{ id, name, woodPerChop, cost, assetName }` |
| `BackpackConfig` | 5 tiers: `{ id, name, capacity, cost, assetName }` |
| `ZoneConfig` | 4 zones: `{ id, name, unlockCost, requiredAxe, treeType, sellCartId? }`, plus the `village` spawn CFrame tag name |
| `TreeConfig` | Per wood type: `{ chopCount, sellValue, respawn, chipColor, title, milestones = {100, 1000, 10000} }`. Ancient multipliers: chops ×3, wood ×3, respawn 90 s |
| `EconomyConfig` | `cartMultiplier = 0.8`, `helpingHandsWindow = 5`, `helpingHandsMultiplier = 1.25`, `chopInterval = 0.8`, `chopRange = 10`, `rangeTolerance = 2`, `teleportCooldown = 3`, `autosaveInterval = 120`, `leaderboardInterval = 300` |
| `SellPoints` | Ids `market`, `cart_2`, `cart_3`, `cart_4`, each with a multiplier and a CollectionService tag (`SellPoint`) |
| `UIStrings` | Message keys → English text (`BackpackFull`, `NeedsAxe`, `NotEnoughCoins`, `ZoneOpened`, ...) |

---

## Folder Structure

Rojo mapping (`game/default.project.json`). The existing mappings are unchanged. The tree below shows the planned additions:

```
DataModel
├─ ReplicatedStorage
│  ├─ Shared            ← src/shared
│  └─ Remotes           ← declared in default.project.json ($className RemoteEvent children)
├─ ServerScriptService
│  └─ Server            ← src/server   (init.server.luau bootstrap)
├─ StarterPlayer.StarterPlayerScripts
│  └─ Client            ← src/client   (init.client.luau bootstrap)
├─ ServerStorage
│  └─ Assets            ← imported meshes: Trees/, Stumps/, Axes/, Backpacks/, Props/ (populated by asset import)
└─ Workspace            ← world/Valley.rbxm (map, built by Level Designer; NO scripts inside)
```

On-disk layout:

```
game/
├─ default.project.json            (+ ReplicatedStorage.Remotes, + Workspace.Valley → world/Valley.rbxm)
├─ selene.toml / semivra.yml / stylua.toml
├─ world/
│  └─ Valley.rbxm                  map geometry, tagged Trees / SellPoints / Gates / Signposts (no scripts)
├─ src/
│  ├─ shared/
│  │  ├─ StudioCore/               REUSED; only extended, never duplicated
│  │  │  ├─ init.luau
│  │  │  ├─ Currency.luau
│  │  │  ├─ RemoteGuard.luau       (+ integer / predicate rules)
│  │  │  └─ SafeDataStore.luau     (+ OrderedStore helper, parallel BindToClose flush)
│  │  ├─ Config/
│  │  │  ├─ AxeConfig.luau  BackpackConfig.luau  ZoneConfig.luau  TreeConfig.luau
│  │  │  ├─ EconomyConfig.luau  SellPoints.luau  UIStrings.luau
│  │  ├─ Logic/
│  │  │  ├─ ProfileSchema.luau  ChopRules.luau  HelpingHands.luau  InventoryMath.luau
│  │  │  ├─ SellMath.luau  ShopRules.luau  ZoneRules.luau  LumberLogRules.luau
│  │  │  └─ GoalRules.luau  NumberFormat.luau
│  │  └─ Net/
│  │     └─ Remotes.luau           remote names + RemoteGuard rule tables + rate options (single source)
│  ├─ server/
│  │  ├─ init.server.luau          (existing bootstrap, unchanged)
│  │  ├─ Services/
│  │  │  ├─ PlayerDataService.luau  TreeService.luau  ChopService.luau  InventoryService.luau
│  │  │  ├─ EconomyService.luau  ShopService.luau  ZoneService.luau
│  │  │  └─ LumberLogService.luau  LeaderboardService.luau
│  │  └─ Modules/
│  │     └─ ServerNet.luau          binds Remotes.luau rules to RemoteGuard:wrap; batched FireClient helpers
│  └─ client/
│     ├─ init.client.luau          (existing bootstrap, unchanged)
│     ├─ Controllers/
│     │  ├─ InputController.luau  ChopFXController.luau  HUDController.luau  ToastController.luau
│     │  ├─ ShopUIController.luau  ZoneGateController.luau  TutorialController.luau
│     │  └─ LumberLogController.luau  SettingsController.luau
│     ├─ State/ClientState.luau
│     └─ UI/
│        ├─ Theme.luau
│        └─ Components/ Panel.luau  Button.luau  ProgressBar.luau  Icon.luau
└─ tests/                          Lune: `lune run tests/run`
   ├─ MiniSpec.luau  run.luau  currency.spec.luau  remoteguard.spec.luau   (existing)
   ├─ config.spec.luau             config tables are consistent (monotonic tiers, ids match)
   ├─ logic.spec.luau              all Shared/Logic modules
   └─ pacing.spec.luau             economy simulation vs. GDD pacing targets
assets/source  assets/export  assets/preview   (3D pipeline, see asset-manifest.json)
reports/                                        (QA, optimization, release)
```

Conventions:

- Every file starts with `--!strict`. Code must be clean under `selene` (`semivra.yml` std) and formatted with `stylua`.
- Modules under `Shared/Logic` and `Shared/Config` must not call `game:GetService`. That keeps them runnable under Lune.
- CollectionService tags: `Tree`, `SellPoint`, `ZoneGate`, `Signpost`, `Lectern`, `ShopForge`, `ShopTent`, `NoticeBoard`. Instances in the world are discovered by tag, not by path.
- Attributes on tagged world instances: `TreeType`, `ZoneId`, `IsAncient`, `SellPointId`, `ZoneId` (gates and signposts).

---

## Reused StudioCore Modules

`ReplicatedStorage.Shared.StudioCore` is required as `require(ReplicatedStorage.Shared.StudioCore)`. The game does not implement its own version of any of these modules.

### `StudioCore.Currency` (pure ledger math)

- **Coins:** `profile.coins` is a Currency `Wallet` (`{ Coins = n }`). Only `EconomyService` (via `Currency.add`) and `ShopService` / `ZoneService` (via `Currency.spend`) change it. `spend` returns `false` without changing the wallet, so purchases are atomic: grant the item only when `spend` returns `true`.
- **Wood:** `profile.backpack` and `profile.lifetimeWood` are also Wallets keyed by wood type (`Oak`, `Birch`, `Pine`, `Maple`). Wood counts are another ledger, so they reuse `Currency.add` and `Currency.spend` (flooring, NaN and negative rejection, cap at 1e15) instead of a separate counter. Capacity clamping is game rule logic and lives in `InventoryMath`.
- `Currency.add` and `Currency.spend` **throw** on invalid amounts. Callers pass only server-computed values from `Shared/Logic`, which are always finite and non-negative. Because amounts are never client-supplied, a throw indicates a server bug and must surface in logs.

### `StudioCore.RemoteGuard` (payload validation and per-player rate limiting)

- Every C→S remote is bound once in `Server/Modules/ServerNet.luau` as `remote.OnServerEvent:Connect(guard:wrap(rules, handler))`. Each remote gets its **own** `RemoteGuard.new({ rate, per })` instance, so the buckets are independent. Rule tables live in `Shared/Net/Remotes.luau`.
- Arity check: `validate` requires `#args == #rules`. A client-only Instance (one that does not exist on the server) arrives as `nil` and is rejected automatically.
- On `PlayerRemoving`, `ServerNet` calls `guard:forget(player.UserId)` on every guard to avoid leaking buckets.
- RemoteGuard checks the shape of the payload only. Semantic checks (registered tree, distance, ownership, coins) stay in the service handler.

### `StudioCore.SafeDataStore` (persistence)

- There is exactly one profile store, `SafeDataStore.new("LumberValley_Profile_v1", ProfileSchema.DEFAULTS)`, owned by `PlayerDataService`.
- Its `BindToClose` flush, session locking, retries and budget waits are used as provided.
- See *Data Persistence* for the usage contract.

### Required extensions (extend StudioCore; never fork or duplicate)

These changes are made in place in StudioCore files, with backward-compatible APIs and new Lune specs (task `studiocore-extensions`):

1. **`RemoteGuard` integer and predicate rules.** Add optional `integer: boolean?` to the `Rule` type. It rejects values where `value % 1 ~= 0`. The GDD requires integer tiers and zone ids, and the current rule set cannot express that.
2. **`SafeDataStore.ordered(name)`.** Returns an object with `set(key, value)` and `top(n) → {{ key, value }}`. Both run through the existing `withRetries`, using the `SetIncrementSortedAsync` and `GetSortedAsync` budget types. `LeaderboardService` needs an OrderedDataStore, and the GDD requires it to go through `SafeDataStore`.
3. **`SafeDataStore` parallel BindToClose flush.** The current `BindToClose` handler saves the cached profiles one at a time. With 12 players and retries, that can exceed the 30 s shutdown window. Change it to `task.spawn` one save per profile and wait for all of them to finish.

---

## Networking and Remotes

### Declaration

- All remotes are `RemoteEvent`s, declared statically in `default.project.json` under `ReplicatedStorage.Remotes`. There are no RemoteFunctions, so the server never yields on a client.
- `Shared/Net/Remotes.luau` is the single source of names, argument rules and rate options. The client looks remotes up with `ReplicatedStorage.Remotes:WaitForChild(name)`.

### Client → Server (intents only; never amounts, prices or positions)

| Remote | Args → RemoteGuard rules | Rate (RemoteGuard `rate`/`per`) | Server semantic validation (owning service) |
|---|---|---|---|
| `RequestChop` | `tree` → `{ "Instance" }` | 1 / 0.8 s | `TreeService.getTree(tree)` must be non-nil (registered, tagged, not a descendant of a character). Distance from HumanoidRootPart to the tree pivot ≤ 12 studs. Zone unlocked. Axe tier ≥ required. Tree not a stump. (`ChopService`) |
| `RequestSell` | `sellPointId` → `{ type="string", maxLength=16, oneOf=SellPoints.ids }` | 2 / 1 s | Player within the prompt range of that sell point plus 4 studs. Backpack non-empty. (`EconomyService`) |
| `RequestBuyAxe` | `tier` → `{ type="number", integer=true, min=2, max=6 }` | 3 / 1 s | `tier == axeTier + 1`, `Currency.spend` succeeds. (`ShopService`) |
| `RequestBuyBackpack` | `tier` → `{ type="number", integer=true, min=2, max=5 }` | 3 / 1 s | `tier == backpackTier + 1`, `Currency.spend` succeeds. (`ShopService`) |
| `RequestUnlockZone` | `zoneId` → `{ type="number", integer=true, min=2, max=4 }` | 2 / 1 s | Zone not already owned, previous zone owned, axe tier met, `Currency.spend` succeeds. (`ZoneService`) |
| `RequestTeleportHome` | none → `{}` | 1 / 3 s | Character alive. Pivot to the village spawn plus a random offset. (`ZoneService`) |
| `SetTitle` | `titleId` → `{ type="string", maxLength=24, oneOf=TitleIds }` | 2 / 1 s | Title earned according to `LumberLogRules.earnedTitles`. (`LumberLogService`) |
| `TutorialDone` | none → `{}` | 1 / 5 s | Idempotent. Sets `tutorialDone = true`. (`LumberLogService`) |

**`TutorialDone` is an addition to the GDD remote table.** The GDD requires the tutorial completion to be saved, so the client needs a way to report it. Settings are client-only in v1 and need no remote.

The Wave emote uses the standard character animation replication and needs no remote.

Invalid or rate-limited requests are **dropped silently**, as RemoteGuard already does. Semantic failures that a well-behaved player can trigger answer with a `Notify` reason key: `NeedsAxe`, `NotEnoughCoins`, `BackpackFull`, `ZoneLocked`.

### Server → Client

| Remote | Payload | Recipients and frequency |
|---|---|---|
| `StateUpdate` | `{ [profileKey]: value }`: the full snapshot on join, then only changed top-level keys. The whole profile is under 1 KB. | Owner only. Coalesced to at most one send per player per Heartbeat. |
| `TreeChopped` | Array of `{ tree, remaining, chopperUserId, wood, helping }` | Batched per Heartbeat. Sent only to players within 120 studs of the tree. |
| `TreeFelled` | `{ tree, contributors = { userId } }` | Players within 200 studs. The durable state is also on the `IsStump` attribute. |
| `TreeRespawned` | `{ tree }` | Players within 200 studs. The attribute `IsStump = false` is the durable state. |
| `Notify` | `{ key, params }` | Owner, or `FireAllClients` for `ZoneOpened` celebrations. |

### State replication principles

- Tree state is stored durably as **attributes** (`ChopsLeft`, `IsStump`) on the server tree model. With StreamingEnabled, clients that stream a tree in later still read the correct state. Remote events carry only transient FX data.
- Gates are never changed per player on the server. Each client opens its own gates from `ClientState.zonesUnlocked`. Bypassing a gate gains nothing, because `ChopService` rejects chops in locked zones whatever the player's position.

---

## Data Persistence

### Store layout

| Store | Type | Key | Written by | Notes |
|---|---|---|---|---|
| `LumberValley_Profile_v1` | `SafeDataStore` (UpdateAsync, session-locked) | `u_<userId>` (from SafeDataStore) | `PlayerDataService` only | Profile below |
| `LumberValley_TotalWood_v1` | `SafeDataStore.ordered` (extension) | `tostring(userId)` | `LeaderboardService` only | Integer total lifetime wood |

### Profile schema v1 (`ProfileSchema.DEFAULTS`)

```lua
{
  version = 1,
  coins = { Coins = 0 },                                  -- StudioCore.Currency wallet
  axeTier = 1,
  backpackTier = 1,
  backpack = { Oak = 0, Birch = 0, Pine = 0, Maple = 0 }, -- Currency wallet (wood units)
  zonesUnlocked = { ["1"] = true },                       -- string keys: DataStore-safe JSON
  lifetimeWood = { Oak = 0, Birch = 0, Pine = 0, Maple = 0 },
  titleEquipped = nil,                                    -- string?; nil is not stored
  tutorialDone = false,
}
```

`zonesUnlocked` uses **string keys** (`"1"`..`"4"`). A sparse numeric-key table like `{ [1] = true, [3] = true }` does not serialize reliably to DataStore JSON. `ZoneRules` converts the keys.

### Lifecycle contract (`PlayerDataService`)

1. **Join.**
   - Call `store:load(userId)`.
   - If it returns `nil` (the session is locked elsewhere or the store is unavailable), retry up to 3 times, 5 s apart.
   - If every retry fails, `player:Kick("Your lumber is still being saved from another server. Please rejoin in a minute!")`.
   - A player never plays on default data: their progress would be overwritten.
2. **Reconcile and migrate.** Run `ProfileSchema.migrate(data)`, then `ProfileSchema.reconcile(data)`. `SafeDataStore` only fills top-level defaults. Both functions mutate **in place**, because `SafeDataStore` keeps the same table reference in its cache and saves it.
3. **Mutate in place only.** Never replace `profile` or a nested table with a new table. Code like `profile.backpack = {}` is forbidden: reset values key by key, or spend through `Currency`. This keeps the cache and the live data identical.
4. **Autosave.**
   - Every 120 s per player, with a random initial offset of 0–120 s to spread the DataStore budget, call `store:save(userId)`. This also refreshes the session lock.
   - Skip the save if the profile is not dirty.
   - At 12 players this is about 6 UpdateAsync calls per minute. The budget is `60 + 10 × players` per minute.
5. **Leave.** Call `store:save(userId, true)`, which releases the lock and evicts the cache. Then call `RemoteGuard:forget` on every guard.
6. **Shutdown.** The `BindToClose` handler inside `SafeDataStore` saves and releases every remaining cached profile. Once the extension lands, it does this in parallel.
7. **Purchases are atomic in memory:**
   1. `Currency.spend`.
   2. Grant the item.
   3. `markDirty`.

   There is no separate DataStore write per purchase, so the worst-case loss on a crash is 120 s of progress. This is acceptable for a no-loss cozy game.

### Migration

- `ProfileSchema.migrate` is a list of `{ from, to, fn }` steps, applied while `data.version < CURRENT_VERSION`.
- v1 has no steps, but the ladder and its Lune tests exist from day one.
- Breaking changes bump `version`. They never rename the store.

### Leaderboard

- Write `Total Wood` (the sum of `lifetimeWood`) when the player leaves, and on a 5-minute timer if the value changed.
- Read `top(10)` every 5 min and render it on the Notice Board.
- Failures are swallowed by the retries and logged with `warn`. The board keeps showing the last good data.

---

## Performance Budgets

| Area | Budget | Enforcement / owner |
|---|---|---|
| Frame rate | 60 FPS on mid-range mobile, 12 players | Optimization pass (M5) with MicroProfiler captures |
| Server heartbeat | ≥ 55 Hz with 12 players chopping. No per-frame server loops: respawns use `task.delay`, autosave uses per-player timers | Code review, stress test |
| Streaming | `Workspace.StreamingEnabled = true`. `StreamingTargetRadius` 256, `StreamingMinRadius` 96. Zones are `Model`s with `ModelStreamingMode = Atomic` for trees and `Default` for decor | Level Designer, Optimization Engineer |
| Choppable trees | ≤ 130 total (current design: 120 normal + 6 ancient = 126) | `config.spec` and map QA |
| Parts per tree | ≤ 3 (trunk, canopy, collision/hitbox). One shared stump MeshPart per wood type | Asset import |
| Map triangles | ≤ 150k total. Trees 300–450 (ancient ≤ 900), stumps ≤ 120, buildings 700–1,200, props ≤ 300, mountain pieces ≤ 2k | `asset-manifest.json`, art review |
| Draw calls | ≤ 1,500 on mobile. Reuse identical MeshIds so instancing applies. One palette texture or vertex colours, no unique textures | Art pass |
| Physics | All world geometry `Anchored`. Decor `CanCollide = false` and `CanQuery = false` unless it is walkable. Trees: hitbox `CanQuery = true` and visual parts `CanQuery = false` | Level Designer |
| Particles | Wood chips ≤ 12 per burst. Falling leaves only in Maple Falls, ≤ 30 live. Everything off in low-graphics mode | ChopFXController |
| World-space UI | Floating numbers pooled, max 20. Progress ring visible within 40 studs only, and only while the tree is being chopped | ChopFXController |
| Network C→S | Bounded by RemoteGuard. Worst case about 2 events/s per player | ServerNet |
| Network S→C | `TreeChopped` batched per Heartbeat, sent only within 120 studs. `StateUpdate` coalesced per Heartbeat. Target < 20 KB/s per client | Optimization pass |
| DataStore | Profile ≤ 6 UpdateAsync calls per minute at 12 players. Leaderboard ≤ 12 writes per 5 min plus 1 read per 5 min | PlayerDataService, LeaderboardService |
| Memory | Client < 1.2 GB on mobile. Server < 1.5 GB | Optimization pass |
| Lighting | `Technology = ShadowMap`, a single sun, no `Future`. Lamp `PointLight`s enabled only at dusk, `Shadows = false` | Level Designer |
| Sounds | Pool of ≤ 8 concurrent chop SFX per client. Ambience is one looping Sound per zone, played only while the player is in that zone | ChopFXController |
