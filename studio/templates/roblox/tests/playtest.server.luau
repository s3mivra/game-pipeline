-- Executed inside Roblox Studio by `run-in-roblox --place builds/game.rbxlx --script tests/playtest.server.luau`.
-- Smoke-checks the built place and prints one machine-readable SEMIVRA_PLAYTEST line.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")

local results = { passed = 0, failed = 0, failures = {} }

local function check(name, fn)
	local ok, err = pcall(fn)
	if ok then
		results.passed += 1
	else
		results.failed += 1
		table.insert(results.failures, { name = name, message = tostring(err) })
	end
end

check("shared modules load", function()
	local shared = ReplicatedStorage:WaitForChild("Shared", 10)
	assert(shared, "ReplicatedStorage.Shared missing")
	for _, m in shared:GetDescendants() do
		if m:IsA("ModuleScript") then
			require(m)
		end
	end
end)

check("server scripts present", function()
	assert(ServerScriptService:FindFirstChild("Server"), "ServerScriptService.Server missing")
end)

check("world has a spawn", function()
	local deadline = os.clock() + 10
	while os.clock() < deadline do
		for _, d in workspace:GetDescendants() do
			if d:IsA("SpawnLocation") then
				return
			end
		end
		task.wait(0.5)
	end
	error("no SpawnLocation created within 10s")
end)

check("currency rules", function()
	local Currency = require(ReplicatedStorage.Shared.StudioCore.Currency)
	local w = Currency.new()
	Currency.add(w, "coins", 5)
	assert(Currency.spend(w, "coins", 3) == true, "spend failed")
	assert(Currency.balance(w, "coins") == 2, "balance wrong after spend")
end)

for _, f in results.failures do
	warn(`FAIL {f.name}: {f.message}`)
end
print(`{results.passed} passed, {results.failed} failed`)
print("SEMIVRA_PLAYTEST " .. game:GetService("HttpService"):JSONEncode(results))
