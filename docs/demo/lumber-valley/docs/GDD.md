# Lumber Valley — Game Design Document

| Field | Value |
|---|---|
| Studio | Semivra Game Studio |
| Genre | Simulator (cozy, co-op) |
| Platform | Roblox (PC, mobile, tablet, console) |
| Players per server | 1–12, friendly co-op (no PvP) |
| Target audience | Ages 9–15, casual |
| Visual style | Low-poly stylized, flat shading, simple geometry, consistent palette, minimal textures |
| Session length target | 5–15 minutes, with a meaningful goal reachable in every session |
| Document owner | Game Director |
| Version | 1.0 |

---

## Overview

### Elevator pitch
**Lumber Valley** is a cozy low-poly village in a sunny valley. Players grab an axe, chop trees for wood, carry the wood back to the village market to sell for coins, buy better axes that give more wood per chop, and spend coins to open gates into new, prettier forest zones. Everything is friendly: trees are shared, chopping a tree together gives everyone a bonus, and nobody can lose anything.

### Design pillars
1. **Satisfying chop.** Every swing gives instant feedback: a thunk sound, wood chips, a tree wobble, and a floating "+N wood" number. The core action must feel good on the 1,000th swing.
2. **Always a next goal.** The HUD always shows the next thing to buy (next axe, bigger backpack, or next zone) and how close the player is to it.
3. **Better together.** Players gain more by chopping near each other ("Helping Hands" bonus). There is no stealing, no PvP, no competitive loss.
4. **Short, complete sessions.** A new player reaches their first upgrade within ~2 minutes and a new zone within ~10 minutes. Progress always saves.
5. **Readable and cozy.** Big shapes, warm palette, clear landmarks, simple UI with large touch-friendly buttons. Readable for a 9-year-old.

### Scope (fixed for v1)
- **1 map:** the valley (village hub + 4 forest zones), single Roblox place.
- **5 core mechanics:** Chopping, Backpack carrying, Selling, Axe & Backpack upgrades, Zone unlocking — plus 1 social mechanic: the Helping Hands co-op bonus.
- **Out of scope for v1:** trading, pets, building/housing, rebirth/prestige, quests beyond the tutorial, PvP, multiple places, Robux-only power items.

### Player fantasy
"I'm a cheerful lumberjack in a little valley village. I started with a rusty axe in the meadow, and now my friends and I are felling giant golden maples by the waterfall."

---

## Core Gameplay Loop

