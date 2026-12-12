--!strict
-- Settings (GDD Panels 6): music volume, SFX volume, hide other players' numbers, low graphics.
-- Client-only for v1 (ARCHITECTURE: not persisted, no remote). Values are stored as LocalPlayer attributes
-- for the session, which ChopFXController already reads: LowGraphics, HideOtherNumbers. Volumes drive the
-- SoundGroups SoundService.Music / SoundService.SFX (created locally if the place does not define them);
-- sounds under SoundService.SFX / SoundService.Music folders without a SoundGroup are routed into them.
local Players = game:GetService("Players")
local SoundService = game:GetService("SoundService")

local UI = script.Parent
local Theme = require(UI:WaitForChild("Theme")) :: any
local Screen = require(UI:WaitForChild("Screen")) :: any
local Router = require(UI:WaitForChild("Router")) :: any
local Strings = require(UI:WaitForChild("Strings")) :: any
local Components = UI:WaitForChild("Components")
local create = require(Components:WaitForChild("Create")) :: any
local Label = require(Components:WaitForChild("Label")) :: any
local Panel = require(Components:WaitForChild("Panel")) :: any
local Button = require(Components:WaitForChild("Button")) :: any
local ProgressBar = require(Components:WaitForChild("ProgressBar")) :: any

local Settings = {}

local STEPS = 10
local ROW_H = 76

local localPlayer = Players.LocalPlayer
local modal: any = nil
local firstButton: GuiObject? = nil

local function soundGroup(name: string): SoundGroup
	-- A Folder named "SFX" may hold sound templates (ChopFXController), so the group uses its own name.
	local groupName = name .. "Group"
	local existing = SoundService:FindFirstChild(groupName)
	if existing and existing:IsA("SoundGroup") then
		return existing
	end
	local group = Instance.new("SoundGroup")
	group.Name = groupName
	group.Volume = 0.8
	group.Parent = SoundService
	return group
end

local function routeSounds(folderName: string, group: SoundGroup)
	local holder = SoundService:FindFirstChild(folderName)
	if not holder then
		return
	end
	local function route(d: Instance)
		if d:IsA("Sound") and d.SoundGroup == nil then
			d.SoundGroup = group
		end
	end
	for _, d in holder:GetDescendants() do
		route(d)
	end
	holder.DescendantAdded:Connect(route)
end

local function sectionRow(order: number, parent: Instance, title: string): Frame
	local row = Panel.new({
		name = "Row" .. order,
		size = UDim2.new(1, 0, 0, ROW_H),
		color = Theme.colors.panelDeep,
		order = order,
		parent = parent,
	})
	Label.new({
		name = "Title",
		text = title,
		size = UDim2.new(0.42, -16, 1, -12),
		position = UDim2.new(0, 16, 0.5, 0),
		anchor = Vector2.new(0, 0.5),
		alignX = Enum.TextXAlignment.Left,
		maxText = Theme.text.body,
		parent = row,
	})
	return row
end

