--!strict
-- Next Goal tracker (GDD pillar 2): the cheapest next item the player cannot yet afford. Pure.
local AxeConfig = require("../Config/AxeConfig")
local BackpackConfig = require("../Config/BackpackConfig")
local ZoneConfig = require("../Config/ZoneConfig")
local ZoneRules = require("./ZoneRules")

local GoalRules = {}

export type Goal = { kind: string, id: number, name: string, price: number, progress: number }

local function candidates(profile: any): { Goal }
	local list: { Goal } = {}
	local coins = profile.coins.Coins or 0
	local function push(kind: string, item: { id: number, name: string }, price: number)
		local progress = if price <= 0 then 1 else math.clamp(coins / price, 0, 1)
		table.insert(
			list,
			{ kind = kind, id = item.id, name = item.name, price = price, progress = progress }
		)
	end
	local axe = AxeConfig.tiers[profile.axeTier + 1]
	if axe then
		push("axe", axe, axe.cost)
	end
	local pack = BackpackConfig.tiers[profile.backpackTier + 1]
	if pack then
		push("backpack", pack, pack.cost)
	end
	for _, zone in ZoneConfig.zones do
		if not ZoneRules.isUnlocked(profile, zone.id) then
			push("zone", zone, zone.unlockCost)
			break
		end
	end
	return list
end

-- Returns nil when everything is owned. If every next item is affordable, returns the cheapest one.
function GoalRules.nextGoal(profile: any): Goal?
	local coins = profile.coins.Coins or 0
	local best: Goal? = nil
	local cheapest: Goal? = nil
	for _, goal in candidates(profile) do
		if cheapest == nil or goal.price < cheapest.price then
			cheapest = goal
		end
		if goal.price > coins and (best == nil or goal.price < best.price) then
			best = goal
		end
	end
	return best or cheapest
end

return GoalRules
