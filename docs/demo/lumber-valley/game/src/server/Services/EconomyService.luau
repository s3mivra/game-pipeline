--!strict
-- EconomyService: selling at the Market Stall (100 %) and Sell Carts (80 %). Hosts the "Sell Wood"
-- ProximityPrompts on instances tagged `SellPoint` and handles RequestSell. Coins via StudioCore.Currency.
local CollectionService = game:GetService("CollectionService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local StudioCore = require(Shared:WaitForChild("StudioCore")) :: any
local SellMath = require(Shared.Logic.SellMath) :: any
local SellPoints = require(Shared.Config.SellPoints) :: any
local ServerNet = require(ServerScriptService.Server.Modules.ServerNet) :: any
local InventoryService = require(script.Parent.InventoryService) :: any
local PlayerDataService = require(script.Parent.PlayerDataService) :: any

local Currency = StudioCore.Currency

local EconomyService = {}

local sellPoints: { [string]: Instance } = {}

local function inRange(player: Player, point: Instance): boolean
	local root = ServerNet.rootPart(player)
	if not root then
		return false
	end
	local position = (point :: any):GetPivot().Position
	return (root.Position - position).Magnitude <= SellPoints.promptRange + SellPoints.rangeTolerance
end

local function sell(player: Player, sellPointId: string)
	local point = SellPoints.points[sellPointId]
	local instance = sellPoints[sellPointId]
	if not point or not instance or not inRange(player, instance) then
		return
	end
	local profile = PlayerDataService.getProfile(player)
	if not profile or InventoryService.total(player) <= 0 then
		return
	end
	-- No yields between emptying and paying: the sale is atomic.
	local removed = InventoryService.empty(player)
	local coins = SellMath.payout(removed, SellMath.sellValues(), point.multiplier)
	if coins > 0 then
		Currency.add(profile.coins, "Coins", coins)
		PlayerDataService.markDirty(player, "coins")
	end
	ServerNet.notify(player, "Sold", { coins = coins, breakdown = removed, sellPointId = sellPointId })
end

local function hostPrompt(instance: Instance)
	local id = instance:GetAttribute("SellPointId")
	if type(id) ~= "string" or SellPoints.points[id] == nil then
		warn(`[EconomyService] {instance:GetFullName()} has unknown SellPointId {tostring(id)}`)
		return
	end
	sellPoints[id] = instance
	if instance:FindFirstChild("SellPrompt") then
		return
	end
	local prompt = Instance.new("ProximityPrompt")
	prompt.Name = "SellPrompt"
	prompt.ActionText = "Sell Wood"
	prompt.ObjectText = SellPoints.points[id].name
	prompt.HoldDuration = SellPoints.holdDuration
	prompt.MaxActivationDistance = SellPoints.promptRange
	prompt.RequiresLineOfSight = false
	prompt.Parent = instance
	prompt.Triggered:Connect(function(player)
		-- Shares the RequestSell rate bucket so prompt + remote cannot be combined to exceed it.
		if ServerNet.allow("RequestSell", player) then
			sell(player, id)
		end
	end)
end

function EconomyService:Start()
	ServerNet.bind("RequestSell", sell)
	CollectionService:GetInstanceAddedSignal(SellPoints.tag):Connect(hostPrompt)
	CollectionService:GetInstanceRemovedSignal(SellPoints.tag):Connect(function(instance)
		local id = instance:GetAttribute("SellPointId")
		if type(id) == "string" and sellPoints[id] == instance then
			sellPoints[id] = nil
		end
	end)
	for _, instance in CollectionService:GetTagged(SellPoints.tag) do
		hostPrompt(instance)
	end
end

return EconomyService
