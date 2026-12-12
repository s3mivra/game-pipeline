--!strict
-- ChopFXController: purely cosmetic chop feedback. Swing (default Animate "toolanim"), thunk SFX with random
-- pitch, wood-chip burst (<= 12, wood colour), wobble tween, pooled "+N" numbers (max 20), progress bar
-- above the tree (within 40 studs, only while being chopped), fell / regrow tweens, Maple Falls leaves.
-- Honours Player attributes LowGraphics and HideOtherNumbers (set by SettingsController).
-- Sounds are optional templates under SoundService.SFX (ChopThunk, TreeFall); missing ones are skipped.
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local SoundService = game:GetService("SoundService")
local TweenService = game:GetService("TweenService")
local Workspace = game:GetService("Workspace")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local TreeConfig = require(Shared:WaitForChild("Config"):WaitForChild("TreeConfig")) :: any
local InputController = require(script.Parent:WaitForChild("InputController")) :: any

local MAX_CHIPS = 12
local MAX_NUMBERS = 20
local MAX_SOUNDS = 8
local RING_DISTANCE = 40
local RING_IDLE_HIDE = 3
local MAPLE_ZONE_ID = 4
local LEAF_CHECK_INTERVAL = 0.5

local ChopFXController = {}

local localPlayer = Players.LocalPlayer
local terrain: Terrain = Workspace.Terrain
local originalPivot: { [Instance]: CFrame } = setmetatable({}, { __mode = "k" }) :: any
local busy: { [Instance]: number } = setmetatable({}, { __mode = "k" }) :: any
local rings: { [Instance]: { gui: BillboardGui, attachment: Attachment, lastHit: number } } = {}
local numberPool: { { gui: BillboardGui, label: TextLabel, attachment: Attachment, busy: boolean } } = {}
local activeSounds = 0
local chipEmitter: ParticleEmitter? = nil

local function lowGraphics(): boolean
	return localPlayer:GetAttribute("LowGraphics") == true
end

local function color(rgb: any): Color3
	return Color3.fromRGB(rgb.r, rgb.g, rgb.b)
end

local function bounds(tree: Instance): (Vector3, number)
	if tree:IsA("Model") then
		local cf, size = tree:GetBoundingBox()
		return cf.Position - Vector3.new(0, size.Y / 2, 0), size.Y
	elseif tree:IsA("BasePart") then
		return tree.Position - Vector3.new(0, tree.Size.Y / 2, 0), tree.Size.Y
	end
	return Vector3.zero, 0
end

local originalBase: { [Instance]: Vector3 } = setmetatable({}, { __mode = "k" }) :: any

local function setPivot(tree: Instance, cframe: CFrame)
	if tree:IsA("PVInstance") then
		tree:PivotTo(cframe)
	end
end

-- The upright pivot and base, captured the first time a tree is animated (the server never moves trees).
local function pivotOf(tree: Instance): CFrame
	local saved = originalPivot[tree]
	if not saved then
		saved = (tree :: any):GetPivot()
		originalPivot[tree] = saved
		originalBase[tree] = bounds(tree)
	end
	return saved :: CFrame
end

local function worldAttachment(position: Vector3): Attachment
	local attachment = Instance.new("Attachment")
	attachment.WorldPosition = position
	attachment.Parent = terrain
	return attachment
end

---------------------------------------------------------------------------------------------------
-- Sound
---------------------------------------------------------------------------------------------------

local function playSound(name: string, position: Vector3)
	local folder = SoundService:FindFirstChild("SFX")
	local template = folder and folder:FindFirstChild(name)
	if not template or not template:IsA("Sound") or activeSounds >= MAX_SOUNDS then
		return
	end
	activeSounds += 1
	local attachment = worldAttachment(position)
	local sound = template:Clone()
	sound.PlaybackSpeed = 0.9 + math.random() * 0.2
	sound.Parent = attachment
	local released = false
	local function release()
		if not released then
			released = true
			activeSounds -= 1
			attachment:Destroy()
		end
	end
	sound.Ended:Once(release)
	task.delay(5, release) -- a sound that fails to load never fires Ended
	sound:Play()
end

---------------------------------------------------------------------------------------------------
-- Chips, wobble, fell, regrow
---------------------------------------------------------------------------------------------------

