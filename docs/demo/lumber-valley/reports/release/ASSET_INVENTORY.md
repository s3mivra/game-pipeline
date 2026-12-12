# Lumber Valley: Asset Inventory

| Field | Value |
|---|---|
| Source | `assets/registry.json` (generatedAt `2026-12-12T12:21:50.304Z`, task `generate-assets`, commit `d748953`) |
| Candidate commit | `f497182` |
| Assets | 10 (10 new, 0 reused), all version 1 |
| Total triangles (unique meshes) | 474 |
| Files listed | 30 (10 FBX, 10 OBJ, 10 PNG previews). All exist and are non-empty. |

## Inventory

Dimensions are as recorded in the registry (Blender units, **Z-up**). Sizes are on-disk byte counts.

| Asset ID | Name | Ver | Reused | Tris | Dims x × y × z | FBX (bytes) | OBJ (bytes) | Preview PNG (bytes) |
|---|---|---:|---|---:|---|---:|---:|---:|
| tree-oak-074e5017 | tree_oak | 1 | No | 40 | 1.8181 × 1.8355 × 3.6131 | `tree-oak.fbx` (16,908) | `tree-oak.obj` (2,197) | `tree-oak_preview.png` (145,828) |
| tree-birch-9bc3189e | tree_birch | 1 | No | 40 | 1.992 × 2.0671 × 3.6983 | `tree-birch.fbx` (16,924) | `tree-birch.obj` (2,205) | `tree-birch_preview.png` (146,747) |
| tree-pine-221368af | tree_pine | 1 | No | 56 | 2.5348 × 2.4713 × 4.1 | `tree-pine.fbx` (18,076) | `tree-pine.obj` (2,772) | `tree-pine_preview.png` (146,938) |
| tree-maple-6a6e1281 | tree_maple | 1 | No | 40 | 1.867 × 1.8857 × 3.6085 | `tree-maple.fbx` (16,924) | `tree-maple.obj` (2,203) | `tree-maple_preview.png` (146,161) |
| house-cottage-a-6a438bd3 | house_cottage_a | 1 | No | 68 | 5.1 × 4.6 × 5 | `house-cottage-a.fbx` (19,660) | `house-cottage-a.obj` (2,618) | `house-cottage-a_preview.png` (153,174) |
| rock-medium-4b5142e7 | rock_medium | 1 | No | 20 | 2.4555 × 1.582 × 1.4726 | `rock-medium.fbx` (15,420) | `rock-medium.obj` (1,348) | `rock-medium_preview.png` (145,724) |
| bush-round-e6ff66f0 | bush_round | 1 | No | 60 | 2.4088 × 2.5138 × 1.7546 | `bush-round.fbx` (17,708) | `bush-round.obj` (4,024) | `bush-round_preview.png` (148,717) |
| crate-wood-b6b9d6ee | crate_wood | 1 | No | 36 | 1.12 × 1.12 × 1.1 | `crate-wood.fbx` (16,204) | `crate-wood.obj` (1,428) | `crate-wood_preview.png` (151,769) |
| fence-straight-a3b89dac | fence_straight | 1 | No | 48 | 2.36 × 0.12 × 1 | `fence-straight.fbx` (16,316) | `fence-straight.obj` (1,832) | `fence-straight_preview.png` (147,429) |
| lamp-post-3f080380 | lamp_post | 1 | No | 66 | 0.5 × 0.5 × 4.045 | `lamp-post.fbx` (17,804) | `lamp-post.obj` (2,736) | `lamp-post_preview.png` (143,857) |

Exports are in `assets/export/`, and previews are in `assets/preview/`.

## Usage in the candidate

Placement counts come from `reports/optimization.md` (counted by hand from `WorldLayout.luau`, not by script):

| Asset | Placed | Tris placed |
|---|---:|---:|
| tree_oak | 31 (1 ancient) | 1,240 |
| tree_birch | 31 (1 ancient) | 1,240 |
| tree_pine | 34 (2 ancient) | 1,904 |
| tree_maple | 30 (2 ancient) | 1,200 |
| house_cottage_a | 6 | 408 |
| rock_medium | 16 | 320 |
| bush_round | 21 | 1,260 |
| crate_wood | 4 | 144 |
| fence_straight | 22 | 1,056 |
| lamp_post | 33 | 2,178 |
| **Total** | **228** | **10,950** (7.3 % of the 150k map budget) |

## Notes and gaps

- **Not imported into the place.** `ServerStorage.Assets` in `game/default.project.json` is an empty Folder, so at runtime every placement above is a placeholder `Part`. The meshes still have to be imported, converted from Z-up to Y-up, and their auto-fit heights checked again.
- **`assets/source/` is empty.** The repo contains no Blender `.blend` source files for these assets. The registry does not list any either.
- **Assets referenced by code but missing from the registry:**
  - stumps: `stump_oak`, `stump_birch`, `stump_pine`, `stump_maple`
  - axes: `axe_rusty` … `axe_crystal`
  - backpacks: `backpack_satchel` … `backpack_giant_lograck`

  The code falls back to placeholders for these.
- **Below the triangle budget ranges.** Trees are 40–56 tris against a 300–450 range. The cottage is 68 against 700–1,200. `rock_medium` has 20 tris, below its 40-tri minimum. This is an art-review item, not a performance risk.
- The triangle count was independently re-derived for `tree-oak.obj` only (40 tris, which matches the registry). The other counts are as recorded.
