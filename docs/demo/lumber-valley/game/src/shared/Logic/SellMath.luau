--!strict
-- Sell payout (GDD M3): floor(sum(wood x sellValue) x multiplier). Pure.
local TreeConfig = require("../Config/TreeConfig")

local SellMath = {}

function SellMath.sellValues(): { [string]: number }
	local values = {}
	for woodType, info in TreeConfig.types do
		values[woodType] = info.sellValue
	end
	return values
end

function SellMath.payout(
	backpack: { [string]: number },
	sellValues: { [string]: number },
	multiplier: number
): number
	local sum = 0
	for woodType, amount in backpack do
		sum += amount * (sellValues[woodType] or 0)
	end
	return math.max(0, math.floor(sum * multiplier))
end

return SellMath
