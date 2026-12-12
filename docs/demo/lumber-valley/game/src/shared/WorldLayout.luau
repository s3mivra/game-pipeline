--!strict
-- WorldLayout: the Lumber Valley map as pure data (plain numbers, strings, booleans and tables), plus one
-- pure helper, groundAt(x, z). No Roblox globals are used, so it runs under Lune (tests/worldlayout.spec.luau).
-- Built at runtime by src/server/WorldBuilder.server.luau. See docs/environment.md.
--
-- Conventions
--   * Units are studs. +Y is up. North is -Z, east is +X. The map is centered on the origin.
--   * Colors are { r, g, b } in 0-255 (Color3.fromRGB), taken from the GDD palette.
--   * zones[*].center / size describe an axis-aligned box (Part). Ground slabs sink 1 stud into the
--     baseplate so their top surface sits at the zone elevation.
--   * paths[*].from / to give the *top surface* height at each end; a sloped path is a ramp.
--   * props[*].position is the point where the prop's base sits (pivot at base center).
--   * props[*].rotationY is in degrees around +Y.

export type Vec3 = { x: number, y: number, z: number }
export type RGB = { r: number, g: number, b: number }

export type Zone = {
	name: string,
	kind: string, -- "hub" | "zone" | "area" | "water"
	zoneId: number?,
	center: Vec3,
	size: Vec3,
	color: RGB,
	material: string?,
	canCollide: boolean?,
	transparency: number?,
}

export type Path = {
	name: string,
	from: Vec3,
	to: Vec3,
	width: number,
	color: RGB,
	lamps: boolean?,
}

export type Prop = {
	assetId: string,
	position: Vec3,
	rotationY: number,
	zone: string,
	scale: number?,
	tags: { string }?,
	attributes: { [string]: string | number | boolean }?,
}

export type AssetInfo = {
	name: string, -- registry name (alias accepted when looking up ServerStorage.Assets)
	registry: boolean, -- true when the asset exists in assets/registry.json
	size: Vec3, -- target footprint in studs (placeholder size and auto-fit height)
	color: RGB,
	collide: boolean,
	light: { range: number, brightness: number, color: RGB }?,
}

local PALETTE = {
	grass = { r = 123, g = 201, b = 80 },
	darkFoliage = { r = 62, g = 142, b = 65 },
	birchLeaves = { r = 181, g = 217, b = 107 },
	pineNeedles = { r = 47, g = 107, b = 79 },
	mapleGold = { r = 242, g = 165, b = 65 },
	mapleRed = { r = 224, g = 96, b = 58 },
	bark = { r = 122, g = 78, b = 45 },
	birchBark = { r = 237, g = 230, b = 218 },
	stone = { r = 163, g = 168, b = 173 },
	roofRed = { r = 200, g = 85, b = 61 },
	water = { r = 91, g = 179, b = 224 },
	dirt = { r = 201, g = 166, b = 107 },
	cream = { r = 255, g = 244, b = 220 },
	uiWood = { r = 139, g = 90, b = 43 },
}

-- Registry asset ids (assets/registry.json).
local ID = {
	oak = "tree-oak-074e5017",
	birch = "tree-birch-9bc3189e",
	pine = "tree-pine-221368af",
	maple = "tree-maple-6a6e1281",
	cottage = "house-cottage-a-6a438bd3",
	rock = "rock-medium-4b5142e7",
	bush = "bush-round-e6ff66f0",
	crate = "crate-wood-b6b9d6ee",
	fence = "fence-straight-a3b89dac",
	lamp = "lamp-post-3f080380",
}

-- Surface heights (top of ground) per area.
local ELEVATION = {
	valley = 0,
	village = 0.2,
	plaza = 0.4,
	meadow = 0.2,
	birch = 4,
	pine = 12,
	pineSummit = 20,
	maple = 20,
}
local PATH_LIFT = 0.2 -- paths sit this far above the ground they cross
local TREE_SPACING = 15
local TREE_JITTER = 1.4 -- +-1.4 per axis (+0.1 rounding) keeps neighbours >= 12 studs apart (GDD)

