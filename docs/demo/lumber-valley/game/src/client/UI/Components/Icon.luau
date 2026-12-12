--!strict
-- Icons over text. Uses Theme.images[kind] when an image id is set, otherwise a flat round badge with a
-- glyph (no textures needed, consistent with the minimal-texture art direction).
local Theme = require(script.Parent.Parent:WaitForChild("Theme")) :: any
local create = require(script.Parent:WaitForChild("Create")) :: any
local Label = require(script.Parent:WaitForChild("Label")) :: any

local Icon = {}

-- kind -> { glyph, badge colour, glyph colour }
local BADGES: { [string]: { any } } = {
	coin = { Theme.glyphs.coin, Theme.colors.accent, Theme.colors.accentText },
	axe = { Theme.glyphs.axe, Theme.colors.raised, Theme.colors.text },
	backpack = { Theme.glyphs.backpack, Theme.colors.raised, Theme.colors.text },
	heart = { Theme.glyphs.heart, Theme.colors.raised, Theme.colors.bad },
	star = { Theme.glyphs.star, Theme.colors.raised, Theme.colors.accent },
	lock = { Theme.glyphs.lock, Theme.colors.disabled, Theme.colors.text },
	zone = { Theme.glyphs.lock, Theme.colors.raised, Theme.colors.text },
}

export type Props = {
	kind: string,
	color: Color3?, -- overrides the badge colour (wood types)
	glyph: string?,
	size: UDim2?,
	position: UDim2?,
	anchor: Vector2?,
	order: number?,
	z: number?,
	parent: Instance?,
}

function Icon.new(props: Props): GuiObject
	local image = Theme.images[props.kind]
	local size = props.size or UDim2.fromOffset(40, 40)
	if type(image) == "string" and image ~= "" then
		return create("ImageLabel", {
			Name = "Icon_" .. props.kind,
			Image = image,
			BackgroundTransparency = 1,
			Size = size,
			Position = props.position or UDim2.new(),
			AnchorPoint = props.anchor or Vector2.zero,
			LayoutOrder = props.order or 0,
			ZIndex = props.z or 1,
			ScaleType = Enum.ScaleType.Fit,
			Parent = props.parent,
		})
	end
	local badge = BADGES[props.kind] or { props.glyph or "?", Theme.colors.raised, Theme.colors.text }
	local frame = create("Frame", {
		Name = "Icon_" .. props.kind,
		Size = size,
		Position = props.position or UDim2.new(),
		AnchorPoint = props.anchor or Vector2.zero,
		BackgroundColor3 = props.color or badge[2],
		BorderSizePixel = 0,
		LayoutOrder = props.order or 0,
		ZIndex = props.z or 1,
	}, {
		create("UICorner", { CornerRadius = UDim.new(1, 0) }),
		create("UIStroke", {
			ApplyStrokeMode = Enum.ApplyStrokeMode.Border,
			Color = Theme.colors.outline,
			Thickness = 2,
		}),
		create("UIAspectRatioConstraint", { AspectRatio = 1 }),
	})
	Label.new({
		name = "Glyph",
		text = props.glyph or badge[1],
		size = UDim2.fromScale(0.72, 0.72),
		position = UDim2.fromScale(0.5, 0.5),
		anchor = Vector2.new(0.5, 0.5),
		maxText = 40,
		color = badge[3],
		z = (props.z or 1) + 1,
		parent = frame,
	})
	frame.Parent = props.parent
	return frame
end

-- Wood-type badge coloured with the TreeConfig chip colour.
function Icon.wood(
	woodType: string,
	rgb: { r: number, g: number, b: number }?,
	props: { size: UDim2?, order: number?, parent: Instance? }
): GuiObject
	local color = if rgb then Color3.fromRGB(rgb.r, rgb.g, rgb.b) else Theme.colors.raised
	local glyphColor = if rgb and (rgb.r + rgb.g + rgb.b) > 560
		then Theme.colors.accentText
		else Theme.colors.text
	local frame = Icon.new({
		kind = "wood_" .. woodType,
		glyph = Theme.glyphs.wood,
		color = color,
		size = props.size,
		order = props.order,
		parent = props.parent,
	})
	local glyph = frame:FindFirstChild("Glyph")
	if glyph and glyph:IsA("TextLabel") then
		glyph.TextColor3 = glyphColor
	end
	return frame
end

return Icon
