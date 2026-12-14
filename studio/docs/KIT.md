# Kit recipes: game-specific low-poly assets

The studio builds assets from short **kit recipes**, without Blender. Each recipe takes about 50 ms
and produces one closed, flat-shaded mesh in studs, with its pivot at the bottom centre. It is
exported as OBJ+MTL, as GLB with vertex colours (one material and one draw call in Roblox), with a
box collision mesh and a PNG preview.

## Manifest entry

```json
{
  "palette": { "primary": "#ff5a4e", "accent": "#ffd23f", "grass": "#6fd36a" },
  "assets": [
    { "name": "coin", "category": "props", "tags": ["pickup"],
      "kit": "cyl(1,.25,20) | bevel(.06) | rot(90,0,0) | color(gold) + star(5,.55,.25,.1) | rot(90,0,0) | move(0,0,.15) | color(accent) | mirror(z)",
      "description": "Spinning pickup, 2 studs wide" }
  ]
}
```

The top-level `palette` is the game's palette. Every recipe uses it, so all assets look like one set.
An asset can override slots with its own `palette`.

## Grammar

`part + part + ...`, where `part = shape(args) | modifier(args) | ...`. Modifiers apply left to right.
Comments start with `//`. Y is up. Every shape is centred on the origin before modifiers apply.

| Shape | Arguments |
|---|---|
| `box(w, h, d)` | width, height, depth |
| `cyl(r, h, seg=16)` | radius, height, sides |
| `cone(r1, r2, h, seg=16)` | bottom radius, top radius (0 for a point), height |
| `prism(sides, r, h)` | a hexagon is `prism(6, r, h)` |
| `sphere(r, detail=1)` | detail 0 to 3 (20 to 1280 triangles) |
| `torus(R, r, seg=16, tube=8)` | ring radius, tube radius |
| `wedge(w, h, d)` | ramp rising toward -z |
| `star(points, rOut, rIn, h)` | flat star, h thick |

| Modifier | Effect |
|---|---|
| `move(x,y,z)` / `rot(x,y,z)` / `scale(s)` or `scale(x,y,z)` | transform (degrees; rotations applied X, then Y, then Z) |
| `color(slot)` or `color(#rrggbb)` | slot from the palette |
| `bevel(b)` | chamfered edges on box, cyl and prism |
| `array(n, dx, dy, dz)` | n copies in a row |
| `ring(n, radius)` | n copies around the Y axis |
| `mirror(x\|y\|z)` | adds a mirrored copy |
| `jitter(amount, seed)` | organic wobble for rocks and foliage (the mesh stays closed) |

Default palette slots: white, black, grey, stone, stone_dark, wood, wood_dark, leaf, leaf_dark,
grass, dirt, sand, water, ice, gold, silver, metal, red, orange, yellow, green, blue, purple, pink,
skin, cloth, light, glass, roof, wall. You can add your own slots, such as `primary` or `accent`.

## Good practice

- Build what the GDD names: the game's own pickups, platforms, hazards, checkpoints and goals,
  not stock props. Use sizes in studs that match the gameplay (a player is about 5 studs tall).
- Readable silhouettes: 3 to 12 parts, one or two accent colours, and a bevel on hero pieces.
- Keep it cheap: use few segments (`cyl(...,8)` for small parts) and `sphere` detail 0 or 1. Faces
  where two parts touch exactly are removed automatically.
- Reuse: an identical recipe and palette is built only once and shared through the asset library.

## Examples

```text
// floating grass platform, 8x8 studs
box(8,1.2,8) | bevel(.25) | color(grass) + box(7.6,1.6,7.6) | move(0,-1.3,0) | color(dirt)
+ cone(3.2,.6,3,7) | rot(180,0,0) | move(0,-3.6,0) | color(stone) | jitter(.25,4)

// finish arch
cyl(4,.6,24) | bevel(.15) | color(white) + cyl(3.3,.2,24) | move(0,.35,0) | color(green)
+ box(.6,6,.6) | bevel(.1) | move(-3.4,3.3,0) | color(red) | mirror(x)
+ box(7.4,.8,.8) | bevel(.15) | move(0,6.6,0) | color(red)

// spinning hazard bar
cyl(.5,1,12) | color(metal) + box(9,.6,.6) | bevel(.1) | move(0,.3,0) | color(red)

// low-poly rock
sphere(1.5,1) | scale(1.3,.8,1) | jitter(.25,7) | color(stone)
```
