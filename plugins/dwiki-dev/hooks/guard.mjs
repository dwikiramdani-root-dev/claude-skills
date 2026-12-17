#!/usr/bin/env node
// PreToolUse guard for Bash and PowerShell commands.
//
// deny: force-push, push to a protected branch (main/master by default), push --all/--mirror.
// ask:  any command naming a protected cloud project, and any command matching a
//       requireDryRun pattern that does not carry --dry-run.
//
// Config (all optional), merged in this order, later wins for scalars, lists are unioned:
//   ~/.claude/guard.json                  - your machine-wide list (never committed)
//   <nearest ancestor>/.claude/guard.json - per-project list, e.g. committed in a work repo
// {
//   "protectedBranches": ["main", "master"],
//   "protectedProjects": ["my-prod-project"],
//   "requireDryRun": ["backfill", "scripts/migrate"]   // regexes, matched per command segment
// }
//
// The hook never fails closed on its own errors: bad input or config means "no opinion".

import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const DEFAULT_CONFIG = Object.freeze({
  protectedBranches: ['main', 'master'],
  protectedProjects: [],
  requireDryRun: [],
});

const PROJECT_ENV_VARS = ['GOOGLE_CLOUD_PROJECT', 'GCLOUD_PROJECT', 'CLOUDSDK_CORE_PROJECT', 'FIREBASE_PROJECT'];
const DRY_RUN_FLAG = /(^|\s)--?dry[-_]?run\b/i;

