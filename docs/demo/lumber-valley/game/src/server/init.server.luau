--!strict
-- Server bootstrap. Gameplay services register themselves in Services/ and are started here.
local ServerScriptService = game:GetService("ServerScriptService")

local servicesFolder = ServerScriptService.Server:FindFirstChild("Services")
if servicesFolder then
	for _, moduleScript in servicesFolder:GetChildren() do
		if moduleScript:IsA("ModuleScript") then
			local ok, service = pcall(require, moduleScript)
			if ok and type(service) == "table" and type(service.Start) == "function" then
				task.spawn(service.Start, service)
			elseif not ok then
				warn(`[Semivra] failed to load service {moduleScript.Name}: {service}`)
			end
		end
	end
end
