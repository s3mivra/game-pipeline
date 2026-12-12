local AxeConfig = require("../src/shared/Config/AxeConfig")
local BackpackConfig = require("../src/shared/Config/BackpackConfig")
local EconomyConfig = require("../src/shared/Config/EconomyConfig")
local SellPoints = require("../src/shared/Config/SellPoints")
local TreeConfig = require("../src/shared/Config/TreeConfig")
local UIStrings = require("../src/shared/Config/UIStrings")
local ZoneConfig = require("../src/shared/Config/ZoneConfig")
local ProfileSchema = require("../src/shared/Logic/ProfileSchema")
local Remotes = require("../src/shared/Net/Remotes")
local WorldLayout = require("../src/shared/WorldLayout")

local function assertMonotonic(list, field)
	for i = 2, #list do
		if not (list[i][field] > list[i - 1][field]) then
			error(`{field} not increasing at tier {i}`)
		end
	end
end

return function()
	describe("AxeConfig", function()
		it("has 6 tiers with ids matching their index and a free starter", function()
			expect(#AxeConfig.tiers).to.equal(6)
			expect(AxeConfig.maxTier).to.equal(6)
			for i, axe in AxeConfig.tiers do
				expect(axe.id).to.equal(i)
			end
			expect(AxeConfig.tiers[1].cost).to.equal(0)
		end)
		it("matches the GDD numbers and increases monotonically", function()
			assertMonotonic(AxeConfig.tiers, "woodPerChop")
			assertMonotonic(AxeConfig.tiers, "cost")
			expect(AxeConfig.tiers[2].cost).to.equal(100)
			expect(AxeConfig.tiers[6].woodPerChop).to.equal(25)
			expect(AxeConfig.tiers[6].cost).to.equal(60000)
		end)
	end)

	describe("BackpackConfig", function()
		it("has 5 increasing tiers with a free Satchel of 30", function()
			expect(#BackpackConfig.tiers).to.equal(5)
			for i, pack in BackpackConfig.tiers do
				expect(pack.id).to.equal(i)
			end
			expect(BackpackConfig.tiers[1].capacity).to.equal(30)
			expect(BackpackConfig.tiers[1].cost).to.equal(0)
			assertMonotonic(BackpackConfig.tiers, "capacity")
			assertMonotonic(BackpackConfig.tiers, "cost")
		end)
	end)

	describe("ZoneConfig", function()
		it("has 4 zones with valid axe requirements, tree types and sell carts", function()
			expect(#ZoneConfig.zones).to.equal(4)
			expect(ZoneConfig.zones[1].unlockCost).to.equal(0)
			assertMonotonic(ZoneConfig.zones, "unlockCost")
			for i, zone in ZoneConfig.zones do
				expect(zone.id).to.equal(i)
				expect(AxeConfig.tiers[zone.requiredAxe] ~= nil).to.equal(true)
				expect(TreeConfig.types[zone.treeType] ~= nil).to.equal(true)
				if i > 1 then
					local cart = SellPoints.points[zone.sellCartId]
					expect(cart ~= nil).to.equal(true)
					expect(cart.zoneId).to.equal(i)
				end
			end
		end)
	end)

	describe("TreeConfig", function()
		it("lists every wood type in order with one title per milestone", function()
			local count = 0
			for _ in TreeConfig.types do
				count += 1
			end
			expect(count).to.equal(#TreeConfig.order)
			for _, woodType in TreeConfig.order do
				local info = TreeConfig.types[woodType]
				expect(info ~= nil).to.equal(true)
				expect(#info.titles).to.equal(#info.milestones)
				expect(info.chopCount > 0).to.equal(true)
			end
			expect(TreeConfig.ancient.chopMultiplier).to.equal(3)
			expect(TreeConfig.ancient.respawn).to.equal(90)
		end)
	end)

	describe("SellPoints", function()
		it("ids match the points table; market pays 100 %, carts pay the cart multiplier", function()
			for _, id in SellPoints.ids do
				expect(SellPoints.points[id].id).to.equal(id)
				expect(#id <= 16).to.equal(true)
			end
			expect(SellPoints.points.market.multiplier).to.equal(1)
			for _, id in { "cart_2", "cart_3", "cart_4" } do
				expect(SellPoints.points[id].multiplier).to.equal(EconomyConfig.cartMultiplier)
			end
		end)
	end)

	describe("WorldLayout consistency", function()
		it("tags <= 130 trees whose TreeType matches their zone", function()
			local count = 0
			for _, prop in WorldLayout.props do
				if prop.tags and table.find(prop.tags, "Tree") then
					count += 1
					local zone = ZoneConfig.zones[prop.attributes.ZoneId]
					expect(zone ~= nil).to.equal(true)
					expect(prop.attributes.TreeType).to.equal(zone.treeType)
				end
			end
			expect(count > 0).to.equal(true)
			expect(count <= 130).to.equal(true)
		end)
		it("uses only known SellPointIds", function()
			for _, prop in WorldLayout.props do
				if prop.tags and table.find(prop.tags, "SellPoint") then
					expect(SellPoints.points[prop.attributes.SellPointId] ~= nil).to.equal(true)
				end
			end
		end)
	end)

	describe("Profile defaults", function()
		it("backpack and lifetimeWood cover every wood type", function()
			for _, woodType in TreeConfig.order do
				expect(ProfileSchema.DEFAULTS.backpack[woodType]).to.equal(0)
				expect(ProfileSchema.DEFAULTS.lifetimeWood[woodType]).to.equal(0)
			end
		end)
	end)

	describe("Remotes", function()
		it("declares rules and positive rates for every request", function()
			local count = 0
			for _, spec in Remotes.requests do
				count += 1
				expect(type(spec.rules)).to.equal("table")
				expect(spec.rate >= 1).to.equal(true)
				expect(spec.per > 0).to.equal(true)
			end
			expect(count).to.equal(8)
			expect(#Remotes.all).to.equal(13)
			expect(Remotes.requests.RequestChop.per).to.equal(EconomyConfig.chopInterval)
		end)
		it("every Notify key used by services has a string", function()
			local keys = { "BackpackFull", "BackpackAlmostFull", "NeedsAxe", "NotEnoughCoins", "ZoneLocked" }
			for _, key in
				{ "ZoneOpened", "Sold", "BoughtAxe", "BoughtBackpack", "TitleEarned", "FellingBonus" }
			do
				table.insert(keys, key)
			end
			for _, key in keys do
				expect(type(UIStrings[key])).to.equal("string")
			end
		end)
	end)
end