local function chips(position: Vector3, treeType: string?)
	if lowGraphics() then
		return
	end
	local emitter = chipEmitter
	if not emitter then
		local attachment = worldAttachment(position)
		attachment.Name = "ChopChips"
		local e = Instance.new("ParticleEmitter")
		e.Enabled = false
		e.Rate = 0
		e.Lifetime = NumberRange.new(0.4, 0.7)
		e.Speed = NumberRange.new(8, 14)
		e.SpreadAngle = Vector2.new(60, 60)
		e.Acceleration = Vector3.new(0, -40, 0)
		e.Size = NumberSequence.new(0.35)
		e.Parent = attachment
		chipEmitter = e
		emitter = e
	end
	local e = emitter :: ParticleEmitter
	local info = treeType and TreeConfig.types[treeType]
	e.Color = ColorSequence.new(if info then color(info.chipColor) else Color3.fromRGB(122, 78, 45))
	local attachment = e.Parent :: Attachment
	attachment.WorldPosition = position
	e:Emit(MAX_CHIPS)
end

local function animate(duration: number, step: (number) -> (), done: (() -> ())?)
	local value = Instance.new("NumberValue")
	value.Value = 0
	value.Changed:Connect(step)
	local tween = TweenService:Create(value, TweenInfo.new(duration, Enum.EasingStyle.Quad), { Value = 1 })
	tween.Completed:Once(function()
		value:Destroy()
		if done then
			done()
		end
	end)
	tween:Play()
end

local function rotateAboutBase(tree: Instance, axis: Vector3, angle: number)
	local origin = pivotOf(tree)
	local hinge = CFrame.new(originalBase[tree])
	setPivot(tree, hinge * CFrame.fromAxisAngle(axis, angle) * hinge:Inverse() * origin)
end

local function wobble(tree: Instance)
	if busy[tree] == -1 then
		return -- falling
	end
	local token = (busy[tree] or 0) + 1
	busy[tree] = token
	local axis = Vector3.new(math.random() - 0.5, 0, math.random() - 0.5)
	axis = if axis.Magnitude > 0.01 then axis.Unit else Vector3.xAxis
	animate(0.35, function(t)
		if busy[tree] == token then
			rotateAboutBase(tree, axis, math.sin(t * math.pi * 3) * (1 - t) * math.rad(4))
		end
	end, function()
		if busy[tree] == token then
			busy[tree] = nil
			setPivot(tree, pivotOf(tree))
		end
	end)
end

local function fell(tree: Instance, chopperUserId: number?)
	busy[tree] = -1
	local base, height = bounds(tree)
	local direction = Vector3.xAxis
	local chopper = chopperUserId and Players:GetPlayerByUserId(chopperUserId)
	local root = chopper and chopper.Character and chopper.Character:FindFirstChild("HumanoidRootPart")
	if root and root:IsA("BasePart") then
		local away = base - root.Position
		away = Vector3.new(away.X, 0, away.Z)
		if away.Magnitude > 0.01 then
			direction = away.Unit
		end
	end
	local axis = direction:Cross(Vector3.yAxis).Unit * -1
	playSound("TreeFall", base + Vector3.new(0, height / 2, 0))
	animate(0.75, function(t)
		rotateAboutBase(tree, axis, t * t * math.rad(85))
	end, function()
		-- The server hides the parts and places the stump; reset our local tilt for the regrow.
		task.delay(0.4, function()
			busy[tree] = nil
			if tree.Parent then
				setPivot(tree, pivotOf(tree))
			end
		end)
	end)
end

local function regrow(tree: Instance)
	busy[tree] = nil
	setPivot(tree, pivotOf(tree))
	if tree:IsA("Model") then
		local scale = tree:GetScale()
		animate(0.5, function(t)
			tree:ScaleTo(scale * (0.3 + 0.7 * t))
		end, function()
			tree:ScaleTo(scale)
		end)
	elseif tree:IsA("BasePart") then
		local size, cf = tree.Size, tree.CFrame
		animate(0.5, function(t)
			local s = 0.3 + 0.7 * t
			tree.Size = size * s
			tree.CFrame = cf * CFrame.new(0, -size.Y * (1 - s) / 2, 0)
		end, function()
			tree.Size = size
			tree.CFrame = cf
		end)
	end
end

---------------------------------------------------------------------------------------------------
-- World-space UI: floating numbers and progress bar
---------------------------------------------------------------------------------------------------

local function makeLabel(parent: Instance, size: UDim2): TextLabel
	local label = Instance.new("TextLabel")
	label.Size = size
	label.BackgroundTransparency = 1
	label.Font = Enum.Font.FredokaOne
	label.TextScaled = true
	label.TextColor3 = Color3.fromRGB(255, 244, 220)
	label.TextStrokeColor3 = Color3.fromRGB(139, 90, 43)
	label.TextStrokeTransparency = 0
	label.Parent = parent
	return label
