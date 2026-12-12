--!strict
-- Read-only view helpers over ClientState (the server-sent profile mirror). The UI only ever DISPLAYS these
-- values; nothing here is sent to the server. All purchases send tier / zone intents and the server decides.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Logic = Shared:WaitForChild("Logic")
local InventoryMath = require(Logic:WaitForChild("InventoryMath")) :: any
local ClientState = require(script.Parent.Parent:WaitForChild("State"):WaitForChild("ClientState")) :: any

local Profile = {}

Profile.state = ClientState

local function num(value: any, default: number): number
	return if type(value) == "number" and value == value then value else default
end

local function wallet(key: string): { [string]: number }
	local value = ClientState.get(key)
	return if type(value) == "table" then value else {}
end

function Profile.coins(): number
	return num(wallet("coins").Coins, 0)
end

function Profile.axeTier(): number
	return num(ClientState.get("axeTier"), 1)
end

function Profile.backpackTier(): number
	return num(ClientState.get("backpackTier"), 1)
end

function Profile.backpack(): { [string]: number }
	return wallet("backpack")
end

function Profile.lifetimeWood(): { [string]: number }
	return wallet("lifetimeWood")
end

function Profile.capacity(): number
	return InventoryMath.capacity(Profile.backpackTier())
end

function Profile.backpackTotal(): number
	return InventoryMath.total(Profile.backpack())
end

-- A profile-shaped table for the pure Shared/Logic modules (GoalRules, ZoneRules ...).
function Profile.snapshot(): any
	local zones = ClientState.get("zonesUnlocked")
	return {
		coins = { Coins = Profile.coins() },
		axeTier = Profile.axeTier(),
		backpackTier = Profile.backpackTier(),
		backpack = Profile.backpack(),
		zonesUnlocked = if type(zones) == "table" then zones else { ["1"] = true },
		lifetimeWood = Profile.lifetimeWood(),
		titleEquipped = ClientState.get("titleEquipped"),
		tutorialDone = ClientState.get("tutorialDone") == true,
	}
end

-- Calls fn(changedKeys) on every StateUpdate, and once immediately if the profile is already loaded.
function Profile.observe(fn: ({ [string]: boolean }) -> ())
	ClientState.start()
	ClientState.changed:Connect(fn)
	if ClientState.isLoaded() then
		task.spawn(fn, {
			coins = true,
			axeTier = true,
			backpackTier = true,
			backpack = true,
			zonesUnlocked = true,
			lifetimeWood = true,
			titleEquipped = true,
			tutorialDone = true,
		})
	end
end

function Profile.remote(name: string): RemoteEvent
	return ReplicatedStorage:WaitForChild("Remotes"):WaitForChild(name) :: RemoteEvent
end

return Profile