local function v(x: number, y: number, z: number): Vec3
	return { x = x, y = y, z = z }
end

local function asset(
	name: string,
	registry: boolean,
	sx: number,
	sy: number,
	sz: number,
	color: RGB,
	collide: boolean
): AssetInfo
	return { name = name, registry = registry, size = v(sx, sy, sz), color = color, collide = collide }
end

-- Target sizes come from the GDD Asset Requirements (studs). Registry exports are ~4x smaller and Z-up,
-- so the builder auto-fits imported models to these heights (see docs/environment.md).
local ASSETS: { [string]: AssetInfo } = {
	[ID.oak] = asset("tree_oak", true, 10, 14, 10, PALETTE.darkFoliage, true),
	[ID.birch] = asset("tree_birch", true, 7, 18, 7, PALETTE.birchLeaves, true),
	[ID.pine] = asset("tree_pine", true, 8, 20, 8, PALETTE.pineNeedles, true),
	[ID.maple] = asset("tree_maple", true, 11, 16, 11, PALETTE.mapleGold, true),
	[ID.cottage] = asset("house_cottage_a", true, 16, 14, 16, PALETTE.roofRed, true),
	[ID.rock] = asset("rock_medium", true, 6, 4, 5, PALETTE.stone, true),
	[ID.bush] = asset("bush_round", true, 5, 4, 5, PALETTE.darkFoliage, false),
	[ID.crate] = asset("crate_wood", true, 3, 3, 3, PALETTE.bark, true),
	[ID.fence] = asset("fence_straight", true, 8, 4, 0.6, PALETTE.bark, true),
	[ID.lamp] = asset("lamp_post", true, 1.5, 12, 1.5, PALETTE.bark, true),
	-- GDD assets not yet in the registry: always greybox placeholders until imported.
	market_stall = asset("market_stall", false, 20, 12, 14, PALETTE.roofRed, true),
	forge_smithy = asset("forge_smithy", false, 20, 14, 16, PALETTE.stone, true),
	tailor_tent = asset("tailor_tent", false, 18, 14, 18, PALETTE.birchBark, true),
	windmill = asset("windmill", false, 20, 40, 20, PALETTE.birchBark, true),
	notice_board = asset("notice_board", false, 10, 10, 2, PALETTE.uiWood, true),
	well = asset("well", false, 8, 8, 8, PALETTE.stone, true),
	lumber_lectern = asset("lumber_lectern", false, 3, 5, 3, PALETTE.uiWood, true),
	zone_gate = asset("zone_gate", false, 18, 14, 2, PALETTE.uiWood, true),
	sell_cart = asset("sell_cart", false, 8, 6, 5, PALETTE.bark, true),
	signpost = asset("signpost", false, 2, 9, 2, PALETTE.uiWood, true),
	bridge_wood = asset("bridge_wood", false, 8, 1, 30, PALETTE.bark, true),
	picnic_table = asset("picnic_table", false, 8, 3, 6, PALETTE.bark, true),
	mushroom_ring = asset("mushroom_ring", false, 14, 2, 14, PALETTE.mapleRed, false),
	lookout_tower = asset("lookout_tower", false, 12, 30, 12, PALETTE.bark, true),
	log_cabin = asset("log_cabin", false, 20, 14, 16, PALETTE.bark, true),
	shrine_stones = asset("shrine_stones", false, 24, 8, 24, PALETTE.mapleGold, false),
	waterfall = asset("waterfall", false, 60, 30, 10, PALETTE.stone, true),
	mountain_backdrop = asset("mountain_backdrop", false, 270, 90, 60, PALETTE.stone, true),
}
ASSETS[ID.lamp].light = { range = 24, brightness = 1.5, color = { r = 255, g = 214, b = 150 } }

---------------------------------------------------------------------------------------------------
-- Zones (ground slabs, plaza, water)
---------------------------------------------------------------------------------------------------

