--!strict
-- Validates RemoteEvent/RemoteFunction payloads and rate-limits callers.
-- Usage (server):
--   local guard = RemoteGuard.new({ rate = 5, per = 1 })
--   remote.OnServerEvent:Connect(guard:wrap({ "string", { type = "number", min = 1, max = 10 } }, handler))
local RemoteGuard = {}
RemoteGuard.__index = RemoteGuard

-- `integer` rejects fractional numbers. `predicate` is an extra server-side check (must return true).
export type Rule = string | {
	type: string,
	min: number?,
	max: number?,
	maxLength: number?,
	oneOf: { any }?,
	integer: boolean?,
	predicate: ((any) -> boolean)?,
}

local function checkValue(value: any, rule: Rule): (boolean, string?)
	local spec = if type(rule) == "string" then { type = rule } else rule
	if typeof(value) ~= spec.type then
		return false, `expected {spec.type}, got {typeof(value)}`
	end
	if spec.type == "number" then
		if value ~= value or value == math.huge or value == -math.huge then
			return false, "non-finite number"
		end
		if spec.min and value < spec.min then
			return false, "below minimum"
		end
		if spec.max and value > spec.max then
			return false, "above maximum"
		end
		if spec.integer and value % 1 ~= 0 then
			return false, "not an integer"
		end
	elseif spec.type == "string" then
		if #value > (spec.maxLength or 200) then
			return false, "string too long"
		end
	end
	if spec.oneOf and not table.find(spec.oneOf, value) then
		return false, "value not allowed"
	end
	if spec.predicate then
		local ok, accepted = pcall(spec.predicate, value)
		if not ok or accepted ~= true then
			return false, "rejected by predicate"
		end
	end
	return true, nil
end

function RemoteGuard.validate(args: { any }, rules: { Rule }): (boolean, string?)
	if #args ~= #rules then
		return false, `expected {#rules} arguments, got {#args}`
	end
	for i, rule in rules do
		local ok, reason = checkValue(args[i], rule)
		if not ok then
			return false, `argument {i}: {reason}`
		end
	end
	return true, nil
end

function RemoteGuard.new(options: { rate: number?, per: number?, clock: (() -> number)? }?)
	local opts = options or {}
	return setmetatable({
		rate = opts.rate or 10,
		per = opts.per or 1,
		clock = opts.clock or os.clock,
		buckets = {},
	}, RemoteGuard)
end

-- Token bucket per caller key (player.UserId on the server).
function RemoteGuard:allow(key: any): boolean
	local now = self.clock()
	local bucket = self.buckets[key]
	if not bucket then
		bucket = { tokens = self.rate, at = now }
		self.buckets[key] = bucket
	end
	bucket.tokens = math.min(self.rate, bucket.tokens + (now - bucket.at) * (self.rate / self.per))
	bucket.at = now
	if bucket.tokens < 1 then
		return false
	end
	bucket.tokens -= 1
	return true
end

function RemoteGuard:forget(key: any)
	self.buckets[key] = nil
end

function RemoteGuard:wrap(rules: { Rule }, handler: (any, ...any) -> ())
	return function(player: any, ...: any)
		local args = { ... }
		if not self:allow(player.UserId) then
			return
		end
		local ok = RemoteGuard.validate(args, rules)
		if not ok then
			return
		end
		handler(player, table.unpack(args))
	end
end

return RemoteGuard
