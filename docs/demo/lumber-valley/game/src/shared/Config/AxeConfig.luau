--!strict
-- Axe tiers (GDD Player Progression, table 1). Data only: tune numbers here, never in code.
-- `assetName` is looked up under ServerStorage.Assets.Axes by ShopService.
export type Axe = { id: number, name: string, woodPerChop: number, cost: number, assetName: string }

local tiers: { Axe } = {
	{ id = 1, name = "Rusty Axe", woodPerChop = 1, cost = 0, assetName = "axe_rusty" },
	{ id = 2, name = "Copper Axe", woodPerChop = 2, cost = 100, assetName = "axe_copper" },
	{ id = 3, name = "Iron Axe", woodPerChop = 4, cost = 600, assetName = "axe_iron" },
	{ id = 4, name = "Steel Axe", woodPerChop = 8, cost = 3000, assetName = "axe_steel" },
	{ id = 5, name = "Golden Axe", woodPerChop = 15, cost = 15000, assetName = "axe_golden" },
	{ id = 6, name = "Crystal Axe", woodPerChop = 25, cost = 60000, assetName = "axe_crystal" },
}

return table.freeze({ tiers = table.freeze(tiers), maxTier = #tiers })
