--!strict
-- Helping Hands co-op bonus (GDD M6). Pure.
local EconomyConfig = require("../Config/EconomyConfig")

local HelpingHands = {}

-- contributors: { [userId] = lastChopTime }. Returns the userIds that chopped within `window` seconds,
-- sorted ascending for deterministic output.
function HelpingHands.activeHelpers(
	contributors: { [number]: number },
	now: number,
	window: number?
): { number }
	local limit = window or EconomyConfig.helpingHandsWindow
	local active = {}
	for userId, at in contributors do
		if now - at <= limit then
			table.insert(active, userId)
		end
	end
	table.sort(active)
	return active
end

function HelpingHands.isActive(helperCount: number): boolean
	return helperCount >= EconomyConfig.helpingHandsMinPlayers
end

-- Extra wood on top of `base` when the bonus is active: +25 % rounded down, minimum +1 when base >= 2.
function HelpingHands.bonus(base: number, helperCount: number): number
	if not HelpingHands.isActive(helperCount) then
		return 0
	end
	local extra = math.floor(base * (EconomyConfig.helpingHandsMultiplier - 1))
	return math.max(extra, if base >= 2 then 1 else 0)
end

return HelpingHands
