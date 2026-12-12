--!strict
-- UI Theme: the single source of UI colours, fonts, sizes and glyphs. Data only.
-- Dark neutral panels, cream text (GDD "UI cream" #FFF4DC), ONE accent colour (GDD "Maple gold" #F2A541).
-- The green / orange / red status colours are only used for the backpack meter and ✔ / ✖ checks.
-- Layout is authored in "design pixels" on a 1280x720 canvas; Screen.luau applies a UIScale clamped to
-- [minScale, maxScale]. `touch` * `minScale` must stay >= 44 px so every touch target is at least 44 px.

local Theme = {}

Theme.colors = table.freeze({
	panel = Color3.fromHex("#221E1B"), -- dark warm neutral
	panelDeep = Color3.fromHex("#171411"),
	raised = Color3.fromHex("#2F2A26"),
	outline = Color3.fromHex("#0C0A08"),
	text = Color3.fromHex("#FFF4DC"),
	textDim = Color3.fromHex("#B9AE9C"),
	accent = Color3.fromHex("#F2A541"),
	accentText = Color3.fromHex("#1B1714"),
	disabled = Color3.fromHex("#45403B"),
	disabledText = Color3.fromHex("#8D857A"),
	-- Status colours (meter / requirement checks only).
	good = Color3.fromHex("#7BC950"),
	warn = Color3.fromHex("#E8913A"),
	bad = Color3.fromHex("#E0603A"),
	scrim = Color3.fromHex("#000000"),
})

Theme.font = Enum.Font.FredokaOne
Theme.fontFallback = Enum.Font.GothamBold

Theme.corner = UDim.new(0, 14)
Theme.cornerSmall = UDim.new(0, 10)
Theme.stroke = 3

Theme.reference = Vector2.new(1280, 720)
Theme.minScale = 0.8
Theme.maxScale = 1.35
Theme.touch = 56 -- minimum interactive size in design px (56 * 0.8 = 44.8 px on screen)

-- Max text sizes (design px) for UITextSizeConstraint; text is always TextScaled.
Theme.text = table.freeze({
	title = 34,
	heading = 28,
	body = 24,
	small = 18,
	min = 11,
})

-- Glyph fallbacks for icons. Replace with decal ids in `images` once the 2D icon pass lands.
Theme.glyphs = table.freeze({
	coin = "C",
	axe = "🪓",
	backpack = "🎒",
	heart = "❤",
	star = "★",
	lock = "🔒",
	book = "📖",
	gear = "⚙",
	shop = "🛒",
	check = "✔",
	cross = "✖",
	close = "✖",
	arrow = "▼",
	wood = "≡",
	left = "◀",
	right = "▶",
	minus = "−",
	plus = "+",
})

-- Optional image ids ("rbxassetid://...") per icon kind; empty string = use the glyph fallback.
Theme.images = table.freeze({
	coin = "",
	axe = "",
	backpack = "",
	heart = "",
	zone_2 = "",
	zone_3 = "",
	zone_4 = "",
})

Theme.tween = table.freeze({
	fast = TweenInfo.new(0.12, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
	normal = TweenInfo.new(0.25, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
	pop = TweenInfo.new(0.18, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
	roll = TweenInfo.new(0.6, Enum.EasingStyle.Quart, Enum.EasingDirection.Out),
})

-- Display order of the ScreenGuis (higher draws on top).
Theme.layers = table.freeze({
	hud = 10,
	tutorial = 15,
	panel = 20,
	toast = 30,
})

return table.freeze(Theme)
