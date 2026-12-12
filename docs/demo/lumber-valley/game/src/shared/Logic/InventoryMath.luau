--!strict
-- Backpack math (GDD M2). The backpack is a StudioCore.Currency wallet keyed by wood type. Pure.
local BackpackConfig = require("../Config/BackpackConfig")
local Currency = require("../StudioCore/Currency")

local InventoryMath = {}

function InventoryMath.capacity(backpackTier: number): number
	local tier = BackpackConfig.tiers[backpackTier] or BackpackConfig.tiers[1]
	return tier.capacity
end

function InventoryMath.total(backpack: Currency.Wallet): number
	local sum = 0
	for _, amount in backpack do
		sum += amount
	end
	return sum
end

-- Adds up to `amount` wood, clamped to the remaining capacity. Returns the amount actually granted.
function InventoryMath.addClamped(
	backpack: Currency.Wallet,
	woodType: string,
	amount: number,
	capacity: number
): number
	local space = math.max(0, capacity - InventoryMath.total(backpack))
	local granted = math.min(math.floor(amount), space)
	if granted <= 0 then
		return 0
	end
	Currency.add(backpack, woodType, granted)
	return granted
end

function InventoryMath.isFull(backpack: Currency.Wallet, capacity: number): boolean
	return InventoryMath.total(backpack) >= capacity
end

function InventoryMath.fillRatio(backpack: Currency.Wallet, capacity: number): number
	if capacity <= 0 then
		return 1
	end
	return math.clamp(InventoryMath.total(backpack) / capacity, 0, 1)
end

-- True when a fill change crosses `ratio` upward (used for the one-shot "almost full" toast).
function InventoryMath.crossed(
	beforeTotal: number,
	afterTotal: number,
	capacity: number,
	ratio: number
): boolean
	local threshold = capacity * ratio
	return beforeTotal < threshold and afterTotal >= threshold
end

-- Empties the wallet in place (keys are kept at 0). Returns the removed amounts per type.
function InventoryMath.empty(backpack: Currency.Wallet): { [string]: number }
	local removed = {}
	for woodType, amount in backpack do
		if amount > 0 and Currency.spend(backpack, woodType, amount) then
			removed[woodType] = amount
		end
	end
	return removed
end

return InventoryMath
