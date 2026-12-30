#!/usr/bin/env node
// One-command setup of this repo's Claude Code config on a new machine or account.
//
//   node install/install.mjs [--dry-run] [--local] [--skip-deps] [--claude-dir <path>]
//
//   --dry-run     print what would change, change nothing
//   --local       install the plugin from this checkout instead of GitHub (for testing changes)
//   --skip-deps   do not install the official plugins or mattpocock/skills
//   --claude-dir  target config folder (default ~/.claude); also skips plugin/dependency steps
//                 when it is not the real ~/.claude, so tests never touch your live setup
//
// Every step is idempotent: running it twice changes nothing the second time.

import { readFileSync, writeFileSync, existsSync, mkdirSync, lstatSync, readlinkSync, readdirSync, unlinkSync, copyFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const GITHUB_SOURCE = 'dwikiramdani-root-dev/claude-skills';
export const MARKETPLACE = 'dwiki-claude';
export const PLUGIN = 'dwiki-dev';
const OFFICIAL_MARKETPLACE = 'claude-plugins-official';
const OFFICIAL_SOURCE = 'anthropics/claude-plugins-official';
/** superpowers is required by dev-flow; the other two are standalone tools. */
const OFFICIAL_PLUGINS = ['superpowers', 'claude-code-setup', 'claude-security'];
const SHIPPED_SKILLS = ['dev-flow', 'project-overlay', 'rtk'];

/** Deep merge: objects recurse, arrays are unioned (existing order first), existing scalars win. */
export function mergeSettings(existing, base) {
  if (Array.isArray(existing) && Array.isArray(base)) return [...new Set([...existing, ...base])];
  if (isObject(existing) && isObject(base)) {
    const out = { ...existing };
    for (const [k, v] of Object.entries(base)) out[k] = k in existing ? mergeSettings(existing[k], v) : v;
    return out;
  }
  return existing === undefined ? base : existing;
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The import line ~/.claude/CLAUDE.md needs. Forward slashes work on every OS. */
export function importLine(repoRoot = REPO_ROOT) {
  return `@${repoRoot.replace(/\\/g, '/')}/home/CLAUDE.md`;
}

export function withImport(current, line) {
  if (current.split(/\r?\n/).some((l) => l.trim() === line)) return null;
  const header = '# Personal instructions live in my claude-skills repo:';
  return current.trim() ? `${current.replace(/\s*$/, '')}\n\n${header}\n${line}\n` : `${header}\n${line}\n`;
}

function parseArgs(argv) {
  const args = { dryRun: false, local: false, skipDeps: false, claudeDir: join(homedir(), '.claude') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') args.dryRun = true;
    else if (a === '--local') args.local = true;
    else if (a === '--skip-deps') args.skipDeps = true;
    else if (a === '--claude-dir') args.claudeDir = resolve(argv[++i]);
    else throw new Error(`Unknown option: ${a}`);
  }
  args.isRealHome = resolve(args.claudeDir) === resolve(homedir(), '.claude');
  return args;
}

function log(dryRun, msg) {
  console.log(`${dryRun ? '[dry-run] ' : ''}${msg}`);
}

function readJson(path) {
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
}

function stepSettings({ claudeDir, dryRun }) {
  const target = join(claudeDir, 'settings.json');
  const before = readJson(target);
  const merged = mergeSettings(before, readJson(join(REPO_ROOT, 'home', 'settings.base.json')));
  if (JSON.stringify(before) === JSON.stringify(merged)) return log(dryRun, 'settings.json: already up to date');
  const added = (k) => (merged.permissions?.[k]?.length ?? 0) - (before.permissions?.[k]?.length ?? 0);
  log(dryRun, `settings.json: +${added('allow')} allow, +${added('deny')} deny rules`);
  if (dryRun) return;
  mkdirSync(claudeDir, { recursive: true });
  if (existsSync(target)) {
    const backup = `${target}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    copyFileSync(target, backup);
    log(false, `  backup: ${backup}`);
  }
  writeFileSync(target, `${JSON.stringify(merged, null, 2)}\n`);
}

function stepClaudeMd({ claudeDir, dryRun }) {
  const target = join(claudeDir, 'CLAUDE.md');
  const next = withImport(existsSync(target) ? readFileSync(target, 'utf8') : '', importLine());
  if (next === null) return log(dryRun, 'CLAUDE.md: import already present');
  log(dryRun, `CLAUDE.md: add ${importLine()}`);
  if (!dryRun) {
    mkdirSync(claudeDir, { recursive: true });
    writeFileSync(target, next);
  }
}

function stepGuardConfig({ claudeDir, dryRun }) {
  const target = join(claudeDir, 'guard.json');
  if (existsSync(target)) return log(dryRun, 'guard.json: exists, left alone');
  log(dryRun, 'guard.json: create with default protected branches (add your prod project ids by hand)');
  if (!dryRun) writeFileSync(target, `${JSON.stringify({ protectedBranches: ['main', 'master'], protectedProjects: [], requireDryRun: [] }, null, 2)}\n`);
}

/** Old installs linked skills/<name> straight into ~/.claude/skills; the plugin now ships them, so drop those links to avoid duplicates. */
function stepOldSkillLinks({ claudeDir, dryRun }) {
  const dir = join(claudeDir, 'skills');
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (!SHIPPED_SKILLS.includes(name)) continue;
    const p = join(dir, name);
    const st = lstatSync(p);
    if (!st.isSymbolicLink()) {
      log(dryRun, `skills/${name}: is a real folder, not a link - left alone; delete it yourself if the plugin copy should win`);
      continue;
    }
    const target = readlinkSync(p);
    if (!/claude-skills[\\/]skills[\\/]/.test(target)) continue;
    log(dryRun, `skills/${name}: remove old link -> ${target}`);
    if (!dryRun) unlinkSync(p);
  }
}

function run(dryRun, cmd, args) {
  log(dryRun, `$ ${cmd} ${args.join(' ')}`);
  if (dryRun) return true;
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) console.warn(`  (exit ${r.status}; continuing)`);
  return r.status === 0;
}

function stepPlugin({ dryRun, local }) {
  run(dryRun, 'claude', ['plugin', 'marketplace', 'add', local ? REPO_ROOT : GITHUB_SOURCE]);
  run(dryRun, 'claude', ['plugin', 'install', `${PLUGIN}@${MARKETPLACE}`]);
}

/** Everything installed from other sources, in order. The marketplace comes first: a new machine may not have it yet. */
export function depCommands() {
  return [
    ['claude', ['plugin', 'marketplace', 'add', OFFICIAL_SOURCE]],
    ...OFFICIAL_PLUGINS.map((name) => ['claude', ['plugin', 'install', `${name}@${OFFICIAL_MARKETPLACE}`]]),
    ['npx', ['skills@latest', 'add', 'mattpocock/skills']],
  ];
}

function stepDeps({ dryRun }) {
  for (const [cmd, args] of depCommands()) run(dryRun, cmd, args);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  log(args.dryRun, `Repo: ${REPO_ROOT}`);
  log(args.dryRun, `Target: ${args.claudeDir}`);
  stepSettings(args);
  stepClaudeMd(args);
  stepGuardConfig(args);
  stepOldSkillLinks(args);
  if (!args.isRealHome) {
    log(args.dryRun, 'Custom --claude-dir: skipping plugin and dependency installs (they always target the real ~/.claude).');
  } else {
    stepPlugin(args);
    if (!args.skipDeps) stepDeps(args);
  }
  log(args.dryRun, 'Done. Restart Claude Code, then reconnect claude.ai connectors (Notion, Figma, Gmail, ...) for this account.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
