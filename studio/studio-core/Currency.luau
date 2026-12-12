--!strict
-- Pure currency ledger math. No Roblox services: unit-testable under Lune and TestEZ.
local Currency = {}

export type Wallet = { [string]: number }

local MAX_BALANCE = 1e15

local function assertAmount(amount: number)
	if type(amount) ~= "number" or amount ~= amount or amount < 0 or amount == math.huge then
		error("invalid amount", 3)
	end
end

function Currency.new(): Wallet
	return {}
end

function Currency.balance(wallet: Wallet, kind: string): number
	return wallet[kind] or 0
end

function Currency.add(wallet: Wallet, kind: string, amount: number): number
	assertAmount(amount)
	local nextBalance = math.min(MAX_BALANCE, Currency.balance(wallet, kind) + math.floor(amount))
	wallet[kind] = nextBalance
	return nextBalance
end

-- Returns false (and leaves the wallet untouched) when funds are insufficient.
function Currency.spend(wallet: Wallet, kind: string, amount: number): boolean
	assertAmount(amount)
	local current = Currency.balance(wallet, kind)
	local cost = math.floor(amount)
	if cost > current then
		return false
	end
	wallet[kind] = current - cost
	return true
end

return Currency
