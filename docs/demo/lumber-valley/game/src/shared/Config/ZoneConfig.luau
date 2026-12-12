--!strict
-- Forest zones (GDD Player Progression, table 3). Zone ids match the `ZoneId` attribute set by WorldLayout.
export type Zone = {
	id: number,
	name: string,
	unlockCost: number,
	requiredAxe: number,
	treeType: string,
	sellCartId: string?,
}

local zones: { Zone } = {
	{ id = 1, name = "Meadow Grove", unlockCost = 0, requiredAxe = 1, treeType = "Oak" },
	{
		id = 2,
		name = "Birch Hollow",
		unlockCost = 1000,
		requiredAxe = 2,
		treeType = "Birch",
		sellCartId = "cart_2",
	},
	{
		id = 3,
		name = "Pine Ridge",
		unlockCost = 8000,
		requiredAxe = 3,
		treeType = "Pine",
		sellCartId = "cart_3",
	},
	{
		id = 4,
		name = "Maple Falls",
		unlockCost = 50000,
		requiredAxe = 4,
		treeType = "Maple",
		sellCartId = "cart_4",
	},
}

return table.freeze({
	zones = table.freeze(zones),
	maxZone = #zones,
	-- CollectionService tag of the village SpawnLocation (teleport-home target).
	villageSpawnTag = "VillageSpawn",
})
