--!strict
-- Lumber Log milestones and titles (GDD Rewards). Pure. Title ids look like "oak_100".
local TreeConfig = require("../Config/TreeConfig")

local LumberLogRules = {}

export type Title = { id: string, name: string, woodType: string, threshold: number }

local titles: { Title } = {}
local byId: { [string]: Title } = {}
local ids: { string } = {}

for _, woodType in TreeConfig.order do
	local info = TreeConfig.types[woodType]
	for i, threshold in info.milestones do
		local title: Title = {
			id = `{string.lower(woodType)}_{threshold}`,
			name = info.titles[i] or `{woodType} {threshold}`,
			woodType = woodType,
			threshold = threshold,
		}
		table.insert(titles, title)
		table.insert(ids, title.id)
		byId[title.id] = title
	end
end

LumberLogRules.TITLES = table.freeze(titles)
LumberLogRules.TITLE_IDS = table.freeze(ids)

function LumberLogRules.title(titleId: string): Title?
	return byId[titleId]
end

function LumberLogRules.earnedTitles(lifetimeWood: { [string]: number }): { string }
	local earned = {}
	for _, title in titles do
		if (lifetimeWood[title.woodType] or 0) >= title.threshold then
			table.insert(earned, title.id)
		end
	end
	return earned
end

function LumberLogRules.isEarned(lifetimeWood: { [string]: number }, titleId: string): boolean
	local title = byId[titleId]
	return title ~= nil and (lifetimeWood[title.woodType] or 0) >= title.threshold
end

-- Titles whose threshold was crossed between two lifetime-wood snapshots.
function LumberLogRules.newMilestones(before: { [string]: number }, after: { [string]: number }): { string }
	local crossed = {}
	for _, title in titles do
		local a, b = before[title.woodType] or 0, after[title.woodType] or 0
		if a < title.threshold and b >= title.threshold then
			table.insert(crossed, title.id)
		end
	end
	return crossed
end

function LumberLogRules.totalWood(lifetimeWood: { [string]: number }): number
	local sum = 0
	for _, amount in lifetimeWood do
		sum += amount
	end
	return sum
end

return LumberLogRules
