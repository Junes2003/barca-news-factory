const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const {
  TASK_ROOT, NETWORK, parseLocalAgentResponse, assertDockerReady,
  createTaskWorkspace, validateAndCopyBack, buildAgentRunArgs, runDockerAgent
} = require('./isolated-agent-service');
const { buildVerificationRunArgs, runDockerVerification } = require('./docker-verification');
const { MAX_TOOL_CALLS, MAX_CONTEXT_CHARS, MAX_FILE_BYTES } = require('../isolation/agent');

async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'runner-isolation-'));
  const worktree = path.join(root, 'worktree');
  await fs.mkdir(path.join(worktree, 'app', 'assets'), { recursive: true });
  await fs.writeFile(path.join(worktree, 'app', 'index.html'), 'before');
  await fs.writeFile(path.join(worktree, 'app', 'assets', 'site.css'), 'body {}');
  await fs.writeFile(path.join(worktree, '.env'), 'host-secret');
  await fs.mkdir(path.join(worktree, '.git'));
  return { root, worktree };
}

test('local agent response preserves runner statuses and requires a real question', () => {
  assert.equal(parseLocalAgentResponse('{"status":"done","summary":"ok","question":"","tests":[]}').status, 'done');
  assert.equal(parseLocalAgentResponse('{"status":"stuck","summary":"blocked","question":"","tests":[]}').status, 'stuck');
  assert.equal(parseLocalAgentResponse('{"status":"question","summary":"need input","question":"Which option?","tests":[]}').status, 'question');
  assert.throws(() => parseLocalAgentResponse('{"status":"question","summary":"need input","question":"  ","tests":[]}'), /question is missing/);
  assert.throws(() => parseLocalAgentResponse('{"status":"done","summary":"ok","question":"unexpected","tests":[]}'), /must be empty/);
  assert.throws(() => parseLocalAgentResponse('{"status":"done","summary":"ok","question":"","tests":[],"token":"bad"}'), /Invalid local agent response/);
});

