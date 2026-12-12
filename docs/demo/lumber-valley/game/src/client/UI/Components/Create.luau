--!strict
-- Tiny instance factory: create("Frame", { Size = ..., Parent = ... }, { children }).
-- Parent is assigned last so property changes do not replicate / re-layout one by one.
local function create(className: string, props: { [string]: any }?, children: { Instance }?): any
	local instance = Instance.new(className)
	local parent: Instance? = nil
	if props then
		for key, value in props do
			if key == "Parent" then
				parent = value
			else
				(instance :: any)[key] = value
			end
		end
	end
	if children then
		for _, child in children do
			child.Parent = instance
		end
	end
	if parent then
		instance.Parent = parent
	end
	return instance
end

return create
