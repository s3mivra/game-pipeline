--!strict
-- Horizontal progress bar with an optional centred caption (e.g. "12 / 30"). Fill is tweened.
local TweenService = game:GetService("TweenService")

local Theme = require(script.Parent.Parent:WaitForChild("Theme")) :: any
local create = require(script.Parent:WaitForChild("Create")) :: any
local Label = require(script.Parent:WaitForChild("Label")) :: any

local ProgressBar = {}

export type ProgressBar = {
	instance: Frame,
	fill: Frame,
	caption: TextLabel,
	set: (ratio: number, color: Color3?, text: string?) -> (),
}

function ProgressBar.new(props: {
	name: string?,
	size: UDim2?,
	position: UDim2?,
	anchor: Vector2?,
	color: Color3?,
	maxText: number?,
	order: number?,
	parent: Instance?,
}): ProgressBar
	local frame = create("Frame", {
		Name = props.name or "ProgressBar",
		Size = props.size or UDim2.new(1, 0, 0, 24),
		Position = props.position or UDim2.new(),
		AnchorPoint = props.anchor or Vector2.zero,
		BackgroundColor3 = Theme.colors.panelDeep,
		BorderSizePixel = 0,
		ClipsDescendants = true,
		LayoutOrder = props.order or 0,
	}, {
		create("UICorner", { CornerRadius = UDim.new(1, 0) }),
		create("UIStroke", {
			ApplyStrokeMode = Enum.ApplyStrokeMode.Border,
			Color = Theme.colors.outline,
			Thickness = 2,
		}),
	})
	local fill = create("Frame", {
		Name = "Fill",
		Size = UDim2.fromScale(0, 1),
		BackgroundColor3 = props.color or Theme.colors.accent,
		BorderSizePixel = 0,
		Parent = frame,
	}, {
		create("UICorner", { CornerRadius = UDim.new(1, 0) }),
	})
	local caption = Label.new({
		name = "Caption",
		text = "",
		size = UDim2.new(1, -12, 1, -4),
		position = UDim2.fromScale(0.5, 0.5),
		anchor = Vector2.new(0.5, 0.5),
		maxText = props.maxText or Theme.text.small,
		outline = true,
		z = 2,
		parent = frame,
	})
	frame.Parent = props.parent

	return {
		instance = frame,
		fill = fill,
		caption = caption,
		set = function(ratio: number, color: Color3?, text: string?)
			local r = if ratio ~= ratio then 0 else math.clamp(ratio, 0, 1)
			TweenService:Create(fill, Theme.tween.normal, { Size = UDim2.fromScale(r, 1) }):Play()
			if color then
				fill.BackgroundColor3 = color
			end
			if text then
				caption.Text = text
			end
		end,
	}
end

return ProgressBar
