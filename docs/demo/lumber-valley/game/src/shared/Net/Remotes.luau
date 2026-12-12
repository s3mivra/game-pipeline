--!strict
-- Single source of remote names, RemoteGuard rule tables and rate options.
-- Remotes are RemoteEvents declared in default.project.json under ReplicatedStorage.Remotes.
-- Clients send intents only: never amounts, prices or positions.
local AxeConfig = require("../Config/AxeConfig")
local BackpackConfig = require("../Config/BackpackConfig")
local EconomyConfig = require("../Config/EconomyConfig")
local LumberLogRules = require("../Logic/LumberLogRules")
local SellPoints = require("../Config/SellPoints")
local ZoneConfig = require("../Config/ZoneConfig")

export type Spec = { rules: { any }, rate: number, per: number }

-- Client -> server.
local requests: { [string]: Spec } = {
	RequestChop = { rules = { "Instance" }, rate = 1, per = EconomyConfig.chopInterval },
	RequestSell = {
		rules = { { type = "string", maxLength = 16, oneOf = SellPoints.ids } },
		rate = 2,
		per = 1,
	},
	RequestBuyAxe = {
		rules = { { type = "number", integer = true, min = 2, max = AxeConfig.maxTier } },
		rate = 3,
		per = 1,
	},
	RequestBuyBackpack = {
		rules = { { type = "number", integer = true, min = 2, max = BackpackConfig.maxTier } },
		rate = 3,
		per = 1,
	},
	RequestUnlockZone = {
		rules = { { type = "number", integer = true, min = 2, max = ZoneConfig.maxZone } },
		rate = 2,
		per = 1,
	},
	RequestTeleportHome = { rules = {}, rate = 1, per = EconomyConfig.teleportCooldown },
	SetTitle = {
		rules = { { type = "string", maxLength = 24, oneOf = LumberLogRules.TITLE_IDS } },
		rate = 2,
		per = 1,
	},
	TutorialDone = { rules = {}, rate = 1, per = 5 },
}

-- Server -> client.
local events = { "StateUpdate", "TreeChopped", "TreeFelled", "TreeRespawned", "Notify" }

local all = {}
for name in requests do
	table.insert(all, name)
end
for _, name in events do
	table.insert(all, name)
end
table.sort(all)

return table.freeze({
	folderName = "Remotes",
	requests = table.freeze(requests),
	events = table.freeze(events),
	all = table.freeze(all),
})