/** Split a command line into segments on ; && || | and newlines (quote-unaware on purpose: over-splitting only makes the guard stricter). */
export function segments(command) {
  return command
    .split(/\r?\n|;|&&|\|\||\|/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Whitespace tokenizer that respects single and double quotes and strips them. */
export function tokenize(segment) {
  const tokens = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(segment)) !== null) tokens.push(m[1] ?? m[2] ?? m[3]);
  return tokens.map((t) => t.replace(/^["']|["']$/g, ''));
}

function stripRef(ref) {
  return ref.replace(/^\+/, '').replace(/^refs\/heads\//, '');
}

/** Returns { decision: 'deny' | 'ask', reason } or null. */
export function evaluate(command, config = DEFAULT_CONFIG, context = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const findings = [];

  for (const seg of segments(command)) {
    const tokens = tokenize(seg);
    findings.push(...checkGitPush(tokens, cfg, context));
    findings.push(...checkProjects(seg, tokens, cfg));
    findings.push(...checkDryRun(seg, cfg));
  }

  if (findings.length === 0) return null;
  const deny = findings.filter((f) => f.decision === 'deny');
  const chosen = deny.length ? deny : findings;
  return {
    decision: chosen[0].decision,
    reason: [...new Set(chosen.map((f) => f.reason))].join(' '),
  };
}

function checkGitPush(tokens, cfg, context) {
  const gitIdx = tokens.findIndex((t) => /(^|[\\/])git(\.exe)?$/i.test(t));
  if (gitIdx === -1) return [];
  // Skip git's global options (-C <path>, -c <k=v>, --no-pager, ...) to find the subcommand.
  let i = gitIdx + 1;
  while (i < tokens.length && tokens[i].startsWith('-')) {
    if (tokens[i] === '-C' || tokens[i] === '-c') i += 1;
    i += 1;
  }
  if (tokens[i] !== 'push') return [];

  const args = tokens.slice(i + 1);
  const out = [];
  const flags = args.filter((a) => a.startsWith('-'));
  const positional = args.filter((a) => !a.startsWith('-'));

  const forced =
    flags.some((f) => f === '--force' || f === '-f' || /^-[a-zA-Z]*f[a-zA-Z]*$/.test(f)) ||
    positional.slice(1).some((r) => r.startsWith('+'));
  if (forced) {
    out.push({ decision: 'deny', reason: 'Force-push is blocked by the guard hook. Use --force-with-lease, or run it yourself.' });
  }
  if (flags.includes('--all') || flags.includes('--mirror')) {
    out.push({ decision: 'deny', reason: 'git push --all/--mirror is blocked by the guard hook.' });
  }
  if (flags.includes('--delete') || flags.includes('-d')) {
    const targets = positional.slice(1).map(stripRef);
    if (targets.some((t) => cfg.protectedBranches.includes(t))) {
      out.push({ decision: 'deny', reason: 'Deleting a protected branch is blocked by the guard hook.' });
    }
    return out;
  }

  const refspecs = positional.slice(1);
  let targets = refspecs.map((r) => stripRef(r.includes(':') ? r.split(':').pop() : r));
  if (targets.some((t) => t === 'HEAD') || refspecs.length === 0) {
    // `git push` / `git push origin` / `git push origin HEAD` push the current branch.
    if (context.currentBranch) targets = targets.filter((t) => t !== 'HEAD').concat(context.currentBranch);
  }
  const hit = targets.find((t) => cfg.protectedBranches.includes(t));
  if (hit) {
    out.push({ decision: 'deny', reason: `Pushing to protected branch "${hit}" is blocked by the guard hook. Open a PR instead.` });
  }
  return out;
}

function checkProjects(seg, tokens, cfg) {
  if (!cfg.protectedProjects.length) return [];
  const named = new Set();
  tokens.forEach((t, idx) => {
    const next = tokens[idx + 1];
    if ((t === '--project' || t === '-P') && next) named.add(next);
    const eq = t.match(/^--project=(.+)$/);
    if (eq) named.add(eq[1]);
    if (t === 'use' && /(^|[\\/])firebase(\.cmd)?$/i.test(tokens[idx - 1] ?? '') && next) named.add(next);
    if (t === 'project' && tokens[idx - 1] === 'set' && next) named.add(next);
  });
  for (const v of PROJECT_ENV_VARS) {
    const m = seg.match(new RegExp(`(?:\\$env:)?${v}\\s*=\\s*["']?([\\w.-]+)`));
    if (m) named.add(m[1]);
  }
  const hit = [...named].find((p) => cfg.protectedProjects.includes(p));
  return hit
    ? [{ decision: 'ask', reason: `This command targets protected project "${hit}". Approve only if it is read-only or you have signed off on the change.` }]
    : [];
}

function checkDryRun(seg, cfg) {
  for (const pattern of cfg.requireDryRun) {
    let re;
    try {
      re = new RegExp(pattern);
    } catch {
      continue;
    }
    if (re.test(seg) && !DRY_RUN_FLAG.test(seg)) {
      return [{ decision: 'ask', reason: `"${pattern}" commands should run with --dry-run first. Approve only if a real run was asked for.` }];
    }
  }
  return [];
}

/** Merge configs: scalars override, arrays are unioned. */
export function mergeConfigs(...configs) {
  const out = { ...DEFAULT_CONFIG };
  for (const c of configs) {
    if (!c || typeof c !== 'object') continue;
    for (const [k, v] of Object.entries(c)) {
      out[k] = Array.isArray(v) && Array.isArray(out[k]) ? [...new Set([...out[k], ...v])] : v;
    }
  }
  return out;
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

export function findProjectConfig(startDir) {
  let dir = resolve(startDir);
  for (;;) {
    const candidate = join(dir, '.claude', 'guard.json');
    if (existsSync(candidate) && resolve(candidate) !== resolve(homedir(), '.claude', 'guard.json')) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function currentBranch(cwd) {
  try {
    return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return undefined;
  }
}

function main() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    return;
  }
  const command = input?.tool_input?.command;
  if (typeof command !== 'string' || !command.trim()) return;
  const cwd = input.cwd || process.cwd();

  const projectPath = findProjectConfig(cwd);
  const config = mergeConfigs(readJson(join(homedir(), '.claude', 'guard.json')), projectPath && readJson(projectPath));
  const needsBranch = /\bgit\b[\s\S]*\bpush\b/.test(command);
  const result = evaluate(command, config, { currentBranch: needsBranch ? currentBranch(cwd) : undefined });
  if (!result) return;

  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: result.decision,
        permissionDecisionReason: result.reason,
      },
    }),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
