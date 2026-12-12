--!strict
-- Server-side chop state machine for one tree (standing -> stump -> standing). Pure: TreeService owns the
-- Roblox side (attributes, visuals, timers) and keeps one of these per registered tree.
local ChopRules = require("./ChopRules")
local HelpingHands = require("./HelpingHands")

local TreeState = {}

export type State = {
	treeType: string,
	zoneId: number,
	isAncient: boolean,
	maxChops: number,
	remaining: number,
	isStump: boolean,
	-- [userId] = time of that player's last chop on this tree (this growth cycle only).
	contributors: { [number]: number },
}

export type ChopResult = {
	remaining: number,
	felled: boolean,
	helpers: { number }, -- players inside the Helping Hands window, including the chopper
	fellers: { number }, -- everyone who chopped this growth cycle (only filled when felled)
}

function TreeState.new(treeType: string, zoneId: number, isAncient: boolean): State
	local maxChops = ChopRules.chopCount(treeType, isAncient)
	return {
		treeType = treeType,
		zoneId = zoneId,
		isAncient = isAncient,
		maxChops = maxChops,
		remaining = maxChops,
		isStump = false,
		contributors = {},
	}
end

-- Applies one chop. Returns nil when the tree is a stump.
function TreeState.chop(state: State, userId: number, now: number, window: number?): ChopResult?
	if state.isStump or state.remaining <= 0 then
		return nil
	end
	state.contributors[userId] = now
	local helpers = HelpingHands.activeHelpers(state.contributors, now, window)
	state.remaining -= 1
	local fellers = {}
	local felled = state.remaining <= 0
	if felled then
		for id in state.contributors do
			table.insert(fellers, id)
		end
		table.sort(fellers)
		state.isStump = true
		table.clear(state.contributors)
	end
	return { remaining = state.remaining, felled = felled, helpers = helpers, fellers = fellers }
end

function TreeState.respawn(state: State)
	state.isStump = false
	state.remaining = state.maxChops
	table.clear(state.contributors)
end

function TreeState.respawnTime(state: State): number
	return ChopRules.respawnTime(state.treeType, state.isAncient)
end

return TreeState
