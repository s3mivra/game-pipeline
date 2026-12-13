import fs from 'node:fs/promises';
import path from 'node:path';
import { Approval, TestResult, Build } from '../../models/index.js';
import { gitHead } from '../../services/git.js';
import { runCommand } from '../../lib/safeSpawn.js';
import { resolveInside } from '../../lib/paths.js';
import { gitCheckpoint } from '../../services/git.js';
import { verifySections } from '../artifacts.js';
import { bus, logActivity } from '../../services/events.js';

export function parseSemivraTests(output) {
  const line = String(output).split(/\r?\n/).find((l) => l.startsWith('SEMIVRA_TESTS '));
  if (!line) return null;
  try {
    const d = JSON.parse(line.slice('SEMIVRA_TESTS '.length));
    const failures = Array.isArray(d.failures) ? d.failures : Object.values(d.failures ?? {});
    return { passed: Number(d.passed) || 0, failed: Number(d.failed) || 0, failures: failures.map((f) => ({ name: String(f.name), message: String(f.message).slice(0, 2000) })) };
  } catch { return null; }
}

/** Parses selene/stylua style `file:line` diagnostics into structured failures. */
export function parseDiagnostics(output) {
  const out = [];
  for (const m of String(output).matchAll(/^(?:error|warning)(?:\[(\w+)\])?: (.+)\n\s*┌─ (.+?):(\d+):\d+/gmu)) out.push({ name: m[1] ?? 'lint', message: m[2], file: m[3], line: Number(m[4]) });
  for (const m of String(output).matchAll(/^Diff in (.+?):$/gmu)) out.push({ name: 'format', message: 'File is not formatted', file: m[1] });
  return out;
}

async function recordTest({ project, task, p, r, output, durationMs, label }) {
  const parsed = p.parse === 'semivra-tests' ? parseSemivraTests(output) : null;
  const failures = parsed?.failures ?? (r.code === 0 ? [] : parseDiagnostics(output));
  const failed = parsed ? parsed.failed : r.code === 0 ? 0 : Math.max(1, failures.length);
  await TestResult.create({
    project: project._id, task: task._id, suite: `${p.suite ?? p.command}${label}`, kind: p.testKind,
    status: r.code === 0 ? 'passed' : r.timedOut ? 'error' : 'failed', passed: parsed ? parsed.passed : r.code === 0 ? 1 : 0, failed,
    durationMs, output: output.slice(0, 200_000), failures,
  });
  bus.emit('testResult', { project: project._id, task: task._id, suite: p.suite, status: r.code === 0 ? 'passed' : 'failed' });
}

const missingDependency = (what) => Object.assign(new Error(`Missing dependency: ${what} is not installed or not configured. See Integrations.`), { code: 'MISSING_DEPENDENCY' });

export function renderPrompt(template, vars) {
  return String(template).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (vars[k] ?? ''));
}

function agentContract(task) {
  return [
    '',
    '---',
    `Semivra task key: ${task.key}`,
    `Required artifacts (paths relative to the project root, each must exist and be non-empty): ${task.artifacts.length ? task.artifacts.join(', ') : '(none; your final message is the artifact)'}`,
    `If you cannot complete the task, write reports/${task.key}.failure.md explaining exactly what blocked you, and say so in your final message. Never claim work you did not do.`,
    'Finish with a short summary listing every file you created or changed.',
  ].join('\n');
}

