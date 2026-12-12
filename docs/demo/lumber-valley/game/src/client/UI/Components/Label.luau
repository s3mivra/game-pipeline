--!strict
-- Readable text: always TextScaled with a UITextSizeConstraint, theme font, optional dark outline so HUD
-- text stays legible over bright scenery.
local Theme = require(script.Parent.Parent:WaitForChild("Theme")) :: any
local create = require(script.Parent:WaitForChild("Create")) :: any

local Label = {}

export type Props = {
	text: string?,
	name: string?,
	size: UDim2?,
	position: UDim2?,
	anchor: Vector2?,
	maxText: number?,
	color: Color3?,
	alignX: Enum.TextXAlignment?,
	alignY: Enum.TextYAlignment?,
	outline: boolean?,
	wrap: boolean?,
	z: number?,
	order: number?,
	parent: Instance?,
}

function Label.new(props: Props): TextLabel
	local label = create("TextLabel", {
		Name = props.name or "Label",
		BackgroundTransparency = 1,
		Size = props.size or UDim2.fromScale(1, 1),
		Position = props.position or UDim2.new(),
		AnchorPoint = props.anchor or Vector2.zero,
		Font = Theme.font,
		Text = props.text or "",
		TextColor3 = props.color or Theme.colors.text,
		TextScaled = true,
		TextWrapped = props.wrap ~= false,
		TextXAlignment = props.alignX or Enum.TextXAlignment.Center,
		TextYAlignment = props.alignY or Enum.TextYAlignment.Center,
		ZIndex = props.z or 1,
		LayoutOrder = props.order or 0,
	}, {
		create("UITextSizeConstraint", {
			MaxTextSize = props.maxText or Theme.text.body,
			MinTextSize = Theme.text.min,
		}),
	})
	if props.outline then
		create("UIStroke", {
			ApplyStrokeMode = Enum.ApplyStrokeMode.Contextual,
			Color = Theme.colors.outline,
			Thickness = 2,
			Parent = label,
		})
	end
	label.Parent = props.parent
	return label
end

return Label
