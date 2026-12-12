local ChopRules = require("../src/shared/Logic/ChopRules")
local GoalRules = require("../src/shared/Logic/GoalRules")
local HelpingHands = require("../src/shared/Logic/HelpingHands")
local InventoryMath = require("../src/shared/Logic/InventoryMath")
local LumberLogRules = require("../src/shared/Logic/LumberLogRules")
local NumberFormat = require("../src/shared/Logic/NumberFormat")
local ProfileSchema = require("../src/shared/Logic/ProfileSchema")
local SellMath = require("../src/shared/Logic/SellMath")
local ShopRules = require("../src/shared/Logic/ShopRules")
local TreeState = require("../src/shared/Logic/TreeState")
local ZoneRules = require("../src/shared/Logic/ZoneRules")

local function newProfile(overrides)
	local profile = ProfileSchema.reconcile({})
	for k, v in overrides or {} do
		profile[k] = v
	end
	return profile
end

return function()
	describe("ProfileSchema", function()
		it("reconcile deep-fills defaults without sharing tables with DEFAULTS", function()
			local data = ProfileSchema.reconcile({})
			expect(data.coins.Coins).to.equal(0)
			expect(data.backpack.Oak).to.equal(0)
			expect(data.zonesUnlocked["1"]).to.equal(true)
			expect(data.backpack == ProfileSchema.DEFAULTS.backpack).to.equal(false)
			data.backpack.Oak = 5
			expect(ProfileSchema.DEFAULTS.backpack.Oak).to.equal(0)
		end)
		it("reconcile keeps nested table identity and existing values (mutates in place)", function()
			local backpack = { Oak = 7 }
			local data = { backpack = backpack, coins = { Coins = 42 }, axeTier = 3 }
			local out = ProfileSchema.reconcile(data)
			expect(out == data).to.equal(true)
			expect(data.backpack == backpack).to.equal(true)
			expect(backpack.Oak).to.equal(7)
			expect(backpack.Birch).to.equal(0)
			expect(data.coins.Coins).to.equal(42)
			expect(data.axeTier).to.equal(3)
		end)
		it("reconcile repairs malformed values", function()
			local data = ProfileSchema.reconcile({
				coins = "lots",
				axeTier = 2.5,
				backpackTier = -1,
				backpack = { Oak = 0 / 0, Pine = -4 },
				titleEquipped = 12,
			})
			expect(data.coins.Coins).to.equal(0)
			expect(data.axeTier).to.equal(1)
			expect(data.backpackTier).to.equal(1)
			expect(data.backpack.Oak).to.equal(0)
			expect(data.backpack.Pine).to.equal(0)
			expect(data.titleEquipped).to.equal(nil)
		end)
		it("DEFAULTS are frozen", function()
			expect(function()
				ProfileSchema.DEFAULTS.backpack.Oak = 1
			end).to.throw()
		end)
		it("migrate is a no-op at the current version", function()
			local data, applied = ProfileSchema.migrate({ version = 1 })
			expect(applied).to.equal(0)
			expect(data.version).to.equal(1)
		end)
		it("migrate walks the ladder in place and errors on a gap", function()
			local steps = {
				{
					from = 2,
					to = 3,
					fn = function(d)
						d.c = true
					end,
				},
				{
					from = 1,
					to = 2,
					fn = function(d)
						d.b = true
					end,
				},
			}
			local data = { version = 1 }
			local out, applied = ProfileSchema.migrate(data, steps, 3)
			expect(out == data).to.equal(true)
			expect(applied).to.equal(2)
			expect(data.version).to.equal(3)
			expect(data.b and data.c).to.equal(true)
			expect(function()
				ProfileSchema.migrate({ version = 1 }, {}, 2)
			end).to.throw()
		end)
	end)

	describe("HelpingHands", function()
		it("counts only contributors inside the window", function()
			local helpers = HelpingHands.activeHelpers({ [1] = 10, [2] = 7, [3] = 4.9 }, 10, 5)
			expect(#helpers).to.equal(2)
			expect(helpers[1]).to.equal(1)
			expect(helpers[2]).to.equal(2)
		end)
		it("gives +25 % rounded down, minimum +1 when base >= 2, only with 2+ helpers", function()
			expect(HelpingHands.bonus(8, 1)).to.equal(0)
			expect(HelpingHands.bonus(8, 2)).to.equal(2)
			expect(HelpingHands.bonus(2, 2)).to.equal(1)
			expect(HelpingHands.bonus(1, 3)).to.equal(0)
			expect(HelpingHands.bonus(25, 4)).to.equal(6)
		end)
	end)

	describe("ChopRules", function()
		local oak = { zoneId = 1, treeType = "Oak", isAncient = false, isStump = false }
		local pine = { zoneId = 3, treeType = "Pine", isAncient = false, isStump = false }
		it("allows a fresh player to chop Meadow oaks", function()
			expect(ChopRules.canChop(newProfile(), oak)).to.equal(true)
		end)
		it("rejects stumps, locked zones, weak axes and unknown trees with reason keys", function()
			local _, stump = ChopRules.canChop(
				newProfile(),
				{ zoneId = 1, treeType = "Oak", isAncient = false, isStump = true }
			)
			expect(stump).to.equal("TreeStump")
			local _, locked = ChopRules.canChop(newProfile(), pine)
			expect(locked).to.equal("ZoneLocked")
			local profile = newProfile()
			profile.zonesUnlocked["3"] = true
			local _, axe = ChopRules.canChop(profile, pine)
			expect(axe).to.equal("NeedsAxe")
			profile.axeTier = 3
			expect(ChopRules.canChop(profile, pine)).to.equal(true)
			local _, unknown = ChopRules.canChop(
				profile,
				{ zoneId = 9, treeType = "Oak", isAncient = false, isStump = false }
			)
			expect(unknown).to.equal("UnknownTree")
		end)
		it("computes wood per chop with ancient multiplier and Helping Hands", function()
			expect(ChopRules.woodForChop(1, false, 1)).to.equal(1)
			expect(ChopRules.woodForChop(4, false, 1)).to.equal(8)
			expect(ChopRules.woodForChop(4, false, 2)).to.equal(10)
			expect(ChopRules.woodForChop(1, true, 1)).to.equal(3)
			expect(ChopRules.woodForChop(1, true, 2)).to.equal(4)
		end)
		it("derives chop counts and respawn times from TreeConfig", function()
			expect(ChopRules.chopCount("Oak", false)).to.equal(5)
			expect(ChopRules.chopCount("Maple", true)).to.equal(42)
			expect(ChopRules.respawnTime("Birch", false)).to.equal(20)
			expect(ChopRules.respawnTime("Birch", true)).to.equal(90)
			expect(ChopRules.maxDistance()).to.equal(12)
		end)
	end)

	describe("TreeState", function()
		it("counts down, fells at zero and reports every contributor", function()
			local state = TreeState.new("Oak", 1, false)
			expect(state.remaining).to.equal(5)
			TreeState.chop(state, 1, 0, 5)
			TreeState.chop(state, 2, 1, 5)
			TreeState.chop(state, 1, 2, 5)
			TreeState.chop(state, 1, 3, 5)
			local last = TreeState.chop(state, 1, 20, 5)
			expect(last.felled).to.equal(true)
			expect(last.remaining).to.equal(0)
			expect(#last.fellers).to.equal(2)
			expect(#last.helpers).to.equal(1) -- player 2 chopped 19 s ago: no bonus on the last hit
			expect(state.isStump).to.equal(true)
			expect(TreeState.chop(state, 1, 21, 5)).to.equal(nil)
		end)
		it("reports two helpers inside the window and respawns to full", function()
			local state = TreeState.new("Birch", 2, false)
			TreeState.chop(state, 1, 0, 5)
			local result = TreeState.chop(state, 2, 1, 5)
			expect(#result.helpers).to.equal(2)
			TreeState.respawn(state)
			expect(state.remaining).to.equal(7)
			expect(state.isStump).to.equal(false)
			expect(next(state.contributors)).to.equal(nil)
		end)
	end)

	describe("InventoryMath", function()
		it("clamps grants to remaining capacity using Currency", function()
			local backpack = { Oak = 0, Birch = 0 }
			expect(InventoryMath.addClamped(backpack, "Oak", 25, 30)).to.equal(25)
			expect(InventoryMath.addClamped(backpack, "Birch", 10, 30)).to.equal(5)
			expect(InventoryMath.addClamped(backpack, "Oak", 3, 30)).to.equal(0)
			expect(InventoryMath.total(backpack)).to.equal(30)
			expect(InventoryMath.isFull(backpack, 30)).to.equal(true)
			expect(InventoryMath.fillRatio(backpack, 60)).to.equal(0.5)
		end)
		it("detects the 80 % crossing once", function()
			expect(InventoryMath.crossed(20, 24, 30, 0.8)).to.equal(true)
			expect(InventoryMath.crossed(24, 26, 30, 0.8)).to.equal(false)
		end)
		it("empties in place and returns what was removed", function()
			local backpack = { Oak = 4, Birch = 0, Pine = 2 }
			local removed = InventoryMath.empty(backpack)
			expect(removed.Oak).to.equal(4)
			expect(removed.Pine).to.equal(2)
			expect(removed.Birch).to.equal(nil)
			expect(InventoryMath.total(backpack)).to.equal(0)
		end)
		it("reads capacity from BackpackConfig", function()
			expect(InventoryMath.capacity(1)).to.equal(30)
			expect(InventoryMath.capacity(5)).to.equal(1500)
		end)
	end)

	describe("SellMath", function()
		it("pays the floored sum times the multiplier", function()
			local values = SellMath.sellValues()
			expect(SellMath.payout({ Oak = 30 }, values, 1)).to.equal(30)
			expect(SellMath.payout({ Oak = 10, Birch = 5, Pine = 1 }, values, 1)).to.equal(33)
			expect(SellMath.payout({ Birch = 7 }, values, 0.8)).to.equal(16)
			expect(SellMath.payout({}, values, 1)).to.equal(0)
		end)
	end)

	describe("ShopRules", function()
		it("only sells the next tier when affordable", function()
			expect(ShopRules.canBuy("axe", 1, 2, 100)).to.equal(true)
			local _, poor = ShopRules.canBuy("axe", 1, 2, 99)
			expect(poor).to.equal("NotEnoughCoins")
			local _, skip = ShopRules.canBuy("axe", 1, 3, 1e6)
			expect(skip).to.equal("WrongTier")
			local _, owned = ShopRules.canBuy("backpack", 3, 3, 1e6)
			expect(owned).to.equal("AlreadyOwned")
			local _, unknown = ShopRules.canBuy("axe", 6, 7, 1e9)
			expect(unknown).to.equal("UnknownItem")
			local _, kind = ShopRules.canBuy("hat", 1, 2, 1e9)
			expect(kind).to.equal("UnknownItem")
			expect(ShopRules.price("backpack", 2)).to.equal(250)
		end)
	end)

	describe("ZoneRules", function()
		it("requires the previous zone, the axe tier and the coins", function()
			local profile = newProfile()
			profile.coins.Coins = 1e6
			local _, skip = ZoneRules.canUnlock(profile, 3)
			expect(skip).to.equal("ZoneLocked")
			local _, axe = ZoneRules.canUnlock(profile, 2)
			expect(axe).to.equal("NeedsAxe")
			profile.axeTier = 2
			expect(ZoneRules.canUnlock(profile, 2)).to.equal(true)
			profile.coins.Coins = 999
			local _, poor = ZoneRules.canUnlock(profile, 2)
			expect(poor).to.equal("NotEnoughCoins")
			ZoneRules.grant(profile, 2)
			expect(profile.zonesUnlocked["2"]).to.equal(true)
			local _, again = ZoneRules.canUnlock(profile, 2)
			expect(again).to.equal("AlreadyUnlocked")
			local _, unknown = ZoneRules.canUnlock(profile, 9)
			expect(unknown).to.equal("UnknownZone")
			local ids = ZoneRules.unlockedIds(profile)
			expect(#ids).to.equal(2)
			expect(ids[2]).to.equal(2)
		end)
	end)

	describe("LumberLogRules", function()
		it("builds 12 title ids and detects crossed milestones", function()
			expect(#LumberLogRules.TITLE_IDS).to.equal(12)
			expect(LumberLogRules.title("oak_100").name).to.equal("Oak Friend")
			local crossed = LumberLogRules.newMilestones({ Oak = 99 }, { Oak = 1000 })
			expect(#crossed).to.equal(2)
			expect(crossed[1]).to.equal("oak_100")
			expect(crossed[2]).to.equal("oak_1000")
			expect(#LumberLogRules.newMilestones({ Oak = 100 }, { Oak = 150 })).to.equal(0)
		end)
		it("knows which titles are earned", function()
			local wood = { Oak = 150, Birch = 0, Pine = 10000, Maple = 0 }
			expect(#LumberLogRules.earnedTitles(wood)).to.equal(4)
			expect(LumberLogRules.isEarned(wood, "pine_10000")).to.equal(true)
			expect(LumberLogRules.isEarned(wood, "maple_100")).to.equal(false)
			expect(LumberLogRules.isEarned(wood, "nope")).to.equal(false)
			expect(LumberLogRules.totalWood(wood)).to.equal(10150)
		end)
	end)

	describe("GoalRules", function()
		it("picks the cheapest unaffordable next item", function()
			local profile = newProfile()
			profile.coins.Coins = 40
			local goal = GoalRules.nextGoal(profile)
			expect(goal.kind).to.equal("axe")
			expect(goal.price).to.equal(100)
			expect(goal.progress).to.equal(0.4)
			profile.coins.Coins = 150 -- axe (100) affordable; backpack (250) is next
			expect(GoalRules.nextGoal(profile).kind).to.equal("backpack")
		end)
		it("falls back to the cheapest affordable item, then nil when all is owned", function()
			local profile = newProfile()
			profile.coins.Coins = 1e9
			expect(GoalRules.nextGoal(profile).price).to.equal(100)
			profile.axeTier = 6
			profile.backpackTier = 5
			for i = 1, 4 do
				profile.zonesUnlocked[tostring(i)] = true
			end
			expect(GoalRules.nextGoal(profile)).to.equal(nil)
		end)
	end)

	describe("NumberFormat", function()
		it("abbreviates with one floored decimal", function()
			expect(NumberFormat.abbreviate(0)).to.equal("0")
			expect(NumberFormat.abbreviate(950)).to.equal("950")
			expect(NumberFormat.abbreviate(1000)).to.equal("1K")
			expect(NumberFormat.abbreviate(1234)).to.equal("1.2K")
			expect(NumberFormat.abbreviate(999999)).to.equal("999.9K")
			expect(NumberFormat.abbreviate(3400000)).to.equal("3.4M")
			expect(NumberFormat.abbreviate(-1500)).to.equal("-1.5K")
			expect(NumberFormat.abbreviate(0 / 0)).to.equal("0")
		end)
	end)
end
