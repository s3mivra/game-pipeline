--!strict
-- LumberLogService: lifetimeWood (a Currency wallet), milestone titles, SetTitle / TutorialDone handlers,
-- the name-tag title BillboardGui and the Lumber Log lectern prompt (the client opens the book).
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local StudioCore = require(Shared:WaitForChild("StudioCore")) :: any
local LumberLogRules = require(Shared.Logic.LumberLogRules) :: any
local ServerNet = require(ServerScriptService.Server.Modules.ServerNet) :: any
local PlayerDataService = require(script.Parent.PlayerDataService) :: any

local Currency = StudioCore.Currency
local TAG_NAME = "TitleTag"

local LumberLogService = {}

local function renderTitle(player: Player)
	local character = player.Character
	local head = character and character:FindFirstChild("Head")
	if not head then
		return
	end
	local existing = head:FindFirstChild(TAG_NAME)
	local profile = PlayerDataService.getProfile(player)
	local title = profile and profile.titleEquipped and LumberLogRules.title(profile.titleEquipped)
	if not title then
		if existing then
			existing:Destroy()
		end
		return
	end
	local gui = existing :: BillboardGui?
	if not gui then
		local billboard = Instance.new("BillboardGui")
		billboard.Name = TAG_NAME
		billboard.Size = UDim2.fromOffset(160, 28)
		billboard.StudsOffset = Vector3.new(0, 2.6, 0)
		billboard.AlwaysOnTop = false
		billboard.MaxDistance = 60
		local label = Instance.new("TextLabel")
		label.Name = "Label"
		label.Size = UDim2.fromScale(1, 1)
		label.BackgroundTransparency = 1
		label.Font = Enum.Font.FredokaOne
		label.TextScaled = true
		label.TextColor3 = Color3.fromRGB(255, 244, 220)
		label.TextStrokeColor3 = Color3.fromRGB(139, 90, 43)
		label.TextStrokeTransparency = 0
		label.Parent = billboard
		billboard.Parent = head
		gui = billboard
	end
	local label = (gui :: BillboardGui):FindFirstChild("Label") :: TextLabel?
	if label then
		label.Text = title.name
	end
end

local function equip(player: Player, profile: any, titleId: string)
	profile.titleEquipped = titleId
	PlayerDataService.markDirty(player, "titleEquipped")
	renderTitle(player)
end

local function onSetTitle(player: Player, titleId: string)
	local profile = PlayerDataService.getProfile(player)
	if not profile or profile.titleEquipped == titleId then
		return
	end
	if LumberLogRules.isEarned(profile.lifetimeWood, titleId) then
		equip(player, profile, titleId)
	end
end

local function onTutorialDone(player: Player)
	local profile = PlayerDataService.getProfile(player)
	if profile and not profile.tutorialDone then
		profile.tutorialDone = true
		PlayerDataService.markDirty(player, "tutorialDone")
	end
end

local function onCharacterAdded(player: Player, character: Model)
	character:WaitForChild("Head", 10)
	if PlayerDataService.waitForProfile(player) then
		renderTitle(player)
	end
end

local function addLecternPrompt(instance: Instance)
	if instance:FindFirstChildOfClass("ProximityPrompt") then
		return
	end
	local prompt = Instance.new("ProximityPrompt")
	prompt.Name = "LumberLogPrompt"
	prompt.ActionText = "Read"
	prompt.ObjectText = "Lumber Log"
	prompt.MaxActivationDistance = 10
	prompt.RequiresLineOfSight = false
	prompt:SetAttribute("Opens", "LumberLog")
	prompt.Parent = instance
end

function LumberLogService:Start()
	ServerNet.bind("SetTitle", onSetTitle)
	ServerNet.bind("TutorialDone", onTutorialDone)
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
	CollectionService:GetInstanceAddedSignal("Lectern"):Connect(addLecternPrompt)
	for _, instance in CollectionService:GetTagged("Lectern") do
		addLecternPrompt(instance)
	end
end

-- Records chopped wood. Unlocks milestone titles (auto-equips the first one if none is equipped).
function LumberLogService.addLifetime(player: Player, woodType: string, amount: number)
	local profile = PlayerDataService.getProfile(player)
	if not profile or amount <= 0 then
		return
	end
	local before = { [woodType] = Currency.balance(profile.lifetimeWood, woodType) }
	local after = { [woodType] = Currency.add(profile.lifetimeWood, woodType, amount) }
	PlayerDataService.markDirty(player, "lifetimeWood")
	for _, titleId in LumberLogRules.newMilestones(before, after) do
		local title = LumberLogRules.title(titleId)
		ServerNet.notify(
			player,
			"TitleEarned",
			{ title = title and title.name or titleId, titleId = titleId }
		)
		if profile.titleEquipped == nil then
			equip(player, profile, titleId)
		end
	end
end

return LumberLogService
