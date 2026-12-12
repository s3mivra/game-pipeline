-- Lune entry point: `lune run tests/run` from the game/ directory.
-- Prints a machine-readable SEMIVRA_TESTS line and exits non-zero on failure.
local fs = require("@lune/fs")
local process = require("@lune/process")
local serde = require("@lune/serde")
local MiniSpec = require("./MiniSpec")

local specs = {}
for _, name in fs.readDir("tests") do
	local stem = string.match(name, "^(.+)%.spec%.luau$")
	if stem then
		specs[name] = require(`./{stem}.spec`)
	end
end

local results = MiniSpec.run(specs)
for _, f in results.failures do
	print(`FAIL {f.name}\n    {f.message}`)
end
print(`{results.passed} passed, {results.failed} failed`)
print("SEMIVRA_TESTS " .. serde.encode("json", results))
process.exit(if results.failed == 0 then 0 else 1)
