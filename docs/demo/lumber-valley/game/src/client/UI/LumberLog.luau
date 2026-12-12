--!strict
-- Lumber Log (GDD Panels 5): a four-page collection book, one page per tree type. Opened from the village
-- lectern prompt (`Opens = "LumberLog"`) or the HUD menu. Each page shows lifetime wood chopped, the three
-- milestone badges (100 / 1,000 / 10,000) and an Equip button for every earned title (SetTitle(titleId)).
-- Earned state is derived from the server-sent lifetimeWood mirror; LumberLogService re-checks it on SetTitle.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local TreeConfig = require(Shared:WaitForChild("Config"):WaitForChild("TreeConfig")) :: any
local Logic = Shared:WaitForChild("Logic")
local LumberLogRules = require(Logic:WaitForChild("LumberLogRules")) :: any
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

local LumberLog = {}

local modal: any = nil
local page = 1
local isOpen = false
local pageHolder: ScrollingFrame? = nil
local pageLabel: TextLabel? = nil
local totalLabel: TextLabel? = nil
local prevButton: any = nil
local nextButton: any = nil
local firstButton: GuiObject? = nil

local function titlesFor(woodType: string): { any }
	local list = {}
	for _, title in LumberLogRules.TITLES do
		if title.woodType == woodType then
			table.insert(list, title)
		end
	end
	return list
end

