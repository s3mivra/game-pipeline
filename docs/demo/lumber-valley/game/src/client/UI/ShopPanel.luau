--!strict
-- Axe Shop (Tinker's Forge) and Backpack Shop (Tailor's Tent) panels, plus the read-only Shop preview opened
-- from the HUD menu. Vertical list of tiers with owned / next / locked states. The Buy button is disabled with
-- "Need 180 more" when unaffordable. Buying only happens in "buy" mode (opened by the Forge / Tent prompts).
-- The client sends ONLY the requested tier (RequestBuyAxe / RequestBuyBackpack); price, ownership and coins
-- are validated by ShopService. Coin numbers shown here are the server-sent ClientState mirror.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Config = Shared:WaitForChild("Config")
local AxeConfig = require(Config:WaitForChild("AxeConfig")) :: any
local BackpackConfig = require(Config:WaitForChild("BackpackConfig")) :: any
local NumberFormat = require(Shared:WaitForChild("Logic"):WaitForChild("NumberFormat")) :: any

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
local Icon = require(Components:WaitForChild("Icon")) :: any

local ShopPanel = {}

local ROW_H = 80
local PENDING_TIMEOUT = 2 -- seconds a Buy button stays locked waiting for the server's StateUpdate

local CATALOG = {
	axe = {
		tiers = AxeConfig.tiers,
		remote = "RequestBuyAxe",
		owned = function()
			return Profile.axeTier()
		end,
		stat = function(item: any)
			return `×{item.woodPerChop} wood per chop`
		end,
		icon = "axe",
		title = "shopAxeTitle",
	},
	backpack = {
		tiers = BackpackConfig.tiers,
		remote = "RequestBuyBackpack",
		owned = function()
			return Profile.backpackTier()
		end,
		stat = function(item: any)
			return `Holds {NumberFormat.abbreviate(item.capacity)} wood`
		end,
		icon = "backpack",
		title = "shopPackTitle",
	},
}

local modal: any = nil
local list: ScrollingFrame? = nil
local hint: TextLabel? = nil
local tabs: { [string]: any } = {}
local kind = "axe"
local mode = "preview"
local isOpen = false
local pendingTier: number? = nil
local pendingAt = 0
local firstButton: GuiObject? = nil

local function clearList()
	firstButton = nil
	if list then
		for _, child in list:GetChildren() do
			if child:IsA("GuiObject") then
				child:Destroy()
			end
		end
	end
end

local function buildRow(item: any, index: number, entry: any, owned: number, coins: number)
	local parent = list
	if not parent then
		return
	end
	local state = if index <= owned then "owned" elseif index == owned + 1 then "next" else "locked"
	local row = Panel.new({
		name = "Tier" .. index,
		size = UDim2.new(1, 0, 0, ROW_H),
		color = if state == "next" then Theme.colors.raised else Theme.colors.panelDeep,
		order = index,
		parent = parent,
	})
	local stroke = row:FindFirstChildOfClass("UIStroke")
	if stroke and state == "next" then
		stroke.Color = Theme.colors.accent
	end
	Icon.new({
		kind = if state == "locked" then "lock" else entry.icon,
		size = UDim2.fromOffset(52, 52),
		position = UDim2.new(0, 12, 0.5, 0),
		anchor = Vector2.new(0, 0.5),
		parent = row,
	})
	local dim = state ~= "next"
	Label.new({
		name = "Name",
		text = item.name,
		size = UDim2.new(0.42, -76, 0, 32),
		position = UDim2.fromOffset(76, 8),
		alignX = Enum.TextXAlignment.Left,
		maxText = Theme.text.body,
		color = if dim and state == "locked" then Theme.colors.textDim else Theme.colors.text,
		parent = row,
	})
	Label.new({
		name = "Stat",
		text = entry.stat(item),
		size = UDim2.new(0.42, -76, 0, 26),
		position = UDim2.new(0, 76, 1, -8),
		anchor = Vector2.new(0, 1),
		alignX = Enum.TextXAlignment.Left,
		maxText = Theme.text.small,
		color = Theme.colors.textDim,
		parent = row,
	})
	-- Price.
	local priceFrame = create("Frame", {
		Name = "Price",
		BackgroundTransparency = 1,
		Size = UDim2.new(0.2, 0, 0, 40),
		Position = UDim2.new(0.42, 8, 0.5, 0),
		AnchorPoint = Vector2.new(0, 0.5),
		Parent = row,
	})
	if item.cost > 0 then
		Icon.new({
			kind = "coin",
			size = UDim2.fromOffset(30, 30),
			position = UDim2.new(0, 0, 0.5, -15),
			parent = priceFrame,
		})
		Label.new({
			text = NumberFormat.abbreviate(item.cost),
			size = UDim2.new(1, -38, 1, 0),
			position = UDim2.fromOffset(38, 0),
			alignX = Enum.TextXAlignment.Left,
			maxText = Theme.text.body,
			color = if state == "locked" then Theme.colors.textDim else Theme.colors.text,
			parent = priceFrame,
		})
	end

	-- Action / status (right side).
	local actionSize = UDim2.new(0.36, -20, 0, Theme.touch)
	local actionPos = UDim2.new(1, -12, 0.5, 0)
	if state == "owned" then
		local isCurrent = index == owned
		Label.new({
			name = "Status",
			text = `{Theme.glyphs.check} {Strings.get(if isCurrent then "equipped" else "owned")}`,
			size = actionSize,
			position = actionPos,
			anchor = Vector2.new(1, 0.5),
			maxText = Theme.text.body,
			color = Theme.colors.good,
			parent = row,
		})
	elseif state == "locked" then
		Label.new({
			name = "Status",
			text = Strings.get("buyPrevious"),
			size = actionSize,
			position = actionPos,
			anchor = Vector2.new(1, 0.5),
			maxText = Theme.text.small,
			color = Theme.colors.textDim,
			parent = row,
		})
	elseif mode ~= "buy" then
		local short = item.cost - coins
		Label.new({
			name = "Status",
			text = if short > 0
				then Strings.get("needMore", { n = short })
				else `{Theme.glyphs.check} Ready to buy!`,
			size = actionSize,
			position = actionPos,
			anchor = Vector2.new(1, 0.5),
			maxText = Theme.text.small,
			color = if short > 0 then Theme.colors.textDim else Theme.colors.good,
			parent = row,
		})
	else
		local short = item.cost - coins
		local waiting = pendingTier == index and os.clock() - pendingAt < PENDING_TIMEOUT
		local buy = Button.new({
			name = "Buy",
			text = if short > 0 then Strings.get("needMore", { n = short }) else Strings.get("buy"),
			icon = if short > 0 then nil else Theme.glyphs.coin,
			style = "accent",
			size = actionSize,
			position = actionPos,
			anchor = Vector2.new(1, 0.5),
			maxText = Theme.text.body,
			parent = row,
			onClick = function()
				-- Intent only: the server re-checks tier == owned + 1 and spends the coins itself.
				pendingTier, pendingAt = index, os.clock()
				Profile.remote(entry.remote):FireServer(index)
				ShopPanel.refresh()
				task.delay(PENDING_TIMEOUT, function()
					if pendingTier == index then
						pendingTier = nil
						ShopPanel.refresh()
					end
				end)
			end,
		})
		buy.setEnabled(short <= 0 and not waiting)
		firstButton = buy.instance
	end
