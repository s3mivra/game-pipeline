--!strict
-- InputController: chop input on PC (mouse Button1), mobile (ContextActionService touch button) and console
-- (ButtonR2). Picks the nearest standing `Tree` within range and inside the camera-forward cone, outlines it
-- with a Highlight and fires RequestChop(tree). The local 0.8 s throttle is cosmetic: the server decides.
local CollectionService = game:GetService("CollectionService")
local ContextActionService = game:GetService("ContextActionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local UserInputService = game:GetService("UserInputService")
local Workspace = game:GetService("Workspace")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local EconomyConfig = require(Shared:WaitForChild("Config"):WaitForChild("EconomyConfig")) :: any
local ClientState = require(script.Parent.Parent:WaitForChild("State"):WaitForChild("ClientState")) :: any

local ACTION_NAME = "LumberChop"
local SCAN_INTERVAL = 0.1
local CONE_DOT = 0.25 -- ~75 degrees either side of camera forward
local TREE_TAG = "Tree"

local InputController = {}

local swingEvent = Instance.new("BindableEvent")
-- Fires (tree: Instance) whenever the local player swings at a tree. ChopFXController plays the swing.
InputController.swung = swingEvent.Event

local target: Instance? = nil
local lastSwing = -math.huge
local highlight: Highlight? = nil
local chopRemote: RemoteEvent? = nil

local function rootPart(): BasePart?
	local character = Players.LocalPlayer.Character
	local root = character and character:FindFirstChild("HumanoidRootPart")
	return if root and root:IsA("BasePart") then root else nil
end

local function treeBase(tree: Instance): Vector3?
	if tree:IsA("Model") then
		local cf, size = tree:GetBoundingBox()
		return cf.Position - Vector3.new(0, size.Y / 2, 0)
	elseif tree:IsA("BasePart") then
		return tree.Position - Vector3.new(0, tree.Size.Y / 2, 0)
	end
	return nil
end

local function choosable(tree: Instance): boolean
	if tree:GetAttribute("IsStump") == true then
		return false
	end
	local zoneId = tree:GetAttribute("ZoneId")
	return type(zoneId) == "number" and ClientState.isZoneUnlocked(zoneId)
end

local function findTarget(): Instance?
	local root = rootPart()
	local camera = Workspace.CurrentCamera
	if not root or not camera then
		return nil
	end
	local look = camera.CFrame.LookVector
	local forward = Vector3.new(look.X, 0, look.Z)
	forward = if forward.Magnitude > 0.01 then forward.Unit else Vector3.zAxis
	local best, bestDistance = nil, EconomyConfig.chopRange
	for _, tree in CollectionService:GetTagged(TREE_TAG) do
		local base = if choosable(tree) then treeBase(tree) else nil
		if base then
			local offset = base - root.Position
			local flat = Vector3.new(offset.X, 0, offset.Z)
			local distance = flat.Magnitude
			-- Standing inside the trunk counts as facing it.
			local facing = distance < 3 or flat.Unit:Dot(forward) >= CONE_DOT
			if distance <= bestDistance and facing then
				best, bestDistance = tree, distance
			end
		end
	end
	return best
end

local function setTarget(tree: Instance?)
	if tree == target then
		return
	end
	target = tree
	if highlight then
		highlight.Adornee = tree
		highlight.Enabled = tree ~= nil
	end
	local button = ContextActionService:GetButton(ACTION_NAME)
	if button then
		button.ImageTransparency = if tree then 0 else 0.6
	end
end

local function trySwing()
	local tree = target
	if not tree or not chopRemote then
		return
	end
	local now = os.clock()
	if now - lastSwing < EconomyConfig.chopInterval then
		return
	end
	lastSwing = now
	chopRemote:FireServer(tree)
	swingEvent:Fire(tree)
end

local function onAction(_: string, state: Enum.UserInputState, _input: InputObject): Enum.ContextActionResult
	if state == Enum.UserInputState.Begin then
		trySwing()
	end
	return Enum.ContextActionResult.Pass
end

function InputController:Start()
	ClientState.start()
	chopRemote = ReplicatedStorage:WaitForChild("Remotes"):WaitForChild("RequestChop") :: RemoteEvent

	local h = Instance.new("Highlight")
	h.Name = "ChopTargetHighlight"
	h.FillTransparency = 1
	h.OutlineColor = Color3.fromRGB(255, 244, 220)
	h.DepthMode = Enum.HighlightDepthMode.Occluded
	h.Enabled = false
	h.Parent = Workspace -- created by the client, so it never replicates
	highlight = h

	-- Touch button (mobile) + ButtonR2 (console). Mouse is handled below so camera drag is not sunk.
	ContextActionService:BindAction(ACTION_NAME, onAction, true, Enum.KeyCode.ButtonR2)
	ContextActionService:SetTitle(ACTION_NAME, "Chop")
	ContextActionService:SetPosition(ACTION_NAME, UDim2.new(1, -140, 1, -150))

	UserInputService.InputBegan:Connect(function(input, gameProcessed)
		if not gameProcessed and input.UserInputType == Enum.UserInputType.MouseButton1 then
			trySwing()
		end
	end)

	task.spawn(function()
		while true do
			setTarget(findTarget())
			task.wait(SCAN_INTERVAL)
		end
	end)
end

function InputController.getTarget(): Instance?
	return target
end

return InputController
