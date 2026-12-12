--!strict
-- Router: one modal panel at a time. Panels register { open(args), close() }; HUD menu buttons and world
-- ProximityPrompts open them by name. Prompts are server-created and tagged with an `Opens` attribute
-- (AxeShop / BackpackShop / ZoneUnlock + ZoneId / LumberLog). Panels opened from a world prompt close
-- automatically when the player walks away. Escape / gamepad B closes the open panel.
local ContextActionService = game:GetService("ContextActionService")
local GuiService = game:GetService("GuiService")
local Players = game:GetService("Players")
local ProximityPromptService = game:GetService("ProximityPromptService")
local UserInputService = game:GetService("UserInputService")

local Router = {}

export type Handlers = { open: (args: any) -> (), close: () -> (), firstSelectable: (() -> GuiObject?)? }

local panels: { [string]: Handlers } = {}
local current: string? = nil
local anchorPrompt: ProximityPrompt? = nil
local started = false
local changedEvent = Instance.new("BindableEvent")

-- Fires (name: string?) whenever the open panel changes.
Router.changed = changedEvent.Event

local WALK_AWAY_EXTRA = 6
local CLOSE_ACTION = "LumberClosePanel"

local function promptPosition(prompt: ProximityPrompt): Vector3?
	local parent = prompt.Parent
	if parent and parent:IsA("Attachment") then
		return parent.WorldPosition
	elseif parent and parent:IsA("BasePart") then
		return parent.Position
	elseif parent and parent:IsA("Model") then
		return parent:GetPivot().Position
	end
	return nil
end

local function rootPosition(): Vector3?
	local character = Players.LocalPlayer.Character
	local root = character and character:FindFirstChild("HumanoidRootPart")
	return if root and root:IsA("BasePart") then root.Position else nil
end

function Router.register(name: string, handlers: Handlers)
	panels[name] = handlers
end

function Router.current(): string?
	return current
end

function Router.close(name: string?)
	if current == nil or (name ~= nil and name ~= current) then
		return
	end
	local closing = current :: string
	current = nil
	anchorPrompt = nil
	local handlers = panels[closing]
	if handlers then
		handlers.close()
	end
	ContextActionService:UnbindAction(CLOSE_ACTION)
	GuiService.SelectedObject = nil
	changedEvent:Fire(nil)
end

-- args.prompt (optional): the world prompt that opened the panel, used for walk-away auto-close.
function Router.open(name: string, args: any?)
	local handlers = panels[name]
	if not handlers then
		return
	end
	if current and current ~= name then
		Router.close()
	end
	current = name
	anchorPrompt = if type(args) == "table" then args.prompt else nil
	handlers.open(args or {})
	ContextActionService:BindActionAtPriority(CLOSE_ACTION, function(_, state)
		if state == Enum.UserInputState.Begin then
			Router.close()
			return Enum.ContextActionResult.Sink
		end
		return Enum.ContextActionResult.Pass
	end, false, Enum.ContextActionPriority.High.Value, Enum.KeyCode.ButtonB, Enum.KeyCode.Escape)
	if UserInputService.GamepadEnabled and handlers.firstSelectable then
		GuiService.SelectedObject = handlers.firstSelectable()
	end
	changedEvent:Fire(name)
end

function Router.toggle(name: string, args: any?)
	if current == name then
		Router.close()
	else
		Router.open(name, args)
	end
end

local function onPrompt(prompt: ProximityPrompt, player: Player)
	if player ~= Players.LocalPlayer then
		return
	end
	local opens = prompt:GetAttribute("Opens")
	if opens == "AxeShop" then
		Router.open("Shop", { kind = "axe", mode = "buy", prompt = prompt })
	elseif opens == "BackpackShop" then
		Router.open("Shop", { kind = "backpack", mode = "buy", prompt = prompt })
	elseif opens == "ZoneUnlock" then
		local zoneId = prompt:GetAttribute("ZoneId")
		if type(zoneId) == "number" then
			Router.open("ZoneUnlock", { zoneId = zoneId, prompt = prompt })
		end
	elseif opens == "LumberLog" then
		Router.open("LumberLog", { prompt = prompt })
	end
end

-- Idempotent; every UI module calls this from Start().
function Router.start()
	if started then
		return
	end
	started = true
	ProximityPromptService.PromptTriggered:Connect(onPrompt)
	task.spawn(function()
		while true do
			task.wait(0.5)
			local prompt = anchorPrompt
			if current and prompt then
				local at = promptPosition(prompt)
				local me = rootPosition()
				if
					not prompt.Parent
					or not at
					or not me
					or (at - me).Magnitude > prompt.MaxActivationDistance + WALK_AWAY_EXTRA
				then
					Router.close()
				end
			end
		end
	end)
end

return Router
