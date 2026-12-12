--!strict
-- ServerNet: binds Shared/Net/Remotes rules to StudioCore.RemoteGuard (one guard per remote), forgets
-- buckets on leave, and provides FireClient helpers including per-Heartbeat batching.
-- Not a service: the bootstrap does not auto-start Server/Modules.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Remotes = require(Shared:WaitForChild("Net"):WaitForChild("Remotes")) :: any
local StudioCore = require(Shared:WaitForChild("StudioCore")) :: any
local RemoteGuard = StudioCore.RemoteGuard

local ServerNet = {}

local guards: { [string]: any } = {}
local cleanupConnected = false
-- pending[remoteName][player] = { item, ... }
local pending: { [string]: { [Player]: { any } } } = {}
local flushScheduled = false

local function folder(): Instance
	return ReplicatedStorage:WaitForChild(Remotes.folderName)
end

function ServerNet.remote(name: string): RemoteEvent
	return folder():WaitForChild(name) :: RemoteEvent
end

local function ensureCleanup()
	if cleanupConnected then
		return
	end
	cleanupConnected = true
	Players.PlayerRemoving:Connect(function(player)
		for _, guard in guards do
			guard:forget(player.UserId)
		end
		for _, byPlayer in pending do
			byPlayer[player] = nil
		end
	end)
end

local function guardFor(name: string): any
	local guard = guards[name]
	if not guard then
		local spec = Remotes.requests[name]
		assert(spec, `unknown request remote {name}`)
		guard = RemoteGuard.new({ rate = spec.rate, per = spec.per })
		guards[name] = guard
		ensureCleanup()
	end
	return guard
end

-- Connects a C->S remote. The handler only runs for payloads that pass the RemoteGuard rules and rate.
function ServerNet.bind(name: string, handler: (Player, ...any) -> ())
	local spec = Remotes.requests[name]
	assert(spec, `unknown request remote {name}`)
	local guard = guardFor(name)
	ServerNet.remote(name).OnServerEvent:Connect(guard:wrap(spec.rules, handler))
end

-- Consumes a token from the named remote's rate bucket. Used by ProximityPrompt paths so prompts and
-- remotes share one limit.
function ServerNet.allow(name: string, player: Player): boolean
	return guardFor(name):allow(player.UserId)
end

function ServerNet.fire(name: string, player: Player, payload: any)
	if player.Parent then
		ServerNet.remote(name):FireClient(player, payload)
	end
end

function ServerNet.fireAll(name: string, payload: any)
	ServerNet.remote(name):FireAllClients(payload)
end

function ServerNet.notify(player: Player, key: string, params: { [string]: any }?)
	ServerNet.fire("Notify", player, { key = key, params = params or {} })
end

function ServerNet.rootPart(player: Player): BasePart?
	local character = player.Character
	if not character then
		return nil
	end
	local humanoid = character:FindFirstChildOfClass("Humanoid")
	if not humanoid or humanoid.Health <= 0 then
		return nil
	end
	local root = character:FindFirstChild("HumanoidRootPart")
	return if root and root:IsA("BasePart") then root else nil
end

function ServerNet.playersNear(position: Vector3, radius: number): { Player }
	local near = {}
	for _, player in Players:GetPlayers() do
		local root = ServerNet.rootPart(player)
		if root and (root.Position - position).Magnitude <= radius then
			table.insert(near, player)
		end
	end
	return near
end

function ServerNet.fireNear(name: string, position: Vector3, radius: number, payload: any)
	local remote = ServerNet.remote(name)
	for _, player in ServerNet.playersNear(position, radius) do
		remote:FireClient(player, payload)
	end
end

local function flush()
	flushScheduled = false
	local batch = pending
	pending = {}
	for name, byPlayer in batch do
		local remote = ServerNet.remote(name)
		for player, items in byPlayer do
			if player.Parent then
				remote:FireClient(player, items)
			end
		end
	end
end

-- Queues `item` for `player`; all items queued this frame are sent as one array on the next Heartbeat.
-- One-shot Heartbeat connection: nothing runs on frames with no traffic.
function ServerNet.queue(name: string, player: Player, item: any)
	local byPlayer = pending[name]
	if not byPlayer then
		byPlayer = {}
		pending[name] = byPlayer
	end
	local items = byPlayer[player]
	if not items then
		items = {}
		byPlayer[player] = items
	end
	table.insert(items, item)
	if not flushScheduled then
		flushScheduled = true
		RunService.Heartbeat:Once(flush)
	end
end

function ServerNet.queueNear(name: string, position: Vector3, radius: number, item: any)
	for _, player in ServerNet.playersNear(position, radius) do
		ServerNet.queue(name, player, item)
	end
end

return ServerNet
