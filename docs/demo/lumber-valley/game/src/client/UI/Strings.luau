--!strict
-- Text formatting for UI copy. Notify keys resolve through Shared/Config/UIStrings; `{name}` placeholders are
-- filled from params. Also fixes "a Iron Axe" -> "an Iron Axe" for readability.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local UIStrings =
	require(ReplicatedStorage:WaitForChild("Shared"):WaitForChild("Config"):WaitForChild("UIStrings")) :: any
local NumberFormat = require(
	ReplicatedStorage:WaitForChild("Shared"):WaitForChild("Logic"):WaitForChild("NumberFormat")
) :: any

local Strings = {}

-- UI-only copy (not Notify keys).
Strings.ui = table.freeze({
	shopAxeTitle = "Tinker's Forge",
	shopPackTitle = "Tailor's Tent",
	shopPreviewTitle = "Shop Preview",
	shopPreviewHint = "Visit the Forge (axes) or the Tent (backpacks) in the village to buy.",
	owned = "Owned",
	equipped = "Equipped",
	buy = "Buy",
	needMore = "Need {n} more",
	buyPrevious = "Buy the one above first",
	zoneTitle = "Unlock {zone}?",
	zoneOpen = "{zone} is open!",
	confirm = "Unlock",
	cancel = "Cancel",
	close = "Close",
	logTitle = "Lumber Log",
	settingsTitle = "Settings",
	music = "Music",
	sfx = "Sound effects",
	hideNumbers = "Hide other players' numbers",
	lowGraphics = "Low graphics (no leaves)",
	on = "On",
	off = "Off",
	skip = "Skip",
	allDone = "Everything unlocked!",
	helpingHands = "Helping Hands!",
	tutorialDone = "Tutorial complete! Happy chopping!",
	menuShop = "Shop",
	menuLog = "Log",
	menuSettings = "Settings",
})

local function article(word: string): string
	return if string.match(string.lower(word), "^[aeiou]") then "an" else "a"
end

function Strings.fill(template: string, params: { [string]: any }?): string
	local p = params or {}
	-- "a {axe}" -> "an Iron Axe" when the value starts with a vowel.
	local text = string.gsub(template, "%f[%w]a {(%w+)}", function(key: string): string?
		local value = p[key]
		if value == nil then
			return nil
		end
		local s = tostring(value)
		return article(s) .. " " .. s
	end)
	text = string.gsub(text, "{(%w+)}", function(key: string): string
		local value = p[key]
		if type(value) == "number" then
			return NumberFormat.abbreviate(value)
		end
		return if value ~= nil then tostring(value) else ""
	end)
	return text
end

function Strings.notify(key: string, params: { [string]: any }?): string?
	local template = UIStrings[key]
	if type(template) ~= "string" then
		return nil
	end
	return Strings.fill(template, params)
end

function Strings.get(key: string, params: { [string]: any }?): string
	return Strings.fill(Strings.ui[key] or key, params)
end

return Strings
