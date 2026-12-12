--!strict
-- Profile schema v1: defaults, deep reconcile and the migration ladder. Pure: runs under Lune.
-- Both reconcile and migrate mutate `data` IN PLACE (SafeDataStore caches and saves the same table).
local ProfileSchema = {}

export type Profile = {
	version: number,
	coins: { [string]: number },
	axeTier: number,
	backpackTier: number,
	backpack: { [string]: number },
	zonesUnlocked: { [string]: boolean },
	lifetimeWood: { [string]: number },
	titleEquipped: string?,
	tutorialDone: boolean,
}

export type Migration = { from: number, to: number, fn: (data: { [string]: any }) -> () }

ProfileSchema.CURRENT_VERSION = 1

local function deepFreeze<T>(t: T): T
	for _, v in t :: any do
		if type(v) == "table" and not table.isfrozen(v) then
			deepFreeze(v)
		end
	end
	return table.freeze(t :: any) :: any
end

local function deepCopy(value: any): any
	if type(value) ~= "table" then
		return value
	end
	local out = {}
	for k, v in value do
		out[k] = deepCopy(v)
	end
	return out
end

ProfileSchema.DEFAULTS = deepFreeze({
	version = 1,
	coins = { Coins = 0 },
	axeTier = 1,
	backpackTier = 1,
	backpack = { Oak = 0, Birch = 0, Pine = 0, Maple = 0 },
	-- String keys: sparse numeric keys do not serialize reliably to DataStore JSON.
	zonesUnlocked = { ["1"] = true },
	lifetimeWood = { Oak = 0, Birch = 0, Pine = 0, Maple = 0 },
	tutorialDone = false,
})

-- v1 has no steps. Append { from = n, to = n + 1, fn = function(data) ... end } for future versions.
ProfileSchema.MIGRATIONS = {} :: { Migration }

local function isFiniteNonNegative(value: any): boolean
	return type(value) == "number" and value == value and value >= 0 and value ~= math.huge
end

local function fill(data: { [any]: any }, defaults: { [any]: any })
	for key, default in defaults do
		local current = data[key]
		if current == nil or type(current) ~= type(default) then
			data[key] = deepCopy(default)
		elseif type(default) == "table" then
			fill(current, default)
		elseif type(default) == "number" and not isFiniteNonNegative(current) then
			data[key] = default
		end
	end
end

-- Deep-fills missing or malformed keys from DEFAULTS. Never replaces a valid nested table.
function ProfileSchema.reconcile(data: { [string]: any }, defaults: { [string]: any }?): { [string]: any }
	fill(data, defaults or ProfileSchema.DEFAULTS)
	-- Tiers must be whole numbers >= 1.
	for _, key in { "axeTier", "backpackTier" } do
		local tier = data[key]
		if type(tier) ~= "number" or tier < 1 or tier % 1 ~= 0 then
			data[key] = 1
		end
	end
	if data.titleEquipped ~= nil and type(data.titleEquipped) ~= "string" then
		data.titleEquipped = nil
	end
	data.zonesUnlocked["1"] = true
	return data
end

-- Applies migration steps while data.version < target. Returns data and the number of steps applied.
-- Errors on a gap in the ladder so a broken migration never silently ships.
function ProfileSchema.migrate(
	data: { [string]: any },
	steps: { Migration }?,
	target: number?
): ({ [string]: any }, number)
	local ladder = steps or ProfileSchema.MIGRATIONS
	local goal = target or ProfileSchema.CURRENT_VERSION
	if type(data.version) ~= "number" then
		data.version = 1
	end
	local applied = 0
	while data.version < goal do
		local step: Migration? = nil
		for _, candidate in ladder do
			if candidate.from == data.version then
				step = candidate
				break
			end
		end
		if not step then
			error(`no migration from profile version {data.version}`)
		end
		step.fn(data)
		data.version = step.to
		applied += 1
	end
	return data, applied
end

ProfileSchema.deepCopy = deepCopy

return ProfileSchema
