--!strict
-- Creates code-built ScreenGuis with a scaled "design canvas" root.
-- The root Frame is sized 1/scale of the screen and carries a UIScale, so children are laid out in design
-- pixels (reference 1280x720) and everything shrinks or grows uniformly. The scale is clamped so touch targets
-- never drop under 44 px. ScreenInsets = CoreUISafeInsets keeps UI clear of the Roblox top bar and notches.
local Players = game:GetService("Players")

local Theme = require(script.Parent:WaitForChild("Theme")) :: any
local create = require(script.Parent:WaitForChild("Components"):WaitForChild("Create")) :: any

local Screen = {}

function Screen.scaleFor(size: Vector2): number
	if size.X <= 0 or size.Y <= 0 then
		return 1
	end
	local s = math.min(size.X / Theme.reference.X, size.Y / Theme.reference.Y)
	return math.clamp(s, Theme.minScale, Theme.maxScale)
end

function Screen.playerGui(): PlayerGui
	return Players.LocalPlayer:WaitForChild("PlayerGui") :: PlayerGui
end

-- Returns the ScreenGui and its scaled root canvas.
function Screen.new(name: string, displayOrder: number): (ScreenGui, Frame)
	local gui = create("ScreenGui", {
		Name = name,
		ResetOnSpawn = false,
		IgnoreGuiInset = false,
		ScreenInsets = Enum.ScreenInsets.CoreUISafeInsets,
		ZIndexBehavior = Enum.ZIndexBehavior.Sibling,
		DisplayOrder = displayOrder,
	})
	local root = create("Frame", {
		Name = "Root",
		BackgroundTransparency = 1,
		Size = UDim2.fromScale(1, 1),
		Parent = gui,
	})
	local uiScale = create("UIScale", { Parent = root })

	local function refit()
		local s = Screen.scaleFor(gui.AbsoluteSize)
		uiScale.Scale = s
		root.Size = UDim2.fromScale(1 / s, 1 / s)
	end
	gui:GetPropertyChangedSignal("AbsoluteSize"):Connect(refit)
	gui.Parent = Screen.playerGui()
	refit()
	return gui, root
end

return Screen
