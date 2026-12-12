--!strict
-- TreeService: registers CollectionService `Tree` instances (Models or placeholder Parts) with attributes
-- TreeType / ZoneId / IsAncient, keeps the pure TreeState per tree, mirrors durable state to the
-- ChopsLeft / ChopsMax / IsStump attributes, swaps to a stump on fell and respawns with task.delay.
-- Owns world state only: requires no other service.
local CollectionService = game:GetService("CollectionService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")
local ServerStorage = game:GetService("ServerStorage")
local Workspace = game:GetService("Workspace")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local TreeState = require(Shared.Logic.TreeState) :: any
local TreeConfig = require(Shared.Config.TreeConfig) :: any
local ZoneConfig = require(Shared.Config.ZoneConfig) :: any
local EconomyConfig = require(Shared.Config.EconomyConfig) :: any
local ServerNet = require(ServerScriptService.Server.Modules.ServerNet) :: any

local TAG = "Tree"
local FELL_HIDE_DELAY = 0.8 -- lets clients play the topple tween on the real parts before they vanish
local MAX_ANCESTOR_HOPS = 4

local TreeService = {}

export type Tree = {
	instance: Instance,
	id: number,
	state: any, -- TreeState.State
	base: Vector3, -- bottom-center of the tree's bounding box
	height: number,
	generation: number, -- bumps on every fell/respawn so stale timers do nothing
	hidden: { [BasePart]: { number | boolean } },
	stump: Instance?,
}

local trees: { [Instance]: Tree } = {}
local nextId = 0

local function boundingBox(instance: Instance): (CFrame, Vector3)
	if instance:IsA("Model") then
		return instance:GetBoundingBox()
	elseif instance:IsA("BasePart") then
		return instance.CFrame, instance.Size
	end
	return CFrame.new(), Vector3.zero
end

local function parts(instance: Instance): { BasePart }
	local list = {}
	if instance:IsA("BasePart") then
		table.insert(list, instance)
	end
	for _, d in instance:GetDescendants() do
		if d:IsA("BasePart") then
			table.insert(list, d)
		end
	end
	return list
end

local function setDurableAttributes(tree: Tree)
	tree.instance:SetAttribute("ChopsLeft", tree.state.remaining)
	tree.instance:SetAttribute("ChopsMax", tree.state.maxChops)
	tree.instance:SetAttribute("IsStump", tree.state.isStump)
end

local function stumpTemplate(treeType: string): Instance?
	local assets = ServerStorage:FindFirstChild("Assets")
	local info = TreeConfig.types[treeType]
	if not assets or not info then
		return nil
	end
	local found = assets:FindFirstChild(info.stumpAsset, true)
	if found and (found:IsA("Model") or found:IsA("BasePart")) then
		return found
	end
	return nil
end

local function placeStump(tree: Tree): Instance
	local template = stumpTemplate(tree.state.treeType)
	local stump: Instance
	if template then
		stump = template:Clone()
	else
		local part = Instance.new("Part")
		part.Size = Vector3.new(3, 3, 3)
		local chip = TreeConfig.types[tree.state.treeType].chipColor
		part.Color = Color3.fromRGB(chip.r, chip.g, chip.b)
		part.Material = Enum.Material.SmoothPlastic
		stump = part
	end
	stump.Name = "Stump"
	for _, part in parts(stump) do
		part.Anchored = true
		part.CanCollide = true
		part.CanQuery = false
	end
	local scale = if tree.state.isAncient then 2 else 1
	if stump:IsA("Model") then
		if scale ~= 1 then
			stump:ScaleTo(stump:GetScale() * scale)
		end
		local _, size = stump:GetBoundingBox()
		stump:PivotTo(CFrame.new(tree.base + Vector3.new(0, size.Y / 2, 0)))
	elseif stump:IsA("BasePart") then
		stump.Size *= scale
		stump.CFrame = CFrame.new(tree.base + Vector3.new(0, stump.Size.Y / 2, 0))
	end
	stump.Parent = tree.instance
	return stump
end

