--!strict
-- Chunky rounded button. Styles: "accent" (the single accent colour, primary action), "neutral", "ghost".
-- Minimum touch size is enforced with a UISizeConstraint (Theme.touch design px, >= 44 px on screen).
-- Works with mouse, touch and gamepad (Selectable, Activated).
local TweenService = game:GetService("TweenService")

local Theme = require(script.Parent.Parent:WaitForChild("Theme")) :: any
local create = require(script.Parent:WaitForChild("Create")) :: any
local Label = require(script.Parent:WaitForChild("Label")) :: any

local Button = {}

export type Props = {
	name: string?,
	text: string?,
	icon: string?, -- glyph shown left of the text (or centred when there is no text)
	caption: string?, -- small text under a centred icon (menu buttons)
	style: string?,
	size: UDim2?,
	position: UDim2?,
	anchor: Vector2?,
	maxText: number?,
	order: number?,
	z: number?,
	parent: Instance?,
	onClick: (() -> ())?,
}

export type Button = {
	instance: TextButton,
	label: TextLabel?,
	setEnabled: (enabled: boolean, text: string?) -> (),
	setText: (text: string) -> (),
	setStyle: (style: string) -> (),
	isEnabled: () -> boolean,
}

local STYLES = {
	accent = { bg = Theme.colors.accent, fg = Theme.colors.accentText },
	neutral = { bg = Theme.colors.raised, fg = Theme.colors.text },
	ghost = { bg = Theme.colors.panelDeep, fg = Theme.colors.textDim },
}

function Button.new(props: Props): Button
	local styleName = props.style or "accent"
	local enabled = true

	local button = create("TextButton", {
		Name = props.name or "Button",
		Text = "",
		AutoButtonColor = false,
		Size = props.size or UDim2.fromOffset(160, Theme.touch),
		Position = props.position or UDim2.new(),
		AnchorPoint = props.anchor or Vector2.zero,
		BorderSizePixel = 0,
		Selectable = true,
		LayoutOrder = props.order or 0,
		ZIndex = props.z or 1,
	}, {
		create("UICorner", { CornerRadius = Theme.cornerSmall }),
		create("UIStroke", {
			ApplyStrokeMode = Enum.ApplyStrokeMode.Border,
			Color = Theme.colors.outline,
			Thickness = Theme.stroke,
		}),
		create("UISizeConstraint", { MinSize = Vector2.new(Theme.touch, Theme.touch) }),
	})
	local scale = create("UIScale", { Parent = button })

	local iconLabel: TextLabel? = nil
	local textLabel: TextLabel? = nil
	local hasText = props.text ~= nil
	if props.icon then
		if hasText then
			iconLabel = Label.new({
				name = "Icon",
				text = props.icon,
				size = UDim2.new(0, 36, 1, -12),
				position = UDim2.new(0, 10, 0.5, 0),
				anchor = Vector2.new(0, 0.5),
				maxText = Theme.text.heading,
				z = button.ZIndex,
				parent = button,
			})
		elseif props.caption then
			iconLabel = Label.new({
				name = "Icon",
				text = props.icon,
				size = UDim2.new(1, -8, 0.62, -4),
				position = UDim2.new(0.5, 0, 0, 4),
				anchor = Vector2.new(0.5, 0),
				maxText = Theme.text.title,
				z = button.ZIndex,
				parent = button,
			})
			textLabel = Label.new({
				name = "Caption",
				text = props.caption,
				size = UDim2.new(1, -6, 0.32, 0),
				position = UDim2.new(0.5, 0, 1, -4),
				anchor = Vector2.new(0.5, 1),
				maxText = Theme.text.small - 4,
				z = button.ZIndex,
				parent = button,
			})
		else
			iconLabel = Label.new({
				name = "Icon",
				text = props.icon,
				size = UDim2.new(1, -14, 1, -14),
				position = UDim2.fromScale(0.5, 0.5),
				anchor = Vector2.new(0.5, 0.5),
				maxText = Theme.text.heading,
				z = button.ZIndex,
				parent = button,
			})
		end
	end
	if hasText then
		local left = if iconLabel then 48 else 10
		textLabel = Label.new({
			name = "Text",
			text = props.text,
			size = UDim2.new(1, -(left + 10), 1, -12),
			position = UDim2.new(0, left, 0.5, 0),
			anchor = Vector2.new(0, 0.5),
			maxText = props.maxText or Theme.text.body,
			z = button.ZIndex,
			parent = button,
		})
	end

	local function paint()
		local style = STYLES[styleName] or STYLES.accent
		local bg = if enabled then style.bg else Theme.colors.disabled
		local fg = if enabled then style.fg else Theme.colors.disabledText
		button.BackgroundColor3 = bg
		if iconLabel then
			iconLabel.TextColor3 = fg
		end
		if textLabel then
			textLabel.TextColor3 = fg
		end
	end
	paint()

	local function tweenScale(target: number)
		TweenService:Create(scale, Theme.tween.fast, { Scale = target }):Play()
	end
	button.MouseEnter:Connect(function()
		if enabled then
			tweenScale(1.04)
		end
	end)
	button.MouseLeave:Connect(function()
		tweenScale(1)
	end)
	button.SelectionGained:Connect(function()
		tweenScale(1.06)
	end)
	button.SelectionLost:Connect(function()
		tweenScale(1)
	end)
	button.MouseButton1Down:Connect(function()
		if enabled then
			tweenScale(0.95)
		end
	end)
	button.MouseButton1Up:Connect(function()
		tweenScale(1)
	end)
	button.Activated:Connect(function()
		if enabled and props.onClick then
			props.onClick()
		end
	end)

	button.Parent = props.parent

	return {
		instance = button,
		label = textLabel,
		setEnabled = function(value: boolean, text: string?)
			enabled = value
			button.Active = value
			if text and textLabel then
				textLabel.Text = text
			end
			paint()
		end,
		setText = function(text: string)
			if textLabel then
				textLabel.Text = text
			end
		end,
		setStyle = function(style: string)
			styleName = style
			paint()
		end,
		isEnabled = function()
			return enabled
		end,
	}
end

return Button
