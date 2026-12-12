local WorldLayout = require("../src/shared/WorldLayout")

local function isPlain(value: any, depth: number): boolean
	local t = type(value)
	if t == "number" or t == "string" or t == "boolean" or t == "function" then
		return true
	end
	if t ~= "table" or depth > 8 then
		return false
	end
	for k, child in value do
		if not isPlain(k, depth + 1) or not isPlain(child, depth + 1) then
			return false
		end
	end
	return true
end

local function zoneByName(name: string)
	for _, zone in WorldLayout.zones do
		if zone.name == name then
			return zone
		end
	end
	return nil
end

local function inside(zone, x: number, z: number): boolean
	local dx, dz = math.abs(x - zone.center.x), math.abs(z - zone.center.z)
	return dx <= zone.size.x / 2 and dz <= zone.size.z / 2
end

local function trees()
	local list = {}
	for _, p in WorldLayout.props do
		if p.tags and table.find(p.tags, "Tree") then
			table.insert(list, p)
		end
	end
	return list
end

return function()
	describe("WorldLayout", function()
		it("is plain data (numbers, strings, booleans, tables)", function()
			expect(isPlain(WorldLayout, 0)).to.equal(true)
		end)

		it("has map size, spawn and lighting", function()
			expect(WorldLayout.size.x).to.equal(800)
			expect(WorldLayout.size.z).to.equal(800)
			expect(type(WorldLayout.lighting.clockTime)).to.equal("number")
			local plaza = zoneByName("Spawn Plaza")
			expect(plaza ~= nil).to.equal(true)
			expect(inside(plaza, WorldLayout.spawn.x, WorldLayout.spawn.z)).to.equal(true)
		end)

		it("places the GDD tree counts per zone (126 total, <= 130)", function()
			local expected = {
				["Meadow Grove"] = { normal = 30, ancient = 1 },
				["Birch Hollow"] = { normal = 30, ancient = 1 },
				["Pine Ridge"] = { normal = 32, ancient = 2 },
				["Maple Falls"] = { normal = 28, ancient = 2 },
			}
			local counts = {}
			local all = trees()
			for _, t in all do
				counts[t.zone] = counts[t.zone] or { normal = 0, ancient = 0 }
				local key = if t.attributes.IsAncient then "ancient" else "normal"
				counts[t.zone][key] += 1
			end
			for zone, want in expected do
				expect(counts[zone].normal).to.equal(want.normal)
				expect(counts[zone].ancient).to.equal(want.ancient)
			end
			expect(#all).to.equal(126)
		end)

		it("keeps every tree inside its zone, on its ground, with matching ZoneId", function()
			for _, t in trees() do
				local zone = zoneByName(t.zone)
				expect(zone ~= nil).to.equal(true)
				expect(inside(zone, t.position.x, t.position.z)).to.equal(true)
				expect(t.attributes.ZoneId).to.equal(zone.zoneId)
				local ground = WorldLayout.groundAt(t.position.x, t.position.z)
				expect(math.abs(ground - t.position.y) < 1e-6).to.equal(true)
			end
		end)

		it("keeps trees at least 12 studs apart", function()
			local all = trees()
			for i = 1, #all do
				for j = i + 1, #all do
					local a, b = all[i].position, all[j].position
					local d = math.sqrt((a.x - b.x) ^ 2 + (a.z - b.z) ^ 2)
					if d < 12 then
						error(`trees {i} and {j} are {d} studs apart`)
					end
				end
			end
		end)

		it("gives every prop a known asset and keeps play props inside the map", function()
			local hx, hz = WorldLayout.size.x / 2, WorldLayout.size.z / 2
			for _, p in WorldLayout.props do
				expect(WorldLayout.assets[p.assetId] ~= nil).to.equal(true)
				expect(type(p.rotationY)).to.equal("number")
				if p.zone ~= "Backdrop" then
					expect(math.abs(p.position.x) <= hx and math.abs(p.position.z) <= hz).to.equal(true)
				end
			end
		end)

		it("tags one gate per locked zone and every sell point id", function()
			local gates, sellPoints = {}, {}
			for _, p in WorldLayout.props do
				if p.tags and table.find(p.tags, "ZoneGate") then
					gates[p.attributes.ZoneId] = true
				end
				if p.tags and table.find(p.tags, "SellPoint") then
					sellPoints[p.attributes.SellPointId] = true
				end
			end
			for _, id in { 2, 3, 4 } do
				expect(gates[id]).to.equal(true)
			end
			for _, id in { "market", "cart_2", "cart_3", "cart_4" } do
				expect(sellPoints[id]).to.equal(true)
			end
		end)
	end)
end
