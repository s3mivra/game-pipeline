# Lumber Valley — Semivra Game Studio project

This directory is an isolated Semivra production workspace. Work only inside it.

## Layout
- `docs/` planning documents (GDD, architecture, asset manifest, task plan)
- `game/` Rojo project (Luau). `game/src/shared/StudioCore` holds reusable studio systems: reuse, do not duplicate.
- `assets/source` Blender sources, `assets/export` FBX/OBJ, `assets/preview` PNG previews
- `reports/` QA, optimization and release reports (Markdown + JSON)
- `project.json` the game brief

## Rules
- Script ownership: files under `game/src` are owned by Rojo. Never edit those scripts through Roblox Studio MCP; edit the files.
- Server-authoritative gameplay. Validate every RemoteEvent argument with `StudioCore.RemoteGuard`.
- Wrap DataStore access with `StudioCore.SafeDataStore` (retries, budget checks, pcall).
- Never claim completion without writing the required artifact files. If blocked, write `reports/<task-key>.failure.md` explaining why and stop.
- Inspect MCP tool definitions before calling them. Do not guess tool names.
- Default visual style: Low-poly stylized, flat shading, simple geometry, consistent palette, minimal textures