export function createExecutors({ config, settings, runner, integrations, assets, references }) {
  return {
    async agent({ task, project, signal }) {
      if (!(await integrations.isConnected('claude-code'))) {
        const fresh = await integrations.check('claude-code');
        if (fresh?.status !== 'connected') throw missingDependency('Claude Code (installed and signed in)');
      }
      const brief = await fs.readFile(path.join(project.directory, 'project.json'), 'utf8');
      const prompt = renderPrompt(task.params?.prompt ?? task.title, { brief, projectName: project.name, visualStyle: project.visualStyle }) + (references ? await references.promptSection(project) : '') + agentContract(task);
      const failure = path.join(project.directory, 'reports', `${task.key}.failure.md`);
      await fs.rm(failure, { force: true });
      const out = await runner.run({ project, task, agent: task.agent, prompt, attempt: task.attempts, signal, timeoutMs: task.timeoutMs });
      if (out.status !== 'succeeded') throw Object.assign(new Error(out.error?.message ?? `Agent ${out.status}`), { code: out.error?.code });
      try { await fs.access(failure); throw Object.assign(new Error(`Agent wrote a failure report: reports/${task.key}.failure.md`), { code: 'AGENT_REPORTED_FAILURE' }); } catch (e) { if (e.code === 'AGENT_REPORTED_FAILURE') throw e; }
      return { result: { agentRun: out.run._id, sessionId: out.summary.sessionId, costUsd: out.summary.costUsd, summary: out.summary.resultText.slice(0, 2000) } };
    },

    async verify({ task, project }) {
      const problems = [];
      for (const check of task.params?.checks ?? []) {
        if (check.kind === 'sections') {
          // eslint-disable-next-line no-await-in-loop
          const r = await verifySections(project.directory, check.file, check.sections).catch((e) => ({ ok: false, missing: [`(${e.code ?? e.message})`] }));
          if (!r.ok) problems.push(`${check.file} missing sections: ${r.missing.join(', ')}`);
        } else if (check.kind === 'json') {
          try {
            // eslint-disable-next-line no-await-in-loop
            const data = JSON.parse(await fs.readFile(resolveInside(project.directory, check.file), 'utf8'));
            for (const k of check.requiredKeys ?? []) if (data[k] === undefined) problems.push(`${check.file} missing key "${k}"`);
            if (check.nonEmptyArray && !(Array.isArray(data[check.nonEmptyArray]) && data[check.nonEmptyArray].length)) problems.push(`${check.file}.${check.nonEmptyArray} must be a non-empty array`);
          } catch (e) { problems.push(`${check.file}: ${e.message}`); }
        }
      }
      if (problems.length) throw Object.assign(new Error(problems.join('; ')), { code: 'VERIFICATION_FAILED' });
      return { result: { checks: (task.params?.checks ?? []).length } };
    },

    async command({ task, project, signal }) {
      const p = task.params ?? {};
      const bin = settings.get(`paths.${p.command}`) || p.command;
      const cwd = resolveInside(project.directory, p.cwd ?? '.');
      const exec = async (label) => {
        const started = Date.now();
        const r = await runCommand(bin, p.args ?? [], { allowAs: p.command, cwd, signal, timeoutMs: task.timeoutMs, onStdout: (s) => bus.emit('taskOutput', { task: task._id, project: project._id, text: s }) });
        if (r.notFound) return { r, missing: true };
        const output = `${r.stdout}\n${r.stderr}`.trim();
        if (p.testKind) await recordTest({ project, task, p, r, output, durationMs: Date.now() - started, label });
        return { r, output };
      };

      let run = await exec('');
      if (run.missing) {
        if (p.skipIfMissing) {
          const note = `# ${task.title}: not run\n\n\`${p.command}\` is not installed on this machine, so this check was **not run**. No result is claimed.\n`;
          await fs.writeFile(path.join(project.directory, 'reports', `${task.key}.skipped.md`), note);
          if (p.outputFile) await fs.writeFile(resolveInside(project.directory, p.outputFile), `NOT RUN: ${p.command} not installed`);
          return { skipped: true, reason: `${p.command} not installed` };
        }
        throw missingDependency(p.command);
      }
      // Bounded repair loop: one fix attempt per task attempt, then re-run and record again.
      if (run.r.code !== 0 && !run.r.timedOut && p.repairAgent && !signal.aborted) {
        await logActivity({ project: project._id, task: task._id, level: 'warn', source: 'qa-engineer', message: `${p.suite ?? p.command} failed; assigning fix to ${p.repairAgent}` });
        const prompt = `The ${p.suite ?? p.command} check failed in game/ (command: ${p.command} ${(p.args ?? []).join(' ')}).\nFix the code so it passes. Do not weaken, delete or skip checks or tests.\n\nOutput:\n\`\`\`\n${run.output.slice(-8000)}\n\`\`\``;
        const fix = await runner.run({ project, task, agent: p.repairAgent, prompt, attempt: task.attempts, signal, timeoutMs: task.timeoutMs });
        if (fix.status === 'succeeded') run = await exec(' (after fix)');
      }
      if (p.outputFile) await fs.writeFile(resolveInside(project.directory, p.outputFile), run.output || `(exit ${run.r.code}, no output)`);
      if (run.r.timedOut) throw Object.assign(new Error(`${p.command} timed out`), { code: 'TIMEOUT' });
      if (run.r.code !== 0 && !p.allowFailure) throw Object.assign(new Error(`${p.command} ${(p.args ?? []).join(' ')} exited ${run.r.code}: ${run.output.slice(-1500)}`), { code: 'COMMAND_FAILED' });
      if (p.recordBuild && run.r.code === 0) {
        const st = await fs.stat(resolveInside(project.directory, p.recordBuild.file));
        const b = await Build.create({ project: project._id, label: p.recordBuild.label, status: p.recordBuild.status, outputFile: p.recordBuild.file, bytes: st.size, gitCommit: await gitHead(project.directory) });
        bus.emit('build', b.toObject());
      }
      return { result: { exitCode: run.r.code } };
    },

    async blender({ task, project, signal }) {
      return assets.generateForProject({ project, task, signal, specs: task.params?.specs ?? [] });
    },

    async checkpoint({ task, project }) {
      const commit = await gitCheckpoint(project.directory, task.params?.message ?? task.title);
      return { result: { commit } };
    },

    async approval({ task, project }) {
      const existing = await Approval.findOne({ task: task._id, status: 'pending' });
      if (!existing) {
        const a = await Approval.create({ project: project._id, task: task._id, kind: task.params?.kind ?? 'stage_gate', summary: task.params?.summary ?? task.title, payload: task.params?.payload });
        bus.emit('approval', a.toObject());
      }
      return { waiting: true };
    },
  };
}
