import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mergeSettings, withImport, importLine, depCommands } from './install.mjs';

test('mergeSettings unions arrays and keeps existing scalars', () => {
  const merged = mergeSettings(
    { model: 'opus', permissions: { allow: ['A'], deny: [] }, hooks: { x: 1 } },
    { model: 'sonnet', permissions: { allow: ['A', 'B'], deny: ['D'] } },
  );
  assert.deepEqual(merged, { model: 'opus', permissions: { allow: ['A', 'B'], deny: ['D'] }, hooks: { x: 1 } });
});

test('withImport appends once', () => {
  const line = '@D:/x/home/CLAUDE.md';
  const once = withImport('# mine\n', line);
  assert.match(once, /# mine[\s\S]*@D:\/x\/home\/CLAUDE\.md\n$/);
  assert.equal(withImport(once, line), null);
  assert.ok(withImport('', line).endsWith(`${line}\n`));
});

test('importLine uses forward slashes', () => {
  assert.equal(importLine('D:\\a\\b'), '@D:/a/b/home/CLAUDE.md');
});

test('depCommands adds the official marketplace before installing every plugin from it', () => {
  const cmds = depCommands().map(([cmd, args]) => [cmd, ...args].join(' '));
  assert.equal(cmds[0], 'claude plugin marketplace add anthropics/claude-plugins-official');
  for (const name of ['superpowers', 'claude-code-setup', 'claude-security']) {
    assert.ok(cmds.includes(`claude plugin install ${name}@claude-plugins-official`), `${name} is not installed`);
  }
  assert.ok(cmds.includes('npx skills@latest add mattpocock/skills'));
});

test('installer into a scratch dir is idempotent and never touches the real ~/.claude', () => {
  const dir = mkdtempSync(join(tmpdir(), 'claude-install-'));
  writeFileSync(join(dir, 'settings.json'), JSON.stringify({ model: 'opus', permissions: { allow: ['Bash(gh pr:*)'] } }));
  const script = fileURLToPath(new URL('./install.mjs', import.meta.url));
  const run = (...extra) => spawnSync(process.execPath, [script, '--claude-dir', dir, ...extra], { encoding: 'utf8' });

  const dry = run('--dry-run');
  assert.equal(dry.status, 0, dry.stderr);
  assert.ok(!existsSync(join(dir, 'CLAUDE.md')), 'dry-run wrote a file');

  const first = run();
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /skipping plugin and dependency installs/);
  const settings = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'));
  assert.equal(settings.model, 'opus');
  assert.ok(settings.permissions.allow.includes('Bash(gh pr:*)'));
  assert.ok(settings.permissions.deny.includes('Read(**/.env)'));
  assert.ok(existsSync(join(dir, 'guard.json')));

  const second = run();
  assert.match(second.stdout, /settings\.json: already up to date/);
  assert.match(second.stdout, /CLAUDE\.md: import already present/);
});
