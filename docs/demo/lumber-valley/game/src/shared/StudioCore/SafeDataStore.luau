--!strict
-- DataStore wrapper: pcall + exponential backoff retries, request-budget waits,
-- UpdateAsync-based session locking, and BindToClose flushing.
local SafeDataStore = {}
SafeDataStore.__index = SafeDataStore

local MAX_RETRIES = 5
local LOCK_TTL = 30 * 60

local function backoff(attempt: number)
	task.wait(math.min(8, 0.5 * 2 ^ (attempt - 1)))
end

local function withRetries<T>(budgetType: Enum.DataStoreRequestType, fn: () -> T): (boolean, T | string)
	local DataStoreService = game:GetService("DataStoreService")
	local lastErr: any = nil
	for attempt = 1, MAX_RETRIES do
		while DataStoreService:GetRequestBudgetForRequestType(budgetType) < 1 do
			task.wait(0.5)
		end
		local ok, result = pcall(fn)
		if ok then
			return true, result
		end
		lastErr = result
		backoff(attempt)
	end
	return false, tostring(lastErr)
end

function SafeDataStore.new(name: string, defaults: { [string]: any })
	local DataStoreService = game:GetService("DataStoreService")
	local self = setmetatable({
		store = DataStoreService:GetDataStore(name),
		defaults = defaults,
		cache = {} :: { [number]: { [string]: any } },
		jobId = game.JobId ~= "" and game.JobId or "studio",
	}, SafeDataStore)
	game:BindToClose(function()
		-- Save every cached profile in parallel so 12 players with retries fit the 30 s shutdown window.
		local pending = 0
		local done = Instance.new("BindableEvent")
		local userIds = {}
		for userId in self.cache do
			table.insert(userIds, userId)
		end
		for _, userId in userIds do
			pending += 1
			task.spawn(function()
				pcall(self.save, self, userId, true)
				pending -= 1
				if pending == 0 then
					done:Fire()
				end
			end)
		end
		if pending > 0 then
			done.Event:Wait()
		end
		done:Destroy()
	end)
	return self
end

local function deepCopy(t: any): any
	if type(t) ~= "table" then
		return t
	end
	local out = {}
	for k, v in t do
		out[k] = deepCopy(v)
	end
	return out
end

-- Loads and session-locks a profile. Returns nil if the store is unavailable or locked elsewhere.
function SafeDataStore:load(userId: number): { [string]: any }?
	local key = `u_{userId}`
	local locked = false
	local ok, result = withRetries(Enum.DataStoreRequestType.UpdateAsync, function()
		return self.store:UpdateAsync(key, function(old)
			old = old or { data = deepCopy(self.defaults) }
			local lock = old.lock
			if lock and lock.job ~= self.jobId and os.time() - lock.at < LOCK_TTL then
				locked = true
				return nil
			end
			old.lock = { job = self.jobId, at = os.time() }
			return old
		end)
	end)
	if not ok or locked or result == nil then
		return nil
	end
	local data = (result :: any).data
	for k, v in self.defaults do
		if data[k] == nil then
			data[k] = deepCopy(v)
		end
	end
	self.cache[userId] = data
	return data
end

function SafeDataStore:save(userId: number, release: boolean?): boolean
	local data = self.cache[userId]
	if not data then
		return false
	end
	local ok = withRetries(Enum.DataStoreRequestType.UpdateAsync, function()
		return self.store:UpdateAsync(`u_{userId}`, function(old)
			if old and old.lock and old.lock.job ~= self.jobId then
				return nil -- another server owns the session; never clobber it
			end
			return { data = data, lock = if release then nil else { job = self.jobId, at = os.time() } }
		end)
	end)
	if release then
		self.cache[userId] = nil
	end
	return ok
end

-- OrderedDataStore helper (leaderboards). Every call runs through the same retries and budget waits.
local Ordered = {}
Ordered.__index = Ordered

function SafeDataStore.ordered(name: string)
	local DataStoreService = game:GetService("DataStoreService")
	return setmetatable({ store = DataStoreService:GetOrderedDataStore(name) }, Ordered)
end

-- Stores a non-negative integer score. Returns true on success.
function Ordered:set(key: string, value: number): boolean
	if type(value) ~= "number" or value ~= value or value < 0 or value == math.huge then
		return false
	end
	local score = math.floor(value)
	local ok = withRetries(Enum.DataStoreRequestType.SetIncrementSortedAsync, function()
		return self.store:SetAsync(key, score)
	end)
	return ok
end

-- Returns up to `n` entries, highest first: { { key = string, value = number } }. Empty table on failure.
function Ordered:top(n: number): { { key: string, value: number } }
	local ok, result = withRetries(Enum.DataStoreRequestType.GetSortedAsync, function()
		local pages = self.store:GetSortedAsync(false, math.clamp(math.floor(n), 1, 100))
		return pages:GetCurrentPage()
	end)
	local out = {}
	if ok and type(result) == "table" then
		for _, entry in result do
			table.insert(out, { key = tostring(entry.key), value = tonumber(entry.value) or 0 })
		end
	end
	return out
end

return SafeDataStore