end

local function acquireNumber()
	for _, entry in numberPool do
		if not entry.busy then
			return entry
		end
	end
	if #numberPool >= MAX_NUMBERS then
		return nil
	end
	local attachment = worldAttachment(Vector3.zero)
	local gui = Instance.new("BillboardGui")
	gui.Size = UDim2.fromOffset(90, 36)
	gui.AlwaysOnTop = true
	gui.MaxDistance = 80
	gui.Adornee = attachment
	gui.Enabled = false
	gui.Parent = localPlayer:WaitForChild("PlayerGui")
	local entry =
		{ gui = gui, label = makeLabel(gui, UDim2.fromScale(1, 1)), attachment = attachment, busy = false }
	table.insert(numberPool, entry)
	return entry
end

local function floatNumber(position: Vector3, amount: number, helping: boolean)
	local entry = acquireNumber()
	if not entry then
		return
	end
	entry.busy = true
	entry.attachment.WorldPosition = position + Vector3.new(math.random() * 2 - 1, 0, math.random() * 2 - 1)
	entry.label.Text = if helping then `+{amount} ♥` else `+{amount}`
	entry.label.TextTransparency = 0
	entry.label.TextStrokeTransparency = 0
	entry.gui.StudsOffsetWorldSpace = Vector3.zero
	entry.gui.Enabled = true
	local info = TweenInfo.new(0.9, Enum.EasingStyle.Quad, Enum.EasingDirection.Out)
	TweenService:Create(entry.gui, info, { StudsOffsetWorldSpace = Vector3.new(0, 4, 0) }):Play()
	local fade = TweenService:Create(entry.label, info, { TextTransparency = 1, TextStrokeTransparency = 1 })
	fade.Completed:Once(function()
		entry.gui.Enabled = false
		entry.busy = false
	end)
	fade:Play()
end

local function ringFor(tree: Instance, top: Vector3)
	local ring = rings[tree]
	if ring then
		ring.attachment.WorldPosition = top
		return ring
	end
	local attachment = worldAttachment(top)
	local gui = Instance.new("BillboardGui")
	gui.Size = UDim2.fromOffset(120, 40)
	gui.StudsOffsetWorldSpace = Vector3.new(0, 2, 0)
	gui.MaxDistance = RING_DISTANCE
	gui.Adornee = attachment
	gui.Parent = localPlayer:WaitForChild("PlayerGui")
	local back = Instance.new("Frame")
	back.Name = "Back"
	back.Size = UDim2.new(1, 0, 0, 14)
	back.Position = UDim2.new(0, 0, 1, -14)
	back.BackgroundColor3 = Color3.fromRGB(139, 90, 43)
	back.Parent = gui
	Instance.new("UICorner").Parent = back
	local fill = Instance.new("Frame")
	fill.Name = "Fill"
	fill.Size = UDim2.fromScale(1, 1)
	fill.BackgroundColor3 = Color3.fromRGB(123, 201, 80)
	fill.Parent = back
	Instance.new("UICorner").Parent = fill
	local badge = makeLabel(gui, UDim2.new(1, 0, 0, 22))
	badge.Name = "Badge"
	badge.Text = "♥ Helping Hands!"
	badge.Visible = false
	ring = { gui = gui, attachment = attachment, lastHit = 0 }
	rings[tree] = ring
	return ring
end

local function removeRing(tree: Instance)
	local ring = rings[tree]
	if ring then
		rings[tree] = nil
		ring.gui:Destroy()
		ring.attachment:Destroy()
	end
end

local function updateRing(tree: Instance, remaining: number, helping: boolean)
	local base, height = bounds(tree)
	local ring = ringFor(tree, base + Vector3.new(0, height, 0))
	local max = tree:GetAttribute("ChopsMax")
	local ratio = if type(max) == "number" and max > 0 then math.clamp(remaining / max, 0, 1) else 0
	local back = ring.gui:FindFirstChild("Back") :: Frame
	local fill = back:FindFirstChild("Fill") :: Frame
	fill.Size = UDim2.fromScale(ratio, 1)
	local badge = ring.gui:FindFirstChild("Badge") :: TextLabel
	badge.Visible = helping
	local hitAt = os.clock()
	ring.lastHit = hitAt
	task.delay(RING_IDLE_HIDE, function()
		if rings[tree] == ring and ring.lastHit == hitAt then
			removeRing(tree)
		end
	end)