### Moment-to-moment loop (seconds)
1. Walk up to a tree (a highlight outline appears when in range, 10 studs).
2. Click / tap / press the action button to swing (one chop every 0.8 s, server rate-limited).
3. Each chop grants wood equal to the equipped axe's **Wood per Chop** (×1.25 with Helping Hands), added to the backpack.
4. After a set number of chops (the tree's **Chop Count**) the tree falls with a cheerful topple animation and a stump remains; the tree regrows after its respawn time.

### Session loop (minutes)
```
 Chop trees ──► Backpack fills ──► Walk / return to Market ──► Sell wood for coins
     ▲                                                              │
     │                                                              ▼
 Enter new zone ◄── Unlock zone gate ◄── Buy axe / backpack upgrade ◄┘
```
1. **Gather:** chop trees in the best zone you have unlocked until the backpack is full (the backpack meter pulses and the prompt "Backpack full! Sell at the Market" appears).
2. **Sell:** walk back to the village Market (or use the zone's Sell Cart, see Game Mechanics) and sell all wood for coins.
3. **Upgrade:** spend coins on the next axe (more wood per chop) or a bigger backpack (longer gather trips).
4. **Expand:** save up and unlock the next forest zone, which has trees worth more coins per wood.

### Long-term loop (days)
- Complete all 6 axes, 5 backpacks and 4 zones (~4–6 hours of total play for a casual player).
- Fill the **Lumber Log** (a collection book tracking total wood chopped per tree type, with cosmetic badges at milestones).
- Climb the server leaderboard for **Total Wood Chopped** (friendly, resets nothing).

### Target pacing
| Milestone | Target time from first join |
|---|---|
| First tree felled | < 30 s |
| First sale | < 90 s |
| First axe upgrade (Copper Axe) | ~2 min |
| Birch Hollow unlocked | ~10 min |
| Pine Ridge unlocked | ~45 min |
| Maple Falls unlocked | ~2.5 h |
| All upgrades owned | ~4–6 h |

All numbers live in shared config modules so they can be tuned without code changes.

---

## Player Progression

Progression has three tracks. All are permanent and saved.

### 1. Axes (wood per chop)
| Tier | Axe | Wood per Chop | Cost (coins) | Visual |
|---|---|---|---|---|
| 1 | Rusty Axe | 1 | Free (starter) | Brown handle, grey-orange chipped head |
| 2 | Copper Axe | 2 | 100 | Copper-orange head |
| 3 | Iron Axe | 4 | 600 | Grey steel head |
| 4 | Steel Axe | 8 | 3,000 | Blue-grey polished head |
| 5 | Golden Axe | 15 | 15,000 | Gold head, small sparkle |
| 6 | Crystal Axe | 25 | 60,000 | Teal crystal head, soft glow |

- Axes must be bought in order. The best owned axe is auto-equipped (no inventory management).
- Some trees require a minimum axe tier (see zone table). Swinging at a tree that is too hard shows "Needs an Iron Axe!" and gives no wood.

### 2. Backpacks (carry capacity)
| Tier | Backpack | Capacity (wood) | Cost (coins) |
|---|---|---|---|
| 1 | Satchel | 30 | Free |
| 2 | Canvas Pack | 80 | 250 |
| 3 | Woodsman Pack | 200 | 1,500 |
| 4 | Log Rack | 500 | 8,000 |
| 5 | Giant Log Rack | 1,500 | 40,000 |

Capacity is measured in wood units of any type. Backpacks are visible on the character's back and grow larger per tier.

### 3. Forest zones (better wood)
| # | Zone | Unlock cost | Required axe | Tree type | Chop Count | Sell value / wood | Respawn |
|---|---|---|---|---|---|---|---|
| 1 | Meadow Grove | Free | Rusty (1) | Oak | 5 | 1 | 15 s |
| 2 | Birch Hollow | 1,000 | Copper (2) | Birch | 7 | 3 | 20 s |
| 3 | Pine Ridge | 8,000 | Iron (3) | Pine | 10 | 8 | 25 s |
| 4 | Maple Falls | 50,000 | Steel (4) | Golden Maple | 14 | 20 | 30 s |

- Unlocking requires both the coin cost and the required axe tier; the gate sign shows both conditions with check marks.
- Each zone also contains 1–2 **Ancient Trees** (large variant): 3× Chop Count, 3× wood per chop, 90 s respawn, designed as co-op targets.

### Rewards and recognition
- **Lumber Log milestones** (per tree type: 100 / 1,000 / 10,000 wood) award cosmetic name-tag titles ("Oak Friend", "Birch Buddy", "Pine Pro", "Maple Master").
- **Leaderstats:** Coins and Total Wood visible in the Roblox player list.
- **Unlock celebration:** confetti burst, fanfare, and a server-wide friendly toast ("Sam opened Pine Ridge!").

### Monetization (light, non-pay-to-win)
Optional and deferrable to post-launch: a **2× Sell Value** gamepass and cosmetic axe skins (no stat changes). The design must be fully completable without purchases. No loot boxes.

---

## Game Mechanics

The game has exactly **five core mechanics plus one co-op mechanic**. All are server-authoritative; the client only sends intents and plays effects.

### M1. Chopping
- **Input:** left click (PC), tap the on-screen "Chop" button (mobile), RT / ButtonR2 (console). The player must be within **10 studs** of a tree and facing roughly toward it (server checks distance; facing is client-side assist only).
- **Server rules per chop request:**
  - Rate limit: max 1 chop per 0.8 s per player (extra requests are dropped silently).
  - Tree must exist, be standing (not a stump), and be inside a zone the player has unlocked.
  - Player's axe tier must be ≥ tree's required tier.
  - Backpack must have space; wood granted is clamped to remaining capacity. When full, chops still damage the tree but grant no wood and the "Backpack full" prompt shows.
- **Result:** tree's remaining chops decrease by 1; player gains `woodPerChop × helpingHandsMultiplier` of that tree's wood type.
- **Felling:** at 0 remaining chops the tree becomes a stump for its respawn time, then regrows with a short scale-up animation.
- **Feedback (client):** swing animation, thunk SFX (pitch varies slightly), wood-chip particles in the zone's wood color, tree wobble tween, floating "+N" text, chop-progress ring above the tree.

### M2. Backpack carrying
- Wood is stored per type (Oak, Birch, Pine, Maple) up to the backpack's total capacity.
- The HUD backpack meter shows `current / capacity` and turns orange at 80% and red/pulsing at 100%.
- Wood in the backpack is saved, so leaving mid-trip loses nothing.

### M3. Selling
- **Market Stall** in the village center: a ProximityPrompt "Sell Wood" (hold 0.5 s). Sells the entire backpack at once.
- **Sell value** = Σ (wood of type × type's sell value), rounded down. Coins are added through `StudioCore.Currency` (kind `"Coins"`).
- **Sell Carts:** each zone beyond Meadow Grove has a Sell Cart near its gate that pays **80%** of market value. This trades efficiency for convenience and keeps the village as the social hub.
- Feedback: coin shower particles, cash-register "ka-ching", coins counter rolls up.

### M4. Shop upgrades (axes and backpacks)
- **Tinker's Forge** (axes) and **Tailor's Tent** (backpacks) in the village open a shop panel via ProximityPrompt.
- The panel lists every tier: owned (check mark), next (Buy button, price), future (locked silhouette and price).
- Server validates: item is exactly the next tier, player has enough coins (`Currency.spend` returns true), then grants and auto-equips.
- Purchase feedback: anvil "clang" or fabric "fwump", new item displayed on the character immediately.

### M5. Zone unlocking
- Each zone is closed by a **wooden gate** with a hanging sign showing the zone name, coin cost and required axe.
- Interacting opens a confirm dialog: "Open Birch Hollow for 1,000 coins?" Server checks coins, axe tier, and that previous zones are unlocked.
- Gates are per-player: locked players see a solid gate (client-side collision); unlocked players see it swung open. The server is the source of truth: chops on trees in locked zones are rejected regardless of position, so bypassing a gate gains nothing.
- Friends who have not unlocked a zone can still see in and wave — encourages "come unlock it too".

### M6. Helping Hands (co-op bonus)
- When **2 or more players** have each chopped the same tree within the last **5 seconds**, every one of them receives **+25% wood per chop** on that tree (rounded down, minimum +1 when the base is ≥ 2).
- A small "Helping Hands!" badge with heart icon appears over the tree and in each helper's HUD.
- Every helper who chopped a tree gets a **Felling Bonus** of wood equal to one chop when it falls (so nobody "steals" the last hit).
- Ancient Trees are tuned so one player can fell them, but a group of 3–4 does it far faster — the natural reason to group up.

### Safety and anti-frustration
- No death, no damage, no PvP, no item loss.
- AFK players are kicked by Roblox default rules only; no penalty to progress.
- Chat-free cooperation: the "Wave" emote button and Helping Hands badge let players cooperate without typing.

---

## World Design

### Map overview (single place)
A bowl-shaped valley, roughly **800 × 800 studs**, ringed by low-poly mountains (non-walkable skybox geometry). The village sits in the south-center; forest zones wrap clockwise around it and climb in elevation, so each new zone is visibly "higher and fancier" and can be seen from the village as an aspirational view.

```
                 [ Maple Falls ]  (highest, waterfall, autumn gold)
                     /    \
     [ Pine Ridge ] /      \ (river)
      (east hill)  /        \
                  /  [Birch  \
 [ Meadow  ]-----[  VILLAGE ]-- Hollow ]
 [ Grove   ]      (spawn,       (north-west,
 (west,flat)       market)       white trunks)
```

### Village hub (safe zone, no trees)
- **Spawn Plaza:** circular cobble plaza with a central well and the **Valley Notice Board** (leaderboard: Total Wood Chopped).
- **Market Stall:** striped awning, crates of logs, scale — the sell point.
- **Tinker's Forge:** small stone smithy with anvil and chimney smoke — axe shop.
- **Tailor's Tent:** canvas tent with hanging backpacks — backpack shop.
- **Lumber Log Lectern:** open book on a stand — collection book UI.
- **Decor:** 6–8 cottages, fences, flower beds, lamp posts, benches, a small pond with a bridge, hay bales, a windmill as the main landmark.

### Zones
| Zone | Location / elevation | Mood & palette | Unique landmarks | Tree count |
|---|---|---|---|---|
| Meadow Grove | West of village, flat | Bright green grass, round oaks, wildflowers | Old stone well, picnic table, tutorial signpost | 30 Oak + 1 Ancient Oak |
| Birch Hollow | North-west, gentle slope, crossed by a stream | Pale greens, white/black birch trunks, mushrooms | Wooden footbridge, mushroom ring | 30 Birch + 1 Ancient Birch |
| Pine Ridge | East hill, switchback path | Deep greens, grey rocks, light snow dusting at top | Lookout tower, log cabin, boulders | 32 Pine + 2 Ancient Pines |
| Maple Falls | North, highest plateau | Autumn orange/gold, falling-leaf particles | Waterfall into pond, golden shrine stones | 28 Golden Maple + 2 Ancient Maples |

- Each zone has a **gate**, a **Sell Cart** (zones 2–4), and a **spawn-back signpost** that teleports the player to the village plaza (free, 3 s cooldown) to keep sessions short.
- Paths are wide (≥ 12 studs) dirt trails with lamp posts every ~40 studs so the way back to the market is obvious.
- Trees are placed in clusters with clear walkways; no tree is closer than 12 studs to another (prevents overlapping click targets).

### Lighting & atmosphere
- Default: warm late-afternoon sun, soft fog in the distance, `Lighting.Technology = Future` off for performance (use ShadowMap).
- Optional slow day/night cycle (20 min) with lamps turning on at dusk; purely cosmetic.
- Ambient audio per zone: birds (Meadow), stream (Birch), wind (Pine), waterfall (Maple), gentle acoustic music in the village.

### Palette (shared by all assets)
| Role | Hex |
|---|---|
| Grass | #7BC950 |
| Dark foliage | #3E8E41 |
| Birch leaves | #B5D96B |
| Pine needles | #2F6B4F |
| Maple gold | #F2A541 |
| Maple red | #E0603A |
| Bark brown | #7A4E2D |
| Birch bark | #EDE6DA |
| Stone | #A3A8AD |
| Roof red | #C8553D |
| Water | #5BB3E0 |
| Path dirt | #C9A66B |
| UI cream | #FFF4DC |
| UI wood | #8B5A2B |

---

## UI Requirements

All UI uses a shared cozy wood-and-cream theme: rounded corners, thick dark outlines, chunky friendly font (`FredokaOne` / `GothamBold` fallback), icons over text, minimum 44 px touch targets, and `UIScale` for small screens.

### Persistent HUD
| Element | Position | Content |
|---|---|---|
| Coins counter | Top-left | Coin icon + abbreviated number (1.2K, 3.4M), roll-up animation on change |
| Backpack meter | Top-left, under coins | Bar `current / capacity`, color shifts green → orange → red, pulse when full |
| Equipped axe badge | Bottom-left | Axe icon, name, "×N wood" |
| Next Goal tracker | Top-center | Icon + "Iron Axe: 420 / 600" progress bar for the cheapest unaffordable next item |
| Chop button | Bottom-right (mobile/console only) | Large round axe button, greys out when no tree in range |
| Menu buttons | Left edge, vertical | Shop preview (read-only; buying happens only at the Forge / Tent), Lumber Log, Settings |
| Helping Hands badge | Near backpack meter | Heart icon, visible while bonus is active |

### Panels / screens
1. **Axe Shop panel** (Tinker's Forge): vertical list of 6 axes; owned / next / locked states; Buy button disabled with "Need 180 more" when unaffordable.
2. **Backpack Shop panel** (Tailor's Tent): same layout for 5 backpacks.
3. **Zone Unlock dialog:** zone art thumbnail, cost, required axe with ✔ / ✖, Confirm / Cancel.
4. **Sell confirmation toast:** "+340 coins!" with per-wood-type breakdown icons; no blocking dialog.
5. **Lumber Log:** 4 pages (one per tree type), total chopped, milestone badges, equip title button.
6. **Settings:** music volume, SFX volume, hide other players' damage numbers, low-graphics toggle (disables leaf particles).
7. **Tutorial overlay:** 4 arrow-guided steps for first-time players: "Chop a tree" → "Fill your backpack" → "Sell at the Market" → "Buy the Copper Axe". Skippable, saved as completed.

### World-space UI
- Tree chop-progress ring (BillboardGui, only visible within 40 studs, only while being chopped).
- Floating "+N" wood numbers (pooled, max 20 on screen).
- Gate signs (SurfaceGui) with cost and requirement.
- ProximityPrompts for Market, Forge, Tent, Gates, Sell Carts, Signposts, Lectern.

### Notifications
- Toast queue (top-center, max 3 visible): "Backpack full!", "Needs an Iron Axe!", "Not enough coins", server-wide unlock celebrations.

---

## Technical Requirements

### Project structure
- Rojo project in `game/`; all scripts are Luau files edited on disk (never through Roblox Studio MCP).
- Reuse `game/src/shared/StudioCore`: `Currency` for all coin math, `RemoteGuard` for every RemoteEvent/RemoteFunction argument check, `SafeDataStore` for all persistence. Do not re-implement these.
- Shared, data-only config modules (tunable without logic changes): `AxeConfig`, `BackpackConfig`, `ZoneConfig`, `TreeConfig`, `EconomyConfig`.

### Server services (planned)
| Service | Responsibility |
|---|---|
| `PlayerDataService` | Load/save profile via `SafeDataStore`, autosave every 120 s, save on leave and `BindToClose`, session-lock aware |
| `TreeService` | Registers tagged trees (CollectionService tag `Tree`, attributes `TreeType`, `ZoneId`, `IsAncient`), tracks remaining chops, felling, respawn, Helping Hands contributor windows |
| `ChopService` | Validates chop requests (rate, distance, zone unlocked, axe tier, capacity) and grants wood |
| `InventoryService` | Backpack contents and capacity |
| `EconomyService` | Selling (market 100%, carts 80%), wraps `StudioCore.Currency` |
| `ShopService` | Axe and backpack purchases (next tier only) |
| `ZoneService` | Zone unlock purchases, per-player gate state replication |
| `LeaderboardService` | leaderstats + Notice Board (OrderedDataStore via `SafeDataStore`, refresh every 5 min) |

### Client controllers (planned)
`InputController` (PC/mobile/console chop input, target selection), `ChopFXController`, `HUDController`, `ShopUIController`, `ZoneGateController` (local gate collision/visuals), `TutorialController`, `SettingsController`.

### Networking (all validated with `StudioCore.RemoteGuard`)
| Remote | Direction | Arguments | Server validation |
|---|---|---|---|
| `RequestChop` | C→S | `tree: Instance` | Is a registered Tree model, distance ≤ 10 studs (+2 latency tolerance), rate ≤ 1 / 0.8 s |
| `RequestSell` | C→S | `sellPointId: string` | Known id, player within prompt range |
| `RequestBuyAxe` | C→S | `tier: number` | Integer, equals owned tier + 1, coins sufficient |
| `RequestBuyBackpack` | C→S | `tier: number` | Integer, equals owned tier + 1, coins sufficient |
| `RequestUnlockZone` | C→S | `zoneId: number` | Integer 2–4, previous zone owned, axe tier met, coins sufficient |
| `RequestTeleportHome` | C→S | none | 3 s cooldown |
| `SetTitle` | C→S | `titleId: string` | Earned title |
| `StateUpdate` | S→C | profile delta | — |
| `TreeChopped` / `TreeFelled` / `TreeRespawned` | S→C | tree, remaining, contributors | — |
| `Notify` | S→C | message key + params | — |

Client never sends wood amounts, coin amounts or prices.

### Save data schema (v1)
| Key | Type | Default |
|---|---|---|
| `version` | number | 1 |
| `coins` | Currency wallet `{ Coins = number }` | `{ Coins = 0 }` |
| `axeTier` | number | 1 |
| `backpackTier` | number | 1 |
| `backpack` | `{ Oak, Birch, Pine, Maple: number }` | all 0 |
| `zonesUnlocked` | `{ [zoneId]: true }` | `{ [1] = true }` |
| `lifetimeWood` | `{ Oak, Birch, Pine, Maple: number }` | all 0 |
| `titleEquipped` | string? | nil |
| `tutorialDone` | boolean | false |

Schema includes a `version` field and a migration step for future changes.

### Performance budgets
- Max players 12; target 60 FPS on mid-range mobile.
- `Workspace.StreamingEnabled = true`; zones are streamed by distance.
- ≤ 130 choppable trees total; each tree ≤ 3 parts/meshes; stumps reuse a single mesh.
- Total map triangle budget ≤ 150k; per prop budgets in Asset Requirements.
- Tree state stored server-side in tables; only changed trees replicate (no per-frame loops on the server; respawns via scheduled timers).
- Particle emitters capped (wood chips ≤ 12 particles/burst, falling leaves only in Maple Falls, disabled in low-graphics mode).
- Remote traffic: chop events batched per Heartbeat for nearby players only.

### Testing
- Config and economy math in pure modules, unit-testable under Lune / TestEZ like `StudioCore.Currency`.
- QA checklist: exploit attempts (fake tree instances, far-away chops, rapid-fire, buying skipped tiers, negative/NaN args), data save/load across rejoin, 12-player stress test.

---

## Asset Requirements

All assets are low-poly, flat-shaded, using vertex colors or a single palette texture (see World Design palette). Pivot at base center, +Y up, scale in Roblox studs (1 stud ≈ 0.28 m; export at that scale). Sources go to `assets/source` (.blend), exports to `assets/export` (FBX), previews to `assets/preview` (PNG, 512×512, 3/4 view).

### Trees and nature (choppable)
| Asset ID | Description | Approx. size (studs) | Tri budget | Variants |
|---|---|---|---|---|
| `tree_oak` | Round blobby canopy (2–3 icosphere clumps), short thick trunk | 14 h × 10 w | 400 | 3 shape variants |
| `tree_birch` | Tall slim white trunk with dark bark marks, small oval canopy | 18 h × 7 w | 350 | 3 |
| `tree_pine` | Stacked 3-tier cone foliage, straight brown trunk, optional snow cap | 20 h × 8 w | 300 | 3 (1 snowy) |
| `tree_maple` | Golden-orange layered canopy, curved trunk | 16 h × 11 w | 450 | 3 (gold / orange / red) |
| `tree_ancient_*` | Large version of each type (oak, birch, pine, maple), thicker trunk, visible roots | 2.5× base | 900 | 1 each |
| `stump_*` | Stump with ring top, one per wood type | 3 h × 3 w | 120 | 4 |
| `log_*` | Single cut log (used for falling/FX, backpack and market decor), one per wood type | 4 l × 1.2 d | 60 | 4 |

### Nature decor (non-choppable)
- `rock_small`, `rock_medium`, `rock_large` (faceted grey boulders; 3 variants each, 40–200 tris)
- `bush_round`, `bush_berry` (with red dots), `flower_patch` (3 colors), `grass_tuft`
- `mushroom_red`, `mushroom_ring` (Birch Hollow)
- `fallen_log`, `tree_stump_decor`
- `pond_lilypad`, `reeds`
- `mountain_backdrop` (4 large modular low-poly mountain pieces for the valley rim, ≤ 2k tris each)
- `waterfall` (stepped rock cliff + flat water planes, Maple Falls)
- `snow_patch` (Pine Ridge summit)

### Village buildings
| Asset ID | Description | Tri budget |
|---|---|---|
| `house_cottage_a` | 1-story cottage, red pitched roof, chimney, round window | 800 |
| `house_cottage_b` | 1.5-story cottage, blue roof, porch | 900 |
| `house_cottage_c` | Thatched-roof cottage with flower boxes | 900 |
| `market_stall` | Wooden counter, striped red/cream awning, scale, crate stack | 700 |
| `forge_smithy` | Stone smithy, open front, anvil, chimney, axe rack | 1,000 |
| `tailor_tent` | Canvas tent, hanging backpacks, sewing table | 700 |
| `windmill` | Village landmark, rotating 4-blade sail (separate mesh) | 1,200 |
| `notice_board` | Wooden leaderboard frame with roof | 200 |
| `well` | Stone ring well with roof and bucket | 300 |
| `lookout_tower` | Pine Ridge wooden tower with ladder | 800 |
| `log_cabin` | Pine Ridge cabin | 900 |
| `shrine_stones` | Maple Falls ring of golden-moss standing stones | 400 |

### Props
- `crate_wood`, `crate_stack` (3 crates), `barrel`, `hay_bale`
- `lamp_post` (wooden post with lantern; emissive lantern part for night)
- `fence_straight`, `fence_corner`, `fence_post` (modular, 8-stud segments)
- `zone_gate` (wooden double gate with arch and sign board; doors as separate meshes for open/close)
- `sell_cart` (wooden handcart loaded with logs)
- `signpost` (multi-arrow direction sign; teleport-home post)
- `bench`, `picnic_table`, `flower_box`
- `bridge_wood` (small arched footbridge), `bridge_plank` (stream crossing)
- `wheelbarrow`, `axe_in_stump` (decor), `woodpile` (stacked logs)
- `lumber_lectern` (book on stand)
- `cobble_tile` (plaza paving piece), `path_stone` (stepping stones)

### Character items (accessories / tools)
- 6 axes: `axe_rusty`, `axe_copper`, `axe_iron`, `axe_steel`, `axe_golden`, `axe_crystal` (≤ 300 tris each, handle grip at origin for Tool attachment)
- 5 backpacks: `backpack_satchel`, `backpack_canvas`, `backpack_woodsman`, `backpack_lograck`, `backpack_giant_lograck` (≤ 500 tris, attach to UpperTorso back)

### UI and 2D assets
- Icons (256×256, flat style, thick outline): coin, wood per type (4), each axe (6), each backpack (5), each zone thumbnail (4), heart (Helping Hands), settings, book, lock, check, cross.
- UI 9-slice frames: wood panel, cream panel, rounded button (green / orange / grey).

### Audio
- SFX: chop thunk (3 variations), tree creak + fall thud, wood chip pickup pop, sell ka-ching, coin roll, anvil clang, fabric fwump, gate open creak, unlock fanfare, UI click, backpack-full chime.
- Music: 1 village loop (acoustic, cozy), 1 forest ambient loop.
- Ambience: birds, stream, wind, waterfall.

### VFX
- Wood chips burst (colored per tree type), leaf puff on fell, coin shower on sell, confetti on unlock, falling leaves (Maple Falls), chimney smoke (Forge), sparkle (Golden / Crystal axes).

---

## Development Roadmap

Each milestone ends with a playable build and a QA pass recorded in `reports/`.

### M0 — Pre-production (this document)
- GDD (`docs/GDD.md`), technical architecture (`docs/`), asset manifest from Asset Requirements, task plan.
- **Exit:** docs approved; config tables (axes, backpacks, zones, trees) agreed.

### M1 — Core loop greybox (Week 1)
- Greybox valley: village plaza, Meadow Grove with placeholder block trees, Market Stall block.
- `PlayerDataService` (SafeDataStore), `TreeService`, `ChopService`, `InventoryService`, `EconomyService` with RemoteGuard validation.
- Minimal HUD: coins, backpack meter.
- **Exit:** player can chop → fill backpack → sell → see coins; data persists across rejoin.

### M2 — Progression (Week 2)
- `ShopService` + Axe and Backpack shop panels; `ZoneService` + gates for all 4 zones (greybox).
- All config tables wired; Next Goal tracker; Sell Carts; teleport-home signposts.
- **Exit:** full progression path from Rusty Axe to Maple Falls is playable with tuned numbers (verified by economy simulation script against pacing targets).

### M3 — Co-op & polish systems (Week 3)
- Helping Hands bonus and Felling Bonus, Ancient Trees.
- Chop/sell/unlock VFX and SFX, tutorial, toasts, Lumber Log and titles, leaderstats and Notice Board.
- Mobile and console input, UI scaling.
- **Exit:** 4-player test confirms bonus works and feels rewarding; mobile playable.

### M4 — Art pass (Weeks 3–4, parallel)
- 3D pipeline generates all assets in Asset Requirements; previews reviewed for palette consistency.
- Replace greybox with final assets; lighting, ambience, music.
- **Exit:** all assets in place within triangle budgets; consistent visual style.

### M5 — Optimization & QA (Week 5)
- 12-player stress test, mobile FPS profiling, StreamingEnabled tuning, exploit test checklist, DataStore budget checks.
- **Exit:** 60 FPS mid-range mobile, no critical bugs, QA and optimization reports in `reports/`.

### M6 — Release (Week 6)
- Thumbnails/icon, game description, age-appropriate settings, soft launch with analytics events (first chop, first sale, first upgrade, each zone unlock, session length).
- **Exit:** release report; published.

### Post-launch candidates (not in v1 scope)
- 5th zone (e.g., Crystal Caves), seasonal tree skins, daily login reward, cosmetic gamepass items, friend-invite bonus.
