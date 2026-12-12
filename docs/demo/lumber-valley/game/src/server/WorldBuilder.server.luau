--!strict
-- WorldBuilder: builds the Lumber Valley map at server start from ReplicatedStorage.Shared.WorldLayout.
-- Native parts only: baseplate, zone slabs, paths/ramps, water, boundary walls, SpawnLocation, Lighting.
-- Props: if a Model/BasePart named after the assetId (or its registry name) exists anywhere under
-- ServerStorage.Assets it is cloned, auto-fitted to the layout's target height and anchored; otherwise an
-- anchored placeholder Part named after the assetId is placed. Tags/attributes from the layout are applied
-- to the top-level instance so TreeService / EconomyService / ZoneService can discover them by tag.
-- Rojo owns this file: edit it on disk, never through Roblox Studio MCP.

local CollectionService = game:GetService("CollectionService")
local Lighting = game:GetService("Lighting")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerStorage = game:GetService("ServerStorage")
local Workspace = game:GetService("Workspace")

local WorldLayout = require(ReplicatedStorage:WaitForChild("Shared"):WaitForChild("WorldLayout")) :: any

local ROOT_NAME = "Valley"
local BUILT_BY = "WorldBuilder"

local function vec(t: any): Vector3
	return Vector3.new(t.x, t.y, t.z)
end

local function rgb(c: any): Color3
	return Color3.fromRGB(c.r, c.g, c.b)
end

local function material(name: string?, fallback: Enum.Material): Enum.Material
	if name then
		local ok, value = pcall(function()
			return (Enum.Material :: any)[name]
		end)
		if ok and value then
			return value
		end
	end
	return fallback
end

local function folder(name: string, parent: Instance, className: string?): Instance
	local f = Instance.new(className or "Folder")
	f.Name = name
	f.Parent = parent
	return f
end

type PartSpec = { name: string, size: Vector3, cframe: CFrame, color: Color3 }

local function anchoredPart(spec: PartSpec, parent: Instance): Part
	local name, size, cframe, color = spec.name, spec.size, spec.cframe, spec.color
	local part = Instance.new("Part")
	part.Name = name
	part.Anchored = true
	part.Size = size
	part.CFrame = cframe
	part.Color = color
	part.Material = Enum.Material.SmoothPlastic
	part.TopSurface = Enum.SurfaceType.Smooth
	part.BottomSurface = Enum.SurfaceType.Smooth
	part.Parent = parent
	return part
end

---------------------------------------------------------------------------------------------------
-- Lighting
---------------------------------------------------------------------------------------------------

local LIGHTING_PROPS: { [string]: string } = {
	clockTime = "ClockTime",
	geographicLatitude = "GeographicLatitude",
	brightness = "Brightness",
	globalShadows = "GlobalShadows",
	environmentDiffuseScale = "EnvironmentDiffuseScale",
	environmentSpecularScale = "EnvironmentSpecularScale",
	exposureCompensation = "ExposureCompensation",
	fogStart = "FogStart",
	fogEnd = "FogEnd",
}
local LIGHTING_COLORS: { [string]: string } = {
	ambient = "Ambient",
	outdoorAmbient = "OutdoorAmbient",
	colorShiftTop = "ColorShift_Top",
	colorShiftBottom = "ColorShift_Bottom",
	fogColor = "FogColor",
}

local function applyLighting(settings: any)
	local target = Lighting :: any
	local function set(property: string, value: any)
		local ok, err = pcall(function()
			target[property] = value
		end)
		if not ok then
			warn(`[WorldBuilder] could not set Lighting.{property}: {err}`)
		end
	end
	for key, property in LIGHTING_PROPS do
		if settings[key] ~= nil then
			set(property, settings[key])
		end
	end
	for key, property in LIGHTING_COLORS do
		if settings[key] ~= nil then
			set(property, rgb(settings[key]))
		end
	end
	-- Technology is not writable from game scripts on live servers; set it in the place/project file.
	if settings.technology then
		local found, wanted = pcall(function()
			return (Enum.Technology :: any)[settings.technology]
		end)
		if found and wanted and Lighting.Technology ~= wanted then
			local ok = pcall(function()
				target.Technology = wanted
			end)
			if not ok then
				warn(`[WorldBuilder] set Lighting.Technology = {settings.technology} in the place file`)
			end
		end
	end
end

---------------------------------------------------------------------------------------------------
-- Terrain-like geometry
---------------------------------------------------------------------------------------------------

local function buildGround(layout: any, parent: Instance)
	local g = layout.ground
	local part = anchoredPart({
		name = "Baseplate",
		size = Vector3.new(layout.size.x, g.thickness, layout.size.z),
		cframe = CFrame.new(0, -g.thickness / 2, 0),
		color = rgb(g.color),
	}, parent)
	part.Material = material(g.material, Enum.Material.Grass)
	part.Locked = true
end