local zones: { Zone } = {}

-- A ground slab whose top surface is at `top`, sunk to y = -1.
local function slab(
	name: string,
	kind: string,
	zoneId: number?,
	cx: number,
	cz: number,
	sx: number,
	sz: number,
	top: number,
	color: RGB,
	material: string
)
	table.insert(zones, {
		name = name,
		kind = kind,
		zoneId = zoneId,
		center = v(cx, (top - 1) / 2, cz),
		size = v(sx, top + 1, sz),
		color = color,
		material = material,
	})
end

local function water(name: string, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number)
	table.insert(zones, {
		name = name,
		kind = "water",
		center = v(cx, cy, cz),
		size = v(sx, sy, sz),
		color = PALETTE.water,
		material = "SmoothPlastic",
		canCollide = false,
		transparency = 0.15,
	})
end

-- Village hub: south-center (x -90..90, z 140..300).
slab("Village", "hub", nil, 0, 220, 180, 160, ELEVATION.village, PALETTE.grass, "Grass")
slab("Spawn Plaza", "area", nil, 0, 220, 60, 60, ELEVATION.plaza, PALETTE.stone, "Cobblestone")
-- Meadow Grove (zone 1): west, flat (x -350..-150, z 90..310).
slab("Meadow Grove", "zone", 1, -250, 200, 200, 220, ELEVATION.meadow, PALETTE.grass, "Grass")
-- Birch Hollow (zone 2): north-west, raised plateau (x -340..-140, z -200..0).
slab("Birch Hollow", "zone", 2, -240, -100, 200, 200, ELEVATION.birch, PALETTE.birchLeaves, "Grass")
-- Pine Ridge (zone 3): east hill (x 150..350, z 0..240) with a snowy summit step in its north-east.
slab("Pine Ridge", "zone", 3, 250, 120, 200, 240, ELEVATION.pine, PALETTE.darkFoliage, "Grass")
-- Summit (x 272..348, z 4..80): inset from the ridge edges so the cliff faces never z-fight.
slab("Pine Ridge Summit", "area", 3, 310, 42, 76, 76, ELEVATION.pineSummit, PALETTE.cream, "Snow")
-- Maple Falls (zone 4): north, highest plateau (x -120..120, z -350..-150).
slab("Maple Falls", "zone", 4, 0, -250, 240, 200, ELEVATION.maple, PALETTE.mapleGold, "Grass")

-- Water (non-collidable, purely visual).
water("Village Pond", 60, 0.1, 160, 30, 0.4, 24)
water("Valley River", 60, 0, 0, 16, 0.3, 300) -- from the Maple Falls cliff down to the village pond
water("River Falls", 60, 10.2, -149.4, 14, 20, 0.8) -- sheet on the Maple Falls south cliff face
water("Birch Stream", -240, 3.9, -100, 12, 0.4, 200)
water("Maple Pond", 0, 19.9, -310, 50, 0.4, 30)
water("Maple Waterfall", 0, 35, -337.4, 16, 30, 0.8)

---------------------------------------------------------------------------------------------------
-- Paths and ramps (dirt trails, >= 12 studs wide between areas)
---------------------------------------------------------------------------------------------------

local paths: { Path } = {}

local function path(name: string, from: Vec3, to: Vec3, width: number, lamps: boolean)
	local entry: Path = { name = name, from = from, to = to, width = width, color = PALETTE.dirt }
	entry.lamps = lamps
	table.insert(paths, entry)
end

