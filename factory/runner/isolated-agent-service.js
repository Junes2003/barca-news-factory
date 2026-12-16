const { spawn, execFile } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const ISOLATION_ROOT = path.resolve(__dirname, '../isolation');
const TASK_ROOT = path.join(ISOLATION_ROOT, 'tasks');
const NETWORK = 'barca-agent-isolated';
const GATEWAY = 'barca-model-gateway';
const IMAGE = 'barca-local-agent:1';
const MAX_FILE_BYTES = 256 * 1024;
const DOCKER_COMMAND_TIMEOUT_MS = 20_000;

function parseLocalAgentResponse(stdout) {
  const lines = stdout.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  let response;
  try { response = JSON.parse(lines.at(-1)); }
  catch { throw new Error('Local agent returned no structured JSON response'); }
  if (
    !response || typeof response !== 'object' || Array.isArray(response) ||
    Object.keys(response).sort().join(',') !== 'question,status,summary,tests' ||
    !['done', 'question', 'stuck'].includes(response.status) ||
    typeof response.summary !== 'string' ||
    typeof response.question !== 'string' ||
    !Array.isArray(response.tests) || !response.tests.every(item => typeof item === 'string')
  ) throw new Error('Invalid local agent response');
  if (response.status === 'question' && !response.question.trim()) {
    throw new Error('Agent question is missing');
  }
  if (response.status !== 'question' && response.question !== '') {
    throw new Error('Agent question must be empty unless status is question');
  }
  return response;
}

function docker(args, timeoutMs = DOCKER_COMMAND_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile('docker', args, {
      windowsHide: true,
      timeout: timeoutMs,
      maxBuffer: 2 * 1024 * 1024,
      env: process.env
    }, (error, stdout, stderr) => {
      if (error) return reject(new Error(stderr.trim() || error.message));
      resolve(stdout.trim());
    });
  });
}

async function assertDockerReady(dockerCommand = docker) {
  await dockerCommand(['info', '--format', '{{.ServerVersion}}']);
  const internal = await dockerCommand(['network', 'inspect', NETWORK, '--format', '{{.Internal}}']);
  if (internal.toLowerCase() !== 'true') throw new Error('Agent Docker network is missing or not internal');
  const gatewayInfo = JSON.parse(await dockerCommand(['inspect', GATEWAY]));
  const gateway = gatewayInfo[0];
  const gatewayNetwork = gateway?.NetworkSettings?.Networks?.[NETWORK];
  if (!gateway?.State?.Running || !gatewayNetwork?.Aliases?.includes('model-gateway')) {
    throw new Error('Restricted model gateway is unavailable on the agent network');
  }
  await dockerCommand(['image', 'inspect', IMAGE]);
}

function isForbiddenName(name) {
  const normalized = name.toLowerCase();
  return normalized === '.git' || normalized === '.github' || normalized === 'node_modules' ||
    normalized === '.env' || normalized.startsWith('.env.') || normalized === 'credentials.json' ||
    normalized.endsWith('.pem') || normalized.endsWith('.key');
}

