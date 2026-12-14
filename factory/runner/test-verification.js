const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const {
  captureBaseline,
  verifyChanges,
  listChanges,
  inspectChanges,
  createVerificationEnvironment,
  assertVerified,
  assertCurrentContentFingerprint
} = require('./verification-service');
const { commitAndPush } = require('./git-service');
const { assertStagedMatchesVerification } = require('./git-service');
const { createOrReusePR } = require('./github-service');
const sourceApp = path.resolve(__dirname, '../../app');
const issueNumber = 42;

async function createRepo() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'barca-verify-'));
  await fs.cp(sourceApp, path.join(root, 'app'), { recursive: true });
  await fs.mkdir(path.join(root, 'factory/runner'), { recursive: true });
  await fs.writeFile(path.join(root, 'factory/runner/test-safe.js'), 'safe\n');
  await fs.mkdir(path.join(root, '.github'), { recursive: true });
  await fs.writeFile(path.join(root, '.github/config.yml'), 'safe: true\n');
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['config', 'user.email', 'verification@example.test'], { cwd: root });
  execFileSync('git', ['config', 'user.name', 'Verification Test'], { cwd: root });
  execFileSync('git', ['add', '.'], { cwd: root });
  execFileSync('git', ['commit', '-qm', 'baseline'], { cwd: root });
  return root;
}

async function cleanRepo(root) {
  await fs.rm(root, { recursive: true, force: true });
}

test('passes app-only changes when trusted application tests pass', async () => {
  const root = await createRepo();
  try {
    const baseline = await captureBaseline(root, issueNumber);
    await fs.writeFile(path.join(root, 'app/new-feature.js'), 'window.newFeature = true;\n');
    const result = await verifyChanges({ issueNumber, worktreePath: root, baseline });
    assert.equal(result.passed, true, result.violations.join('; '));
    assert.equal(result.applicationTests.passed, true);
    assert.deepEqual(result.files, ['app/new-feature.js']);
  } finally {
    await cleanRepo(root);
  }
});

test('fails when the trusted application tests fail', async () => {
  const root = await createRepo();
  try {
    const baseline = await captureBaseline(root, issueNumber);
    await fs.writeFile(path.join(root, 'app/index.html'), '<html><body>broken</body></html>');
    const result = await verifyChanges({ issueNumber, worktreePath: root, baseline });
    assert.equal(result.passed, false, JSON.stringify(result));
    assert.equal(result.applicationTests.passed, false);
    assert.ok(result.violations.includes('Trusted application tests failed'));
  } finally {
    await cleanRepo(root);
  }
});

test('rejects content mutation during trusted tests even when Git status is unchanged', async () => {
  const root = await createRepo();
  try {
    const baseline = await captureBaseline(root, issueNumber);
    const file = path.join(root, 'app/articles.js');
    await fs.appendFile(file, '\n// verified version\n');
    const result = await verifyChanges({ issueNumber, worktreePath: root, baseline,
      trustedTestRunner: async () => {
        await fs.appendFile(file, '// mutated during tests\n');
        return { passed: true, timedOut: false, exitCode: 0, output: '' };
      } });
    assert.equal(result.passed, false);
    assert.ok(result.violations.includes('File contents changed during verification'));
  } finally { await cleanRepo(root); }
});

test('rejects protected changes before executing trusted application tests', async () => {
  const root = await createRepo();
  try {
    const baseline = await captureBaseline(root, issueNumber);
    await fs.writeFile(path.join(root, '.github/config.yml'), 'unsafe: true\n');
    let executed = false;
    const result = await verifyChanges({ issueNumber, worktreePath: root, baseline,
      trustedTestRunner: async () => { executed = true; return { passed: true }; } });
    assert.equal(result.passed, false);
    assert.equal(executed, false);
    assert.equal(result.applicationTests.skipped, true);
  } finally { await cleanRepo(root); }
});

test('rejects staged contents that differ from verified worktree contents', async () => {
  const root = await createRepo();
  try {
    const baseline = await captureBaseline(root, issueNumber);
    const file = path.join(root, 'app/new-feature.js');
    await fs.writeFile(file, 'staged version\n');
    execFileSync('git', ['add', '--', 'app/new-feature.js'], { cwd: root });
    await fs.writeFile(file, 'verified version\n');
    const result = await verifyChanges({ issueNumber, worktreePath: root, baseline });
    await assert.rejects(assertStagedMatchesVerification(result, root), /Staged contents do not match/);
  } finally { await cleanRepo(root); }
});