local P = PATH_LIFT
local vil = ELEVATION.village + P
local val = ELEVATION.valley + 0.4
-- Village -> Meadow Grove (west), continues to the old well.
path("Path_Meadow", v(-30, vil, 220), v(-240, vil, 220), 14, true)
-- Village -> Maple Falls (north) with the long ramp up the plateau.
path("Path_North", v(0, vil, 190), v(0, val, -60), 14, true)
path("Ramp_Maple", v(0, val, -60), v(0, ELEVATION.maple + P, -146), 14, false)
path("Trail_Maple", v(0, ELEVATION.maple + P, -146), v(0, ELEVATION.maple + P, -290), 10, true)
-- Branch off the north path -> Birch Hollow (north-west).
path("Path_Birch", v(0, val, 120), v(-180, val, 46), 14, true)
path("Ramp_Birch", v(-180, val, 46), v(-180, ELEVATION.birch + P, -2), 14, false)
path("Trail_Birch_N", v(-180, ELEVATION.birch + P, -2), v(-180, ELEVATION.birch + P, -100), 10, true)
path("Trail_Birch_W", v(-180, ELEVATION.birch + P, -100), v(-300, ELEVATION.birch + P, -100), 10, true)
-- Village -> Pine Ridge (east hill).
path("Path_Pine", v(30, vil, 200), v(112, val, 200), 14, true)
path("Ramp_Pine", v(112, val, 200), v(156, ELEVATION.pine + P, 200), 14, false)
path("Trail_Pine_E", v(156, ELEVATION.pine + P, 200), v(250, ELEVATION.pine + P, 200), 10, true)
path("Trail_Pine_N", v(250, ELEVATION.pine + P, 200), v(250, ELEVATION.pine + P, 120), 10, true)
path("Ramp_PineSummit", v(300, ELEVATION.pine + P, 118), v(300, ELEVATION.pineSummit + P, 78), 10, false)

---------------------------------------------------------------------------------------------------
-- Props
---------------------------------------------------------------------------------------------------

local props: { Prop } = {}

local function prop(
	assetId: string,
	zone: string,
	x: number,
	y: number,
	z: number,
	rotationY: number?,
	extra: {
		scale: number?,
		tags: { string }?,
		attributes: { [string]: string | number | boolean }?,
	}?
)
	local entry: Prop = { assetId = assetId, position = v(x, y, z), rotationY = rotationY or 0, zone = zone }
	if extra then
		entry.scale = extra.scale
		entry.tags = extra.tags
		entry.attributes = extra.attributes
	end
	table.insert(props, entry)
end

-- Deterministic pseudo-random value in [-1, 1] (no math.random, so the layout never changes).
local function hash(i: number, salt: number): number
	return ((i * 7919 + salt * 104729) % 1000) / 500 - 1
end

-- Round to one decimal so positions stay readable.
local function r1(n: number): number
	return math.floor(n * 10 + 0.5) / 10
end

local treeSerial = 0
local function plant(
	assetId: string,
	zone: string,
	zoneId: number,
	treeType: string,
	x: number,
	y: number,
	z: number,
	isAncient: boolean
)
	treeSerial += 1
	prop(assetId, zone, x, y, z, (treeSerial * 137) % 360, {
		scale = if isAncient then 2.5 else nil,
		tags = { "Tree" },
		attributes = { TreeType = treeType, ZoneId = zoneId, IsAncient = isAncient },
	})
end

-- Ancient Trees use the base asset at 2.5x scale (GDD) until tree_ancient_* assets are imported.
local function ancient(assetId: string, zone: string, zoneId: number, treeType: string, pos: Vec3)
	plant(assetId, zone, zoneId, treeType, pos.x, pos.y, pos.z, true)
end

-- A cols x rows grid of trees starting at (x0, z0), TREE_SPACING apart, with a small stable jitter.
local function cluster(
	assetId: string,
	zone: string,
	zoneId: number,
	treeType: string,
	x0: number,
	z0: number,
	cols: number,
	rows: number,
	y: number
)
	for r = 0, rows - 1 do
		for c = 0, cols - 1 do
			local n = treeSerial + 1
			local x = r1(x0 + c * TREE_SPACING + hash(n, 1) * TREE_JITTER)
			local z = r1(z0 + r * TREE_SPACING + hash(n, 2) * TREE_JITTER)
			plant(assetId, zone, zoneId, treeType, x, y, z, false)
		end
	end
end