test('fresh task workspace contains only app files and validated app edits copy back', async () => {
  const { root, worktree } = await fixture();
  let taskRoot;
  try {
    const staged = await createTaskWorkspace(9821, worktree);
    taskRoot = staged.taskRoot;
    assert.deepEqual((await fs.readdir(taskRoot)).sort(), ['assets', 'index.html']);
    assert.equal(await fs.readFile(path.join(taskRoot, 'index.html'), 'utf8'), 'before');
    await fs.writeFile(path.join(taskRoot, 'index.html'), 'after');
    await fs.writeFile(path.join(taskRoot, 'new.js'), 'window.ready = true;');
    const changed = await validateAndCopyBack(worktree, taskRoot, staged.baseline);
    assert.deepEqual(changed, ['app/index.html', 'app/new.js']);
    assert.equal(await fs.readFile(path.join(worktree, 'app', 'index.html'), 'utf8'), 'after');
    assert.equal(await fs.readFile(path.join(worktree, 'app', 'new.js'), 'utf8'), 'window.ready = true;');
    assert.equal(await fs.readFile(path.join(worktree, '.env'), 'utf8'), 'host-secret');
  } finally {
    if (taskRoot) await fs.rm(taskRoot, { recursive: true, force: true });
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('protected changes are fully rejected before any copy-back', async () => {
  const { root, worktree } = await fixture();
  let taskRoot;
  try {
    await fs.writeFile(path.join(worktree, 'app', 'widget.test.js'), 'test');
    const staged = await createTaskWorkspace(9822, worktree);
    taskRoot = staged.taskRoot;
    await fs.writeFile(path.join(taskRoot, 'index.html'), 'must not copy');
    await fs.writeFile(path.join(taskRoot, 'widget.test.js'), 'changed test');
    await assert.rejects(validateAndCopyBack(worktree, taskRoot, staged.baseline), /Test files are protected/);
    assert.equal(await fs.readFile(path.join(worktree, 'app', 'index.html'), 'utf8'), 'before');
  } finally {
    if (taskRoot) await fs.rm(taskRoot, { recursive: true, force: true });
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('returned trees reject deletion, unexpected directories, secret names and symlinks', async t => {
  const { root, worktree } = await fixture();
  let taskRoot;
  try {
    const staged = await createTaskWorkspace(9823, worktree);
    taskRoot = staged.taskRoot;
    await fs.rm(path.join(taskRoot, 'index.html'));
    await assert.rejects(validateAndCopyBack(worktree, taskRoot, staged.baseline), /removed an existing/);
    await fs.writeFile(path.join(taskRoot, 'index.html'), 'before');
    await fs.mkdir(path.join(taskRoot, 'unexpected'));
    await assert.rejects(validateAndCopyBack(worktree, taskRoot, staged.baseline), /New directories/);
    await fs.rm(path.join(taskRoot, 'unexpected'), { recursive: true });
    await fs.writeFile(path.join(taskRoot, '.env'), 'secret');
    await assert.rejects(validateAndCopyBack(worktree, taskRoot, staged.baseline), /Forbidden or unexpected/);
    await fs.rm(path.join(taskRoot, '.env'));
    try {
      await fs.symlink(path.join(root, 'outside'), path.join(taskRoot, 'link'), 'junction');
      await assert.rejects(validateAndCopyBack(worktree, taskRoot, staged.baseline), /Symlinks and junctions/);
    } catch (error) {
      if (error.code !== 'EPERM') throw error;
      t.skip('Windows denied creation of the symlink fixture; Docker Linux agent test covers it');
    }
  } finally {
    if (taskRoot) await fs.rm(taskRoot, { recursive: true, force: true });
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('Docker readiness fails closed when Docker is unavailable', async () => {
  await assert.rejects(assertDockerReady(async () => { throw new Error('docker unavailable'); }), /docker unavailable/);
  const calls = [];
  await assertDockerReady(async args => {
    calls.push(args);
    if (args[0] === 'network') return 'true';
    if (args[0] === 'inspect') return JSON.stringify([{ State: { Running: true }, NetworkSettings: { Networks: { [NETWORK]: { Aliases: ['model-gateway'] } } } }]);
    return 'ready';
  });
  assert.equal(calls.length, 4);
});

test('agent and verification Docker invocations have restricted boundaries', () => {
  assert.equal(MAX_TOOL_CALLS, 24);
  assert.equal(MAX_CONTEXT_CHARS, 48_000);
  assert.equal(MAX_FILE_BYTES, 256 * 1024);
  const agentArgs = buildAgentRunArgs('agent-id', 'C:\\tasks\\one', 'prompt', 1234);
  assert.deepEqual([agentArgs[agentArgs.indexOf('--network') + 1]], [NETWORK]);
  assert.equal(agentArgs.filter(arg => arg === '--mount').length, 1);
  assert.match(agentArgs[agentArgs.indexOf('--mount') + 1], /dst=\/workspace$/);
  assert.equal(agentArgs.filter(arg => arg === '--env').length, 1);
  assert.ok(!agentArgs.includes('--privileged'));
  const verifyArgs = buildVerificationRunArgs('verify:test', 'verify-container');
  assert.equal(verifyArgs[verifyArgs.indexOf('--network') + 1], 'none');
  assert.ok(verifyArgs.includes('--read-only'));
  assert.ok(!verifyArgs.includes('--mount'));
  assert.ok(!verifyArgs.includes('--env'));
});

test('agent deadline kills and removes its named Docker container', async () => {
  const commands = [];
  const spawnProcess = () => {
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => { child.emit('close', 137); };
    return child;
  };
  const result = await runDockerAgent({
    prompt: 'wait', taskRoot: os.tmpdir(), timeoutMs: 10, spawnProcess,
    dockerCommand: async args => { commands.push(args); return ''; }
  });
  assert.equal(result.timedOut, true);
  assert.ok(commands.some(args => args[0] === 'kill' && args.at(-1).startsWith('barca-agent-')));
  assert.ok(commands.some(args => args[0] === 'rm' && args[2].startsWith('barca-agent-')));
});

test('Docker verification failure stays failed and never falls back to host tests', async () => {
  const appDir = path.resolve(__dirname, '../../app');
  const calls = [];
  const result = await runDockerVerification(appDir, 1000, async args => {
    calls.push(args);
    throw new Error('docker unavailable');
  });
  assert.equal(result.passed, false);
  assert.match(result.output, /docker unavailable/);
  assert.equal(calls[0][0], 'build');
  assert.equal(calls[0][1], '--network');
  assert.equal(calls[0][2], 'none');
});