local function buildBoundary(layout: any, parent: Instance)
	local hx, hz = layout.size.x / 2, layout.size.z / 2
	local h = layout.size.y
	local t = layout.boundary.thickness
	local northSouth = Vector3.new(layout.size.x + 2 * t, h, t)
	local eastWest = Vector3.new(t, h, layout.size.z)
	local walls: { { any } } = {
		{ "Wall_North", northSouth, CFrame.new(0, h / 2, -hz - t / 2) },
		{ "Wall_South", northSouth, CFrame.new(0, h / 2, hz + t / 2) },
		{ "Wall_East", eastWest, CFrame.new(hx + t / 2, h / 2, 0) },
		{ "Wall_West", eastWest, CFrame.new(-hx - t / 2, h / 2, 0) },
	}
	for _, w in walls do
		local spec: PartSpec = { name = w[1], size = w[2], cframe = w[3], color = Color3.new(1, 1, 1) }
		local part = anchoredPart(spec, parent)
		part.Transparency = layout.boundary.transparency
		part.CastShadow = false
		part.CanQuery = false
		part.CanTouch = false
	end
end

local function buildZones(layout: any, parent: Instance)
	for _, zone in layout.zones do
		local part = anchoredPart({
			name = zone.name,
			size = vec(zone.size),
			cframe = CFrame.new(vec(zone.center)),
			color = rgb(zone.color),
		}, parent)
		part.Material = material(zone.material, Enum.Material.SmoothPlastic)
		part.CanCollide = zone.canCollide ~= false
		if zone.transparency then
			part.Transparency = zone.transparency
		end
		if zone.kind == "water" then
			part.CanQuery = false
			part.CanTouch = false
			part.CastShadow = false
		end
		part:SetAttribute("ZoneKind", zone.kind)
		if zone.zoneId then
			part:SetAttribute("ZoneId", zone.zoneId)
		end
		if zone.kind == "zone" then
			CollectionService:AddTag(part, "ZoneArea")
		end
	end
end

local PATH_THICKNESS = 1

local function buildPaths(layout: any, parent: Instance)
	for _, p in layout.paths do
		local a, b = vec(p.from), vec(p.to)
		local length = (b - a).Magnitude
		-- Orient along the path; drop half the thickness along the slab's own up axis so the top surface
		-- passes through `from` and `to` (works for flat paths and ramps alike).
		local cf = CFrame.lookAt((a + b) / 2, b)
		cf = cf * CFrame.new(0, -PATH_THICKNESS / 2, 0)
		local size = Vector3.new(p.width, PATH_THICKNESS, length)
		local part = anchoredPart({ name = p.name, size = size, cframe = cf, color = rgb(p.color) }, parent)
		part.Material = Enum.Material.Ground
	end
end

local function buildSpawn(layout: any, parent: Instance)
	local spawn = Instance.new("SpawnLocation")
	spawn.Name = "VillageSpawn"
	spawn.Anchored = true
	spawn.Size = vec(layout.spawnSize)
	spawn.CFrame = CFrame.new(vec(layout.spawn))
	spawn.Color = rgb(layout.palette.cream)
	spawn.Material = Enum.Material.SmoothPlastic
	spawn.TopSurface = Enum.SurfaceType.Smooth
	spawn.Neutral = true
	spawn.Duration = 0 -- cozy game: no spawn forcefield needed
	spawn.Parent = parent
	CollectionService:AddTag(spawn, "VillageSpawn")
end

---------------------------------------------------------------------------------------------------
-- Props
---------------------------------------------------------------------------------------------------

local assetsFolder = ServerStorage:FindFirstChild("Assets")
local templateCache: { [string]: Instance | false } = {}

local function findTemplate(assetId: string, info: any): Instance?
	local cached = templateCache[assetId]
	if cached ~= nil then
		return if cached then cached else nil
	end
	local found: Instance? = nil
	if assetsFolder then
		for _, name in { assetId, info and info.name or nil } do
			local candidate = assetsFolder:FindFirstChild(name, true)
			if candidate and (candidate:IsA("Model") or candidate:IsA("BasePart")) then
				found = candidate
				break
			end
		end
	end
	templateCache[assetId] = found or false
	return found
end

local function anchorAll(instance: Instance)
	if instance:IsA("BasePart") then
		instance.Anchored = true
	end
	for _, d in instance:GetDescendants() do
		if d:IsA("BasePart") then
			d.Anchored = true
		end
	end
end

local function setCollision(instance: Instance, collide: boolean)
	local parts: { Instance } = instance:GetDescendants()
	table.insert(parts, instance)
	for _, d in parts do
		if d:IsA("BasePart") then
			d.CanCollide = collide
			if not collide then
				d.CanQuery = false
			end
		end
	end
end