-- Village -------------------------------------------------------------------------------------------
local VY = ELEVATION.village
local PY = ELEVATION.plaza
prop("well", "Village", 0, PY, 214)
prop("notice_board", "Village", 22, PY, 200, 0, { tags = { "NoticeBoard" } })
prop("lumber_lectern", "Village", -22, PY, 200, 0, { tags = { "Lectern" } })
prop("market_stall", "Village", 32, VY, 170, 180, {
	tags = { "SellPoint" },
	attributes = { SellPointId = "market" },
})
prop("forge_smithy", "Village", -55, VY, 188, 90, { tags = { "ShopForge" } })
prop("tailor_tent", "Village", 58, VY, 240, -90, { tags = { "ShopTent" } })
prop("windmill", "Village", -62, VY, 280, 0)
prop("bridge_wood", "Village", 60, VY, 160, 0)
prop(ID.crate, "Village", 18, VY, 182, 15)
prop(ID.crate, "Village", 46, VY, 182, 40)
prop(ID.crate, "Village", 46, VY + 3, 182, 10)
prop(ID.crate, "Village", -42, VY, 180, 0)
-- Place one asset at each { x, z } in `spots`, with stable varied rotations.
local function scatter(assetId: string, zone: string, y: number, spots: { { number } }, salt: number)
	for i, c in spots do
		prop(assetId, zone, c[1], y, c[2], (i * salt) % 360)
	end
end

-- Cottages: { x, z, rotationY }.
local COTTAGES = { { -72, 165, 90 }, { -72, 250, 95 }, { -25, 284, 180 }, { 25, 284, 185 }, { 78, 268, -90 } }
for _, c in COTTAGES do
	prop(ID.cottage, "Village", c[1], VY, c[2], c[3])
end
prop(ID.cottage, "Village", -30, VY, 158, 0)
-- Lamps at the plaza corners.
for _, c in { { -34, 186 }, { 34, 186 }, { -34, 254 }, { 34, 254 } } do
	prop(ID.lamp, "Village", c[1], VY, c[2], 0)
end
-- South fence line (8-stud segments).
for x = -84, 84, 8 do
	prop(ID.fence, "Village", x, VY, 297, 0)
end
-- Flower beds / hedges.
scatter(ID.bush, "Village", VY, { { -86, 145 }, { 86, 145 }, { -86, 292 }, { 86, 292 } }, 47)
scatter(ID.bush, "Village", VY, { { -40, 262 }, { 40, 262 }, { 75, 180 } }, 53)

-- Meadow Grove (zone 1): 30 Oak + 1 Ancient Oak --------------------------------------------------
local MY = ELEVATION.meadow
cluster(ID.oak, "Meadow Grove", 1, "Oak", -335, 105, 5, 2, MY)
cluster(ID.oak, "Meadow Grove", 1, "Oak", -335, 280, 5, 2, MY)
cluster(ID.oak, "Meadow Grove", 1, "Oak", -225, 105, 5, 2, MY)
ancient(ID.oak, "Meadow Grove", 1, "Oak", v(-310, MY, 200))
prop("well", "Meadow Grove", -255, MY, 236) -- old stone well
prop("picnic_table", "Meadow Grove", -220, MY, 248, 20)
prop("signpost", "Meadow Grove", -165, MY, 232, 90, { tags = { "Signpost" }, attributes = { ZoneId = 1 } })
scatter(ID.bush, "Meadow Grove", MY, { { -200, 160 }, { -280, 160 }, { -190, 280 } }, 61)
scatter(ID.bush, "Meadow Grove", MY, { { -230, 290 }, { -170, 300 }, { -340, 240 } }, 67)
prop(ID.rock, "Meadow Grove", -270, MY, 250, 30)

