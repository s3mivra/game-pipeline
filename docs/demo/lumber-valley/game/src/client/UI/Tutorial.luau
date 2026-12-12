--!strict
-- Tutorial overlay (GDD Panels 7): four arrow-guided steps for first-time players, driven purely by the
-- server-sent profile mirror (ClientState):
--   1 "Chop a tree"         → lifetime wood > 0
--   2 "Fill your backpack"  → backpack total >= capacity (or the player already sold)
--   3 "Sell at the Market"  → coins went up since the step started (coins only rise by selling)
--   4 "Buy the Copper Axe"  → axeTier >= 2
-- A bouncing world arrow (client-only BillboardGui) points at the nearest tree, the Market Stall, then the
-- Forge. Skippable. Skip and finish both fire TutorialDone (no payload); the server saves tutorialDone.
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local TweenService = game:GetService("TweenService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Logic = Shared:WaitForChild("Logic")
local LumberLogRules = require(Logic:WaitForChild("LumberLogRules")) :: any

local UI = script.Parent
local Theme = require(UI:WaitForChild("Theme")) :: any
local Screen = require(UI:WaitForChild("Screen")) :: any
local Profile = require(UI:WaitForChild("Profile")) :: any
local Router = require(UI:WaitForChild("Router")) :: any
local Strings = require(UI:WaitForChild("Strings")) :: any
local Toasts = require(UI:WaitForChild("Toasts")) :: any
local Components = UI:WaitForChild("Components")
local create = require(Components:WaitForChild("Create")) :: any
local Label = require(Components:WaitForChild("Label")) :: any
local Panel = require(Components:WaitForChild("Panel")) :: any
local Button = require(Components:WaitForChild("Button")) :: any

local Tutorial = {}

local STEPS = {
	{ text = "Chop a tree", hint = "Walk up to a tree and click / tap Chop", target = "tree" },
	{ text = "Fill your backpack", hint = "Keep chopping until the bag is full", target = "tree" },
	{ text = "Sell at the Market", hint = "Hold the prompt at the Market Stall", target = "market" },
	{ text = "Buy the Copper Axe", hint = "Visit Tinker's Forge in the village", target = "forge" },
}
local COPPER_TIER = 2
local TARGET_INTERVAL = 0.5

local started = false
local active = false
local finished = false
local step = 1
local coinsBaseline = 0
local gui: ScreenGui? = nil
local card: Frame? = nil
local stepLabel: TextLabel? = nil
local textLabel: TextLabel? = nil
local hintLabel: TextLabel? = nil
local arrow: BillboardGui? = nil
local arrowDistance: TextLabel? = nil

local function rootPart(): BasePart?
	local character = Players.LocalPlayer.Character
	local root = character and character:FindFirstChild("HumanoidRootPart")
	return if root and root:IsA("BasePart") then root else nil
end

local function partOf(instance: Instance): BasePart?
	if instance:IsA("BasePart") then
		return instance
	elseif instance:IsA("Model") then
		return instance.PrimaryPart or instance:FindFirstChildWhichIsA("BasePart", true)
	end
	return nil
end

local function nearestTagged(tag: string, filter: ((Instance) -> boolean)?): BasePart?
	local root = rootPart()
	local best: BasePart? = nil
	local bestDistance = math.huge
	for _, instance in CollectionService:GetTagged(tag) do
		if not filter or filter(instance) then
			local part = partOf(instance)
			if part then
				local d = if root then (part.Position - root.Position).Magnitude else 0
				if d < bestDistance then
					best, bestDistance = part, d
				end
			end
		end
	end
	return best
end

local function targetFor(kind: string): BasePart?
	if kind == "tree" then
		return nearestTagged("Tree", function(tree)
			local zoneId = tree:GetAttribute("ZoneId")
			return tree:GetAttribute("IsStump") ~= true
				and type(zoneId) == "number"
				and Profile.state.isZoneUnlocked(zoneId)
		end)
	elseif kind == "market" then
		return nearestTagged("SellPoint", function(point)
			return point:GetAttribute("SellPointId") == "market"
		end)
	elseif kind == "forge" then
		return nearestTagged("ShopForge")
	end
	return nil
end

local function stepDone(index: number): boolean
	if index == 1 then
		return LumberLogRules.totalWood(Profile.lifetimeWood()) > 0
	elseif index == 2 then
		return Profile.backpackTotal() >= Profile.capacity()
			or Profile.coins() > 0
			or Profile.axeTier() >= COPPER_TIER
	elseif index == 3 then
		return Profile.coins() > coinsBaseline or Profile.axeTier() >= COPPER_TIER
	elseif index == 4 then
		return Profile.axeTier() >= COPPER_TIER
	end
	return true
end

local function hide()
	active = false
	if card then
		card.Visible = false
	end
	if arrow then
		arrow.Enabled = false
		arrow.Adornee = nil
	end
end

local function finish(skipped: boolean)
	if finished then
		return
	end
	finished = true
	hide()
	Profile.remote("TutorialDone"):FireServer()
	if not skipped then
		Toasts.show(Strings.get("tutorialDone"), { style = "celebrate", icon = "star" })
	end
end

local function render()
	if stepLabel then
		stepLabel.Text = `Step {step} / {#STEPS}`
	end
	if textLabel then
		textLabel.Text = STEPS[step].text
	end
	if hintLabel then
		hintLabel.Text = STEPS[step].hint
	end
	if card then
		local s = card:FindFirstChildOfClass("UIScale")
		if s then
			s.Scale = 1.08
			TweenService:Create(s, Theme.tween.pop, { Scale = 1 }):Play()
		end
	end
end

local function advance()
	if not active then
		return
	end
	local moved = false
	while step <= #STEPS and stepDone(step) do
		step += 1
		moved = true
		if step == 3 then
			coinsBaseline = Profile.coins()
		end
	end
	if step > #STEPS then
		finish(false)
	elseif moved then
		render()
	end
end

local function begin()
	if active or finished then
		return
	end
	active = true
	step = 1
	coinsBaseline = Profile.coins()
	if card then
		card.Visible = Router.current() == nil
	end
	render()
	advance()
end

local function buildCard(root: Frame)
	local c = Panel.new({
		name = "TutorialCard",
		size = UDim2.fromOffset(520, 96),
		position = UDim2.new(0.5, 0, 1, -16),
		anchor = Vector2.new(0.5, 1),
		parent = root,
	})
	c.Visible = false
	create("UIScale", { Parent = c })
	local stroke = c:FindFirstChildOfClass("UIStroke")
	if stroke then
		stroke.Color = Theme.colors.accent
	end
	stepLabel = Label.new({
		name = "Step",
		size = UDim2.new(1, -(150 + 32), 0, 22),
		position = UDim2.fromOffset(16, 8),
		alignX = Enum.TextXAlignment.Left,
		maxText = Theme.text.small,
		color = Theme.colors.accent,
		parent = c,
	})
	textLabel = Label.new({
		name = "Text",
		size = UDim2.new(1, -(150 + 32), 0, 34),
		position = UDim2.fromOffset(16, 30),
		alignX = Enum.TextXAlignment.Left,
		maxText = Theme.text.heading,
		parent = c,
	})
	hintLabel = Label.new({
		name = "Hint",
		size = UDim2.new(1, -(150 + 32), 0, 22),
		position = UDim2.new(0, 16, 1, -8),
		anchor = Vector2.new(0, 1),
		alignX = Enum.TextXAlignment.Left,
		maxText = Theme.text.small,
		color = Theme.colors.textDim,
		parent = c,
	})
	Button.new({
		name = "Skip",
		text = Strings.get("skip"),
		style = "neutral",
		size = UDim2.fromOffset(130, Theme.touch),
		position = UDim2.new(1, -16, 0.5, 0),
		anchor = Vector2.new(1, 0.5),
		parent = c,
		onClick = function()
			finish(true)
		end,
	})
	card = c
end

local function buildArrow()
	local a = create("BillboardGui", {
		Name = "TutorialArrow",
		AlwaysOnTop = true,
		Size = UDim2.fromOffset(90, 110),
		StudsOffsetWorldSpace = Vector3.new(0, 6, 0),
		LightInfluence = 0,
		Enabled = false,
		ResetOnSpawn = false,
		Parent = gui,
	})
	local glyph = Label.new({
		name = "Arrow",
		text = Theme.glyphs.arrow,
		size = UDim2.new(1, 0, 0, 70),
		maxText = 70,
		color = Theme.colors.accent,
		outline = true,
		parent = a,
	})
	TweenService:Create(
		glyph,
		TweenInfo.new(0.6, Enum.EasingStyle.Sine, Enum.EasingDirection.InOut, -1, true),
		{ Position = UDim2.fromOffset(0, 14) }
	):Play()
	arrowDistance = Label.new({
		name = "Distance",
		size = UDim2.new(1, 0, 0, 30),
		position = UDim2.new(0, 0, 1, 0),
		anchor = Vector2.new(0, 1),
		maxText = Theme.text.small,
		outline = true,
		parent = a,
	})
	arrow = a
end

local function updateArrow()
	local a = arrow
	if not a then
		return
	end
	if not active or Router.current() ~= nil then
		a.Enabled = false
		return
	end
	local target = targetFor(STEPS[step].target)
	a.Adornee = target
	a.Enabled = target ~= nil
	local root = rootPart()
	if target and root and arrowDistance then
		local studs = math.floor((target.Position - root.Position).Magnitude)
		arrowDistance.Text = if studs > 12 then `{studs} studs` else ""
		a.StudsOffsetWorldSpace = Vector3.new(0, target.Size.Y / 2 + 3, 0)
	end
end

function Tutorial:Start()
	if started then
		return
	end
	started = true
	Router.start()
	local screen, root = Screen.new("LumberTutorial", Theme.layers.tutorial)
	gui = screen
	buildCard(root)
	buildArrow()

	Profile.observe(function(keys: { [string]: boolean })
		if Profile.state.get("tutorialDone") == true then
			if active then
				hide()
			end
			finished = true
			return
		end
		if not active and not finished and Profile.state.isLoaded() then
			begin()
		end
		if keys.lifetimeWood or keys.backpack or keys.coins or keys.axeTier or keys.backpackTier then
			advance()
		end
	end)
	Router.changed:Connect(function(name: string?)
		if card then
			card.Visible = active and name == nil
		end
	end)
	task.spawn(function()
		while not finished do
			if active then
				updateArrow()
			end
			task.wait(TARGET_INTERVAL)
		end
	end)
end

return Tutorial
