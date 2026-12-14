import fs from 'node:fs/promises';
import path from 'node:path';
import { Project, PipelineStage, Task } from '../models/index.js';
import { AppError } from '../lib/errors.js';
import { slugify, resolveInside, exists } from '../lib/paths.js';
import { gitInit, gitCheckpoint } from './git.js';
import { logActivity } from './events.js';

const PROJECT_DIRS = ['docs', 'assets/source', 'assets/export', 'assets/preview', 'reports', 'screenshots', 'builds', 'logs'];

export function createProjectService(config) {
  async function uniqueSlug(name) {
    const base = slugify(name);
    for (let i = 0; i < 1000; i += 1) {
      const slug = i === 0 ? base : `${base}-${i + 1}`;
      // eslint-disable-next-line no-await-in-loop
      const taken = (await Project.exists({ slug })) || (await exists(path.join(config.projectsRoot, slug)));
      if (!taken) return slug;
    }
    throw AppError.conflict('Unable to allocate a unique project slug');
  }

  async function scaffoldDirectory(dir, project) {
    await fs.mkdir(dir, { recursive: false });
    await Promise.all(PROJECT_DIRS.map((d) => fs.mkdir(path.join(dir, d), { recursive: true })));
    // Roblox/Rojo game template + reusable studio-core modules.
    await fs.cp(path.join(config.studioRoot, 'templates', 'roblox'), path.join(dir, 'game'), { recursive: true });
    await fs.cp(path.join(config.studioRoot, 'studio-core'), path.join(dir, 'game', 'src', 'shared', 'StudioCore'), { recursive: true });
    // Claude Code subagents + skills live in the project so `claude` picks them up natively.
    await fs.mkdir(path.join(dir, '.claude'), { recursive: true });
    await fs.cp(path.join(config.studioRoot, 'agents'), path.join(dir, '.claude', 'agents'), { recursive: true });
    await fs.cp(path.join(config.studioRoot, 'skills'), path.join(dir, '.claude', 'skills'), { recursive: true });
    await fs.cp(path.join(config.studioRoot, 'docs'), path.join(dir, '.claude', 'docs'), { recursive: true });
    await fs.writeFile(path.join(dir, 'CLAUDE.md'), renderClaudeMd(project));
    await fs.writeFile(path.join(dir, 'project.json'), JSON.stringify(briefOf(project), null, 2));
    await fs.writeFile(path.join(dir, '.gitignore'), 'logs/\nbuilds/*.rbxl*\n*.blend1\n');
    await gitInit(dir);
    await gitCheckpoint(dir, 'Initialize project scaffold');
  }

  return {
    async create(input) {
      await fs.mkdir(config.projectsRoot, { recursive: true });
      const slug = await uniqueSlug(input.name);
      const directory = resolveInside(config.projectsRoot, slug);
      const project = new Project({ ...input, slug, directory, status: 'draft' });
      await project.validate();
      await scaffoldDirectory(directory, project);
      try {
        await project.save();
      } catch (err) {
        await fs.rm(directory, { recursive: true, force: true });
        throw err;
      }
      await logActivity({ project: project._id, source: 'projects', message: `Project "${project.name}" created at ${directory}` });
      return project;
    },

    async get(id) {
      const p = await Project.findById(id);
      if (!p) throw AppError.notFound('Project');
      return p;
    },

    async update(id, patch) {
      const p = await this.get(id);
      if (p.status === 'archived') throw AppError.conflict('Archived projects are read-only');
      p.set(patch);
      await p.save();
      await fs.writeFile(path.join(p.directory, 'project.json'), JSON.stringify(briefOf(p), null, 2));
      await logActivity({ project: p._id, source: 'projects', message: `Project "${p.name}" updated`, data: { fields: Object.keys(patch) } });
      return p;
    },

    async archive(id) {
      const p = await this.get(id);
      const running = await Task.countDocuments({ project: p._id, status: 'running' });
      if (running > 0) throw AppError.conflict('Cannot archive a project with running tasks');
      p.status = 'archived';
      p.archivedAt = new Date();
      await p.save();
      await logActivity({ project: p._id, source: 'projects', message: `Project "${p.name}" archived` });
      return p;
    },

    async duplicate(id) {
      const src = await this.get(id);
      const copy = await this.create({
        ...briefOf(src),
        name: `${src.name} (copy)`,
        production: src.production?.toObject?.() ?? src.production,
        assetSettings: src.assetSettings?.toObject?.() ?? src.assetSettings,
      });
      // Carry planning docs over; production output is regenerated.
      if (await exists(path.join(src.directory, 'docs'))) {
        await fs.cp(path.join(src.directory, 'docs'), path.join(copy.directory, 'docs'), { recursive: true });
        await gitCheckpoint(copy.directory, `Copy planning docs from ${src.slug}`);
      }
      copy.duplicatedFrom = src._id;
      await copy.save();
      return copy;
    },

    async progress(projectId) {
      const [agg] = await Task.aggregate([
        { $match: { project: projectId } },
        { $group: { _id: null, total: { $sum: 1 }, done: { $sum: { $cond: [{ $in: ['$status', ['succeeded', 'skipped']] }, 1, 0] } } } },
      ]);
      const stages = await PipelineStage.find({ project: projectId }).sort({ order: 1 }).lean();
      return { total: agg?.total ?? 0, done: agg?.done ?? 0, percent: agg?.total ? Math.round((agg.done / agg.total) * 100) : 0, stages };
    },
  };
}

function briefOf(p) {
  return {
    name: p.name, concept: p.concept, genre: p.genre, platform: p.platform, template: p.template,
    visualStyle: p.visualStyle, mechanics: [...(p.mechanics ?? [])],
    multiplayer: p.multiplayer?.toObject?.() ?? p.multiplayer, targetAudience: p.targetAudience,
  };
}

function renderClaudeMd(p) {
  return `# ${p.name} — Semivra Game Studio project

This directory is an isolated Semivra production workspace. Work only inside it.

## Layout
- \`docs/\` planning documents (GDD, architecture, asset manifest, task plan)
- \`game/\` Rojo project (Luau). \`game/src/shared/StudioCore\` holds reusable studio systems: reuse, do not duplicate.
- \`assets/source\` Blender sources, \`assets/export\` FBX/OBJ, \`assets/preview\` PNG previews
- \`reports/\` QA, optimization and release reports (Markdown + JSON)
- \`project.json\` the game brief

## Rules
- Script ownership: files under \`game/src\` are owned by Rojo. Never edit those scripts through Roblox Studio MCP; edit the files.
- Server-authoritative gameplay. Validate every RemoteEvent argument with \`StudioCore.RemoteGuard\`.
- Wrap DataStore access with \`StudioCore.SafeDataStore\` (retries, budget checks, pcall).
- Never claim completion without writing the required artifact files. If blocked, write \`reports/<task-key>.failure.md\` explaining why and stop.
- Inspect MCP tool definitions before calling them. Do not guess tool names.
- Default visual style: ${p.visualStyle}
`;
}
