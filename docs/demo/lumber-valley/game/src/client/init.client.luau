--!strict
-- Client bootstrap. Controllers in Controllers/ expose Start().
local controllers = script:FindFirstChild("Controllers")
if controllers then
	for _, moduleScript in controllers:GetChildren() do
		if moduleScript:IsA("ModuleScript") then
			local ok, controller = pcall(require, moduleScript)
			if ok and type(controller) == "table" and type(controller.Start) == "function" then
				task.spawn(controller.Start, controller)
			elseif not ok then
				warn(`[Semivra] failed to load controller {moduleScript.Name}: {controller}`)
			end
		end
	end
end