-- Birch Hollow (zone 2): 30 Birch + 1 Ancient Birch ---------------------------------------------
local BY = ELEVATION.birch
cluster(ID.birch, "Birch Hollow", 2, "Birch", -160, -190, 2, 5, BY)
cluster(ID.birch, "Birch Hollow", 2, "Birch", -330, -190, 5, 2, BY)
cluster(ID.birch, "Birch Hollow", 2, "Birch", -330, -60, 5, 2, BY)
ancient(ID.birch, "Birch Hollow", 2, "Birch", v(-300, BY, -125))
prop("zone_gate", "Birch Hollow", -180, BY, -8, 0, { tags = { "ZoneGate" }, attributes = { ZoneId = 2 } })
prop("sell_cart", "Birch Hollow", -160, BY, -16, 0, {
	tags = { "SellPoint" },
	attributes = { SellPointId = "cart_2" },
})
prop("signpost", "Birch Hollow", -200, BY, -16, 0, { tags = { "Signpost" }, attributes = { ZoneId = 2 } })
prop("bridge_wood", "Birch Hollow", -240, BY, -100, 90) -- footbridge over the stream
prop("mushroom_ring", "Birch Hollow", -205, BY, -45)
scatter(ID.rock, "Birch Hollow", BY, { { -150, -20 }, { -215, -170 }, { -270, -140 }, { -335, -100 } }, 73)
scatter(ID.bush, "Birch Hollow", BY, { { -205, -80 }, { -260, -20 }, { -320, -20 }, { -255, -180 } }, 53)

-- Pine Ridge (zone 3): 32 Pine + 2 Ancient Pines -------------------------------------------------
local PRY = ELEVATION.pine
cluster(ID.pine, "Pine Ridge", 3, "Pine", 185, 15, 4, 2, PRY)
cluster(ID.pine, "Pine Ridge", 3, "Pine", 185, 100, 4, 2, PRY)
cluster(ID.pine, "Pine Ridge", 3, "Pine", 275, 140, 4, 2, PRY)
cluster(ID.pine, "Pine Ridge", 3, "Pine", 275, 205, 4, 2, PRY)
ancient(ID.pine, "Pine Ridge", 3, "Pine", v(250, PRY, 62))
ancient(ID.pine, "Pine Ridge", 3, "Pine", v(335, PRY, 118))
prop("zone_gate", "Pine Ridge", 162, PRY, 200, 90, { tags = { "ZoneGate" }, attributes = { ZoneId = 3 } })
prop("sell_cart", "Pine Ridge", 172, PRY, 218, 90, {
	tags = { "SellPoint" },
	attributes = { SellPointId = "cart_3" },
})
prop("signpost", "Pine Ridge", 172, PRY, 182, 90, { tags = { "Signpost" }, attributes = { ZoneId = 3 } })
prop("log_cabin", "Pine Ridge", 215, PRY, 165, 180)
prop("lookout_tower", "Pine Ridge", 320, ELEVATION.pineSummit, 30, 0)
scatter(ID.rock, "Pine Ridge", PRY, { { 165, 60 }, { 230, 140 }, { 340, 180 } }, 89)
scatter(ID.rock, "Pine Ridge", PRY, { { 200, 230 }, { 260, 20 }, { 340, 230 } }, 97)
prop(ID.rock, "Pine Ridge", 285, ELEVATION.pineSummit, 15, 45)

-- Maple Falls (zone 4): 28 Golden Maple + 2 Ancient Maples ---------------------------------------
local MFY = ELEVATION.maple
cluster(ID.maple, "Maple Falls", 4, "Maple", -105, -320, 4, 2, MFY)
cluster(ID.maple, "Maple Falls", 4, "Maple", 60, -320, 4, 2, MFY)
cluster(ID.maple, "Maple Falls", 4, "Maple", -105, -205, 3, 2, MFY)
cluster(ID.maple, "Maple Falls", 4, "Maple", 75, -205, 3, 2, MFY)
ancient(ID.maple, "Maple Falls", 4, "Maple", v(-50, MFY, -255))
ancient(ID.maple, "Maple Falls", 4, "Maple", v(50, MFY, -255))
prop("zone_gate", "Maple Falls", 0, MFY, -156, 0, { tags = { "ZoneGate" }, attributes = { ZoneId = 4 } })
prop("sell_cart", "Maple Falls", 18, MFY, -166, 0, {
	tags = { "SellPoint" },
	attributes = { SellPointId = "cart_4" },
})
prop("signpost", "Maple Falls", -18, MFY, -166, 0, { tags = { "Signpost" }, attributes = { ZoneId = 4 } })
prop("shrine_stones", "Maple Falls", 0, MFY, -255, 0)
prop("waterfall", "Maple Falls", 0, MFY, -343, 0)
scatter(ID.rock, "Maple Falls", MFY, { { -30, -330 }, { 30, -330 }, { -110, -260 }, { 110, -260 } }, 67)
scatter(ID.bush, "Maple Falls", MFY, { { -40, -180 }, { 40, -180 }, { -35, -300 }, { 35, -300 } }, 41)

