--!strict
-- Persistent HUD (GDD UI Requirements → Persistent HUD), bound to ClientState (StateUpdate mirror):
--   top-left     coins counter (roll-up, abbreviated) + backpack meter (green → orange → red, pulse when full)
--                + Helping Hands badge (visible while the co-op bonus applied to our chops, from TreeChopped)
--   top-centre   Next Goal tracker (GoalRules.nextGoal)
--   bottom-left  equipped axe badge (moves under the meter on touch devices to stay clear of the thumbstick)
--   left edge    menu buttons: Shop preview (read-only), Lumber Log, Settings
-- The mobile / console Chop button is the ContextActionService button owned by InputController (it already
-- greys out when no tree is in range), so it is not duplicated here.
-- Display only: every number comes from the server.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local TweenService = game:GetService("TweenService")
local UserInputService = game:GetService("UserInputService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Config = Shared:WaitForChild("Config")
local Logic = Shared:WaitForChild("Logic")
local AxeConfig = require(Config:WaitForChild("AxeConfig")) :: any
local EconomyConfig = require(Config:WaitForChild("EconomyConfig")) :: any
local GoalRules = require(Logic:WaitForChild("GoalRules")) :: any
local NumberFormat = require(Logic:WaitForChild("NumberFormat")) :: any

local UI = script.Parent
local Theme = require(UI:WaitForChild("Theme")) :: any
local Screen = require(UI:WaitForChild("Screen")) :: any
local Profile = require(UI:WaitForChild("Profile")) :: any
local Router = require(UI:WaitForChild("Router")) :: any
local Strings = require(UI:WaitForChild("Strings")) :: any
local Components = UI:WaitForChild("Components")
local create = require(Components:WaitForChild("Create")) :: any
local Label = require(Components:WaitForChild("Label")) :: any
local Panel = require(Components:WaitForChild("Panel")) :: any
local Button = require(Components:WaitForChild("Button")) :: any
local ProgressBar = require(Components:WaitForChild("ProgressBar")) :: any
local Icon = require(Components:WaitForChild("Icon")) :: any

local HUD = {}

local MARGIN = 16
local PILL_H = 56

local started = false
-- Phones / tablets: the thumbstick owns the bottom-left and the jump / chop buttons the bottom-right, so the
-- axe badge moves into the top-left stack and the menu column moves to the top-right edge.
local touchLayout = false

-- Coins -----------------------------------------------------------------------------------------------

local coinValue = Instance.new("NumberValue")
local coinLabel: TextLabel? = nil
local coinScale: UIScale? = nil
local coinsShown = false

local function buildCoins(root: Frame)
	local pill = Panel.new({
		name = "Coins",
		size = UDim2.fromOffset(230, PILL_H),
		position = UDim2.fromOffset(MARGIN, MARGIN),
		parent = root,
	})
	coinScale = create("UIScale", { Parent = pill })
	Icon.new({
		kind = "coin",
		size = UDim2.fromOffset(42, 42),
		position = UDim2.new(0, 8, 0.5, 0),
		anchor = Vector2.new(0, 0.5),
		parent = pill,
	})
	coinLabel = Label.new({
		name = "Amount",
		text = "0",
		size = UDim2.new(1, -66, 1, -12),
		position = UDim2.new(0, 58, 0.5, 0),
		anchor = Vector2.new(0, 0.5),
		alignX = Enum.TextXAlignment.Left,
		maxText = Theme.text.title,
		parent = pill,
	})
	coinValue.Changed:Connect(function(value: number)
		if coinLabel then
			coinLabel.Text = NumberFormat.abbreviate(math.floor(value + 0.5))
		end
	end)
end

local function setCoins(target: number)
	if not coinsShown then
		coinsShown = true
		coinValue.Value = target
		if coinLabel then
			coinLabel.Text = NumberFormat.abbreviate(target)
		end
		return
	end
	if target == coinValue.Value then
		return
	end
	local gained = target > coinValue.Value
	TweenService:Create(coinValue, Theme.tween.roll, { Value = target }):Play()
	if gained and coinScale then
		local s = coinScale
		s.Scale = 1.12
		TweenService:Create(s, Theme.tween.pop, { Scale = 1 }):Play()
	end
end

-- Backpack meter + Helping Hands ----------------------------------------------------------------------

local meter: any = nil
local meterStroke: UIStroke? = nil
local pulseTween: Tween? = nil
local helpingBadge: Frame? = nil
local helpingUntil = 0

local function buildMeter(root: Frame)
	local panel = Panel.new({
		name = "Backpack",
		size = UDim2.fromOffset(290, 48),
		position = UDim2.fromOffset(MARGIN, MARGIN + PILL_H + 10),
		parent = root,
	})
	meterStroke = panel:FindFirstChildOfClass("UIStroke")
	Icon.new({
		kind = "backpack",
		size = UDim2.fromOffset(36, 36),
		position = UDim2.new(0, 8, 0.5, 0),
		anchor = Vector2.new(0, 0.5),
		parent = panel,
	})
	meter = ProgressBar.new({
		name = "Meter",
		size = UDim2.new(1, -64, 0, 28),
		position = UDim2.new(0, 52, 0.5, 0),
		anchor = Vector2.new(0, 0.5),
		color = Theme.colors.good,
		parent = panel,
	})

	-- Under the meter (below the axe badge on touch layouts, where the axe badge moves up into this stack).
	local badgeY = MARGIN + PILL_H + 10 + 48 + 10 + (if touchLayout then 64 + 10 else 0)
	local badge = Panel.new({
		name = "HelpingHands",
		size = UDim2.fromOffset(190, 48),
		position = UDim2.fromOffset(MARGIN, badgeY),
		parent = root,
	})
	badge.Visible = false
	Icon.new({
		kind = "heart",
		size = UDim2.fromOffset(36, 36),
		position = UDim2.new(0, 6, 0.5, 0),
		anchor = Vector2.new(0, 0.5),
		parent = badge,
	})
	Label.new({
		text = Strings.get("helpingHands"),
		size = UDim2.new(1, -54, 1, -10),
		position = UDim2.new(0, 48, 0.5, 0),
		anchor = Vector2.new(0, 0.5),
		alignX = Enum.TextXAlignment.Left,
		maxText = Theme.text.small,
		parent = badge,
	})
	helpingBadge = badge
end

local function setPulse(on: boolean)
	if on and not pulseTween and meterStroke then
		meterStroke.Color = Theme.colors.bad
		local t = TweenService:Create(
			meterStroke,
			TweenInfo.new(0.5, Enum.EasingStyle.Sine, Enum.EasingDirection.InOut, -1, true),
			{ Thickness = Theme.stroke + 3 }
		)
		t:Play()
		pulseTween = t
	elseif not on and pulseTween then
		pulseTween:Cancel()
		pulseTween = nil
		if meterStroke then
			meterStroke.Thickness = Theme.stroke
			meterStroke.Color = Theme.colors.outline
		end
	end
end

local function updateMeter()
	if not meter then
		return
	end
	local total, capacity = Profile.backpackTotal(), Profile.capacity()
	local ratio = if capacity > 0 then total / capacity else 1
	local color = if ratio >= 1
		then Theme.colors.bad
		elseif ratio >= EconomyConfig.backpackWarnRatio then Theme.colors.warn
		else Theme.colors.good
	meter.set(ratio, color, `{NumberFormat.abbreviate(total)} / {NumberFormat.abbreviate(capacity)}`)
	setPulse(ratio >= 1)
end

local function showHelping(seconds: number)
	helpingUntil = math.max(helpingUntil, os.clock() + seconds)
	local badge = helpingBadge
	if not badge or badge.Visible then
		return
	end
	badge.Visible = true
	task.spawn(function()
		while os.clock() < helpingUntil do
			task.wait(0.25)
		end
		badge.Visible = false
	end)
end

-- Axe badge -------------------------------------------------------------------------------------------

local axeName: TextLabel? = nil
local axeStat: TextLabel? = nil

local function buildAxeBadge(root: Frame)
	local touch = touchLayout
	local badge = Panel.new({
		name = "AxeBadge",
		size = UDim2.fromOffset(250, 64),
		position = if touch
			then UDim2.fromOffset(MARGIN, MARGIN + PILL_H + 10 + 48 + 10)
			else UDim2.new(0, MARGIN, 1, -MARGIN),
		anchor = if touch then Vector2.zero else Vector2.new(0, 1),
		parent = root,
	})
	Icon.new({
		kind = "axe",
		size = UDim2.fromOffset(46, 46),
		position = UDim2.new(0, 8, 0.5, 0),
		anchor = Vector2.new(0, 0.5),
		parent = badge,
	})
	axeName = Label.new({
		name = "AxeName",
		size = UDim2.new(1, -72, 0.5, -4),
		position = UDim2.new(0, 62, 0, 6),
		alignX = Enum.TextXAlignment.Left,
		maxText = Theme.text.body,
		parent = badge,
	})
	axeStat = Label.new({
		name = "AxeStat",
		size = UDim2.new(1, -72, 0.4, -4),
		position = UDim2.new(0, 62, 1, -6),
		anchor = Vector2.new(0, 1),
		alignX = Enum.TextXAlignment.Left,
		maxText = Theme.text.small,
		color = Theme.colors.accent,
		parent = badge,
	})
end

local function updateAxe()
	local axe = AxeConfig.tiers[Profile.axeTier()] or AxeConfig.tiers[1]
	if axeName then
		axeName.Text = axe.name
	end
	if axeStat then
		axeStat.Text = `×{axe.woodPerChop} wood`
	end
end

-- Next Goal -------------------------------------------------------------------------------------------

local goalPanel: Frame? = nil
local goalIcon: Frame? = nil
local goalText: TextLabel? = nil
local goalBar: any = nil
local GOAL_ICON = { axe = "axe", backpack = "backpack", zone = "lock" }

local function buildGoal(root: Frame)
	local panel = Panel.new({
		name = "NextGoal",
		size = UDim2.fromOffset(380, 70),
		position = UDim2.new(0.5, 0, 0, MARGIN - 6),
		anchor = Vector2.new(0.5, 0),
		parent = root,
	})
	goalPanel = panel
	goalText = Label.new({
		name = "GoalText",
		size = UDim2.new(1, -76, 0, 30),
		position = UDim2.fromOffset(64, 6),
		alignX = Enum.TextXAlignment.Left,
		maxText = Theme.text.body,
		parent = panel,
	})
	goalBar = ProgressBar.new({
		name = "GoalBar",
		size = UDim2.new(1, -76, 0, 20),
		position = UDim2.new(0, 64, 1, -10),
		anchor = Vector2.new(0, 1),
		color = Theme.colors.accent,
		parent = panel,
	})
end

local function updateGoal()
	local panel = goalPanel
	if not panel or not goalText or not goalBar then
		return
	end
	local goal = GoalRules.nextGoal(Profile.snapshot())
	if not goal then
		goalText.Text = Strings.get("allDone")
		goalBar.set(1, Theme.colors.accent, "")
		if goalIcon then
			goalIcon:Destroy()
		end
		goalIcon = Icon.new({
			kind = "star",
			size = UDim2.fromOffset(46, 46),
			position = UDim2.new(0, 10, 0.5, 0),
			anchor = Vector2.new(0, 0.5),
			parent = panel,
		})
		return
	end
	local kind = GOAL_ICON[goal.kind] or "star"
	if not goalIcon or goalIcon.Name ~= "Icon_" .. kind then
		if goalIcon then
			goalIcon:Destroy()
		end
		goalIcon = Icon.new({
			kind = kind,
			size = UDim2.fromOffset(46, 46),
			position = UDim2.new(0, 10, 0.5, 0),
			anchor = Vector2.new(0, 0.5),
			parent = panel,
		})
	end
	local coins = math.min(Profile.coins(), goal.price)
	goalText.Text = `{goal.name}: {NumberFormat.abbreviate(coins)} / {NumberFormat.abbreviate(goal.price)}`
	goalBar.set(goal.progress, Theme.colors.accent, "")
end

-- Menu ------------------------------------------------------------------------------------------------

local function buildMenu(root: Frame)
	local column = create("Frame", {
		Name = "Menu",
		BackgroundTransparency = 1,
		Size = UDim2.fromOffset(72, 3 * 72 + 2 * 10),
		Position = if touchLayout then UDim2.new(1, -MARGIN, 0, MARGIN) else UDim2.new(0, MARGIN, 0.5, 20),
		AnchorPoint = if touchLayout then Vector2.new(1, 0) else Vector2.new(0, 0.5),
		Parent = root,
	}, {
		create("UIListLayout", {
			Padding = UDim.new(0, 10),
			SortOrder = Enum.SortOrder.LayoutOrder,
		}),
	})
	local entries = {
		{ Theme.glyphs.shop, Strings.get("menuShop"), "Shop", { kind = "axe", mode = "preview" } },
		{ Theme.glyphs.book, Strings.get("menuLog"), "LumberLog", {} },
		{ Theme.glyphs.gear, Strings.get("menuSettings"), "Settings", {} },
	}
	for i, entry in entries do
		Button.new({
			name = entry[3] .. "Button",
			icon = entry[1],
			caption = entry[2],
			style = "neutral",
			size = UDim2.fromOffset(72, 72),
			order = i,
			parent = column,
			onClick = function()
				Router.toggle(entry[3], entry[4])
			end,
		})
	end
end

-- Lifecycle -------------------------------------------------------------------------------------------

function HUD:Start()
	if started then
		return
	end
	started = true
	Router.start()
	touchLayout = UserInputService.TouchEnabled and not UserInputService.MouseEnabled
	local _, root = Screen.new("LumberHUD", Theme.layers.hud)
	buildCoins(root)
	buildMeter(root)
	buildAxeBadge(root)
	buildGoal(root)
	buildMenu(root)
	updateMeter()
	updateAxe()
	updateGoal()

	Profile.observe(function(keys: { [string]: boolean })
		if keys.coins then
			setCoins(Profile.coins())
		end
		if keys.backpack or keys.backpackTier then
			updateMeter()
		end
		if keys.axeTier then
			updateAxe()
		end
		if keys.coins or keys.axeTier or keys.backpackTier or keys.zonesUnlocked then
			updateGoal()
		end
	end)

	-- Helping Hands: the server marks our chop events with `helping = true` while the bonus applies.
	local localId = Players.LocalPlayer.UserId
	Profile.remote("TreeChopped").OnClientEvent:Connect(function(batch: any)
		if type(batch) ~= "table" then
			return
		end
		for _, event in batch do
			if type(event) == "table" and event.chopperUserId == localId and event.helping == true then
				showHelping(EconomyConfig.helpingHandsWindow)
				break
			end
		end
	end)
	Profile.remote("Notify").OnClientEvent:Connect(function(payload: any)
		if type(payload) == "table" and payload.key == "HelpingHands" then
			showHelping(EconomyConfig.helpingHandsWindow)
		end
	end)
end

return HUD
