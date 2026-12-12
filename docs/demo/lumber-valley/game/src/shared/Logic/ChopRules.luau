--!strict
-- Chop eligibility and wood amounts (GDD M1). Pure. Distance is measured by ChopService.
local AxeConfig = require("../Config/AxeConfig")
local EconomyConfig = require("../Config/EconomyConfig")
local TreeConfig = require("../Config/TreeConfig")
local ZoneConfig = require("../Config/ZoneConfig")
local HelpingHands = require("./HelpingHands")
local ZoneRules = require("./ZoneRules")

local ChopRules = {}

export type TreeInfo = { zoneId: number, treeType: string, isAncient: boolean, isStump: boolean }

function ChopRules.requiredAxe(zoneId: number): number
	local zone = ZoneConfig.zones[zoneId]
	return if zone then zone.requiredAxe else math.huge
end

function ChopRules.maxDistance(): number
	return EconomyConfig.chopRange + EconomyConfig.rangeTolerance
end

-- Returns ok, reasonKey. Reason keys: UnknownTree, TreeStump, ZoneLocked, NeedsAxe.
function ChopRules.canChop(profile: any, tree: TreeInfo): (boolean, string?)
	if TreeConfig.types[tree.treeType] == nil or ZoneConfig.zones[tree.zoneId] == nil then
		return false, "UnknownTree"
	end
	if tree.isStump then
		return false, "TreeStump"
	end
	if not ZoneRules.isUnlocked(profile, tree.zoneId) then
		return false, "ZoneLocked"
	end
	if profile.axeTier < ChopRules.requiredAxe(tree.zoneId) then
		return false, "NeedsAxe"
	end
	return true, nil
end

function ChopRules.baseWood(axeTier: number, isAncient: boolean): number
	local axe = AxeConfig.tiers[axeTier] or AxeConfig.tiers[1]
	return axe.woodPerChop * (if isAncient then TreeConfig.ancient.woodMultiplier else 1)
end

-- Wood for one chop, including the Helping Hands bonus when `helpers` >= 2.
function ChopRules.woodForChop(axeTier: number, isAncient: boolean, helpers: number): number
	local base = ChopRules.baseWood(axeTier, isAncient)
	return base + HelpingHands.bonus(base, helpers)
end

function ChopRules.chopCount(treeType: string, isAncient: boolean): number
	local info = TreeConfig.types[treeType]
	local count = if info then info.chopCount else 1
	return count * (if isAncient then TreeConfig.ancient.chopMultiplier else 1)
end

function ChopRules.respawnTime(treeType: string, isAncient: boolean): number
	if isAncient then
		return TreeConfig.ancient.respawn
	end
	local info = TreeConfig.types[treeType]
	return if info then info.respawn else 15
end

return ChopRules
