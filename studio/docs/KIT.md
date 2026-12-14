# Kit assets (read this, then write the manifest)

Assets are built from short recipes in about 0.3 s each, without Blender. Ambient occlusion and shading are baked into the
vertex colours automatically. Quality comes from tuned
**prefabs** and a **theme**, so keep recipes short.

## Manifest

```json
{
  "palette": { "theme": "candy" },
  "assets": [
    { "name": "coin", "kit": "coin(1)", "category": "props", "tags": ["pickup"] },
    { "name": "start_island", "kit": "floating_island(8) + spawn_pad(3) | move(0,1,0)", "category": "environment" },
    { "name": "goal", "kit": "finish_arch(10)", "category": "environment" }
  ]
}
```

1. Pick a **theme** that matches the GDD: `classic`, `candy`, `forest`, `desert`, `snow`, `lava`,
   `scifi`, `spooky` or `ocean`. The theme's colours already match each other: **do not add colour
   slots** unless the GDD names an exact colour for something (for example "gold coins" or "red lava").
   Shades (`*_dark`, `*_light`) are derived automatically.
2. Use one **prefab** per asset, adding a size if needed. Sizes are in studs; a player is about 5 studs tall.
3. Combine prefabs with `+`, and place them with `| move(x,y,z)`, `| rot(x,y,z)` or `| scale(s)`.
4. Write raw shapes only for something no prefab covers.

The triangle budget is enforced automatically: detail is reduced to fit, so an asset rarely fails.

## Prefabs (defaults shown)

Sizes can be given in order (`ramp(4, 2, 9)`) or by name (`ramp(depth=9)`).

Pickups: `coin(radius=1)`, `gem(radius=1)`, `heart(size=1)`, `key(size=1)`, `star_pickup(size=1)`,
`trophy(size=2)`, `chest(width=3)`

Level: `platform(width=8, depth=8)`, `floating_island(radius=6)`, `checkpoint(radius=3)`,
`spawn_pad(radius=4)`, `finish_arch(width=8)`, `jump_pad(radius=2)`, `ramp(width=4, height=2, depth=6)`,
`stairs(steps=5, width=4)`, `pillar(height=8)`, `wall(width=8, height=6)`, `door(width=4, height=7)`,
`fence(posts=4, spacing=3)`, `bridge(length=12, width=4)`

Hazards: `spike(height=2)`, `spike_strip(count=4)`, `spinner(length=9)`, `hazard_block(size=4)`,
`lava_pool(radius=5)`

Scenery: `tree_round(height=8)`, `tree_pine(height=10)`, `bush(size=2)`, `rock(size=2, seed=1)`,
`flower(size=1)`, `cloud(size=4)`, `crate(size=3)`, `barrel(height=2.6)`, `lamp_post(height=7)`,
`sign(width=4)`, `flag(height=6)`, `mushroom(height=2)`, `vase(height=2)`, `potion(height=1.5)`,
`torch(height=3)`, `bench(width=5)`, `well(radius=2.5)`, `portal(radius=3)`

## Raw shapes (only when needed)

`box(w,h,d)`, `cyl(r,h,seg)`, `cone(r1,r2,h,seg)`, `prism(sides,r,h)`, `sphere(r,detail)`,
`torus(R,r)`, `wedge(w,h,d)`, `star(points,rOut,rIn,h)`, `capsule(r,h)`, and
`lathe(segments, r0,y0, r1,y1, ...)`, a profile spun around Y and listed bottom to top (use it for cups, vases and bottles). Each shape is centred on the origin, with Y up.
After a shape, add changes with `|`: `move`, `rot` (degrees), `scale`, `color(slot or #hex)`, `bevel(b)`,
`array(n,dx,dy,dz)`, `ring(n,r)`, `mirror(x|y|z)` and `jitter(amount,seed)`.

Example: `cyl(1,.3,16) | bevel(.05) | color(primary) + box(.4,2,.4) | move(0,1.1,0) | color(trim)`
