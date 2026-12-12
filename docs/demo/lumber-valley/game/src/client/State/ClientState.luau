--!strict
-- ClientState: read-only mirror of the local profile, fed by StateUpdate (full snapshot on join, then deltas).
-- Not a controller. Call ClientState.start() from any controller's Start(); it is idempotent.
-- `false` in a delta means the key was cleared (e.g. titleEquipped = nil).
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local ClientState = {}

local data: { [string]: any } = {}
local changedEvent = Instance.new("BindableEvent")
local started = false
local loaded = false

ClientState.changed = changedEvent.Event -- fires with { [key] = true } for the keys that changed

local NILLABLE = { titleEquipped = true }

function ClientState.start()
	if started then
		return
	end
	started = true
	local remote = ReplicatedStorage:WaitForChild("Remotes"):WaitForChild("StateUpdate") :: RemoteEvent
	remote.OnClientEvent:Connect(function(delta: any)
		if type(delta) ~= "table" then
			return
		end
		local keys = {}
		for key, value in delta do
			if type(key) == "string" then
				data[key] = if value == false and NILLABLE[key] then nil else value
				keys[key] = true
			end
		end
		loaded = true
		changedEvent:Fire(keys)
	end)
end

function ClientState.get(key: string): any
	return data[key]
end

function ClientState.isLoaded(): boolean
	return loaded
end

function ClientState.isZoneUnlocked(zoneId: number): boolean
	local zones = data.zonesUnlocked
	return type(zones) == "table" and zones[tostring(zoneId)] == true
end

return ClientState
