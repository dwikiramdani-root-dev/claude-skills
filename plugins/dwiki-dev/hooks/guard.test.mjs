// Pure-function tests only: no command here is ever executed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { evaluate, mergeConfigs, tokenize } from './guard.mjs';

const cfg = mergeConfigs({
  protectedProjects: ['acme-prod'],
  requireDryRun: ['backfill'],
});
const decision = (cmd, ctx = {}) => evaluate(cmd, cfg, ctx)?.decision ?? null;

test('tokenize strips quotes', () => {
  assert.deepEqual(tokenize(`git commit -m "a b" 'c'`), ['git', 'commit', '-m', 'a b', 'c']);
});

test('force-push is denied, --force-with-lease is allowed', () => {
  assert.equal(decision('git push --force origin feat/x'), 'deny');
  assert.equal(decision('git push -f origin feat/x'), 'deny');
  assert.equal(decision('git push -uf origin feat/x'), 'deny');
  assert.equal(decision('git push origin +feat/x'), 'deny');
  assert.equal(decision('git push --force-with-lease origin feat/x'), null);
});

test('push to protected branch is denied', () => {
  assert.equal(decision('git push origin main'), 'deny');
  assert.equal(decision('git push origin HEAD:main'), 'deny');
  assert.equal(decision('git push origin feat/x:refs/heads/master'), 'deny');
  assert.equal(decision('git -C repo push origin main'), 'deny');
  assert.equal(decision('git push --all origin'), 'deny');
  assert.equal(decision('git push --delete origin main'), 'deny');
});

test('bare push uses the current branch', () => {
  assert.equal(decision('git push', { currentBranch: 'main' }), 'deny');
  assert.equal(decision('git push origin HEAD', { currentBranch: 'main' }), 'deny');
  assert.equal(decision('git push -u origin HEAD', { currentBranch: 'feat/x' }), null);
  assert.equal(decision('git push', { currentBranch: 'feat/x' }), null);
});

test('feature-branch pushes and other git commands pass', () => {
  assert.equal(decision('git push -u origin feat/main-menu'), null);
  assert.equal(decision('git status && git log --oneline'), null);
  assert.equal(decision('git commit -m "push to main later"'), null);
});

test('protected project asks, exact match only', () => {
  assert.equal(decision('firebase deploy --project acme-prod'), 'ask');
  assert.equal(decision('firebase deploy -P acme-prod'), 'ask');
  assert.equal(decision('gcloud run deploy api --project=acme-prod'), 'ask');
  assert.equal(decision('firebase use acme-prod'), 'ask');
  assert.equal(decision('gcloud config set project acme-prod'), 'ask');
  assert.equal(decision('GOOGLE_CLOUD_PROJECT=acme-prod node x.js'), 'ask');
  assert.equal(decision("$env:GOOGLE_CLOUD_PROJECT='acme-prod'; node x.js"), 'ask');
  assert.equal(decision('firebase deploy --project acme-prod-staging'), null);
  assert.equal(decision('firebase deploy --project acme-staging'), null);
});

test('requireDryRun asks unless --dry-run is present', () => {
  assert.equal(decision('node scripts/backfill.js'), 'ask');
  assert.equal(decision('node scripts/backfill.js --dry-run'), null);
  assert.equal(decision('node scripts/backfill.js --dryRun'), null);
  assert.equal(decision('npm test -- backfill.test.ts --dry-run'), null);
});

test('deny wins over ask when both apply', () => {
  assert.equal(decision('firebase use acme-prod && git push --force'), 'deny');
});

test('no config means only the git rules apply', () => {
  assert.equal(evaluate('firebase deploy --project anything'), null);
  assert.equal(evaluate('git push origin main')?.decision, 'deny');
});

test('mergeConfigs unions lists', () => {
  const m = mergeConfigs({ protectedProjects: ['a'] }, { protectedProjects: ['b'], protectedBranches: ['release'] });
  assert.deepEqual(m.protectedProjects, ['a', 'b']);
  assert.deepEqual(m.protectedBranches, ['main', 'master', 'release']);
});

test('CLI emits a PreToolUse deny decision and stays silent otherwise', () => {
  const script = fileURLToPath(new URL('./guard.mjs', import.meta.url));
  const run = (command) =>
    spawnSync(process.execPath, [script], {
      input: JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd: process.cwd() }),
      encoding: 'utf8',
    });
  const denied = run('git push --force origin feat/x');
  assert.equal(denied.status, 0);
  assert.equal(JSON.parse(denied.stdout).hookSpecificOutput.permissionDecision, 'deny');
  const allowed = run('echo hello');
  assert.equal(allowed.status, 0);
  assert.equal(allowed.stdout, '');
  const garbage = spawnSync(process.execPath, [script], { input: 'not json', encoding: 'utf8' });
  assert.equal(garbage.status, 0);
  assert.equal(garbage.stdout, '');
});
