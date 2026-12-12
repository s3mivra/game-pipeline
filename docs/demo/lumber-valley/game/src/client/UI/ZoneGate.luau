--!strict
-- Zone gates, per player (ARCHITECTURE: gates are never changed per player on the server).
--  * Local gate state: for every `ZoneGate` the local player owns (ClientState.zonesUnlocked) the gate sinks
--    with a CFrame tween and stops colliding on THIS client only. Re-applied when a gate streams back in.
--    Bypassing a gate gains nothing: ChopService rejects chops in locked zones.
--  * Gate signs: a client-side SurfaceGui (front and back) with zone name, cost and required axe.
--  * Zone Unlock dialog (opened by the gate ProximityPrompt, `Opens = "ZoneUnlock"`): zone thumbnail, cost,
--    previous zone / required axe / coins with ✔ / ✖, Confirm / Cancel. Confirm sends only the zone id
--    (RequestUnlockZone); ZoneService re-validates everything and spends the coins.
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local TweenService = game:GetService("TweenService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Config = Shared:WaitForChild("Config")
local AxeConfig = require(Config:WaitForChild("AxeConfig")) :: any
local TreeConfig = require(Config:WaitForChild("TreeConfig")) :: any
local ZoneConfig = require(Config:WaitForChild("ZoneConfig")) :: any
local NumberFormat = require(Shared:WaitForChild("Logic"):WaitForChild("NumberFormat")) :: any
local ZoneRules = require(Shared:WaitForChild("Logic"):WaitForChild("ZoneRules")) :: any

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

local ZoneGate = {}

local GATE_TAG = "ZoneGate"
local OPEN_TWEEN = TweenInfo.new(1.2, Enum.EasingStyle.Quad, Enum.EasingDirection.InOut)

type GateRecord = {
	instance: Instance,
	zoneId: number,
	opened: boolean,
	signs: { SurfaceGui },
	signLabels: { { title: TextLabel, detail: TextLabel } },
}

local gates: { [Instance]: GateRecord } = {}
local signFolder: Folder? = nil

-- Dialog state.
local modal: any = nil
local dialogZone: number? = nil
local thumb: Frame? = nil
local thumbLabel: TextLabel? = nil
local checkRows: { { icon: TextLabel, text: TextLabel } } = {}
local confirmButton: any = nil
local cancelButton: any = nil
local pendingUntil = 0

---------------------------------------------------------------------------------------------------
-- Local gate open / close
---------------------------------------------------------------------------------------------------

local function gateParts(instance: Instance): { BasePart }
	local parts = {}
	if instance:IsA("BasePart") then
		table.insert(parts, instance)
	end
	for _, d in instance:GetDescendants() do
		if d:IsA("BasePart") then
			table.insert(parts, d)
		end
	end
	return parts
end

local function signAdornee(instance: Instance): BasePart?
	if instance:IsA("BasePart") then
		return instance
	end
	local best: BasePart? = nil
	local bestArea = 0
	for _, part in gateParts(instance) do
		local area = part.Size.X * part.Size.Y
		if area > bestArea then
			best, bestArea = part, area
		end
	end
	return best
end

local function setOpen(record: GateRecord, open: boolean, animate: boolean)
	if record.opened == open then
		return
	end
	record.opened = open
	for _, part in gateParts(record.instance) do
		local home = part:GetAttribute("LocalHomeCFrame")
		if typeof(home) ~= "CFrame" then
			home = part.CFrame
			part:SetAttribute("LocalHomeCFrame", home) -- client-side attribute, never replicated
		end
		local target = if open
			then (home :: CFrame) - Vector3.new(0, part.Size.Y + 0.5, 0)
			else home :: CFrame
		part.CanCollide = not open
		part.CanQuery = not open
		if animate then
			TweenService:Create(part, OPEN_TWEEN, { CFrame = target }):Play()
		else
			part.CFrame = target
		end
	end
	for _, sign in record.signs do
		sign.Enabled = not open
	end
end

---------------------------------------------------------------------------------------------------
-- Gate signs
---------------------------------------------------------------------------------------------------

local function signText(zoneId: number): (string, string)
	local zone = ZoneConfig.zones[zoneId]
	if not zone then
		return "", ""
	end
	local axe = AxeConfig.tiers[zone.requiredAxe]
	local detail = `{NumberFormat.abbreviate(zone.unlockCost)} coins`
	if axe and zone.requiredAxe > 1 then
		detail ..= ` · {axe.name}`
	end
	return zone.name, detail
end

local function buildSigns(record: GateRecord)
	local adornee = signAdornee(record.instance)
	if not adornee or not signFolder then
		return
	end
	local title, detail = signText(record.zoneId)
	for _, face in { Enum.NormalId.Front, Enum.NormalId.Back } do
		local sign = create("SurfaceGui", {
			Name = `GateSign_{record.zoneId}_{face.Name}`,
			Adornee = adornee,
			Face = face,
			SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud,
			PixelsPerStud = 40,
			LightInfluence = 0,
			MaxDistance = 120,
			Parent = signFolder,
		})
		local board = Panel.new({
			name = "Board",
			size = UDim2.fromScale(0.7, 0.32),
			position = UDim2.fromScale(0.5, 0.12),
			anchor = Vector2.new(0.5, 0),
			color = Theme.colors.panel,
			parent = sign,
		})
		local titleLabel = Label.new({
			name = "Title",
			text = `{Theme.glyphs.lock} {title}`,
			size = UDim2.fromScale(0.92, 0.5),
			position = UDim2.fromScale(0.5, 0.06),
			anchor = Vector2.new(0.5, 0),
			maxText = 120,
			color = Theme.colors.accent,
			parent = board,
		})
		local detailLabel = Label.new({
			name = "Detail",
			text = detail,
			size = UDim2.fromScale(0.92, 0.36),
			position = UDim2.fromScale(0.5, 0.94),
			anchor = Vector2.new(0.5, 1),
			maxText = 90,
			parent = board,
		})
		table.insert(record.signs, sign)
		table.insert(record.signLabels, { title = titleLabel, detail = detailLabel })
	end
end

---------------------------------------------------------------------------------------------------
-- Registration (streaming-safe)
---------------------------------------------------------------------------------------------------

local function isUnlocked(zoneId: number): boolean
	return Profile.state.isZoneUnlocked(zoneId)
end

local function refreshGates(animate: boolean)
	for _, record in gates do
		setOpen(record, isUnlocked(record.zoneId), animate)
	end
end

local function addGate(instance: Instance)
	if gates[instance] then
		return
	end
	local zoneId = instance:GetAttribute("ZoneId")
	if type(zoneId) ~= "number" or not ZoneConfig.zones[zoneId] then
		return
	end
	local record: GateRecord =
		{ instance = instance, zoneId = zoneId, opened = false, signs = {}, signLabels = {} }
	gates[instance] = record
	buildSigns(record)
	if Profile.state.isLoaded() then
		setOpen(record, isUnlocked(zoneId), false)
	end
end

local function removeGate(instance: Instance)
	local record = gates[instance]
	if not record then
		return
	end
	gates[instance] = nil
	for _, sign in record.signs do
		sign:Destroy()
	end
end

---------------------------------------------------------------------------------------------------
-- Zone Unlock dialog
---------------------------------------------------------------------------------------------------

local function setCheck(row: { icon: TextLabel, text: TextLabel }, ok: boolean, text: string)
	row.icon.Text = if ok then Theme.glyphs.check else Theme.glyphs.cross
	row.icon.TextColor3 = if ok then Theme.colors.good else Theme.colors.bad
	row.text.Text = text
end

local function refreshDialog()
	local zoneId = dialogZone
	if not zoneId or not modal then
		return
	end
	local zone = ZoneConfig.zones[zoneId]
	if not zone then
		return
	end
	local profile = Profile.snapshot()
	local owned = ZoneRules.isUnlocked(profile, zoneId)
	modal.title.Text = Strings.get(if owned then "zoneOpen" else "zoneTitle", { zone = zone.name })

	if thumb then
		local wood = TreeConfig.types[zone.treeType]
		local rgb = wood and wood.chipColor
		thumb.BackgroundColor3 = if rgb then Color3.fromRGB(rgb.r, rgb.g, rgb.b) else Theme.colors.raised
	end
	if thumbLabel then
		thumbLabel.Text = `{zone.name}\n{zone.treeType} trees`
	end

	local previous = ZoneConfig.zones[zoneId - 1]
	local prevOk = zoneId <= 1 or ZoneRules.isUnlocked(profile, zoneId - 1)
	local axe = AxeConfig.tiers[zone.requiredAxe]
	local axeOk = profile.axeTier >= zone.requiredAxe
	local coins = profile.coins.Coins
	local coinsOk = coins >= zone.unlockCost
	setCheck(checkRows[1], prevOk, if previous then `Open {previous.name}` else "")
	setCheck(checkRows[2], axeOk, `Own the {if axe then axe.name else "axe"}`)
	setCheck(
		checkRows[3],
		coinsOk,
		`{NumberFormat.abbreviate(zone.unlockCost)} coins`
			.. (if coinsOk then "" else ` (need {NumberFormat.abbreviate(zone.unlockCost - coins)} more)`)
	)
	local prevRow = checkRows[1].text.Parent
	if prevRow and prevRow:IsA("GuiObject") then
		prevRow.Visible = previous ~= nil
	end

	local ready = not owned and prevOk and axeOk and coinsOk and os.clock() >= pendingUntil
	if confirmButton then
		confirmButton.instance.Visible = not owned
		confirmButton.setEnabled(ready)
	end
	if cancelButton then
		cancelButton.setText(Strings.get(if owned then "close" else "cancel"))
	end
end

local function buildDialog(root: Frame)
	modal = Panel.modal({
		name = "ZoneUnlock",
		title = "",
		width = 640,
		height = 460,
		parent = root,
		onClose = function()
			Router.close("ZoneUnlock")
		end,
	})
	local body: Frame = modal.body

	-- Zone art thumbnail (flat colour + name until a thumbnail decal is set in Theme.images.zone_N).
	local t = Panel.new({
		name = "Thumbnail",
		size = UDim2.new(0.38, 0, 1, -(Theme.touch + 16)),
		color = Theme.colors.raised,
		parent = body,
	})
	thumb = t
	thumbLabel = Label.new({
		name = "ZoneName",
		size = UDim2.new(1, -16, 0.4, 0),
		position = UDim2.new(0.5, 0, 1, -8),
		anchor = Vector2.new(0.5, 1),
		maxText = Theme.text.body,
		outline = true,
		parent = t,
	})
	Icon.new({
		kind = "star",
		size = UDim2.fromOffset(64, 64),
		position = UDim2.new(0.5, 0, 0.3, 0),
		anchor = Vector2.new(0.5, 0.5),
		parent = t,
	})

	local checks = create("Frame", {
		Name = "Requirements",
		BackgroundTransparency = 1,
		Size = UDim2.new(0.62, -16, 1, -(Theme.touch + 16)),
		Position = UDim2.new(0.38, 16, 0, 0),
		Parent = body,
	}, {
		create("UIListLayout", {
			Padding = UDim.new(0, 10),
			SortOrder = Enum.SortOrder.LayoutOrder,
			VerticalAlignment = Enum.VerticalAlignment.Center,
		}),
	})
	for i = 1, 3 do
		local row = Panel.new({
			name = "Check" .. i,
			size = UDim2.new(1, 0, 0, 60),
			color = Theme.colors.panelDeep,
			order = i,
			parent = checks,
		})
		local icon = Label.new({
			name = "Mark",
			size = UDim2.fromOffset(44, 44),
			position = UDim2.new(0, 8, 0.5, 0),
			anchor = Vector2.new(0, 0.5),
			maxText = Theme.text.title,
			parent = row,
		})
		local text = Label.new({
			name = "Text",
			size = UDim2.new(1, -66, 1, -10),
			position = UDim2.new(0, 58, 0.5, 0),
			anchor = Vector2.new(0, 0.5),
			alignX = Enum.TextXAlignment.Left,
			maxText = Theme.text.body,
			parent = row,
		})
		checkRows[i] = { icon = icon, text = text }
	end

	local buttons = create("Frame", {
		Name = "Buttons",
		BackgroundTransparency = 1,
		Size = UDim2.new(1, 0, 0, Theme.touch),
		Position = UDim2.new(0, 0, 1, 0),
		AnchorPoint = Vector2.new(0, 1),
		Parent = body,
	}, {
		create("UIListLayout", {
			FillDirection = Enum.FillDirection.Horizontal,
			HorizontalAlignment = Enum.HorizontalAlignment.Right,
			Padding = UDim.new(0, 12),
			SortOrder = Enum.SortOrder.LayoutOrder,
		}),
	})
	cancelButton = Button.new({
		name = "Cancel",
		text = Strings.get("cancel"),
		style = "neutral",
		size = UDim2.fromOffset(170, Theme.touch),
		order = 1,
		parent = buttons,
		onClick = function()
			Router.close("ZoneUnlock")
		end,
	})
	confirmButton = Button.new({
		name = "Confirm",
		text = Strings.get("confirm"),
		icon = Theme.glyphs.coin,
		style = "accent",
		size = UDim2.fromOffset(200, Theme.touch),
		order = 2,
		parent = buttons,
		onClick = function()
			local zoneId = dialogZone
			if not zoneId then
				return
			end
			pendingUntil = os.clock() + 1.5
			Profile.remote("RequestUnlockZone"):FireServer(zoneId) -- intent only
			refreshDialog()
			task.delay(1.6, refreshDialog)
		end,
	})

	Router.register("ZoneUnlock", {
		open = function(args: any)
			dialogZone = if type(args.zoneId) == "number" then args.zoneId else nil
			if not dialogZone or not ZoneConfig.zones[dialogZone] then
				Router.close("ZoneUnlock")
				return
			end
			modal.setVisible(true)
			refreshDialog()
		end,
		close = function()
			dialogZone = nil
			modal.setVisible(false)
		end,
		firstSelectable = function()
			return if confirmButton and confirmButton.isEnabled()
				then confirmButton.instance
				else cancelButton.instance
		end,
	})
end

---------------------------------------------------------------------------------------------------
-- Lifecycle
---------------------------------------------------------------------------------------------------

function ZoneGate:Start()
	if modal then
		return
	end
	Router.start()
	local _, root = Screen.new("LumberZoneUnlock", Theme.layers.panel)
	buildDialog(root)

	local folder = Instance.new("Folder")
	folder.Name = "LumberGateSigns"
	folder.Parent = Screen.playerGui() -- SurfaceGuis in PlayerGui with an Adornee stay client-only
	signFolder = folder

	CollectionService:GetInstanceAddedSignal(GATE_TAG):Connect(addGate)
	CollectionService:GetInstanceRemovedSignal(GATE_TAG):Connect(removeGate)
	for _, instance in CollectionService:GetTagged(GATE_TAG) do
		addGate(instance)
	end

	local wasLoaded = false
	Profile.observe(function(keys: { [string]: boolean })
		if keys.zonesUnlocked then
			-- Animate only for unlocks that happen during play, not the join snapshot.
			refreshGates(wasLoaded)
			wasLoaded = true
		end
		if keys.coins or keys.axeTier or keys.zonesUnlocked then
			refreshDialog()
		end
	end)

	-- Close the dialog once our own unlock is celebrated.
	local localId = Players.LocalPlayer.UserId
	Profile.remote("Notify").OnClientEvent:Connect(function(payload: any)
		if type(payload) ~= "table" or payload.key ~= "ZoneOpened" or type(payload.params) ~= "table" then
			return
		end
		if payload.params.userId == localId and payload.params.zoneId == dialogZone then
			task.delay(0.8, function()
				Router.close("ZoneUnlock")
			end)
		end
	end)
end

return ZoneGate
