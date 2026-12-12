--!strict
-- Toast queue (GDD Notifications): top-centre under the Next Goal tracker, max 3 visible, the rest queue.
-- Driven by the server `Notify` remote ({ key, params }) and resolved through Shared/Config/UIStrings.
-- `Sold` renders the non-blocking sell confirmation: "+340 coins!" with per-wood-type breakdown chips.
-- `ZoneOpened` (FireAllClients) renders as an accent celebration toast. Other UI modules may call
-- Toasts.show(text, opts) for local, purely informational messages.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local TweenService = game:GetService("TweenService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local TreeConfig = require(Shared:WaitForChild("Config"):WaitForChild("TreeConfig")) :: any
local NumberFormat = require(Shared:WaitForChild("Logic"):WaitForChild("NumberFormat")) :: any

local UI = script.Parent
local Theme = require(UI:WaitForChild("Theme")) :: any
local Screen = require(UI:WaitForChild("Screen")) :: any
local Profile = require(UI:WaitForChild("Profile")) :: any
local Strings = require(UI:WaitForChild("Strings")) :: any
local Components = UI:WaitForChild("Components")
local create = require(Components:WaitForChild("Create")) :: any
local Label = require(Components:WaitForChild("Label")) :: any
local Panel = require(Components:WaitForChild("Panel")) :: any
local Icon = require(Components:WaitForChild("Icon")) :: any

local Toasts = {}

local MAX_VISIBLE = 3
local MAX_QUEUE = 12
local DURATION = 3
local WIDTH = 440
local HEIGHT = 54

export type Options = {
	style: string?, -- "info" | "success" | "warn" | "celebrate"
	icon: string?, -- Icon kind
	breakdown: { [string]: number }?, -- wood type -> amount (Sold)
	duration: number?,
}

local container: Frame? = nil
local queue: { { text: string, opts: Options } } = {}
local visible = 0
local order = 0
local started = false
-- Suppress identical messages that arrive in a burst (e.g. repeated "Backpack full" while chopping).
local lastText = ""
local lastAt = 0

local STYLE_ICON = { warn = "lock", success = "star", celebrate = "star", info = "star" }
local KEY_STYLE: { [string]: string } = {
	BackpackFull = "warn",
	BackpackAlmostFull = "warn",
	NeedsAxe = "warn",
	NotEnoughCoins = "warn",
	ZoneLocked = "warn",
	ZoneOpened = "celebrate",
	Sold = "success",
	BoughtAxe = "success",
	BoughtBackpack = "success",
	TitleEarned = "celebrate",
	FellingBonus = "success",
	HelpingHands = "info",
	ProfileLoadFailed = "warn",
}
local KEY_ICON: { [string]: string } = {
	BackpackFull = "backpack",
	BackpackAlmostFull = "backpack",
	NeedsAxe = "axe",
	NotEnoughCoins = "coin",
	ZoneLocked = "lock",
	Sold = "coin",
	BoughtAxe = "axe",
	BoughtBackpack = "backpack",
	HelpingHands = "heart",
}

local pump: () -> ()

local function render(text: string, opts: Options)
	local parent = container
	if not parent then
		return
	end
	visible += 1
	order += 1
	local style = opts.style or "info"
	local celebrate = style == "celebrate"

	local holder = create("Frame", {
		Name = "Toast",
		BackgroundTransparency = 1,
		Size = UDim2.fromOffset(WIDTH, HEIGHT),
		LayoutOrder = order,
		Parent = parent,
	})
	local toast = Panel.new({
		name = "Body",
		size = UDim2.fromScale(1, 1),
		position = UDim2.fromScale(0.5, 0),
		anchor = Vector2.new(0.5, 0),
		color = if celebrate then Theme.colors.accent else Theme.colors.panel,
		parent = holder,
	})
	local stroke = toast:FindFirstChildOfClass("UIStroke")
	if stroke and style == "warn" then
		stroke.Color = Theme.colors.bad
	end
	local scale = create("UIScale", { Scale = 0.6, Parent = toast })
	local textColor = if celebrate then Theme.colors.accentText else Theme.colors.text

	Icon.new({
		kind = opts.icon or STYLE_ICON[style] or "star",
		size = UDim2.fromOffset(38, 38),
		position = UDim2.new(0, 8, 0.5, 0),
		anchor = Vector2.new(0, 0.5),
		parent = toast,
	})

	local chips = 0
	if opts.breakdown then
		local row = create("Frame", {
			Name = "Breakdown",
			BackgroundTransparency = 1,
			Size = UDim2.new(0.5, -10, 1, -12),
			Position = UDim2.new(1, -8, 0.5, 0),
			AnchorPoint = Vector2.new(1, 0.5),
			Parent = toast,
		}, {
			create("UIListLayout", {
				FillDirection = Enum.FillDirection.Horizontal,
				HorizontalAlignment = Enum.HorizontalAlignment.Right,
				VerticalAlignment = Enum.VerticalAlignment.Center,
				Padding = UDim.new(0, 6),
				SortOrder = Enum.SortOrder.LayoutOrder,
			}),
		})
		for i, woodType in TreeConfig.order do
			local amount = opts.breakdown[woodType]
			if type(amount) == "number" and amount > 0 then
				chips += 1
				local chip = create("Frame", {
					Name = woodType,
					BackgroundTransparency = 1,
					Size = UDim2.new(0, 74, 1, 0),
					LayoutOrder = i,
					Parent = row,
				})
				local info = TreeConfig.types[woodType]
				Icon.wood(woodType, info and info.chipColor, {
					size = UDim2.fromOffset(28, 28),
					parent = chip,
				}).Position =
					UDim2.new(0, 0, 0.5, -14)
				Label.new({
					text = NumberFormat.abbreviate(amount),
					size = UDim2.new(1, -32, 1, 0),
					position = UDim2.fromOffset(32, 0),
					alignX = Enum.TextXAlignment.Left,
					maxText = Theme.text.small,
					color = textColor,
					parent = chip,
				})
			end
		end
	end

	Label.new({
		name = "Text",
		text = text,
		size = UDim2.new(if chips > 0 then 0.5 else 1, if chips > 0 then -56 else -66, 1, -10),
		position = UDim2.new(0, 54, 0.5, 0),
		anchor = Vector2.new(0, 0.5),
		alignX = Enum.TextXAlignment.Left,
		maxText = Theme.text.body,
		color = textColor,
		parent = toast,
	})

	TweenService:Create(scale, Theme.tween.pop, { Scale = 1 }):Play()
	task.delay(opts.duration or DURATION, function()
		local out = TweenService:Create(toast, Theme.tween.normal, {
			Position = UDim2.new(0.5, 0, 0, -HEIGHT),
			BackgroundTransparency = 1,
		})
		TweenService:Create(scale, Theme.tween.normal, { Scale = 0.6 }):Play()
		out:Play()
		out.Completed:Wait()
		holder:Destroy()
		visible -= 1
		pump()
	end)
end

pump = function()
	while visible < MAX_VISIBLE and #queue > 0 do
		local item = table.remove(queue, 1)
		if item then
			render(item.text, item.opts)
		end
	end
end

function Toasts.show(text: string, opts: Options?)
	local now = os.clock()
	if text == lastText and now - lastAt < 1.5 then
		return
	end
	lastText, lastAt = text, now
	if #queue >= MAX_QUEUE then
		table.remove(queue, 1)
	end
	table.insert(queue, { text = text, opts = opts or {} })
	if container then
		pump()
	end
end

local function onNotify(payload: any)
	if type(payload) ~= "table" or type(payload.key) ~= "string" then
		return
	end
	local key: string = payload.key
	local params = if type(payload.params) == "table" then payload.params else {}
	if key == "HelpingHands" then
		return -- shown as the persistent HUD badge instead of a toast
	end
	local text = Strings.notify(key, params)
	if not text then
		return
	end
	local breakdown = nil
	if key == "Sold" and type(params.breakdown) == "table" then
		breakdown = params.breakdown
	end
	Toasts.show(text, {
		style = KEY_STYLE[key] or "info",
		icon = KEY_ICON[key],
		breakdown = breakdown,
		duration = if key == "ZoneOpened" then 4.5 else nil,
	})
end

function Toasts:Start()
	if started then
		return
	end
	started = true
	local _, root = Screen.new("LumberToasts", Theme.layers.toast)
	container = create("Frame", {
		Name = "Queue",
		BackgroundTransparency = 1,
		Size = UDim2.fromOffset(WIDTH, MAX_VISIBLE * (HEIGHT + 8)),
		Position = UDim2.new(0.5, 0, 0, 92),
		AnchorPoint = Vector2.new(0.5, 0),
		Parent = root,
	}, {
		create("UIListLayout", {
			Padding = UDim.new(0, 8),
			SortOrder = Enum.SortOrder.LayoutOrder,
			HorizontalAlignment = Enum.HorizontalAlignment.Center,
		}),
	})
	Profile.remote("Notify").OnClientEvent:Connect(onNotify)
	pump()
end

return Toasts