end

---------------------------------------------------------------------------------------------------
-- Swing
---------------------------------------------------------------------------------------------------

local function swing()
	local character = localPlayer.Character
	local tool = character and character:FindFirstChildOfClass("Tool")
	if tool then
		-- The default Animate script plays its slash animation when it sees this value.
		local anim = Instance.new("StringValue")
		anim.Name = "toolanim"
		anim.Value = "Slash"
		anim.Parent = tool
		task.delay(0.5, function()
			anim:Destroy()
		end)
	end
end

---------------------------------------------------------------------------------------------------
-- Maple Falls leaves (<= 30 live, off in low graphics)
---------------------------------------------------------------------------------------------------

local function inMapleFalls(position: Vector3): boolean
	for _, area in CollectionService:GetTagged("ZoneArea") do
		if area:IsA("BasePart") and area:GetAttribute("ZoneId") == MAPLE_ZONE_ID then
			local rel = area.CFrame:PointToObjectSpace(position)
			local half = area.Size / 2
			if math.abs(rel.X) <= half.X and math.abs(rel.Z) <= half.Z then
				return true
			end
		end
	end
	return false
end

local function runLeaves()
	local attachment = worldAttachment(Vector3.zero)
	attachment.Name = "MapleLeaves"
	local leaves = Instance.new("ParticleEmitter")
	leaves.Rate = 6
	leaves.Lifetime = NumberRange.new(4, 5)
	leaves.Speed = NumberRange.new(1, 2)
	leaves.SpreadAngle = Vector2.new(180, 180)
	leaves.Acceleration = Vector3.new(0.5, -2, 0)
	leaves.RotSpeed = NumberRange.new(-90, 90)
	leaves.Size = NumberSequence.new(0.4)
	leaves.Color = ColorSequence.new(Color3.fromRGB(242, 165, 65), Color3.fromRGB(224, 96, 58))
	leaves.Enabled = false
	leaves.Parent = attachment
	while true do
		local character = localPlayer.Character
		local root = character and character:FindFirstChild("HumanoidRootPart")
		local active = false
		if root and root:IsA("BasePart") and not lowGraphics() then
			active = inMapleFalls(root.Position)
			attachment.WorldPosition = root.Position + Vector3.new(0, 18, 0)
		end
		leaves.Enabled = active
		task.wait(LEAF_CHECK_INTERVAL)
	end
end

---------------------------------------------------------------------------------------------------
-- Entry
---------------------------------------------------------------------------------------------------

local function onTreeChopped(batch: any)
	if type(batch) ~= "table" then
		return
	end
	local hideOthers = localPlayer:GetAttribute("HideOtherNumbers") == true
	for _, entry in batch do
		local tree = entry.tree
		if typeof(tree) == "Instance" and tree.Parent then
			local base, height = bounds(tree)
			local trunk = base + Vector3.new(0, math.min(3, height / 2), 0)
			local mine = entry.chopperUserId == localPlayer.UserId
			chips(trunk, tree:GetAttribute("TreeType"))
			playSound("ChopThunk", trunk)
			wobble(tree)
			updateRing(tree, entry.remaining, entry.helping == true)
			if type(entry.wood) == "number" and entry.wood > 0 and (mine or not hideOthers) then
				floatNumber(trunk + Vector3.new(0, 3, 0), entry.wood, entry.helping == true)
			end
		end
	end
end

function ChopFXController:Start()
	local remotes = ReplicatedStorage:WaitForChild("Remotes")
	local chopped = remotes:WaitForChild("TreeChopped") :: RemoteEvent
	local felled = remotes:WaitForChild("TreeFelled") :: RemoteEvent
	local respawned = remotes:WaitForChild("TreeRespawned") :: RemoteEvent
	chopped.OnClientEvent:Connect(onTreeChopped)
	felled.OnClientEvent:Connect(function(payload)
		local tree = type(payload) == "table" and payload.tree
		if typeof(tree) == "Instance" and tree.Parent then
			removeRing(tree)
			local contributors = payload.contributors
			fell(tree, if type(contributors) == "table" then contributors[1] else nil)
		end
	end)
	respawned.OnClientEvent:Connect(function(payload)
		local tree = type(payload) == "table" and payload.tree
		if typeof(tree) == "Instance" and tree.Parent then
			regrow(tree)
		end
	end)
	InputController.swung:Connect(swing)
	task.spawn(runLeaves)
end

return ChopFXController
