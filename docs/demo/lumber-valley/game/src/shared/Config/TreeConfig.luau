--!strict
-- Per wood type tree tuning (GDD zone table) plus Ancient Tree multipliers.
-- `titles` are the Lumber Log milestone name-tag titles, one per entry of `milestones`.
export type RGB = { r: number, g: number, b: number }
export type TreeType = {
	chopCount: number,
	sellValue: number,
	respawn: number,
	chipColor: RGB,
	milestones: { number },
	titles: { string },
	stumpAsset: string,
}

local MILESTONES = table.freeze({ 100, 1000, 10000 })

local types: { [string]: TreeType } = {
	Oak = {
		chopCount = 5,
		sellValue = 1,
		respawn = 15,
		chipColor = { r = 122, g = 78, b = 45 },
		milestones = MILESTONES,
		titles = { "Oak Friend", "Oak Expert", "Oak Legend" },
		stumpAsset = "stump_oak",
	},
	Birch = {
		chopCount = 7,
		sellValue = 3,
		respawn = 20,
		chipColor = { r = 237, g = 230, b = 218 },
		milestones = MILESTONES,
		titles = { "Birch Buddy", "Birch Expert", "Birch Legend" },
		stumpAsset = "stump_birch",
	},
	Pine = {
		chopCount = 10,
		sellValue = 8,
		respawn = 25,
		chipColor = { r = 196, g = 150, b = 98 },
		milestones = MILESTONES,
		titles = { "Pine Pro", "Pine Expert", "Pine Legend" },
		stumpAsset = "stump_pine",
	},
	Maple = {
		chopCount = 14,
		sellValue = 20,
		respawn = 30,
		chipColor = { r = 242, g = 165, b = 65 },
		milestones = MILESTONES,
		titles = { "Maple Master", "Maple Expert", "Maple Legend" },
		stumpAsset = "stump_maple",
	},
}

return table.freeze({
	-- Stable display / iteration order.
	order = table.freeze({ "Oak", "Birch", "Pine", "Maple" }),
	types = table.freeze(types),
	ancient = table.freeze({ chopMultiplier = 3, woodMultiplier = 3, respawn = 90 }),
})
