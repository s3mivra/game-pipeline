import fs from 'node:fs/promises';
import path from 'node:path';
import { runCommand } from '../../lib/safeSpawn.js';
import { dbState } from '../../db/connect.js';

const firstLine = (s) => String(s ?? '').trim().split(/\r?\n/)[0] ?? '';
const result = (status, extra = {}) => ({ status, diagnostics: [], ...extra });

async function versionOf(bin, args = ['--version'], allowAs) {
  const r = await runCommand(bin, args, { timeoutMs: 15_000, allowAs });
  if (r.notFound) return { found: false };
  if (r.code !== 0) return { found: true, ok: false, error: firstLine(r.stderr || r.stdout) };
  return { found: true, ok: true, version: firstLine(r.stdout || r.stderr) };
}

async function globFirst(dir, matchDir, file) {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const e of entries.filter((x) => x.isDirectory() && matchDir.test(x.name)).sort((a, b) => b.name.localeCompare(a.name))) {
      const candidate = path.join(dir, e.name, file);
      // eslint-disable-next-line no-await-in-loop
      try { await fs.access(candidate); return candidate; } catch { /* keep looking */ }
    }
  } catch { /* dir missing */ }
  return null;
}

/** Parses `claude mcp list` output: "<name>: <target> - ✓ Connected" / "✗ Failed to connect". */
export function parseMcpList(text) {
  const servers = [];
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^([\w.@/-]+):\s+(.+?)\s+-\s+(✓|✗|⏸|!)\s*(.*)$/u);
    if (m) servers.push({ name: m[1], target: m[2], healthy: m[3] === '✓', state: m[4].trim() });
  }
  return servers;
}

export function createDetectors(config, settings) {
  let mcpCache = null;
  async function mcpServers() {
    if (mcpCache && Date.now() - mcpCache.at < 5000) return mcpCache.value;
    const r = await runCommand(config.claude.bin, ['mcp', 'list'], { cwd: config.dataRoot, timeoutMs: 60_000, allowAs: 'claude' });
    const value = r.notFound ? { error: 'claude CLI not found' } : { servers: parseMcpList(r.stdout), raw: r.stdout.slice(0, 4000), code: r.code };
    mcpCache = { at: Date.now(), value };
    return value;
  }

  const mcpDetector = (pattern, label) => async () => {
    const m = await mcpServers();
    if (m.error) return result('missing', { diagnostics: [{ level: 'error', message: m.error }] });
    const s = m.servers.find((x) => pattern.test(x.name) || pattern.test(x.target));
    if (!s) {
      return result('missing', { diagnostics: [{ level: 'warn', message: `No ${label} MCP server registered with Claude Code. Register it with \`claude mcp add\` (user scope) following the server's official install instructions.` }] });
    }
    return result(s.healthy ? 'connected' : 'error', {
      version: s.target, config: { name: s.name, target: s.target },
      diagnostics: s.healthy ? [] : [{ level: 'error', message: `${s.name}: ${s.state}` }],
    });
  };

  const binDetector = (key, bin, hint) => async () => {
    const binPath = settings.get(`paths.${key}`) || bin;
    const v = await versionOf(binPath, ['--version'], key);
    if (!v.found) return result('missing', { diagnostics: [{ level: 'warn', message: hint }] });
    if (!v.ok) return result('error', { path: binPath, diagnostics: [{ level: 'error', message: v.error }] });
    return result('connected', { version: v.version, path: binPath });
  };

  return {
    'claude-code': async () => {
      const v = await versionOf(config.claude.bin, ['--version'], 'claude');
      if (!v.found) return result('missing', { diagnostics: [{ level: 'error', message: 'Claude Code CLI not found on PATH. Install it from the official docs and run `claude` once to sign in.' }] });
      const a = await runCommand(config.claude.bin, ['auth', 'status', '--json'], { timeoutMs: 20_000, allowAs: 'claude' });
      let auth = {};
      try { auth = JSON.parse(a.stdout); } catch { /* reported below */ }
      // Only non-secret fields are kept; tokens are never read.
      const safe = { loggedIn: Boolean(auth.loggedIn), authMethod: auth.authMethod ?? null, apiProvider: auth.apiProvider ?? null };
      if (!safe.loggedIn) return result('degraded', { version: v.version, config: safe, diagnostics: [{ level: 'error', message: 'Claude Code is installed but not signed in. Run `claude` in a terminal and sign in with your subscription.' }] });
      return result('connected', { version: v.version, path: config.claude.bin, config: safe });
    },
    git: binDetector('git', 'git', 'Git not found. Install Git for Windows.'),
    rojo: binDetector('rojo', 'rojo', 'Rojo not found. Install via Aftman/Rokit or cargo, and the Rojo Studio plugin.'),
    selene: binDetector('selene', 'selene', 'Selene not found. Install via Aftman/Rokit.'),
    stylua: binDetector('stylua', 'stylua', 'StyLua not found. Install via Aftman/Rokit.'),
    blender: async () => {
      let binPath = settings.get('paths.blender');
      if (!binPath && process.platform === 'win32') {
        binPath = await globFirst(path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Blender Foundation'), /^Blender/i, 'blender.exe');
      }
      const py = settings.get('paths.blenderPython');
      if (!binPath && py) {
        const script = path.join(config.studioRoot, 'blender', 'semivra_generate.py');
        const r = await runCommand(py, [script, '--version'], { timeoutMs: 60_000, allowAs: 'python' });
        try {
          const info = JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
          return result('connected', { version: `bpy ${info.blender}`, path: py, config: { mode: 'bpy-module', generators: info.generators } });
        } catch { return result('error', { path: py, diagnostics: [{ level: 'error', message: `bpy Python failed: ${(r.stderr || r.stdout).slice(-500)}` }] }); }
      }
      binPath ||= 'blender';
      const v = await versionOf(binPath, ['--version'], 'blender');
      if (!v.found) return result('missing', { diagnostics: [{ level: 'warn', message: 'Blender not found. Install Blender 4.x or set its path in Settings.' }] });
      if (!v.ok) return result('error', { path: binPath, diagnostics: [{ level: 'error', message: v.error }] });
      return result('connected', { version: v.version, path: binPath });
    },
    'roblox-studio': async () => {
      let exe = settings.get('paths.robloxStudio');
      if (!exe && process.platform === 'win32' && process.env.LOCALAPPDATA) {
        exe = await globFirst(path.join(process.env.LOCALAPPDATA, 'Roblox', 'Versions'), /^version-/i, 'RobloxStudioBeta.exe');
      } else if (!exe && process.platform === 'darwin') {
        exe = '/Applications/RobloxStudio.app/Contents/MacOS/RobloxStudio';
      }
      if (!exe) return result('missing', { diagnostics: [{ level: 'warn', message: `Roblox Studio not found${process.platform === 'linux' ? ' (not supported on Linux)' : ''}.` }] });
      try { await fs.access(exe); } catch { return result('missing', { path: exe, diagnostics: [{ level: 'warn', message: `Roblox Studio executable missing at ${exe}` }] }); }
      return result('connected', { path: exe, version: path.basename(path.dirname(exe)) });
    },
    'blender-mcp': mcpDetector(/blender/i, 'Blender'),
    'roblox-studio-mcp': mcpDetector(/roblox|studio/i, 'Roblox Studio'),
    mongodb: async () => {
      const state = dbState();
      return result(state === 'connected' ? 'connected' : 'error', { version: state, diagnostics: state === 'connected' ? [] : [{ level: 'error', message: `MongoDB ${state}` }] });
    },
  };
}