end

function ShopPanel.refresh()
	if not isOpen or not modal then
		return
	end
	local entry = CATALOG[kind]
	local owned = entry.owned()
	if pendingTier and owned >= pendingTier then
		pendingTier = nil
	end
	modal.title.Text = Strings.get(if mode == "buy" then entry.title else "shopPreviewTitle")
	if hint then
		hint.Visible = mode ~= "buy"
	end
	for name, tab in tabs do
		tab.setStyle(if name == kind then "accent" else "ghost")
		tab.instance.Visible = mode ~= "buy"
	end
	if list then
		-- Buy mode hides the tabs, so the list takes the full body height.
		local offset = if mode == "buy" then 0 else Theme.touch + 12
		list.Size = UDim2.new(1, 0, 1, -offset)
		list.Position = UDim2.fromOffset(0, offset)
	end
	clearList()
	local coins = Profile.coins()
	for index, item in entry.tiers do
		buildRow(item, index, entry, owned, coins)
	end
	if not firstButton then
		firstButton = modal.closeButton.instance
	end
end

local function open(args: any)
	kind = if args.kind == "backpack" then "backpack" else "axe"
	mode = if args.mode == "buy" then "buy" else "preview"
	isOpen = true
	modal.setVisible(true)
	ShopPanel.refresh()
end

local function close()
	isOpen = false
	pendingTier = nil
	modal.setVisible(false)
	clearList()
end

function ShopPanel:Start()
	if modal then
		return
	end
	Router.start()
	local _, root = Screen.new("LumberShop", Theme.layers.panel)
	modal = Panel.modal({
		name = "Shop",
		title = Strings.get("shopAxeTitle"),
		width = 760,
		height = 600,
		parent = root,
		onClose = function()
			Router.close("Shop")
		end,
	})
	local body: Frame = modal.body
	-- Tabs + hint (preview mode only).
	local tabRow = create("Frame", {
		Name = "Tabs",
		BackgroundTransparency = 1,
		Size = UDim2.new(1, 0, 0, Theme.touch),
		Parent = body,
	}, {
		create("UIListLayout", {
			FillDirection = Enum.FillDirection.Horizontal,
			Padding = UDim.new(0, 10),
			SortOrder = Enum.SortOrder.LayoutOrder,
		}),
	})
	for i, name in { "axe", "backpack" } do
		tabs[name] = Button.new({
			name = name .. "Tab",
			text = if name == "axe" then "Axes" else "Backpacks",
			icon = Theme.glyphs[name],
			style = "ghost",
			size = UDim2.fromOffset(200, Theme.touch),
			order = i,
			parent = tabRow,
			onClick = function()
				kind = name
				ShopPanel.refresh()
			end,
		})
	end
	hint = Label.new({
		name = "Hint",
		text = Strings.get("shopPreviewHint"),
		size = UDim2.new(1, -430, 0, Theme.touch),
		position = UDim2.new(1, 0, 0, 0),
		anchor = Vector2.new(1, 0),
		alignX = Enum.TextXAlignment.Right,
		maxText = Theme.text.small,
		color = Theme.colors.textDim,
		parent = body,
	})
	list = Panel.list({
		name = "Tiers",
		size = UDim2.new(1, 0, 1, -(Theme.touch + 12)),
		position = UDim2.fromOffset(0, Theme.touch + 12),
		parent = body,
	})

	Router.register("Shop", {
		open = open,
		close = close,
		firstSelectable = function()
			return firstButton
		end,
	})
	Profile.observe(function(keys: { [string]: boolean })
		if keys.coins or keys.axeTier or keys.backpackTier then
			ShopPanel.refresh()
		end
	end)
end

return ShopPanel
