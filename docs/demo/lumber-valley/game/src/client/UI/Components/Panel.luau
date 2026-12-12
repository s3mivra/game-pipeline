--!strict
-- Panels: rounded dark frames with a thick dark outline, plus the standard modal window (scrim, title bar,
-- close button) used by every screen. Modals are mobile-safe: scale-based size + UIAspectRatioConstraint +
-- UISizeConstraint, so they shrink to fit short landscape phones and stop growing on large monitors.
local Theme = require(script.Parent.Parent:WaitForChild("Theme")) :: any
local create = require(script.Parent:WaitForChild("Create")) :: any
local Label = require(script.Parent:WaitForChild("Label")) :: any
local Button = require(script.Parent:WaitForChild("Button")) :: any

local Panel = {}

export type Props = {
	name: string?,
	size: UDim2?,
	position: UDim2?,
	anchor: Vector2?,
	color: Color3?,
	transparency: number?,
	padding: number?,
	stroke: boolean?,
	z: number?,
	order: number?,
	parent: Instance?,
}

function Panel.new(props: Props): Frame
	local frame = create("Frame", {
		Name = props.name or "Panel",
		Size = props.size or UDim2.fromScale(1, 1),
		Position = props.position or UDim2.new(),
		AnchorPoint = props.anchor or Vector2.zero,
		BackgroundColor3 = props.color or Theme.colors.panel,
		BackgroundTransparency = props.transparency or 0,
		BorderSizePixel = 0,
		ZIndex = props.z or 1,
		LayoutOrder = props.order or 0,
	}, {
		create("UICorner", { CornerRadius = Theme.corner }),
	})
	if props.stroke ~= false then
		create("UIStroke", {
			ApplyStrokeMode = Enum.ApplyStrokeMode.Border,
			Color = Theme.colors.outline,
			Thickness = Theme.stroke,
			Parent = frame,
		})
	end
	if props.padding then
		local p = UDim.new(0, props.padding)
		create("UIPadding", {
			PaddingLeft = p,
			PaddingRight = p,
			PaddingTop = p,
			PaddingBottom = p,
			Parent = frame,
		})
	end
	frame.Parent = props.parent
	return frame
end

export type Modal = {
	scrim: Frame,
	window: Frame,
	body: Frame,
	title: TextLabel,
	closeButton: any,
	setVisible: (boolean) -> (),
	destroy: () -> (),
}

-- width / height are the preferred design-px size; the window never exceeds 94 % x 90 % of the canvas.
function Panel.modal(props: {
	name: string,
	title: string,
	width: number,
	height: number,
	parent: Instance,
	onClose: () -> (),
}): Modal
	local scrim = create("Frame", {
		Name = props.name,
		Size = UDim2.fromScale(1, 1),
		BackgroundColor3 = Theme.colors.scrim,
		BackgroundTransparency = 0.45,
		BorderSizePixel = 0,
		Active = true, -- swallow clicks so the world does not get chopped behind the panel
		Visible = false,
		Parent = props.parent,
	})
	local window = Panel.new({
		name = "Window",
		size = UDim2.fromScale(0.94, 0.9),
		position = UDim2.fromScale(0.5, 0.5),
		anchor = Vector2.new(0.5, 0.5),
		parent = scrim,
	})
	window.Active = true -- clicks inside the window must not reach the scrim dismiss button
	create("UIAspectRatioConstraint", {
		AspectRatio = props.width / props.height,
		AspectType = Enum.AspectType.FitWithinMaxSize,
		DominantAxis = Enum.DominantAxis.Width,
		Parent = window,
	})
	create("UISizeConstraint", { MaxSize = Vector2.new(props.width, props.height), Parent = window })

	local header = 64
	local title = Label.new({
		name = "Title",
		text = props.title,
		size = UDim2.new(1, -2 * (Theme.touch + 16), 0, header - 16),
		position = UDim2.new(0.5, 0, 0, 8),
		anchor = Vector2.new(0.5, 0),
		maxText = Theme.text.title,
		color = Theme.colors.accent,
		parent = window,
	})
	local closeButton = Button.new({
		name = "Close",
		icon = Theme.glyphs.close,
		style = "neutral",
		size = UDim2.fromOffset(Theme.touch, Theme.touch),
		position = UDim2.new(1, -8, 0, 4),
		anchor = Vector2.new(1, 0),
		parent = window,
		onClick = props.onClose,
	})
	local body = create("Frame", {
		Name = "Body",
		BackgroundTransparency = 1,
		Size = UDim2.new(1, -32, 1, -(header + 16)),
		Position = UDim2.new(0, 16, 0, header),
		Parent = window,
	})
	-- Click on the dark scrim outside the window closes the panel (touch-friendly dismiss).
	local scrimButton = create("TextButton", {
		Name = "ScrimDismiss",
		Text = "",
		BackgroundTransparency = 1,
		Size = UDim2.fromScale(1, 1),
		ZIndex = 0,
		Selectable = false,
		Parent = scrim,
	})
	scrimButton.Activated:Connect(props.onClose)

	return {
		scrim = scrim,
		window = window,
		body = body,
		title = title,
		closeButton = closeButton,
		setVisible = function(visible: boolean)
			scrim.Visible = visible
		end,
		destroy = function()
			scrim:Destroy()
		end,
	}
end

-- Vertical scrolling list with automatic canvas height.
function Panel.list(
	props: { name: string?, size: UDim2?, position: UDim2?, padding: number?, parent: Instance }
): ScrollingFrame
	local list = create("ScrollingFrame", {
		Name = props.name or "List",
		Size = props.size or UDim2.fromScale(1, 1),
		Position = props.position or UDim2.new(),
		BackgroundTransparency = 1,
		BorderSizePixel = 0,
		CanvasSize = UDim2.new(),
		AutomaticCanvasSize = Enum.AutomaticSize.Y,
		ScrollingDirection = Enum.ScrollingDirection.Y,
		ScrollBarThickness = 8,
		ScrollBarImageColor3 = Theme.colors.textDim,
		Selectable = false,
		Parent = props.parent,
	}, {
		create("UIListLayout", {
			Padding = UDim.new(0, props.padding or 8),
			SortOrder = Enum.SortOrder.LayoutOrder,
			HorizontalAlignment = Enum.HorizontalAlignment.Center,
		}),
		create("UIPadding", {
			PaddingTop = UDim.new(0, 4),
			PaddingBottom = UDim.new(0, 4),
			PaddingRight = UDim.new(0, 12), -- room for the scrollbar
		}),
	})
	return list
end

return Panel
