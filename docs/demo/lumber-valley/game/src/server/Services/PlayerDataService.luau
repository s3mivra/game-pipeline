--!strict
-- PlayerDataService: owns the single SafeDataStore profile store.
-- Join: load + session-lock retry (3 x 5 s) -> kick on failure (never play on default data).
-- Then migrate + reconcile IN PLACE, leaderstats, full StateUpdate snapshot.
-- Staggered 120 s autosave (dirty only), save + release on leave, coalesced StateUpdate deltas per Heartbeat.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local ServerScriptService = game:GetService("ServerScriptService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local StudioCore = require(Shared:WaitForChild("StudioCore")) :: any
local ProfileSchema = require(Shared.Logic.ProfileSchema) :: any
local LumberLogRules = require(Shared.Logic.LumberLogRules) :: any
local EconomyConfig = require(Shared.Config.EconomyConfig) :: any
local UIStrings = require(Shared.Config.UIStrings) :: any
local ServerNet = require(ServerScriptService.Server.Modules.ServerNet) :: any

local STORE_NAME = "LumberValley_Profile_v1"
local LOAD_RETRIES = 3
local LOAD_RETRY_DELAY = 5
local WAIT_TIMEOUT = 30

local PlayerDataService = {}

type Profile = { [string]: any }

local store: any = nil
local profiles: { [Player]: Profile } = {}
local dirty: { [Player]: boolean } = {}
local deltas: { [Player]: { [string]: boolean } } = {}
local waiters: { [Player]: { thread } } = {}
local removingHooks: { (Player, Profile) -> () } = {}
local flushScheduled = false

local function resolveWaiters(player: Player, profile: Profile?)
	local list = waiters[player]
	waiters[player] = nil
	if list then
		for _, thread in list do
			if coroutine.status(thread) == "suspended" then
				task.spawn(thread, profile)
			end
		end
	end
end

local function updateLeaderstats(player: Player, profile: Profile)
	local stats = player:FindFirstChild("leaderstats")
	if not stats then
		return
	end
	local coins = stats:FindFirstChild("Coins") :: IntValue?
	local wood = stats:FindFirstChild("Total Wood") :: IntValue?
	if coins then
		coins.Value = profile.coins.Coins or 0
	end
	if wood then
		wood.Value = LumberLogRules.totalWood(profile.lifetimeWood)
	end
end

local function createLeaderstats(player: Player, profile: Profile)
	local stats = Instance.new("Folder")
	stats.Name = "leaderstats"
	for _, name in { "Coins", "Total Wood" } do
		local value = Instance.new("IntValue")
		value.Name = name
		value.Parent = stats
	end
	stats.Parent = player
	updateLeaderstats(player, profile)
end

-- StateUpdate payload values: nil is not representable in a table, so cleared keys are sent as `false`.
local function snapshot(profile: Profile, keys: { [string]: boolean }?): { [string]: any }
	local out = {}
	if keys then
		for key in keys do
			local value = profile[key]
			out[key] = if value == nil then false else value
		end
	else
		for key, value in profile do
			out[key] = value
		end
		out.titleEquipped = profile.titleEquipped or false
	end
	return out
end

local function flushDeltas()
	flushScheduled = false
	local batch = deltas
	deltas = {}
	for player, keys in batch do
		local profile = profiles[player]
		if profile then
			if keys.coins or keys.lifetimeWood then
				updateLeaderstats(player, profile)
			end
			ServerNet.fire("StateUpdate", player, snapshot(profile, keys))
		end
	end
end

local function autosaveLoop(player: Player, profile: Profile)
	local interval = EconomyConfig.autosaveInterval
	task.wait(math.random() * interval) -- spread DataStore budget across players
	while profiles[player] == profile do
		if dirty[player] then
			dirty[player] = false
			if not store:save(player.UserId) then
				dirty[player] = true
				warn(`[PlayerDataService] autosave failed for {player.UserId}`)
			end
		end
		task.wait(interval)
	end
end

local function onPlayerAdded(player: Player)
	local userId = player.UserId
	local data: Profile? = nil
	for attempt = 1, LOAD_RETRIES + 1 do
		data = store:load(userId)
		if data or not player.Parent then
			break
		end
		if attempt <= LOAD_RETRIES then
			task.wait(LOAD_RETRY_DELAY)
		end
	end
	if not player.Parent then
		if data then
			store:save(userId, true)
		end
		resolveWaiters(player, nil)
		return
	end
	if not data then
		resolveWaiters(player, nil)
		player:Kick(UIStrings.ProfileLoadFailed)
		return
	end
	local ok, err = pcall(function()
		ProfileSchema.migrate(data)
		ProfileSchema.reconcile(data)
	end)
	if not ok then
		-- Never play (or save) a profile we could not migrate: that would overwrite real progress.
		warn(`[PlayerDataService] migration failed for {userId}: {err}`)
		resolveWaiters(player, nil)
		player:Kick(UIStrings.ProfileLoadFailed)
		return
	end
	local profile = data :: Profile
	profiles[player] = profile
	dirty[player] = false
	createLeaderstats(player, profile)
	ServerNet.fire("StateUpdate", player, snapshot(profile, nil))
	resolveWaiters(player, profile)
	task.spawn(autosaveLoop, player, profile)
end

local function onPlayerRemoving(player: Player)
	local profile = profiles[player]
	resolveWaiters(player, nil)
	if not profile then
		return
	end
	for _, hook in removingHooks do
		local ok, err = pcall(hook, player, profile)
		if not ok then
			warn(`[PlayerDataService] removing hook failed: {err}`)
		end
	end
	profiles[player] = nil
	dirty[player] = nil
	deltas[player] = nil
	store:save(player.UserId, true)
end

function PlayerDataService:Start()
	store = StudioCore.SafeDataStore.new(STORE_NAME, ProfileSchema.DEFAULTS)
	Players.PlayerAdded:Connect(onPlayerAdded)
	Players.PlayerRemoving:Connect(onPlayerRemoving)
	for _, player in Players:GetPlayers() do
		task.spawn(onPlayerAdded, player)
	end
end

-- Returns the loaded profile or nil. Mutate it in place only, then call markDirty.
function PlayerDataService.getProfile(player: Player): Profile?
	return profiles[player]
end

-- Yields up to 30 s for the profile. Returns nil if the player left or loading failed.
function PlayerDataService.waitForProfile(player: Player): Profile?
	local profile = profiles[player]
	if profile or not player.Parent then
		return profile
	end
	local thread = coroutine.running()
	local list = waiters[player]
	if not list then
		list = {}
		waiters[player] = list
	end
	table.insert(list, thread)
	task.delay(WAIT_TIMEOUT, function()
		local current = waiters[player]
		local index = current and table.find(current, thread)
		if current and index then
			table.remove(current, index)
			task.spawn(thread, nil)
		end
	end)
	return coroutine.yield()
end

-- Marks a top-level profile key as changed: schedules a save and one StateUpdate delta next Heartbeat.
function PlayerDataService.markDirty(player: Player, key: string)
	if not profiles[player] then
		return
	end
	dirty[player] = true
	local keys = deltas[player]
	if not keys then
		keys = {}
		deltas[player] = keys
	end
	keys[key] = true
	if not flushScheduled then
		flushScheduled = true
		RunService.Heartbeat:Once(flushDeltas)
	end
end

-- Registers fn(player, profile), called on PlayerRemoving before the profile is saved and released.
function PlayerDataService.onRemoving(fn: (Player, Profile) -> ())
	table.insert(removingHooks, fn)
end

return PlayerDataService
