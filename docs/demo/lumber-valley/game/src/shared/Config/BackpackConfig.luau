--!strict
-- Backpack tiers (GDD Player Progression, table 2). Capacity is in wood units of any type.
-- `assetName` is looked up under ServerStorage.Assets.Backpacks by ShopService.
export type Backpack = { id: number, name: string, capacity: number, cost: number, assetName: string }

local tiers: { Backpack } = {
	{ id = 1, name = "Satchel", capacity = 30, cost = 0, assetName = "backpack_satchel" },
	{ id = 2, name = "Canvas Pack", capacity = 80, cost = 250, assetName = "backpack_canvas" },
	{ id = 3, name = "Woodsman Pack", capacity = 200, cost = 1500, assetName = "backpack_woodsman" },
	{ id = 4, name = "Log Rack", capacity = 500, cost = 8000, assetName = "backpack_lograck" },
	{ id = 5, name = "Giant Log Rack", capacity = 1500, cost = 40000, assetName = "backpack_giant_lograck" },
}

return table.freeze({ tiers = table.freeze(tiers), maxTier = #tiers })