test('flags a modified pre-existing test file', async () => {
  const root = await createRepo();
  try {
    const baseline = await captureBaseline(root, issueNumber);
    await fs.writeFile(path.join(root, 'factory/runner/test-safe.js'), 'changed\n');
    const result = await verifyChanges({ issueNumber, worktreePath: root, baseline });
    assert.equal(result.passed, false);
    assert.deepEqual(result.existingTestsChanged, ['factory/runner/test-safe.js']);
  } finally {
    await cleanRepo(root);
  }
});

test('rejects changes under .github/', async () => {
  const root = await createRepo();
  try {
    const baseline = await captureBaseline(root, issueNumber);
    await fs.writeFile(path.join(root, '.github/config.yml'), 'unsafe: false\n');
    const result = await verifyChanges({ issueNumber, worktreePath: root, baseline });
    assert.equal(result.passed, false);
    assert.deepEqual(result.githubChanges, ['.github/config.yml']);
  } finally {
    await cleanRepo(root);
  }
});

test('minimal verifier environment excludes runner credentials and Node overrides', () => {
  const environment = createVerificationEnvironment({
    PATH: 'safe-path', SystemRoot: 'windows', TEMP: 'temp',
    RUNNER_API_TOKEN: 'secret', GITHUB_TOKEN: 'secret', GH_TOKEN: 'secret',
    N8N_API_KEY: 'secret', NODE_OPTIONS: '--require attacker.js',
    HOME: 'private-home'
  });
  assert.deepEqual(environment, { PATH: 'safe-path', SystemRoot: 'windows', TEMP: 'temp' });
});

test('reports staged changes', async () => {
  const root = await createRepo();
  try {
    await fs.appendFile(path.join(root, 'app/articles.js'), '\n// staged change\n');
    execFileSync('git', ['add', 'app/articles.js'], { cwd: root });
    const [change] = await listChanges(root);
    assert.equal(change.code, 'M ');
    assert.equal(change.file, 'app/articles.js');
  } finally { await cleanRepo(root); }
});

test('reports unstaged changes', async () => {
  const root = await createRepo();
  try {
    await fs.appendFile(path.join(root, 'app/articles.js'), '\n// unstaged change\n');
    const [change] = await listChanges(root);
    assert.equal(change.code, ' M');
    assert.equal(change.file, 'app/articles.js');
  } finally { await cleanRepo(root); }
});

test('reports deleted files', async () => {
  const root = await createRepo();
  try {
    execFileSync('git', ['rm', '-q', 'app/articles.js'], { cwd: root });
    const [change] = await listChanges(root);
    assert.equal(change.code, 'D ');
    assert.equal(change.file, 'app/articles.js');
  } finally { await cleanRepo(root); }
});

test('reports renamed files and flags a renamed existing protected test', async () => {
  const root = await createRepo();
  try {
    const baseline = await captureBaseline(root, issueNumber);
    execFileSync('git', ['mv', 'factory/runner/test-safe.js', 'factory/runner/test-renamed.js'], { cwd: root });
    const changes = await listChanges(root);
    assert.equal(changes.length, 1);
    assert.ok(changes[0].code.includes('R'));
    assert.equal(changes[0].file, 'factory/runner/test-renamed.js');
    assert.equal(changes[0].previousFile, 'factory/runner/test-safe.js');
    assert.deepEqual(
      inspectChanges(changes, baseline).existingTestsChanged,
      ['factory/runner/test-safe.js']
    );
  } finally { await cleanRepo(root); }
});

test('reports untracked files', async () => {
  const root = await createRepo();
  try {
    await fs.writeFile(path.join(root, 'app/untracked.js'), 'window.example = true;\n');
    const [change] = await listChanges(root);
    assert.equal(change.code, '??');
    assert.equal(change.file, 'app/untracked.js');
  } finally { await cleanRepo(root); }
});

