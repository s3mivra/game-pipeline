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
	describe("RemoteGuard integer and predicate rules", function()
		it("rejects fractional numbers when integer = true", function()
			local rule = { type = "number", integer = true, min = 2, max = 6 }
			expect(RemoteGuard.validate({ 3 }, { rule })).to.equal(true)
			expect(RemoteGuard.validate({ 2.5 }, { rule })).to.equal(false)
			expect(RemoteGuard.validate({ 1 }, { rule })).to.equal(false)
			expect(RemoteGuard.validate({ 7 }, { rule })).to.equal(false)
			expect(RemoteGuard.validate({ 0 / 0 }, { rule })).to.equal(false)
			expect(RemoteGuard.validate({ math.huge }, { rule })).to.equal(false)
		end)
		it("keeps fractional numbers valid without the integer flag", function()
			expect(RemoteGuard.validate({ 2.5 }, { { type = "number", min = 2, max = 6 } })).to.equal(true)
		end)
		it("applies predicates and treats predicate errors as rejection", function()
			local even = {
				type = "number",
				predicate = function(v)
					return v % 2 == 0
				end,
			}
			local broken = {
				type = "number",
				predicate = function(_)
					error("boom")
				end,
			}
			expect(RemoteGuard.validate({ 4 }, { even })).to.equal(true)
			expect(RemoteGuard.validate({ 3 }, { even })).to.equal(false)
			expect(RemoteGuard.validate({ 4 }, { broken })).to.equal(false)
		end)
		it("accepts empty payloads for no-argument remotes and rejects extra arguments", function()
			expect(RemoteGuard.validate({}, {})).to.equal(true)
			expect(RemoteGuard.validate({ 1 }, {})).to.equal(false)
		end)
		it("enforces oneOf on strings", function()
			local rule = { type = "string", maxLength = 16, oneOf = { "market", "cart_2" } }
			expect(RemoteGuard.validate({ "market" }, { rule })).to.equal(true)
			expect(RemoteGuard.validate({ "cart_9" }, { rule })).to.equal(false)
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
