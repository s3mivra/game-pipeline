--!strict
-- Global gameplay / economy tuning. Times in seconds, distances in studs.
return table.freeze({
	cartMultiplier = 0.8,
	helpingHandsWindow = 5,
	helpingHandsMultiplier = 1.25,
	helpingHandsMinPlayers = 2,
	chopInterval = 0.8,
	chopRange = 10,
	rangeTolerance = 2,
	teleportCooldown = 3,
	autosaveInterval = 120,
	leaderboardInterval = 300,
	backpackWarnRatio = 0.8,
	-- Networking radii for FX events.
	chopFxRadius = 120,
	fellFxRadius = 200,
})