test('detects deletion of an existing protected test', async () => {
  const root = await createRepo();
  try {
    const baseline = await captureBaseline(root, issueNumber);
    execFileSync('git', ['rm', '-q', 'factory/runner/test-safe.js'], { cwd: root });
    const result = inspectChanges(await listChanges(root), baseline);
    assert.deepEqual(result.existingTestsChanged, ['factory/runner/test-safe.js']);
    assert.ok(result.violations.some(message => message.includes('Existing tests changed or deleted')));
  } finally { await cleanRepo(root); }
});

test('verification proof is bound to the task and worktree', async () => {
  const root = await createRepo();
  try {
    const baseline = await captureBaseline(root, issueNumber);
    const result = await verifyChanges({ issueNumber, worktreePath: root, baseline });
    assert.equal(result.passed, true);
    assertVerified(result, issueNumber, root);
    assert.throws(() => assertVerified(result, issueNumber + 1, root), /required/);
    assert.throws(() => assertVerified(result, issueNumber, `${root}-other`), /required/);
  } finally { await cleanRepo(root); }
});

test('commit is blocked if the worktree changes after verification', async () => {
  const root = await createRepo();
  try {
    const baseline = await captureBaseline(root, issueNumber);
    const result = await verifyChanges({ issueNumber, worktreePath: root, baseline });
    await fs.appendFile(path.join(root, 'app/articles.js'), '\n// changed after verification\n');
    await assert.rejects(
      commitAndPush(issueNumber, root, result),
      /Worktree changed after independent verification/
    );
    assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), baseline.commit);
  } finally { await cleanRepo(root); }
});

test('commit is blocked when file contents change but Git status stays the same', async () => {
  const root = await createRepo();
  try {
    const baseline = await captureBaseline(root, issueNumber);
    const changedFile = path.join(root, 'app/articles.js');
    await fs.appendFile(changedFile, '\n// verified version\n');
    const result = await verifyChanges({ issueNumber, worktreePath: root, baseline });
    const before = await listChanges(root);
    await fs.appendFile(changedFile, '// altered after verification\n');
    const after = await listChanges(root);
    assert.deepEqual(after, before, 'status should remain unchanged');
    await assert.rejects(
      commitAndPush(issueNumber, root, result),
      /contents changed after independent verification/
    );
    assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), baseline.commit);
  } finally { await cleanRepo(root); }
});

test('fingerprint covers modified untracked file contents', async () => {
  const root = await createRepo();
  try {
    const baseline = await captureBaseline(root, issueNumber);
    const untrackedPath = path.join(root, 'app/new-feature.js');
    await fs.writeFile(untrackedPath, 'first version\n');
    const result = await verifyChanges({ issueNumber, worktreePath: root, baseline });
    await fs.writeFile(untrackedPath, 'second version\n');
    await assert.rejects(
      commitAndPush(issueNumber, root, result),
      /contents changed after independent verification/
    );
  } finally { await cleanRepo(root); }
});

test('content fingerprint remains stable when verified untracked files are staged', async () => {
  const root = await createRepo();
  try {
    const baseline = await captureBaseline(root, issueNumber);
    await fs.writeFile(path.join(root, 'app/new-feature.js'), 'verified version\n');
    const result = await verifyChanges({ issueNumber, worktreePath: root, baseline });
    execFileSync('git', ['add', '--', 'app/'], { cwd: root });
    await assert.doesNotReject(() => assertCurrentContentFingerprint(result, root, result.changes));
  } finally { await cleanRepo(root); }
});

test('failed or missing verification blocks commit, push and PR creation', async () => {
  const root = await createRepo();
  try {
    const baseline = await captureBaseline(root, issueNumber);
    await fs.writeFile(path.join(root, 'app/index.html'), '<html><body>broken</body></html>');
    const failed = await verifyChanges({ issueNumber, worktreePath: root, baseline });
    await assert.rejects(commitAndPush(issueNumber, root, failed), /Successful verification/);
    await assert.rejects(commitAndPush(issueNumber, root), /Successful verification/);
    await assert.rejects(createOrReusePR({
      issueNumber,
      title: 'Blocked test',
      worktreePath: root,
      gitResult: { pushed: true },
      agentResponse: { status: 'done', summary: 'test', tests: [] },
      verification: failed
    }, root), /Successful verification/);
    assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), baseline.commit);
  } finally { await cleanRepo(root); }
});