-- Stepped volume control: [−] bar [+]; tapping the bar also sets the level. Works on touch and gamepad.
local function volumeRow(order: number, parent: Instance, title: string, attribute: string, group: SoundGroup)
	local row = sectionRow(order, parent, title)
	local level = math.clamp(math.floor(group.Volume * STEPS + 0.5), 0, STEPS)
	local bar = ProgressBar.new({
		name = "Level",
		size = UDim2.new(0.58, -(2 * Theme.touch + 48), 0, 28),
		position = UDim2.new(1, -(Theme.touch + 24), 0.5, 0),
		anchor = Vector2.new(1, 0.5),
		parent = row,
	})
	local function apply()
		group.Volume = level / STEPS
		localPlayer:SetAttribute(attribute, group.Volume)
		bar.set(level / STEPS, Theme.colors.accent, `{level * 10}%`)
	end
	local minus = Button.new({
		name = "Minus",
		icon = Theme.glyphs.minus,
		style = "neutral",
		size = UDim2.fromOffset(Theme.touch, Theme.touch),
		position = UDim2.new(0.42, 0, 0.5, 0),
		anchor = Vector2.new(0, 0.5),
		parent = row,
		onClick = function()
			level = math.max(0, level - 1)
			apply()
		end,
	})
	Button.new({
		name = "Plus",
		icon = Theme.glyphs.plus,
		style = "neutral",
		size = UDim2.fromOffset(Theme.touch, Theme.touch),
		position = UDim2.new(1, -12, 0.5, 0),
		anchor = Vector2.new(1, 0.5),
		parent = row,
		onClick = function()
			level = math.min(STEPS, level + 1)
			apply()
		end,
	})
	local hit = create("TextButton", {
		Name = "BarHit",
		Text = "",
		BackgroundTransparency = 1,
		Size = UDim2.fromScale(1, 1), -- the bar clips descendants, so the hit area matches the bar
		Selectable = false,
		ZIndex = 3,
		Parent = bar.instance,
	})
	hit.InputBegan:Connect(function(input: InputObject)
		local t = input.UserInputType
		if t == Enum.UserInputType.MouseButton1 or t == Enum.UserInputType.Touch then
			local x = input.Position.X - bar.instance.AbsolutePosition.X
			local width = bar.instance.AbsoluteSize.X
			if width > 0 then
				level = math.clamp(math.floor(x / width * STEPS + 0.5), 0, STEPS)
				apply()
			end
		end
	end)
	apply()
	firstButton = firstButton or minus.instance
end

local function toggleRow(order: number, parent: Instance, title: string, attribute: string)
	local row = sectionRow(order, parent, title)
	local toggle: any
	local function paint()
		local on = localPlayer:GetAttribute(attribute) == true
		toggle.setText(Strings.get(if on then "on" else "off"))
		toggle.setStyle(if on then "accent" else "ghost")
	end
	toggle = Button.new({
		name = "Toggle",
		text = Strings.get("off"),
		style = "ghost",
		size = UDim2.fromOffset(140, Theme.touch),
		position = UDim2.new(1, -12, 0.5, 0),
		anchor = Vector2.new(1, 0.5),
		parent = row,
		onClick = function()
			localPlayer:SetAttribute(attribute, not (localPlayer:GetAttribute(attribute) == true))
			paint()
		end,
	})
	localPlayer:GetAttributeChangedSignal(attribute):Connect(paint)
	paint()
end

function Settings:Start()
	if modal then
		return
	end
	Router.start()
	local musicGroup = soundGroup("Music")
	local sfxGroup = soundGroup("SFX")
	routeSounds("Music", musicGroup)
	routeSounds("SFX", sfxGroup)
	if localPlayer:GetAttribute("LowGraphics") == nil then
		localPlayer:SetAttribute("LowGraphics", false)
	end
	if localPlayer:GetAttribute("HideOtherNumbers") == nil then
		localPlayer:SetAttribute("HideOtherNumbers", false)
	end

	local _, root = Screen.new("LumberSettings", Theme.layers.panel)
	modal = Panel.modal({
		name = "Settings",
		title = Strings.get("settingsTitle"),
		width = 700,
		height = 470,
		parent = root,
		onClose = function()
			Router.close("Settings")
		end,
	})
	local list = Panel.list({ name = "Options", padding = 10, parent = modal.body })
	volumeRow(1, list, Strings.get("music"), "MusicVolume", musicGroup)
	volumeRow(2, list, Strings.get("sfx"), "SfxVolume", sfxGroup)
	toggleRow(3, list, Strings.get("hideNumbers"), "HideOtherNumbers")
	toggleRow(4, list, Strings.get("lowGraphics"), "LowGraphics")

	Router.register("Settings", {
		open = function()
			modal.setVisible(true)
		end,
		close = function()
			modal.setVisible(false)
		end,
		firstSelectable = function()
			return firstButton
		end,
	})
end

return Settings
