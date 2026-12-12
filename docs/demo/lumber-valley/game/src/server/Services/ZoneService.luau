--!strict
-- ZoneService: RequestUnlockZone (ZoneRules + Currency.spend), the server-wide ZoneOpened celebration, and
-- teleport-home signposts (RequestTeleportHome, 1 per 3 s via its own RemoteGuard). Gate state is per player
-- in profile.zonesUnlocked; the server never moves gate parts (ZoneGateController opens them locally).
local CollectionService = game:GetService("CollectionService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local StudioCore = require(Shared:WaitForChild("StudioCore")) :: any
local ZoneRules = require(Shared.Logic.ZoneRules) :: any
local AxeConfig = require(Shared.Config.AxeConfig) :: any
local ZoneConfig = require(Shared.Config.ZoneConfig) :: any
local ServerNet = require(ServerScriptService.Server.Modules.ServerNet) :: any
local PlayerDataService = require(script.Parent.PlayerDataService) :: any

local Currency = StudioCore.Currency

local SPAWN_SCATTER = 6
local SPAWN_LIFT = 4

local ZoneService = {}

local function notifyRejection(player: Player, reason: string?, zoneId: number)
	local zone = ZoneConfig.zones[zoneId]
	if reason == "NeedsAxe" and zone then
		ServerNet.notify(player, "NeedsAxe", { axe = AxeConfig.tiers[zone.requiredAxe].name })
	elseif reason == "NotEnoughCoins" then
		ServerNet.notify(player, "NotEnoughCoins")
	elseif reason == "ZoneLocked" then
		local previous = ZoneConfig.zones[zoneId - 1]
		ServerNet.notify(player, "ZoneLocked", { zone = previous and previous.name or "the previous zone" })
	end
end

local function onUnlock(player: Player, zoneId: number)
	local profile = PlayerDataService.getProfile(player)
	if not profile then
		return
	end
	local ok, reason = ZoneRules.canUnlock(profile, zoneId)
	if not ok then
		notifyRejection(player, reason, zoneId)
		return
	end
	local zone = ZoneConfig.zones[zoneId]
	if not Currency.spend(profile.coins, "Coins", zone.unlockCost) then
		ServerNet.notify(player, "NotEnoughCoins")
		return
	end
	ZoneRules.grant(profile, zoneId)
	PlayerDataService.markDirty(player, "coins")
	PlayerDataService.markDirty(player, "zonesUnlocked")
	ServerNet.fireAll("Notify", {
		key = "ZoneOpened",
		params = { player = player.DisplayName, userId = player.UserId, zone = zone.name, zoneId = zoneId },
	})
end

local function villageSpawn(): BasePart?
	for _, instance in CollectionService:GetTagged(ZoneConfig.villageSpawnTag) do
		if instance:IsA("BasePart") then
			return instance
		end
	end
	return nil
end

local function teleportHome(player: Player)
	local character = player.Character
	local root = ServerNet.rootPart(player)
	local spawn = villageSpawn()
	if not character or not root or not spawn then
		return
	end
	local offset = Vector3.new(
		(math.random() * 2 - 1) * SPAWN_SCATTER,
		spawn.Size.Y / 2 + SPAWN_LIFT,
		(math.random() * 2 - 1) * SPAWN_SCATTER
	)
	character:PivotTo(CFrame.new(spawn.Position + offset))
end

local function addSignpostPrompt(instance: Instance)
	if instance:FindFirstChild("HomePrompt") then
		return
	end
	local prompt = Instance.new("ProximityPrompt")
	prompt.Name = "HomePrompt"
	prompt.ActionText = "Go to Village"
	prompt.ObjectText = "Signpost"
	prompt.MaxActivationDistance = 10
	prompt.RequiresLineOfSight = false
	prompt.Parent = instance
	prompt.Triggered:Connect(function(player)
		if ServerNet.allow("RequestTeleportHome", player) then
			teleportHome(player)
		end
	end)
end

local function addGatePrompt(instance: Instance)
	local zoneId = instance:GetAttribute("ZoneId")
	local zone = type(zoneId) == "number" and ZoneConfig.zones[zoneId] or nil
	if not zone or instance:FindFirstChild("GatePrompt") then
		return
	end
	-- The client shows the confirm dialog and fires RequestUnlockZone; the prompt itself grants nothing.
	local prompt = Instance.new("ProximityPrompt")
	prompt.Name = "GatePrompt"
	prompt.ActionText = "Open Gate"
	prompt.ObjectText = zone.name
	prompt.MaxActivationDistance = 12
	prompt.RequiresLineOfSight = false
	prompt:SetAttribute("Opens", "ZoneUnlock")
	prompt:SetAttribute("ZoneId", zone.id)
	prompt.Parent = instance
end

local function watchTag(tag: string, fn: (Instance) -> ())
	CollectionService:GetInstanceAddedSignal(tag):Connect(fn)
	for _, instance in CollectionService:GetTagged(tag) do
		fn(instance)
	end
end

function ZoneService:Start()
	ServerNet.bind("RequestUnlockZone", onUnlock)
	ServerNet.bind("RequestTeleportHome", teleportHome)
	watchTag("Signpost", addSignpostPrompt)
	watchTag("ZoneGate", addGatePrompt)
end

return ZoneService
