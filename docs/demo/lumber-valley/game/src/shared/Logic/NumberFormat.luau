--!strict
-- Abbreviated numbers for the HUD: 950 -> "950", 1234 -> "1.2K", 3400000 -> "3.4M". Pure.
local NumberFormat = {}

local SUFFIXES = { "K", "M", "B", "T", "Qa" }

function NumberFormat.abbreviate(n: number): string
	if n ~= n then
		return "0"
	end
	local sign = if n < 0 then "-" else ""
	local value = math.abs(n)
	if value < 1000 then
		return sign .. tostring(math.floor(value))
	end
	local index = 0
	while value >= 1000 and index < #SUFFIXES do
		value /= 1000
		index += 1
	end
	-- Floor to one decimal so 999,999 never displays as "1000.0K".
	local tenths = math.floor(value * 10 + 1e-9)
	local text = if tenths % 10 == 0 then tostring(tenths // 10) else string.format("%.1f", tenths / 10)
	return sign .. text .. SUFFIXES[index]
end

return NumberFormat
