/**
 * Prefabs: tuned, ready-made kit recipes. An agent writes `checkpoint(3)` instead of composing
 * primitives, so a low-effort run still gets a well-proportioned asset.
 * Each prefab is [usage, default args, (args) => recipe]. Sizes are in studs (a player is ~5 studs tall).
 * Colours use semantic palette slots (primary, secondary, accent, trim, base, under) plus materials,
 * so one game palette or theme restyles every prefab.
 */
const n = (x) => Number(x.toFixed(3));

export const PREFABS = Object.freeze({
  // ---------- pickups ----------
  coin: ['coin(radius=1)', [1], (r) => `lathe(24, 0,${n(-r * .12)}, ${n(r * .92)},${n(-r * .12)}, ${r},${n(-r * .08)}, ${r},${n(r * .08)}, ${n(r * .92)},${n(r * .12)}, ${n(r * .82)},${n(r * .12)}, ${n(r * .78)},${n(r * .07)}, 0,${n(r * .07)}) | rot(90,0,0) | color(gold)
    + star(5,${n(r * .5)},${n(r * .22)},${n(r * .06)}) | rot(90,0,0) | move(0,0,${n(r * .09)}) | color(gold_light) | mirror(z)`],
  gem: ['gem(radius=1)', [1], (r) => `lathe(8, 0,0, ${n(r * .98)},${n(r * .85)}, ${r},${n(r * .95)}, ${n(r * .62)},${n(r * 1.35)}, 0,${n(r * 1.35)}) | color(primary)
    + lathe(8, ${n(r * .62)},${n(r * 1.35)}, ${n(r * .55)},${n(r * 1.38)}, 0,${n(r * 1.38)}) | color(primary_light)`],
  heart: ['heart(size=1)', [1], (s) => `sphere(${n(s * .5)},1) | scale(1,1,.55) | move(${n(s * .33)},${n(s * .2)},0) | color(red) | mirror(x)
    + cone(${n(s * .78)},0,${n(s * .95)},8) | rot(180,0,0) | scale(1,1,.55) | move(0,${n(-s * .35)},0) | color(red)`],
  key: ['key(size=1)', [1], (s) => `torus(${n(s * .42)},${n(s * .13)},12,6) | rot(90,0,0) | move(0,${n(s * 1.25)},0) | color(gold)
    + box(${n(s * .2)},${n(s * 1.3)},${n(s * .2)}) | move(0,${n(s * .2)},0) | color(gold)
    + box(${n(s * .35)},${n(s * .14)},${n(s * .2)}) | move(${n(s * .27)},${n(s * -.3)},0) | color(gold) | array(2,0,${n(s * .3)},0)`],
  star_pickup: ['star_pickup(size=1)', [1], (s) => `star(5,${s},${n(s * .45)},${n(s * .35)}) | rot(90,0,0) | color(accent) + star(5,${n(s * .6)},${n(s * .27)},${n(s * .45)}) | rot(90,0,0) | color(accent_light)`],
  trophy: ['trophy(size=2)', [2], (s) => `box(${n(s * .7)},${n(s * .22)},${n(s * .7)}) | bevel(${n(s * .04)}) | color(wood_dark)
    + lathe(16, ${n(s * .22)},${n(s * .11)}, ${n(s * .08)},${n(s * .2)}, ${n(s * .07)},${n(s * .45)}, ${n(s * .14)},${n(s * .52)}, ${n(s * .32)},${n(s * .62)}, ${n(s * .4)},${n(s * .95)}, ${n(s * .36)},${n(s * .97)}, 0,${n(s * .8)}) | color(gold)
    + torus(${n(s * .14)},${n(s * .035)},12,5) | rot(90,0,0) | move(${n(s * .43)},${n(s * .78)},0) | color(gold_light) | mirror(x)`],
  chest: ['chest(width=3)', [3], (w) => `box(${w},${n(w * .5)},${n(w * .6)}) | bevel(${n(w * .04)}) | color(wood)
    + box(${n(w * 1.04)},${n(w * .25)},${n(w * .64)}) | bevel(${n(w * .05)}) | move(0,${n(w * .38)},0) | color(wood_dark)
    + box(${n(w * .1)},${n(w * .78)},${n(w * .66)}) | move(${n(w * .38)},${n(w * .14)},0) | color(metal) | mirror(x)
    + box(${n(w * .16)},${n(w * .2)},${n(w * .08)}) | move(0,${n(w * .22)},${n(w * .33)}) | color(gold)`],

  // ---------- level pieces ----------
  platform: ['platform(width=8, depth=8)', [8, 8], (w, d) => `box(${w},1.2,${d}) | bevel(.25) | color(base)
    + box(${n(w * .95)},1.6,${n(d * .95)}) | move(0,-1.3,0) | color(under)`],
  floating_island: ['floating_island(radius=6)', [6], (r) => `cyl(${r},1.2,10) | bevel(.3) | color(base)
    + cyl(${n(r * .96)},1,10) | move(0,-1.1,0) | color(under)
    + cone(${n(r * .9)},${n(r * .15)},${n(r * .85)},9) | rot(180,0,0) | move(0,${n(-1.6 - r * .425)},0) | color(stone) | jitter(${n(r * .04)},3)`],
  checkpoint: ['checkpoint(radius=3)', [3], (r) => `prism(6,${r},.8) | bevel(.15) | color(trim)
    + cyl(${n(r * .45)},.3,12) | move(0,.55,0) | color(primary)
    + box(.3,${n(r * 1.6)},.3) | move(0,${n(r * .8 + .4)},0) | color(metal)
    + wedge(${n(r * .55)},${n(r * .35)},.12) | rot(0,0,-90) | move(${n(r * .3)},${n(r * 1.45)},0) | color(secondary)`],
  spawn_pad: ['spawn_pad(radius=4)', [4], (r) => `cyl(${r},.6,24) | bevel(.15) | color(trim)
    + cyl(${n(r * .78)},.2,24) | move(0,.35,0) | color(primary)
    + box(.5,.25,${n(r * .18)}) | move(0,.42,${n(r * .89)}) | color(accent) | ring(8,0)`],
  finish_arch: ['finish_arch(width=8)', [8], (w) => `cyl(${n(w / 2)},.6,24) | bevel(.15) | color(trim)
    + cyl(${n(w * .41)},.2,24) | move(0,.35,0) | color(accent)
    + box(.6,${n(w * .75)},.6) | bevel(.1) | move(${n(-w * .425)},${n(w * .41)},0) | color(secondary) | mirror(x)
    + box(${n(w * .93)},.8,.8) | bevel(.15) | move(0,${n(w * .82)},0) | color(secondary)
    + star(5,.9,.4,.3) | rot(90,0,0) | move(0,${n(w * .82)},.55) | color(gold)`],
  jump_pad: ['jump_pad(radius=2)', [2], (r) => `cyl(${r},.5,16) | bevel(.1) | color(metal)
    + cyl(${n(r * .75)},.25,16) | move(0,.37,0) | color(accent)
    + cone(${n(r * .35)},0,${n(r * .3)},3) | rot(0,0,0) | move(0,.65,0) | color(trim)`],
  ramp: ['ramp(width=4, height=2, depth=6)', [4, 2, 6], (w, h, d) => `wedge(${w},${h},${d}) | color(base) + box(${w},.3,${d}) | move(0,${n(-h / 2 - .15)},0) | color(under)`],
  stairs: ['stairs(steps=5, width=4)', [5, 4], (s, w) => `box(${w},.6,1.2) | bevel(.06) | color(stone) | array(${Math.max(1, Math.min(24, Math.round(s)))},0,.6,-1.2)`],
  pillar: ['pillar(height=8)', [8], (h) => `box(2,.6,2) | bevel(.1) | color(stone_dark) + cyl(.7,${h},10) | move(0,${n(h / 2 + .3)},0) | color(stone)
    + box(2,.6,2) | bevel(.1) | move(0,${n(h + .6)},0) | color(stone_dark)`],
  wall: ['wall(width=8, height=6)', [8, 6], (w, h) => `box(${w},${h},1) | color(wall) + box(${n(w + .2)},.5,1.2) | bevel(.08) | move(0,${n(h / 2 + .25)},0) | color(trim)
    + box(${n(w + .2)},.5,1.2) | move(0,${n(-h / 2 + .25)},0) | color(stone_dark)`],
  door: ['door(width=4, height=7)', [4, 7], (w, h) => `box(${w},${h},.5) | bevel(.08) | color(wood) + box(${n(w + .6)},.5,.8) | move(0,${n(h / 2 + .25)},0) | color(wood_dark)
    + box(.3,${n(h + .5)},.8) | move(${n(w / 2 + .15)},.25,0) | color(wood_dark) | mirror(x) + sphere(.2,0) | move(${n(w * .32)},0,.35) | color(gold)`],
  fence: ['fence(posts=4, spacing=3)', [4, 3], (p, s) => `box(.4,3,.4) | bevel(.06) | color(wood_dark) | array(${Math.max(2, Math.min(24, Math.round(p)))},${s},0,0)
    + box(${n(s * (Math.round(p) - 1) + .4)},.35,.2) | move(${n(s * (Math.round(p) - 1) / 2)},.6,0) | color(wood) | array(2,0,-1.2,0)`],
  bridge: ['bridge(length=12, width=4)', [12, 4], (l, w) => `box(${n(l / 8 - .1)},.4,${w}) | bevel(.05) | color(wood) | array(8,${n(l / 8)},0,0)
    + box(.3,1.6,.3) | move(0,.8,${n(w / 2)}) | color(wood_dark) | array(4,${n((l - l / 8) / 3)},0,0) | mirror(z)
    + box(${n(l - l / 8 + .3)},.3,.3) | move(${n((l - l / 8) / 2)},1.5,${n(w / 2)}) | color(wood_dark) | mirror(z)`],

  // ---------- hazards ----------
  spike: ['spike(height=2)', [2], (h) => `box(${n(h * .8)},${n(h * .15)},${n(h * .8)}) | color(stone_dark) + cone(${n(h * .35)},0,${h},4) | rot(0,45,0) | move(0,${n(h * .57)},0) | color(metal)`],
  spike_strip: ['spike_strip(count=4)', [4], (c) => `box(${n(Math.round(c) * 1.2)},.3,1.4) | move(${n((Math.round(c) - 1) * .6)},0,0) | color(stone_dark)
    + cone(.5,0,1.4,4) | rot(0,45,0) | move(0,.85,0) | color(metal) | array(${Math.max(1, Math.min(32, Math.round(c)))},1.2,0,0)`],
  spinner: ['spinner(length=9)', [9], (l) => `cyl(.7,1,12) | color(metal) + box(${l},.6,.6) | bevel(.1) | move(0,.3,0) | color(secondary)
    + torus(1.1,.2,14,6) | move(0,.2,0) | color(accent)`],
  hazard_block: ['hazard_block(size=4)', [4], (s) => `box(${s},${s},${s}) | bevel(${n(s * .05)}) | color(secondary)
    + box(${n(s * 1.02)},${n(s * .14)},${n(s * 1.02)}) | move(0,${n(s * .2)},0) | color(accent) | mirror(y)`],
  lava_pool: ['lava_pool(radius=5)', [5], (r) => `cyl(${r},.5,14) | color(stone_dark) + cyl(${n(r * .85)},.3,14) | move(0,.2,0) | color(orange) | jitter(.06,2)`],

  // ---------- scenery ----------
  tree_round: ['tree_round(height=8)', [8], (h) => `lathe(7, ${n(h * .11)},0, ${n(h * .07)},${n(h * .06)}, ${n(h * .055)},${n(h * .45)}, ${n(h * .04)},${n(h * .6)}, 0,${n(h * .62)}) | color(wood)
    + sphere(${n(h * .27)},1) | scale(1.1,.85,1) | move(0,${n(h * .66)},0) | color(leaf) | jitter(${n(h * .025)},2)
    + sphere(${n(h * .19)},1) | move(${n(h * .2)},${n(h * .55)},${n(h * .1)}) | color(leaf_dark) | jitter(${n(h * .02)},5)
    + sphere(${n(h * .16)},1) | move(${n(-h * .17)},${n(h * .8)},${n(-h * .05)}) | color(leaf_light) | jitter(${n(h * .015)},7)`],
  tree_pine: ['tree_pine(height=10)', [10], (h) => `lathe(6, ${n(h * .07)},0, ${n(h * .045)},${n(h * .05)}, ${n(h * .04)},${n(h * .3)}, 0,${n(h * .32)}) | color(wood)
    + lathe(9, 0,${n(h * .2)}, ${n(h * .32)},${n(h * .24)}, ${n(h * .12)},${n(h * .44)}, 0,${n(h * .56)}) | color(leaf_dark)
    + lathe(9, 0,${n(h * .42)}, ${n(h * .25)},${n(h * .46)}, ${n(h * .09)},${n(h * .64)}, 0,${n(h * .74)}) | rot(0,20,0) | color(leaf)
    + lathe(9, 0,${n(h * .62)}, ${n(h * .17)},${n(h * .66)}, 0,${h}) | rot(0,40,0) | color(leaf_light)`],
  bush: ['bush(size=2)', [2], (s) => `sphere(${n(s * .5)},1) | scale(1,.75,1) | color(leaf) | jitter(${n(s * .04)},1)
    + sphere(${n(s * .35)},1) | move(${n(s * .4)},${n(-s * .08)},${n(s * .1)}) | color(leaf_dark) | jitter(${n(s * .03)},2) | mirror(x)`],
  rock: ['rock(size=2, seed=1)', [2, 1], (s, seed) => `sphere(${n(s * .5)},1) | scale(1.3,.75,1) | jitter(${n(s * .09)},${Math.round(seed)}) | color(stone)
    + sphere(${n(s * .25)},0) | move(${n(s * .5)},${n(-s * .15)},${n(s * .2)}) | jitter(${n(s * .05)},${Math.round(seed) + 1}) | color(stone_dark)`],
  flower: ['flower(size=1)', [1], (s) => `cyl(${n(s * .06)},${s},5) | move(0,${n(s * .5)},0) | color(leaf_dark)
    + sphere(${n(s * .14)},0) | move(0,${s},0) | color(yellow) + sphere(${n(s * .12)},0) | move(${n(s * .2)},${s},0) | color(primary_light) | ring(5,0)`],
  cloud: ['cloud(size=4)', [4], (s) => `sphere(${n(s * .35)},1) | color(white) + sphere(${n(s * .26)},1) | move(${n(s * .38)},${n(-s * .06)},0) | color(white) | mirror(x)`],
  crate: ['crate(size=3)', [3], (s) => `box(${s},${s},${s}) | bevel(${n(s * .05)}) | color(wood)
    + box(${n(s * 1.03)},${n(s * .14)},${n(s * 1.03)}) | move(0,${n(s * .36)},0) | color(wood_dark) | mirror(y)`],
  barrel: ['barrel(height=2.6)', [2.6], (h) => `lathe(14, ${n(h * .33)},0, ${n(h * .39)},${n(h * .25)}, ${n(h * .41)},${n(h * .5)}, ${n(h * .39)},${n(h * .75)}, ${n(h * .33)},${h}, ${n(h * .29)},${n(h * .97)}, 0,${n(h * .97)}) | color(wood)
    + lathe(14, ${n(h * .405)},${n(h * .2)}, ${n(h * .405)},${n(h * .27)}) | color(metal) | move(0,0,0)
    + torus(${n(h * .395)},${n(h * .025)},14,4) | move(0,${n(h * .22)},0) | color(metal) + torus(${n(h * .395)},${n(h * .025)},14,4) | move(0,${n(h * .78)},0) | color(metal)`],
  lamp_post: ['lamp_post(height=7)', [7], (h) => `lathe(8, .55,0, .5,.25, .22,.4, .16,${n(h * .5)}, .13,${h}, 0,${h}) | color(black)
    + lathe(8, .22,${n(h + .05)}, .45,${n(h + .35)}, .45,${n(h + .9)}, .2,${n(h + 1.05)}, 0,${n(h + 1.25)}) | color(black)
    + capsule(.3,.3,8) | move(0,${n(h + .62)},0) | color(light)`],
  sign: ['sign(width=4)', [4], (w) => `box(.3,3,.3) | move(0,1.5,0) | color(wood_dark) + box(${w},${n(w * .45)},.25) | bevel(.06) | move(0,${n(3 + w * .1)},0) | color(wood)`],
  flag: ['flag(height=6)', [6], (h) => `lathe(6, .3,0, .25,.2, .1,.3, .08,${h}, 0,${h}) | color(metal) + sphere(.2,1) | move(0,${h},0) | color(gold)
    + box(${n(h * .4)},${n(h * .25)},.08) | move(${n(h * .2 + .1)},${n(h * .82)},0) | color(secondary) | jitter(.03,4)`],
  mushroom: ['mushroom(height=2)', [2], (h) => `lathe(10, ${n(h * .22)},0, ${n(h * .17)},${n(h * .25)}, ${n(h * .16)},${n(h * .55)}, 0,${n(h * .55)}) | color(trim)
    + lathe(12, 0,${n(h * .5)}, ${n(h * .5)},${n(h * .52)}, ${n(h * .48)},${n(h * .68)}, ${n(h * .32)},${n(h * .9)}, 0,${n(h * .98)}) | color(secondary)
    + sphere(${n(h * .07)},0) | move(${n(h * .2)},${n(h * .82)},${n(h * .12)}) | color(trim) | ring(5,0)`],
  vase: ['vase(height=2)', [2], (h) => `lathe(14, ${n(h * .2)},0, ${n(h * .33)},${n(h * .3)}, ${n(h * .3)},${n(h * .6)}, ${n(h * .15)},${n(h * .82)}, ${n(h * .2)},${h}, ${n(h * .16)},${n(h * .97)}, 0,${n(h * .9)}) | color(primary)
    + torus(${n(h * .325)},${n(h * .025)},14,4) | move(0,${n(h * .36)},0) | color(accent)`],
  potion: ['potion(height=1.5)', [1.5], (h) => `lathe(12, ${n(h * .25)},0, ${n(h * .38)},${n(h * .18)}, ${n(h * .36)},${n(h * .45)}, ${n(h * .12)},${n(h * .62)}, ${n(h * .11)},${n(h * .82)}, 0,${n(h * .82)}) | color(primary)
    + cyl(${n(h * .13)},${n(h * .16)},8) | move(0,${n(h * .9)},0) | color(wood)`],
  torch: ['torch(height=3)', [3], (h) => `lathe(6, ${n(h * .04)},0, ${n(h * .06)},${n(h * .7)}, 0,${n(h * .7)}) | color(wood)
    + lathe(8, ${n(h * .07)},${n(h * .66)}, ${n(h * .1)},${n(h * .78)}, 0,${n(h * .78)}) | color(metal)
    + cone(${n(h * .09)},0,${n(h * .22)},6) | move(0,${n(h * .89)},0) | color(orange) + cone(${n(h * .05)},0,${n(h * .14)},5) | move(0,${n(h * .87)},0) | color(yellow)`],
  bench: ['bench(width=5)', [5], (w) => `box(${w},.25,1.4) | bevel(.06) | move(0,1.2,0) | color(wood)
    + box(.25,1.1,1.2) | bevel(.04) | move(${n(w * .4)},.55,0) | color(wood_dark) | mirror(x)
    + box(${w},.9,.2) | bevel(.05) | rot(-10,0,0) | move(0,1.9,-.65) | color(wood)`],
  well: ['well(radius=2.5)', [2.5], (r) => `lathe(12, ${r},0, ${r},1.6, ${n(r * .78)},1.6, ${n(r * .78)},.3, 0,.3) | color(stone) | jitter(.03,2)
    + box(.3,3.4,.3) | move(${n(r * .8)},3,0) | color(wood_dark) | mirror(x)
    + prism(4,${n(r * 1.25)},1.4) | rot(0,45,0) | scale(1,1,.7) | move(0,5,0) | color(roof)`],
  portal: ['portal(radius=3)', [3], (r) => `torus(${r},${n(r * .15)},24,6) | rot(90,0,0) | move(0,${n(r * 1.15)},0) | color(secondary)
    + cyl(${n(r * .88)},.12,24) | rot(90,0,0) | move(0,${n(r * 1.15)},0) | color(primary_light)
    + box(${n(r * 1.4)},.4,1.2) | bevel(.1) | color(stone_dark)`],
});

export const PREFAB_NAMES = Object.keys(PREFABS);
