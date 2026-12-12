--!strict
-- ChopService: handles RequestChop. Order of checks: RemoteGuard rate (1 / 0.8 s) and shape (ServerNet),
-- registered tree, distance <= chopRange + tolerance, then ChopRules (stump, zone unlocked, axe tier).
-- Grants wood with Helping Hands, pays the Felling Bonus to every contributor, batches TreeChopped FX.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local ChopRules = require(Shared.Logic.ChopRules) :: any
local HelpingHands = require(Shared.Logic.HelpingHands) :: any
local AxeConfig = require(Shared.Config.AxeConfig) :: any
local ZoneConfig = require(Shared.Config.ZoneConfig) :: any
local EconomyConfig = require(Shared.Config.EconomyConfig) :: any
local ServerNet = require(ServerScriptService.Server.Modules.ServerNet) :: any
local TreeService = require(script.Parent.TreeService) :: any
local InventoryService = require(script.Parent.InventoryService) :: any
local LumberLogService = require(script.Parent.LumberLogService) :: any
local PlayerDataService = require(script.Parent.PlayerDataService) :: any

local VERTICAL_SLACK = 8

local ChopService = {}

local function inRange(root: BasePart, tree: any): boolean
	local offset = root.Position - tree.base
	local horizontal = Vector3.new(offset.X, 0, offset.Z).Magnitude
	-- Trees are tall: accept any height between the stump base and the canopy top (+ slack).
	local vertical = offset.Y
	return horizontal <= ChopRules.maxDistance() and vertical >= -VERTICAL_SLACK and vertical <= tree.height
end

local function notifyRejection(player: Player, reason: string?, zoneId: number)
	if reason == "NeedsAxe" then
		local axe = AxeConfig.tiers[ChopRules.requiredAxe(zoneId)]
		ServerNet.notify(player, "NeedsAxe", { axe = axe and axe.name or "better axe" })
	elseif reason == "ZoneLocked" then
		local zone = ZoneConfig.zones[zoneId]
		ServerNet.notify(player, "ZoneLocked", { zone = zone and zone.name or "this zone" })
	end
end

local function grant(player: Player, woodType: string, amount: number): number
	local granted = InventoryService.addWood(player, woodType, amount)
	if granted > 0 then
		LumberLogService.addLifetime(player, woodType, granted)
	end
	return granted
end

local function payFellingBonus(tree: any, fellers: { number })
	for _, userId in fellers do
		local helper = Players:GetPlayerByUserId(userId)
		local profile = helper and PlayerDataService.getProfile(helper)
		if helper and profile then
			local bonus = ChopRules.baseWood(profile.axeTier, tree.state.isAncient)
			local granted = grant(helper, tree.state.treeType, bonus)
			if granted > 0 then
				ServerNet.notify(helper, "FellingBonus", { wood = granted })
			end
		end
	end
end

local function onRequestChop(player: Player, instance: Instance)
	local profile = PlayerDataService.getProfile(player)
	if not profile then
		return
	end
	local tree = TreeService.getTree(instance)
	if not tree then
		return
	end
	local root = ServerNet.rootPart(player)
	if not root or not inRange(root, tree) then
		return
	end
	local state = tree.state
	local ok, reason = ChopRules.canChop(profile, {
		zoneId = state.zoneId,
		treeType = state.treeType,
		isAncient = state.isAncient,
		isStump = state.isStump,
	})
	if not ok then
		notifyRejection(player, reason, state.zoneId)
		return
	end
	local result = TreeService.applyChop(tree, player.UserId)
	if not result then
		return
	end
	local helperCount = #result.helpers
	local wood = ChopRules.woodForChop(profile.axeTier, state.isAncient, helperCount)
	local granted = grant(player, state.treeType, wood)
	ServerNet.queueNear("TreeChopped", tree.base, EconomyConfig.chopFxRadius, {
		tree = tree.instance,
		remaining = result.remaining,
		chopperUserId = player.UserId,
		wood = granted,
		helping = HelpingHands.isActive(helperCount),
	})
	if result.felled then
		payFellingBonus(tree, result.fellers)
	end
end

function ChopService:Start()
	ServerNet.bind("RequestChop", onRequestChop)
end

return ChopService
