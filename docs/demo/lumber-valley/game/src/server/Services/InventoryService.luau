--!strict
-- InventoryService: the backpack (a StudioCore.Currency wallet keyed by wood type), capacity from
-- BackpackConfig, clamped wood grants and the "almost full" / "full" notifications.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local InventoryMath = require(Shared.Logic.InventoryMath) :: any
local EconomyConfig = require(Shared.Config.EconomyConfig) :: any
local ServerNet = require(ServerScriptService.Server.Modules.ServerNet) :: any
local PlayerDataService = require(script.Parent.PlayerDataService) :: any

local FULL_NOTIFY_COOLDOWN = 5

local InventoryService = {}

local lastFullNotify: { [Player]: number } = {}

function InventoryService:Start()
	Players.PlayerRemoving:Connect(function(player)
		lastFullNotify[player] = nil
	end)
end

local function notifyFull(player: Player)
	local now = os.clock()
	if now - (lastFullNotify[player] or -math.huge) >= FULL_NOTIFY_COOLDOWN then
		lastFullNotify[player] = now
		ServerNet.notify(player, "BackpackFull")
	end
end

function InventoryService.capacity(player: Player): number
	local profile = PlayerDataService.getProfile(player)
	return if profile then InventoryMath.capacity(profile.backpackTier) else 0
end

function InventoryService.total(player: Player): number
	local profile = PlayerDataService.getProfile(player)
	return if profile then InventoryMath.total(profile.backpack) else 0
end

-- Grants up to `amount` wood of `woodType`, clamped to remaining capacity. Returns the granted amount.
-- `amount` must be server-computed (ChopRules); it is never client-supplied.
function InventoryService.addWood(player: Player, woodType: string, amount: number): number
	local profile = PlayerDataService.getProfile(player)
	if not profile or amount <= 0 then
		return 0
	end
	local capacity = InventoryMath.capacity(profile.backpackTier)
	local before = InventoryMath.total(profile.backpack)
	local granted = InventoryMath.addClamped(profile.backpack, woodType, amount, capacity)
	if granted > 0 then
		PlayerDataService.markDirty(player, "backpack")
	end
	local after = before + granted
	if after >= capacity then
		notifyFull(player)
	elseif InventoryMath.crossed(before, after, capacity, EconomyConfig.backpackWarnRatio) then
		ServerNet.notify(player, "BackpackAlmostFull")
	end
	return granted
end

-- Empties the backpack in place. Returns the removed amounts per wood type ({} when already empty).
function InventoryService.empty(player: Player): { [string]: number }
	local profile = PlayerDataService.getProfile(player)
	if not profile then
		return {}
	end
	local removed = InventoryMath.empty(profile.backpack)
	if next(removed) ~= nil then
		PlayerDataService.markDirty(player, "backpack")
	end
	return removed
end

return InventoryService