-- Top surface of the highest walkable slab under (x, z); the valley floor elsewhere.
local function groundAt(x: number, z: number): number
	local best = ELEVATION.valley
	for _, zone in zones do
		if zone.kind ~= "water" then
			local hx, hz = zone.size.x / 2, zone.size.z / 2
			if math.abs(x - zone.center.x) <= hx and math.abs(z - zone.center.z) <= hz then
				best = math.max(best, zone.center.y + zone.size.y / 2)
			end
		end
	end
	return best
end

-- Lamp posts every ~40 studs along flat paths, alternating sides.
local LAMP_SPACING = 40
for _, p in paths do
	if p.lamps then
		local dx, dz = p.to.x - p.from.x, p.to.z - p.from.z
		local len = math.sqrt(dx * dx + dz * dz)
		local ux, uz = dx / len, dz / len
		local offset = p.width / 2 + 2
		local count = math.floor(len / LAMP_SPACING)
		for i = 0, count - 1 do
			local d = (i + 0.5) * LAMP_SPACING
			local side = if i % 2 == 0 then 1 else -1
			local x = r1(p.from.x + ux * d - uz * offset * side)
			local z = r1(p.from.z + uz * d + ux * offset * side)
			prop(ID.lamp, "Paths", x, groundAt(x, z), z, 0)
		end
	end
end

-- Mountain backdrop ring just outside the boundary walls.
for i = -1, 1 do
	prop("mountain_backdrop", "Backdrop", i * 270, 0, -430, 0)
	prop("mountain_backdrop", "Backdrop", i * 270, 0, 430, 180)
	prop("mountain_backdrop", "Backdrop", 430, 0, i * 270, 90)
	prop("mountain_backdrop", "Backdrop", -430, 0, i * 270, -90)
end

---------------------------------------------------------------------------------------------------

return {
	version = 1,
	size = v(800, 160, 800), -- playable footprint (x, z) and boundary wall height (y)
	spawn = v(0, 0.9, 240), -- SpawnLocation center (12 x 1 x 12) on the Spawn Plaza
	spawnSize = v(12, 1, 12),
	ground = { thickness = 4, color = PALETTE.darkFoliage, material = "Grass" },
	boundary = { thickness = 4, transparency = 1 },
	lighting = {
		technology = "ShadowMap", -- not script-settable on live servers; builder tries and warns
		clockTime = 16.5, -- warm late afternoon
		geographicLatitude = 35,
		brightness = 2.2,
		globalShadows = true,
		ambient = { r = 120, g = 108, b = 96 },
		outdoorAmbient = { r = 150, g = 135, b = 120 },
		colorShiftTop = { r = 255, g = 214, b = 160 },
		colorShiftBottom = { r = 0, g = 0, b = 0 },
		environmentDiffuseScale = 0.4,
		environmentSpecularScale = 0.1,
		exposureCompensation = 0.1,
		fogColor = { r = 240, g = 222, b = 196 },
		fogStart = 300,
		fogEnd = 1100,
	},
	palette = PALETTE,
	elevation = ELEVATION,
	assets = ASSETS,
	zones = zones,
	paths = paths,
	props = props,
	groundAt = groundAt, -- pure helper, handy for tests and future placement tools
}
