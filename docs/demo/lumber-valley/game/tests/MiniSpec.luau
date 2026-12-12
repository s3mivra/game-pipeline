-- Minimal TestEZ-compatible harness (describe/it/expect(x).to.equal(y)) for running pure-logic
-- specs under Lune. The same spec files run unchanged under TestEZ inside Roblox Studio.
local MiniSpec = {}

local function makeExpect(value)
	local e = { to = {}, never = { to = {} } }
	e.to.be = e.to
	e.to.equal = function(expected)
		if value ~= expected then
			error(`expected {tostring(expected)}, got {tostring(value)}`, 2)
		end
	end
	e.to.ok = function()
		if not value then
			error(`expected truthy, got {tostring(value)}`, 2)
		end
	end
	e.to.throw = function()
		if pcall(value) then
			error("expected function to throw", 2)
		end
	end
	e.never.to.equal = function(expected)
		if value == expected then
			error(`expected value ~= {tostring(expected)}`, 2)
		end
	end
	e.never.to.ok = function()
		if value then
			error(`expected falsy, got {tostring(value)}`, 2)
		end
	end
	return e
end

function MiniSpec.run(specs: { [string]: any })
	local results = { passed = 0, failed = 0, failures = {} }
	local names = {}
	for name in specs do
		table.insert(names, name)
	end
	table.sort(names)
	for _, file in names do
		local stack = {}
		local env = setmetatable({
			describe = function(name, fn)
				table.insert(stack, name)
				fn()
				table.remove(stack)
			end,
			it = function(name, fn)
				local full = `{file} > {table.concat(stack, " > ")} > {name}`
				local ok, err = pcall(fn)
				if ok then
					results.passed += 1
				else
					results.failed += 1
					table.insert(results.failures, { name = full, message = tostring(err) })
				end
			end,
			expect = makeExpect,
		}, { __index = getfenv(1) })
		local body = specs[file]
		if type(body) == "function" then
			setfenv(body, env)
			body()
		end
	end
	return results
end

return MiniSpec
