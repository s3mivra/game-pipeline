import { spawn } from 'node:child_process';
import path from 'node:path';

/**
 * Allowlisted subprocess execution. Never uses a shell; arguments are passed as an array.
 * Each entry validates argv so a task definition cannot smuggle arbitrary commands.
 */
const SAFE_ARG = /^[\w@%+=:,./\\-]+$/;

export const COMMAND_ALLOWLIST = Object.freeze({
  git: (args) => ['init', 'add', 'commit', 'status', 'rev-parse', 'log', '--version', 'tag', 'diff'].includes(args[0]),
  rojo: (args) => ['build', 'sourcemap', '--version', 'serve', 'init'].includes(args[0]),
  selene: (args) => args.length === 0 || ['--version', '--display-style', '.', 'src', '--config'].includes(args[0]),
  stylua: (args) => ['--check', '--version', '.', 'src'].includes(args[0]),
  claude: (args) => ['--version', 'auth', 'mcp', '-p'].includes(args[0]),
  blender: (args) => args.includes('--background') || args[0] === '--version',
  python: (args) => /semivra_generate\.py$/.test(args[0] ?? ''),
  python3: (args) => /semivra_generate\.py$/.test(args[0] ?? ''),
  lune: (args) => args[0] === 'run' && /^tests[\/]run(\.luau)?$/.test(args[1] ?? ''),
  'run-in-roblox': (args) => ['--place', '--script', '--version'].includes(args[0]),
});

export class CommandNotAllowedError extends Error {}

/**
 * @param allowAs allowlist key to check against when `command` is a configured absolute path
 *   (from Settings or config) whose file name differs, e.g. a Blender install or a CLI shim.
 */
export function assertAllowed(command, args, allowAs) {
  const base = allowAs ?? path.win32.basename(command).replace(/\.(exe|cmd)$/i, '').toLowerCase();
  const check = COMMAND_ALLOWLIST[base];
  if (!check) throw new CommandNotAllowedError(`Command not allowlisted: ${base}`);
  if (!Array.isArray(args) || !args.every((a) => typeof a === 'string')) throw new CommandNotAllowedError('Arguments must be strings');
  if (base !== 'claude' && base !== 'git' && !args.every((a) => SAFE_ARG.test(a))) {
    throw new CommandNotAllowedError(`Unsafe argument for ${base}`);
  }
  if (!check(args)) throw new CommandNotAllowedError(`Arguments not allowed for ${base}: ${args[0] ?? ''}`);
  return base;
}

/**
 * A JS entry point (npm's cli.js, a test double) can't be executed directly on Windows: run it via Node.
 * Call after assertAllowed, which checks the configured command, not Node.
 */
export function launchSpec(command, args) {
  return /\.[cm]?js$/i.test(command) ? [process.execPath, [command, ...args]] : [command, args];
}

/**
 * @returns {Promise<{code:number|null, signal:string|null, stdout:string, stderr:string, timedOut:boolean, notFound:boolean}>}
 */
export function runCommand(command, args, { allowAs, cwd, timeoutMs = 120_000, signal, onStdout, onStderr, env, maxBuffer = 4 * 1024 * 1024 } = {}) {
  assertAllowed(command, args, allowAs);
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    const [cmd, argv] = launchSpec(command, args);
    const child = spawn(cmd, argv, {
      cwd,
      env: { ...process.env, ...env },
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const finish = (result) => { if (!settled) { settled = true; clearTimeout(timer); signal?.removeEventListener('abort', onAbort); resolve(result); } };
    const kill = () => { if (child.exitCode === null) child.kill(process.platform === 'win32' ? undefined : 'SIGTERM'); };
    const timer = setTimeout(() => { timedOut = true; kill(); }, timeoutMs);
    const onAbort = () => kill();
    signal?.addEventListener('abort', onAbort, { once: true });
    child.stdout.on('data', (b) => { const s = b.toString(); if (stdout.length < maxBuffer) stdout += s; onStdout?.(s); });
    child.stderr.on('data', (b) => { const s = b.toString(); if (stderr.length < maxBuffer) stderr += s; onStderr?.(s); });
    child.on('error', (err) => finish({ code: null, signal: null, stdout, stderr: stderr + String(err.message), timedOut, notFound: err.code === 'ENOENT' }));
    child.on('close', (code, sig) => finish({ code, signal: sig, stdout, stderr, timedOut, notFound: false }));
  });
}