-- Clone an imported asset, scale it to the layout's target height and sit its base on `position`.
local function placeClone(template: Instance, position: Vector3, rotY: number, targetHeight: number?)
	local clone = template:Clone()
	anchorAll(clone)
	local rotation = CFrame.Angles(0, math.rad(rotY), 0)
	if clone:IsA("Model") then
		if targetHeight then
			local _, size = clone:GetBoundingBox()
			if size.Y > 0.01 then
				clone:ScaleTo(clone:GetScale() * (targetHeight / size.Y))
			end
		end
		clone:PivotTo(CFrame.new(position) * rotation)
		local box, size = clone:GetBoundingBox()
		local bottom = box.Position.Y - size.Y / 2
		clone:PivotTo(clone:GetPivot() + Vector3.new(0, position.Y - bottom, 0))
	elseif clone:IsA("BasePart") then
		if targetHeight and clone.Size.Y > 0.01 then
			clone.Size = clone.Size * (targetHeight / clone.Size.Y)
		end
		clone.CFrame = CFrame.new(position + Vector3.new(0, clone.Size.Y / 2, 0)) * rotation
	end
	return clone
end

local function addLamp(instance: Instance, light: any)
	local host: Instance? = if instance:IsA("BasePart")
		then instance
		else (instance:FindFirstChild("Lantern", true) or instance:FindFirstChildWhichIsA(
			"BasePart",
			true
		))
	if not host then
		return
	end
	local pointLight = Instance.new("PointLight")
	pointLight.Name = "LampLight"
	pointLight.Range = light.range
	pointLight.Brightness = light.brightness
	pointLight.Color = rgb(light.color)
	pointLight.Shadows = false
	pointLight.Enabled = Lighting.ClockTime < 6.5 or Lighting.ClockTime > 18
	pointLight.Parent = host
	CollectionService:AddTag(instance, "Lamp")
end

local function buildProps(layout: any, parent: Instance)
	local zoneFolders: { [string]: Instance } = {}
	local placed, cloned = 0, 0
	for _, p in layout.props do
		local zoneFolder = zoneFolders[p.zone]
		if not zoneFolder then
			zoneFolder = folder(p.zone, parent, "Model")
			zoneFolders[p.zone] = zoneFolder
		end
		local info = layout.assets[p.assetId]
		local scale = p.scale or 1
		local position = vec(p.position)
		local template = findTemplate(p.assetId, info)
		local instance: Instance
		if template then
			instance = placeClone(template, position, p.rotationY, info and info.size.y * scale or nil)
			instance:SetAttribute("Placeholder", false)
			cloned += 1
		else
			local size = if info then vec(info.size) * scale else Vector3.new(4, 4, 4) * scale
			local color = if info then rgb(info.color) else Color3.fromRGB(255, 0, 255)
			local rotation = CFrame.Angles(0, math.rad(p.rotationY), 0)
			local cf = CFrame.new(position + Vector3.new(0, size.Y / 2, 0)) * rotation
			instance = anchoredPart({ name = p.assetId, size = size, cframe = cf, color = color }, zoneFolder)
			instance:SetAttribute("Placeholder", true)
		end
		instance.Name = p.assetId
		instance:SetAttribute("AssetId", p.assetId)
		if info then
			setCollision(instance, info.collide)
			if info.light then
				addLamp(instance, info.light)
			end
		end
		if p.attributes then
			for key, value in p.attributes do
				instance:SetAttribute(key, value)
			end
		end
		instance.Parent = zoneFolder
		if p.tags then
			for _, tag in p.tags do
				CollectionService:AddTag(instance, tag)
			end
		end
		placed += 1
	end
	return placed, cloned
end

---------------------------------------------------------------------------------------------------
-- Entry
---------------------------------------------------------------------------------------------------

local function build()
	applyLighting(WorldLayout.lighting)

	local existing = Workspace:FindFirstChild(ROOT_NAME)
	if existing then
		if existing:GetAttribute("BuiltBy") == BUILT_BY then
			existing:Destroy()
		else
			-- A hand-authored map (world/Valley.rbxm) takes precedence; never build on top of it.
			warn(`[WorldBuilder] Workspace.{ROOT_NAME} exists and was not built here; skipping geometry`)
			Workspace:SetAttribute("WorldBuilt", true)
			return
		end
	end

	local root = Instance.new("Folder")
	root.Name = ROOT_NAME
	root:SetAttribute("BuiltBy", BUILT_BY)
	root:SetAttribute("LayoutVersion", WorldLayout.version)

	buildGround(WorldLayout, folder("Ground", root))
	buildBoundary(WorldLayout, folder("Boundary", root))
	buildZones(WorldLayout, folder("Zones", root))
	buildPaths(WorldLayout, folder("Paths", root))
	buildSpawn(WorldLayout, root)
	-- Parent before props so tagged instances are added to the DataModel as they are created.
	root.Parent = Workspace
	local placed, cloned = buildProps(WorldLayout, folder("Props", root))

	Workspace:SetAttribute("WorldBuilt", true)
	local placeholders = placed - cloned
	print(`[WorldBuilder] built {ROOT_NAME}: {placed} props ({cloned} imported, {placeholders} placeholders)`)
end

local ok, err = pcall(build)
if not ok then
	warn(`[WorldBuilder] build failed: {err}`)
end
