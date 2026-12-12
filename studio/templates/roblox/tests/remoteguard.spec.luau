local RemoteGuard = require("../src/shared/StudioCore/RemoteGuard")

return function()
	describe("RemoteGuard.validate", function()
		it("accepts matching payloads", function()
			expect(RemoteGuard.validate({ "a", 3 }, { "string", { type = "number", min = 1, max = 5 } })).to.equal(
				true
			)
		end)
		it("rejects wrong arity, types, ranges and NaN", function()
			expect(RemoteGuard.validate({ "a" }, { "string", "number" })).to.equal(false)
			expect(RemoteGuard.validate({ 1 }, { "string" })).to.equal(false)
			expect(RemoteGuard.validate({ 9 }, { { type = "number", max = 5 } })).to.equal(false)
			expect(RemoteGuard.validate({ 0 / 0 }, { "number" })).to.equal(false)
		end)
	end)
	describe("RemoteGuard rate limiting", function()
		it("limits bursts and refills over time", function()
			local now = 0
			local guard = RemoteGuard.new({
				rate = 2,
				per = 1,
				clock = function()
					return now
				end,
			})
			expect(guard:allow(1)).to.equal(true)
			expect(guard:allow(1)).to.equal(true)
			expect(guard:allow(1)).to.equal(false)
			now = 1
			expect(guard:allow(1)).to.equal(true)
		end)
	end)
end
