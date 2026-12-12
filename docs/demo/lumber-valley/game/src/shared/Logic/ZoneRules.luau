--!strict
-- Zone ownership and unlock rules (GDD M5). Pure. Profiles store zones with string keys ("1".."4").
local ZoneConfig = require("../Config/ZoneConfig")

local ZoneRules = {}

function ZoneRules.key(zoneId: number): string
	return tostring(zoneId)
end

function ZoneRules.zone(zoneId: number): ZoneConfig.Zone?
	return ZoneConfig.zones[zoneId]
end

function ZoneRules.isUnlocked(profile: any, zoneId: number): boolean
	return profile.zonesUnlocked[ZoneRules.key(zoneId)] == true
end

function ZoneRules.unlockedIds(profile: any): { number }
	local ids = {}
	for key, owned in profile.zonesUnlocked do
		local id = tonumber(key)
		if owned == true and id then
			table.insert(ids, id)
		end
	end
	table.sort(ids)
	return ids
end

-- Returns ok, reasonKey. Reason keys: UnknownZone, AlreadyUnlocked, ZoneLocked, NeedsAxe, NotEnoughCoins.
function ZoneRules.canUnlock(profile: any, zoneId: number): (boolean, string?)
	local zone = ZoneRules.zone(zoneId)
	if not zone then
		return false, "UnknownZone"
	end
	if ZoneRules.isUnlocked(profile, zoneId) then
		return false, "AlreadyUnlocked"
	end
	if zoneId > 1 and not ZoneRules.isUnlocked(profile, zoneId - 1) then
		return false, "ZoneLocked"
	end
	if profile.axeTier < zone.requiredAxe then
		return false, "NeedsAxe"
	end
	if (profile.coins.Coins or 0) < zone.unlockCost then
		return false, "NotEnoughCoins"
	end
	return true, nil
end

-- Marks the zone owned in place. Call only after the coins were spent.
function ZoneRules.grant(profile: any, zoneId: number)
	profile.zonesUnlocked[ZoneRules.key(zoneId)] = true
end

return ZoneRules