function assertSafeApplicationName(name) {
  if (
    /[<>:"|?*\\\u0000-\u001f]/.test(name) || /[. ]$/.test(name) ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)
  ) throw new Error(`Unexpected or host-unsafe application path: ${name}`);
}

async function assertNoReparsePath(target) {
  const absolute = path.resolve(target);
  const parsed = path.parse(absolute);
  let cursor = parsed.root;
  const parts = absolute.slice(parsed.root.length).split(path.sep).filter(Boolean);
  for (const part of parts) {
    cursor = path.join(cursor, part);
    try {
      const info = await fs.lstat(cursor);
      if (info.isSymbolicLink() || (info.mode & 0o170000) === 0o120000) {
        throw new Error(`Symlinks and junctions are denied: ${cursor}`);
      }
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
  }
}

async function snapshotTree(root) {
  await assertNoReparsePath(root);
  const rootInfo = await fs.lstat(root);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new Error(`Expected a real directory: ${root}`);
  const result = new Map();
  async function visit(dir, relative = '') {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      assertSafeApplicationName(entry.name);
      if (entry.name.toLowerCase() === '.github') {
        throw Object.assign(
          new Error('Forbidden or unexpected application path: .github'),
          { protectedFiles: ['app/.github'] }
        );
      }
      if (isForbiddenName(entry.name)) throw new Error(`Forbidden or unexpected application path: ${entry.name}`);
      const rel = relative ? `${relative}/${entry.name}` : entry.name;
      const full = path.join(dir, entry.name);
      const info = await fs.lstat(full);
      if (info.isSymbolicLink() || entry.isSymbolicLink()) throw new Error(`Symlinks and junctions are denied: ${rel}`);
      if (info.isDirectory()) {
        result.set(rel, { type: 'directory' });
        await visit(full, rel);
      } else if (info.isFile()) {
        if (info.size > MAX_FILE_BYTES) throw new Error(`Application file exceeds 256 KiB: ${rel}`);
        const content = await fs.readFile(full);
        result.set(rel, { type: 'file', hash: crypto.createHash('sha256').update(content).digest('hex'), size: info.size });
      } else {
        throw new Error(`Unexpected non-regular application entry: ${rel}`);
      }
    }
  }
  await visit(root);
  return result;
}

async function copyTree(source, destination, destinationExists = false) {
  await assertNoReparsePath(source);
  if (!destinationExists) await fs.mkdir(destination, { recursive: false, mode: 0o700 });
  for (const entry of await fs.readdir(source, { withFileTypes: true })) {
    assertSafeApplicationName(entry.name);
    if (entry.name.toLowerCase() === '.github') {
        throw Object.assign(
          new Error('Forbidden or unexpected application path: .github'),
          { protectedFiles: ['app/.github'] }
        );
      }
      if (isForbiddenName(entry.name)) throw new Error(`Forbidden or unexpected application path: ${entry.name}`);
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    const info = await fs.lstat(from);
    if (info.isSymbolicLink() || entry.isSymbolicLink()) throw new Error(`Symlinks and junctions are denied: ${from}`);
    if (info.isDirectory()) await copyTree(from, to);
    else if (info.isFile()) {
      if (info.size > MAX_FILE_BYTES) throw new Error(`Application file exceeds 256 KiB: ${entry.name}`);
      await fs.copyFile(from, to);
    } else throw new Error(`Unexpected non-regular application entry: ${from}`);
  }
}

async function createTaskWorkspace(issueNumber, worktreePath) {
  const appSource = path.join(worktreePath, 'app');
  await assertNoReparsePath(TASK_ROOT);
  await fs.mkdir(TASK_ROOT, { recursive: true });
  await assertNoReparsePath(TASK_ROOT);
  const taskRoot = await fs.mkdtemp(path.join(TASK_ROOT, `runner-${issueNumber}-`));
  try {
    const baseline = await snapshotTree(appSource);
    await copyTree(appSource, taskRoot, true);
    return { taskRoot, baseline };
  } catch (error) {
    await fs.rm(taskRoot, { recursive: true, force: true });
    throw error;
  }
}

function isTestPath(file) {
  const normalized = file.replaceAll('\\', '/');
  return /(^|\/)(tests?|__tests__)(\/|$)/i.test(normalized) ||
    /(^|\/)(test|spec)[^/]*\.(?:[cm]?js|tsx?|jsx?)$/i.test(normalized) ||
    /\.(?:test|spec)\.(?:[cm]?js|tsx?|jsx?)$/i.test(normalized);
}

async function validateAndCopyBack(worktreePath, taskRoot, baseline) {
  const finalTree = await snapshotTree(taskRoot);
  const appRoot = path.join(worktreePath, 'app');
  const changed = [];
  for (const [file, original] of baseline) {
    const after = finalTree.get(file);
    if (!after) throw new Error(`Agent removed an existing application path: ${file}`);
    if (original.type !== after.type) throw new Error(`Agent changed an application path type: ${file}`);
    if (original.type === 'directory') continue;
    if (original.hash !== after.hash) changed.push(file);
  }
  for (const [file, entry] of finalTree) {
    if (!baseline.has(file)) {
      if (entry.type !== 'file') throw new Error(`New directories are not permitted: ${file}`);
      const parent = path.posix.dirname(file);
      if (parent !== '.' && baseline.get(parent)?.type !== 'directory') throw new Error(`New file has an unexpected parent: ${file}`);
      changed.push(file);
    }
  }
  for (const file of changed) {
    if (isTestPath(`app/${file}`)) {
      throw Object.assign(
        new Error(`Test files are protected: app/${file}`),
        { protectedFiles: [`app/${file}`] }
      );
    }
  }

  // The complete tree is validated before any file is copied back.
  await assertNoReparsePath(appRoot);
  for (const file of changed) {
    const source = path.join(taskRoot, ...file.split('/'));
    const destination = path.join(appRoot, ...file.split('/'));
    await assertNoReparsePath(path.dirname(destination));
    await fs.copyFile(source, destination);
  }
  return changed.map(file => `app/${file}`).sort();
}

function buildAgentRunArgs(containerName, taskRoot, prompt, timeoutMs) {
  return [
    'run', '--name', containerName, '--network', NETWORK, '--read-only',
    '--tmpfs', '/tmp:rw,noexec,nosuid,size=16m',
    '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--pids-limit', '128',
    '--memory', '4g', '--cpus', '4', '--mount', `type=bind,src=${taskRoot},dst=/workspace`,
    '--env', `AGENT_TIMEOUT_MS=${timeoutMs}`, IMAGE, prompt
  ];
}

function runDockerAgent({ prompt, taskRoot, timeoutMs, spawnProcess = spawn, dockerCommand = docker }) {
  return new Promise(resolve => {
    const containerName = `barca-agent-${crypto.randomUUID().replaceAll('-', '').slice(0, 20)}`;
    const args = buildAgentRunArgs(containerName, taskRoot, prompt, timeoutMs);
    const child = spawnProcess('docker', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let processError = null;
    let termination = Promise.resolve();
    const append = (current, chunk) => `${current}${chunk.toString()}`.slice(-2 * 1024 * 1024);
    child.stdout.on('data', chunk => { stdout = append(stdout, chunk); });
    child.stderr.on('data', chunk => { stderr = append(stderr, chunk); });

    const timer = setTimeout(() => {
      timedOut = true;
      termination = dockerCommand(['kill', '--signal', 'KILL', containerName], DOCKER_COMMAND_TIMEOUT_MS)
        .catch(error => { processError = `Could not stop timed-out agent container: ${error.message}`; })
        .finally(() => child.kill());
    }, timeoutMs);

    child.on('error', error => { processError = error.message; });
    child.on('close', async code => {
      clearTimeout(timer);
      await termination;
      let cleanupError = null;
      try { await dockerCommand(['rm', '-f', containerName]); }
      catch (error) { cleanupError = `Could not remove agent container: ${error.message}`; }
      const result = { success: false, timedOut, exitCode: code, stdout, stderr, agentResponse: null };
      if (timedOut) result.error = processError || 'Local agent exceeded the task deadline';
      else if (processError) result.error = processError;
      else if (code !== 0) result.error = `Docker agent exited with code ${code}`;
      else if (cleanupError) result.error = cleanupError;
      else {
        try {
          result.agentResponse = parseLocalAgentResponse(stdout);
          result.success = true;
        } catch (error) { result.error = error.message; }
      }
      if (cleanupError) result.cleanupError = cleanupError;
      resolve(result);
    });
  });
}

async function runIsolatedAgent({ issueNumber, prompt, worktreePath, timeoutMs, deadlineAt = Date.now() + timeoutMs }) {
  if (!Number.isSafeInteger(issueNumber) || issueNumber <= 0 || typeof prompt !== 'string' || !prompt.trim()) {
    throw new Error('Invalid local agent task');
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) throw new Error('Invalid local agent timeout');
  await assertDockerReady();
  const { taskRoot, baseline } = await createTaskWorkspace(issueNumber, worktreePath);
  try {
    const remaining = Math.min(timeoutMs, deadlineAt - Date.now());
    if (remaining <= 0) throw new Error('Task deadline expired before Docker agent start');
    const result = await runDockerAgent({ prompt, taskRoot, timeoutMs: remaining });
    result.taskWorkspace = taskRoot;
    if (result.cleanupError) throw Object.assign(new Error(result.cleanupError), { result });
    if (result.timedOut) return result;
    if (!result.success) return result;
    result.changedFiles = await validateAndCopyBack(worktreePath, taskRoot, baseline);
    return result;
  } finally {
    await fs.rm(taskRoot, { recursive: true, force: true });
  }
}

module.exports = {
  ISOLATION_ROOT, TASK_ROOT, NETWORK, GATEWAY, IMAGE, MAX_FILE_BYTES,
  parseLocalAgentResponse, assertDockerReady, assertNoReparsePath, snapshotTree,
  copyTree, createTaskWorkspace, validateAndCopyBack, buildAgentRunArgs, runDockerAgent, runIsolatedAgent
};