local function hideTree(tree: Tree)
	for _, part in parts(tree.instance) do
		if not tree.hidden[part] then
			tree.hidden[part] = { part.Transparency, part.CanCollide, part.CanQuery }
		end
		part.Transparency = 1
		part.CanCollide = false
		part.CanQuery = false
	end
	tree.stump = placeStump(tree)
end

local function showTree(tree: Tree)
	if tree.stump then
		tree.stump:Destroy()
		tree.stump = nil
	end
	for part, saved in tree.hidden do
		if part.Parent then
			part.Transparency = saved[1] :: number
			part.CanCollide = saved[2] :: boolean
			part.CanQuery = saved[3] :: boolean
		end
	end
	table.clear(tree.hidden)
end

local function respawn(tree: Tree, generation: number)
	if trees[tree.instance] ~= tree or tree.generation ~= generation then
		return
	end
	tree.generation += 1
	TreeState.respawn(tree.state)
	showTree(tree)
	setDurableAttributes(tree)
	ServerNet.fireNear("TreeRespawned", tree.base, EconomyConfig.fellFxRadius, { tree = tree.instance })
end

local function fell(tree: Tree, fellers: { number })
	tree.generation += 1
	local generation = tree.generation
	setDurableAttributes(tree)
	ServerNet.fireNear("TreeFelled", tree.base, EconomyConfig.fellFxRadius, {
		tree = tree.instance,
		contributors = fellers,
	})
	task.delay(FELL_HIDE_DELAY, function()
		if trees[tree.instance] == tree and tree.generation == generation then
			hideTree(tree)
		end
	end)
	task.delay(TreeState.respawnTime(tree.state), respawn, tree, generation)
end

local function register(instance: Instance)
	if trees[instance] or not instance:IsDescendantOf(Workspace) then
		return
	end
	if not (instance:IsA("Model") or instance:IsA("BasePart")) then
		return
	end
	local treeType = instance:GetAttribute("TreeType")
	local zoneId = instance:GetAttribute("ZoneId")
	local isAncient = instance:GetAttribute("IsAncient") == true
	if type(treeType) ~= "string" or TreeConfig.types[treeType] == nil then
		warn(`[TreeService] {instance:GetFullName()} has unknown TreeType {tostring(treeType)}`)
		return
	end
	if type(zoneId) ~= "number" or ZoneConfig.zones[zoneId] == nil then
		warn(`[TreeService] {instance:GetFullName()} has unknown ZoneId {tostring(zoneId)}`)
		return
	end
	local cframe, size = boundingBox(instance)
	nextId += 1
	local tree: Tree = {
		instance = instance,
		id = nextId,
		state = TreeState.new(treeType, zoneId, isAncient),
		base = cframe.Position - Vector3.new(0, size.Y / 2, 0),
		height = size.Y,
		generation = 0,
		hidden = {},
		stump = nil,
	}
	trees[instance] = tree
	instance:SetAttribute("TreeId", tree.id)
	setDurableAttributes(tree)
end

local function unregister(instance: Instance)
	local tree = trees[instance]
	if tree then
		tree.generation += 1
		trees[instance] = nil
	end
end

function TreeService:Start()
	CollectionService:GetInstanceAddedSignal(TAG):Connect(register)
	CollectionService:GetInstanceRemovedSignal(TAG):Connect(unregister)
	for _, instance in CollectionService:GetTagged(TAG) do
		register(instance)
	end
end

-- Resolves a client-supplied instance (the tree or one of its parts) to a registered tree, or nil.
function TreeService.getTree(instance: Instance?): Tree?
	local current = instance
	for _ = 0, MAX_ANCESTOR_HOPS do
		if current == nil or current == Workspace then
			return nil
		end
		local tree = trees[current]
		if tree then
			return tree
		end
		current = current.Parent
	end
	return nil
end

-- Applies one chop by `userId`. Returns the TreeState.ChopResult or nil when the tree is a stump.
function TreeService.applyChop(tree: Tree, userId: number): any
	local result = TreeState.chop(tree.state, userId, os.clock(), EconomyConfig.helpingHandsWindow)
	if not result then
		return nil
	end
	if result.felled then
		fell(tree, result.fellers)
	else
		setDurableAttributes(tree)
	end
	return result
end

return TreeService
