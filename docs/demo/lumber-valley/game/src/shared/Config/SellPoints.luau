--!strict
-- Sell points. Ids match the `SellPointId` attribute on instances tagged `SellPoint` (WorldLayout).
-- `promptRange` is the ProximityPrompt MaxActivationDistance; the server allows `rangeTolerance` extra.
export type SellPoint = { id: string, name: string, multiplier: number, zoneId: number }

local points: { [string]: SellPoint } = {
	market = { id = "market", name = "Market Stall", multiplier = 1, zoneId = 1 },
	cart_2 = { id = "cart_2", name = "Birch Hollow Cart", multiplier = 0.8, zoneId = 2 },
	cart_3 = { id = "cart_3", name = "Pine Ridge Cart", multiplier = 0.8, zoneId = 3 },
	cart_4 = { id = "cart_4", name = "Maple Falls Cart", multiplier = 0.8, zoneId = 4 },
}

return table.freeze({
	tag = "SellPoint",
	ids = table.freeze({ "market", "cart_2", "cart_3", "cart_4" }),
	points = table.freeze(points),
	promptRange = 10,
	holdDuration = 0.5,
	rangeTolerance = 4,
})
