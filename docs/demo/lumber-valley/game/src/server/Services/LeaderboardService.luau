--!strict
-- LeaderboardService: writes Total Wood (sum of lifetimeWood) to an OrderedDataStore through
-- StudioCore.SafeDataStore.ordered, on leave and every 5 min when changed. Reads the top 10 every 5 min and
-- renders it on the `NoticeBoard` SurfaceGui. Failures keep the last good board.
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local StudioCore = require(Shared:WaitForChild("StudioCore")) :: any
local LumberLogRules = require(Shared.Logic.LumberLogRules) :: any
local NumberFormat = require(Shared.Logic.NumberFormat) :: any
local EconomyConfig = require(Shared.Config.EconomyConfig) :: any
local PlayerDataService = require(script.Parent.PlayerDataService) :: any

local STORE_NAME = "LumberValley_TotalWood_v1"
local TOP_COUNT = 10
local FIRST_REFRESH_DELAY = 10
local GUI_NAME = "NoticeBoardGui"

local LeaderboardService = {}

local ordered: any = nil
local lastWritten: { [number]: number } = {}
local nameCache: { [number]: string } = {}
local lastTop: { { key: string, value: number } } = {}

local function write(userId: number, total: number)
	if lastWritten[userId] == total then
		return
	end
	if ordered:set(tostring(userId), total) then
		lastWritten[userId] = total
	else
		warn(`[LeaderboardService] could not write total wood for {userId}`)
	end
end

local function writeAll()
	for _, player in Players:GetPlayers() do
		local profile = PlayerDataService.getProfile(player)
		if profile then
			write(player.UserId, LumberLogRules.totalWood(profile.lifetimeWood))
		end
	end
end

local function displayName(userId: number): string
	local cached = nameCache[userId]
	if cached then
		return cached
	end
	local ok, name = pcall(function()
		return Players:GetNameFromUserIdAsync(userId)
	end)
	local result = if ok and type(name) == "string" then name else `Player {userId}`
	nameCache[userId] = result
	return result
end

local function boardFace(instance: Instance): BasePart?
	if instance:IsA("BasePart") then
		return instance
	end
	local best: BasePart? = nil
	for _, d in instance:GetDescendants() do
		if d:IsA("BasePart") and (best == nil or d.Size.Magnitude > best.Size.Magnitude) then
			best = d
		end
	end
	return best
end

local function render(instance: Instance)
	local part = boardFace(instance)
	if not part then
		return
	end
	local gui = part:FindFirstChild(GUI_NAME) :: SurfaceGui?
	if not gui then
		local surface = Instance.new("SurfaceGui")
		surface.Name = GUI_NAME
		surface.Face = Enum.NormalId.Front
		surface.SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud
		surface.PixelsPerStud = 40
		surface.Parent = part
		local layout = Instance.new("UIListLayout")
		layout.SortOrder = Enum.SortOrder.LayoutOrder
		layout.Parent = surface
		gui = surface
	end
	local surface = gui :: SurfaceGui
	for _, child in surface:GetChildren() do
		if child:IsA("TextLabel") then
			child:Destroy()
		end
	end
	local rows = { "Top Lumberjacks" }
	for rank, entry in lastTop do
		local userId = tonumber(entry.key) or 0
		table.insert(rows, `{rank}. {displayName(userId)}  {NumberFormat.abbreviate(entry.value)}`)
	end
	for i, text in rows do
		local label = Instance.new("TextLabel")
		label.LayoutOrder = i
		label.Size = UDim2.new(1, 0, 1 / (TOP_COUNT + 1), 0)
		label.BackgroundTransparency = 1
		label.Font = if i == 1 then Enum.Font.FredokaOne else Enum.Font.GothamBold
		label.TextScaled = true
		label.TextColor3 = Color3.fromRGB(255, 244, 220)
		label.TextStrokeColor3 = Color3.fromRGB(139, 90, 43)
		label.TextStrokeTransparency = 0
		label.Text = text
		label.Parent = surface
	end
end

local function refresh()
	local top = ordered:top(TOP_COUNT)
	if #top > 0 then
		lastTop = top
	end
	for _, instance in CollectionService:GetTagged("NoticeBoard") do
		render(instance)
	end
end

function LeaderboardService:Start()
	ordered = StudioCore.SafeDataStore.ordered(STORE_NAME)
	PlayerDataService.onRemoving(function(player, profile)
		local userId = player.UserId
		local total = LumberLogRules.totalWood(profile.lifetimeWood)
		task.spawn(function()
			write(userId, total)
			lastWritten[userId] = nil
		end)
	end)
	task.spawn(function()
		task.wait(FIRST_REFRESH_DELAY)
		refresh()
		while true do
			task.wait(EconomyConfig.leaderboardInterval)
			writeAll()
			refresh()
		end
	end)
end

return LeaderboardService
