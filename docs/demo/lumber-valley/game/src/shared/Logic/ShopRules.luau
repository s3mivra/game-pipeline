--!strict
-- Axe / backpack purchase rules (GDD M4): next tier only, coins sufficient. Pure.
local AxeConfig = require("../Config/AxeConfig")
local BackpackConfig = require("../Config/BackpackConfig")

local ShopRules = {}

export type Kind = "axe" | "backpack"

local CATALOG: { [string]: { { id: number, name: string, cost: number } } } = {
	axe = AxeConfig.tiers,
	backpack = BackpackConfig.tiers,
}

function ShopRules.item(kind: string, tier: number): { id: number, name: string, cost: number }?
	local list = CATALOG[kind]
	return if list then list[tier] else nil
end

function ShopRules.price(kind: string, tier: number): number?
	local item = ShopRules.item(kind, tier)
	return if item then item.cost else nil
end

function ShopRules.maxTier(kind: string): number
	local list = CATALOG[kind]
	return if list then #list else 0
end

-- Returns ok, reasonKey. Reason keys: UnknownItem, AlreadyOwned, WrongTier, NotEnoughCoins.
function ShopRules.canBuy(
	kind: string,
	ownedTier: number,
	requestedTier: number,
	coins: number
): (boolean, string?)
	local item = ShopRules.item(kind, requestedTier)
	if not item then
		return false, "UnknownItem"
	end
	if requestedTier <= ownedTier then
		return false, "AlreadyOwned"
	end
	if requestedTier ~= ownedTier + 1 then
		return false, "WrongTier"
	end
	if coins < item.cost then
		return false, "NotEnoughCoins"
	end
	return true, nil
end

return ShopRules
