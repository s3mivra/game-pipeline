--!strict
-- ShopService: next-tier axe / backpack purchases (ShopRules + Currency.spend), auto-equips the best axe as a
-- Tool and welds the backpack model to the character. Hosts the Forge / Tent prompts (the client opens the UI).
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")
local ServerStorage = game:GetService("ServerStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local StudioCore = require(Shared:WaitForChild("StudioCore")) :: any
local ShopRules = require(Shared.Logic.ShopRules) :: any
local AxeConfig = require(Shared.Config.AxeConfig) :: any
local BackpackConfig = require(Shared.Config.BackpackConfig) :: any
local ServerNet = require(ServerScriptService.Server.Modules.ServerNet) :: any
local PlayerDataService = require(script.Parent.PlayerDataService) :: any

local Currency = StudioCore.Currency

local AXE_TOOL_NAME = "LumberAxe"
local BACKPACK_NAME = "LumberBackpack"
local AXE_COLOR = Color3.fromRGB(163, 168, 173)
local PACK_COLOR = Color3.fromRGB(139, 90, 43)

local ShopService = {}

local function template(folderName: string, assetName: string): Instance?
	local assets = ServerStorage:FindFirstChild("Assets")
	local folder = assets and assets:FindFirstChild(folderName)
	local found = folder and folder:FindFirstChild(assetName, true)
	if found and (found:IsA("Tool") or found:IsA("Model") or found:IsA("BasePart")) then
		return found
	end
	return nil
end

local function prepareParts(root: Instance)
	local list: { Instance } = root:GetDescendants()
	table.insert(list, root)
	for _, d in list do
		if d:IsA("BasePart") then
			d.Anchored = false
			d.CanCollide = false
			d.CanQuery = false
			d.Massless = true
		end
	end
end

-- Welds every part of a Model to `anchorPart` so the whole model follows it.
local function weldModel(model: Instance, anchorPart: BasePart)
	for _, d in model:GetDescendants() do
		if d:IsA("BasePart") and d ~= anchorPart then
			local weld = Instance.new("WeldConstraint")
			weld.Part0 = anchorPart
			weld.Part1 = d
			weld.Parent = anchorPart
		end
	end
end

local function buildAxeTool(tier: number): Tool
	local axe = AxeConfig.tiers[tier] or AxeConfig.tiers[1]
	local source = template("Axes", axe.assetName)
	if source and source:IsA("Tool") then
		local tool = source:Clone()
		tool.Name = AXE_TOOL_NAME
		return tool
	end
	local tool = Instance.new("Tool")
	tool.Name = AXE_TOOL_NAME
	tool.CanBeDropped = false
	tool.RequiresHandle = true
	local handle: BasePart
	if source and source:IsA("BasePart") then
		handle = source:Clone()
	elseif source and source:IsA("Model") then
		local model = source:Clone()
		local primary = model.PrimaryPart or model:FindFirstChildWhichIsA("BasePart", true)
		if primary then
			weldModel(model, primary)
			model.Parent = tool
			handle = primary
		else
			model:Destroy()
			handle = Instance.new("Part")
		end
	else
		local part = Instance.new("Part")
		part.Size = Vector3.new(0.4, 4, 0.4)
		part.Color = AXE_COLOR
		handle = part
	end
	prepareParts(handle)
	handle.Name = "Handle"
	handle.Parent = tool
	return tool
end

local function equipAxe(player: Player, tier: number)
	for _, container in { player:FindFirstChildOfClass("Backpack"), player.Character } do
		local old = container and container:FindFirstChild(AXE_TOOL_NAME)
		if old then
			old:Destroy()
		end
	end
	local character = player.Character
	local humanoid = character and character:FindFirstChildOfClass("Humanoid")
	if not character or not humanoid then
		return
	end
	local tool = buildAxeTool(tier)
	tool:SetAttribute("AxeTier", tier)
	tool.Parent = player:FindFirstChildOfClass("Backpack") or character
	humanoid:EquipTool(tool)
end

local function attachBackpack(player: Player, tier: number)
	local character = player.Character
	if not character then
		return
	end
	local old = character:FindFirstChild(BACKPACK_NAME)
	if old then
		old:Destroy()
	end
	local torso = character:FindFirstChild("UpperTorso") or character:FindFirstChild("Torso")
	if not torso or not torso:IsA("BasePart") then
		return
	end
	local pack = BackpackConfig.tiers[tier] or BackpackConfig.tiers[1]
	local source = template("Backpacks", pack.assetName)
	local visual: Instance
	local root: BasePart
	if source and not source:IsA("Tool") then
		visual = source:Clone()
		if visual:IsA("BasePart") then
			root = visual
		else
			local primary = (visual :: Model).PrimaryPart or visual:FindFirstChildWhichIsA("BasePart", true)
			if not primary then
				visual:Destroy()
				return
			end
			root = primary
			weldModel(visual, root)
		end
	else
		local part = Instance.new("Part")
		local scale = 0.8 + 0.2 * tier -- grows with tier (GDD)
		part.Size = Vector3.new(1.6, 1.8, 0.8) * scale
		part.Color = PACK_COLOR
		part.Material = Enum.Material.SmoothPlastic
		visual = part
		root = part
	end
	visual.Name = BACKPACK_NAME
	prepareParts(visual)
	local depth = if visual:IsA("Model") then visual:GetExtentsSize().Z else root.Size.Z
	local target = torso.CFrame * CFrame.new(0, 0, torso.Size.Z / 2 + depth / 2)
	if visual:IsA("Model") then
		visual:PivotTo(target)
	else
		root.CFrame = target
	end
	local weld = Instance.new("WeldConstraint")
	weld.Part0 = torso
	weld.Part1 = root
	weld.Parent = root
	visual.Parent = character
end

local function buy(player: Player, kind: string, tier: number)
	local profile = PlayerDataService.getProfile(player)
	if not profile then
		return
	end
	local tierKey = if kind == "axe" then "axeTier" else "backpackTier"
	local ok, reason = ShopRules.canBuy(kind, profile[tierKey], tier, profile.coins.Coins or 0)
	if not ok then
		if reason == "NotEnoughCoins" then
			ServerNet.notify(player, "NotEnoughCoins")
		end
		return
	end
	-- Atomic in memory: spend, then grant, then mark dirty.
	if not Currency.spend(profile.coins, "Coins", ShopRules.price(kind, tier)) then
		ServerNet.notify(player, "NotEnoughCoins")
		return
	end
	profile[tierKey] = tier
	PlayerDataService.markDirty(player, "coins")
	PlayerDataService.markDirty(player, tierKey)
	local item = ShopRules.item(kind, tier)
	if kind == "axe" then
		equipAxe(player, tier)
		ServerNet.notify(player, "BoughtAxe", { axe = item.name, tier = tier })
	else
		attachBackpack(player, tier)
		ServerNet.notify(player, "BoughtBackpack", { backpack = item.name, tier = tier })
	end
end

local function onCharacterAdded(player: Player, character: Model)
	local profile = PlayerDataService.waitForProfile(player)
	if not profile or player.Character ~= character then
		return
	end
	character:WaitForChild("Humanoid", 10)
	equipAxe(player, profile.axeTier)
	attachBackpack(player, profile.backpackTier)
end

local function addShopPrompt(instance: Instance, opens: string, objectText: string)
	if instance:FindFirstChild("ShopPrompt") then
		return
	end
	local prompt = Instance.new("ProximityPrompt")
	prompt.Name = "ShopPrompt"
	prompt.ActionText = "Shop"
	prompt.ObjectText = objectText
	prompt.MaxActivationDistance = 10
	prompt.RequiresLineOfSight = false
	prompt:SetAttribute("Opens", opens) -- read by ShopUIController via ProximityPromptService
	prompt.Parent = instance
end

function ShopService:Start()
	ServerNet.bind("RequestBuyAxe", function(player, tier)
		buy(player, "axe", tier)
	end)
	ServerNet.bind("RequestBuyBackpack", function(player, tier)
		buy(player, "backpack", tier)
	end)
	local function onPlayer(player: Player)
		player.CharacterAdded:Connect(function(character)
			onCharacterAdded(player, character)
		end)
		if player.Character then
			task.spawn(onCharacterAdded, player, player.Character)
		end
	end
	Players.PlayerAdded:Connect(onPlayer)
	for _, player in Players:GetPlayers() do
		onPlayer(player)
	end
	for tag, info in
		{ ShopForge = { "AxeShop", "Tinker's Forge" }, ShopTent = { "BackpackShop", "Tailor's Tent" } }
	do
		CollectionService:GetInstanceAddedSignal(tag):Connect(function(instance)
			addShopPrompt(instance, info[1], info[2])
		end)
		for _, instance in CollectionService:GetTagged(tag) do
			addShopPrompt(instance, info[1], info[2])
		end
	end
end

return ShopService