local function render()
	local holder = pageHolder
	if not isOpen or not holder then
		return
	end
	for _, child in holder:GetChildren() do
		if child:IsA("GuiObject") then
			child:Destroy()
		end
	end
	firstButton = nil
	local woodType = TreeConfig.order[page]
	local info = TreeConfig.types[woodType]
	local lifetime = Profile.lifetimeWood()
	local chopped = lifetime[woodType] or 0
	local equipped = Profile.state.get("titleEquipped")

	if pageLabel then
		pageLabel.Text = `{page} / {#TreeConfig.order}`
	end
	if totalLabel then
		totalLabel.Text = `All wood: {NumberFormat.abbreviate(LumberLogRules.totalWood(lifetime))}`
	end
	if prevButton then
		prevButton.setEnabled(page > 1)
	end
	if nextButton then
		nextButton.setEnabled(page < #TreeConfig.order)
	end

	-- Page header: wood badge, name, chopped count.
	local header = Panel.new({
		name = "Header",
		size = UDim2.new(1, 0, 0, 84),
		color = Theme.colors.panelDeep,
		order = 1,
		parent = holder,
	})
	Icon.wood(woodType, info and info.chipColor, { size = UDim2.fromOffset(60, 60), parent = header }).Position =
		UDim2.new(0, 12, 0.5, -30)
	Label.new({
		name = "WoodName",
		text = `{woodType}`,
		size = UDim2.new(0.5, -84, 0, 40),
		position = UDim2.fromOffset(84, 6),
		alignX = Enum.TextXAlignment.Left,
		maxText = Theme.text.title,
		color = Theme.colors.accent,
		parent = header,
	})
	Label.new({
		name = "Chopped",
		text = `{NumberFormat.abbreviate(chopped)} chopped`,
		size = UDim2.new(0.5, -84, 0, 30),
		position = UDim2.new(0, 84, 1, -6),
		anchor = Vector2.new(0, 1),
		alignX = Enum.TextXAlignment.Left,
		maxText = Theme.text.body,
		parent = header,
	})

	local badges = create("Frame", {
		Name = "Milestones",
		BackgroundTransparency = 1,
		Size = UDim2.new(1, 0, 0, 250), -- fixed height; the page scrolls on short screens
		LayoutOrder = 2,
		Parent = holder,
	}, {
		create("UIListLayout", {
			FillDirection = Enum.FillDirection.Horizontal,
			HorizontalAlignment = Enum.HorizontalAlignment.Center,
			Padding = UDim.new(0, 12),
			SortOrder = Enum.SortOrder.LayoutOrder,
		}),
	})
	for i, title in titlesFor(woodType) do
		local earned = chopped >= title.threshold
		local card = Panel.new({
			name = title.id,
			size = UDim2.new(1 / 3, -8, 1, 0),
			color = if earned then Theme.colors.raised else Theme.colors.panelDeep,
			order = i,
			parent = badges,
		})
		local stroke = card:FindFirstChildOfClass("UIStroke")
		if stroke and equipped == title.id then
			stroke.Color = Theme.colors.accent
		end
		Icon.new({
			kind = if earned then "star" else "lock",
			size = UDim2.fromOffset(56, 56),
			position = UDim2.new(0.5, 0, 0, 10),
			anchor = Vector2.new(0.5, 0),
			parent = card,
		})
		Label.new({
			name = "Threshold",
			text = NumberFormat.abbreviate(title.threshold),
			size = UDim2.new(1, -16, 0, 30),
			position = UDim2.new(0.5, 0, 0, 72),
			anchor = Vector2.new(0.5, 0),
			maxText = Theme.text.heading,
			color = if earned then Theme.colors.accent else Theme.colors.textDim,
			parent = card,
		})
		Label.new({
			name = "TitleName",
			text = `"{title.name}"`,
			size = UDim2.new(1, -16, 0, 28),
			position = UDim2.new(0.5, 0, 0, 104),
			anchor = Vector2.new(0.5, 0),
			maxText = Theme.text.small,
			color = if earned then Theme.colors.text else Theme.colors.textDim,
			parent = card,
		})
		local actionSize = UDim2.new(1, -20, 0, Theme.touch)
		local actionPos = UDim2.new(0.5, 0, 1, -10)
		if not earned then
			local bar = ProgressBar.new({
				name = "Progress",
				size = UDim2.new(1, -20, 0, 26),
				position = UDim2.new(0.5, 0, 1, -24),
				anchor = Vector2.new(0.5, 1),
				parent = card,
			})
			bar.set(
				chopped / title.threshold,
				Theme.colors.accent,
				`{NumberFormat.abbreviate(chopped)} / {NumberFormat.abbreviate(title.threshold)}`
			)
		elseif equipped == title.id then
			Label.new({
				name = "Equipped",
				text = `{Theme.glyphs.check} {Strings.get("equipped")}`,
				size = actionSize,
				position = actionPos,
				anchor = Vector2.new(0.5, 1),
				maxText = Theme.text.body,
				color = Theme.colors.good,
				parent = card,
			})
		else
			local equip = Button.new({
				name = "Equip",
				text = "Equip",
				style = "accent",
				size = actionSize,
				position = actionPos,
				anchor = Vector2.new(0.5, 1),
				parent = card,
				onClick = function()
					Profile.remote("SetTitle"):FireServer(title.id) -- server checks it is earned
				end,
			})
			firstButton = firstButton or equip.instance
		end
	end
end

function LumberLog:Start()
	if modal then
		return
	end
	Router.start()
	local _, root = Screen.new("LumberLog", Theme.layers.panel)
	modal = Panel.modal({
		name = "LumberLog",
		title = Strings.get("logTitle"),
		width = 800,
		height = 560,
		parent = root,
		onClose = function()
			Router.close("LumberLog")
		end,
	})
	local body: Frame = modal.body
	pageHolder = Panel.list({
		name = "Page",
		size = UDim2.new(1, 0, 1, -(Theme.touch + 12)),
		padding = 12,
		parent = body,
	})
	local footer = create("Frame", {
		Name = "Footer",
		BackgroundTransparency = 1,
		Size = UDim2.new(1, 0, 0, Theme.touch),
		Position = UDim2.new(0, 0, 1, 0),
		AnchorPoint = Vector2.new(0, 1),
		Parent = body,
	})
	prevButton = Button.new({
		name = "Prev",
		icon = Theme.glyphs.left,
		style = "neutral",
		size = UDim2.fromOffset(Theme.touch + 16, Theme.touch),
		parent = footer,
		onClick = function()
			page = math.max(1, page - 1)
			render()
		end,
	})
	nextButton = Button.new({
		name = "Next",
		icon = Theme.glyphs.right,
		style = "neutral",
		size = UDim2.fromOffset(Theme.touch + 16, Theme.touch),
		position = UDim2.fromOffset(Theme.touch + 28, 0),
		parent = footer,
		onClick = function()
			page = math.min(#TreeConfig.order, page + 1)
			render()
		end,
	})
	pageLabel = Label.new({
		name = "PageNumber",
		size = UDim2.new(0, 120, 1, 0),
		position = UDim2.fromOffset(2 * Theme.touch + 44, 0),
		alignX = Enum.TextXAlignment.Left,
		maxText = Theme.text.body,
		color = Theme.colors.textDim,
		parent = footer,
	})
	totalLabel = Label.new({
		name = "Total",
		size = UDim2.new(0.45, 0, 1, 0),
		position = UDim2.fromScale(1, 0),
		anchor = Vector2.new(1, 0),
		alignX = Enum.TextXAlignment.Right,
		maxText = Theme.text.body,
		parent = footer,
	})

	Router.register("LumberLog", {
		open = function()
			isOpen = true
			modal.setVisible(true)
			render()
		end,
		close = function()
			isOpen = false
			modal.setVisible(false)
		end,
		firstSelectable = function()
			return firstButton or nextButton.instance
		end,
	})
	Profile.observe(function(keys: { [string]: boolean })
		if keys.lifetimeWood or keys.titleEquipped then
			render()
		end
	end)
end

return LumberLog
