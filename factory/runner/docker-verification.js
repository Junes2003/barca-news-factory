const { spawn, execFile } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const VERIFICATION_ROOT = path.resolve(__dirname, '../verification');
const MAX_OUTPUT = 30_000;

function docker(args, timeoutMs) {
  return new Promise((resolve, reject) => {
    execFile('docker', args, {
      windowsHide: true,
      timeout: timeoutMs,
      maxBuffer: 8 * 1024 * 1024,
      env: process.env
    }, (error, stdout, stderr) => {
      if (error) return reject(new Error(stderr.trim() || error.message));
      resolve(stdout.trim());
    });
  });
}

async function copyRegularTree(source, destination) {
  const info = await fs.lstat(source);
  if (info.isSymbolicLink()) throw new Error(`Verification source contains a symlink: ${source}`);
  if (info.isDirectory()) {
    await fs.mkdir(destination, { recursive: true });
    for (const entry of await fs.readdir(source)) {
      await copyRegularTree(path.join(source, entry), path.join(destination, entry));
    }
  } else if (info.isFile()) {
    await fs.copyFile(source, destination);
  } else throw new Error(`Verification source contains an unexpected file type: ${source}`);
}

async function createVerificationContext(appDir) {
  const context = await fs.mkdtemp(path.join(os.tmpdir(), 'barca-verification-'));
  try {
    await copyRegularTree(appDir, path.join(context, 'app'));
    await fs.mkdir(path.join(context, 'tests'));
    await fs.copyFile(path.join(VERIFICATION_ROOT, 'run-tests.js'), path.join(context, 'run-tests.js'));
    await fs.copyFile(path.join(VERIFICATION_ROOT, 'tests', 'app.test.js'), path.join(context, 'tests', 'app.test.js'));
    await fs.writeFile(path.join(context, 'Dockerfile'), [
      'FROM node:22-bookworm-slim',
      'WORKDIR /opt/verification',
      'COPY app /opt/app',
      'COPY tests /opt/verification/tests',
      'COPY run-tests.js /opt/verification/run-tests.js',
      'USER node',
      'ENTRYPOINT ["node", "/opt/verification/run-tests.js", "--app-dir", "/opt/app"]',
      ''
    ].join('\n'));
    return context;
  } catch (error) {
    await fs.rm(context, { recursive: true, force: true });
    throw error;
  }
}

function buildVerificationRunArgs(image, container) {
  return [
    'run', '--name', container, '--network', 'none', '--read-only',
    '--tmpfs', '/tmp:rw,noexec,nosuid,size=32m', '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges', '--pids-limit', '64',
    '--memory', '512m', '--cpus', '2', image
  ];
}

function runContainer({ image, container, timeoutMs, onTimeout, spawnProcess = spawn }) {
  return new Promise(resolve => {
    const args = buildVerificationRunArgs(image, container);
    const child = spawnProcess('docker', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
    let output = '';
    let timedOut = false;
    let termination = Promise.resolve();
    child.stdout.on('data', chunk => { output = `${output}${chunk.toString()}`.slice(-MAX_OUTPUT); });
    child.stderr.on('data', chunk => { output = `${output}${chunk.toString()}`.slice(-MAX_OUTPUT); });
    const timer = setTimeout(() => {
      timedOut = true;
      termination = onTimeout(container).finally(() => child.kill());
    }, timeoutMs);
    child.on('error', error => { output = `${output}${error.message}`.slice(-MAX_OUTPUT); });
    child.on('close', async exitCode => {
      clearTimeout(timer);
      await termination;
      resolve({ passed: exitCode === 0 && !timedOut, timedOut, exitCode, output: output.trim() });
    });
  });
}

async function runDockerVerification(appDir, timeoutMs = 2 * 60 * 1000, dockerCommand = docker) {
  const started = Date.now();
  const suffix = crypto.randomUUID().replaceAll('-', '').slice(0, 16);
  const image = `barca-app-verify:${suffix}`;
  const container = `barca-app-verify-${suffix}`;
  let context;
  let containerStarted = false;
  try {
    context = await createVerificationContext(appDir);
    const remaining = () => Math.max(1, timeoutMs - (Date.now() - started));
    await dockerCommand(['build', '--network', 'none', '--tag', image, '--file', path.join(context, 'Dockerfile'), context], remaining());
    const execution = await runContainer({
      image, container, timeoutMs: remaining(),
      onTimeout: async name => {
        await dockerCommand(['kill', '--signal', 'KILL', name], 20_000).catch(() => {});
        await dockerCommand(['rm', '-f', name], 20_000).catch(() => {});
      }
    });
    containerStarted = true;
    let cleanupError = null;
    try { await dockerCommand(['rm', '-f', container], 20_000); }
    catch (error) { cleanupError = error.message; }
    if (cleanupError) return { ...execution, passed: false, output: `${execution.output}\nContainer cleanup failed: ${cleanupError}`.trim() };
    return execution;
  } catch (error) {
    return { passed: false, timedOut: false, exitCode: null, output: error.message };
  } finally {
    if (containerStarted) await dockerCommand(['rm', '-f', container], 20_000).catch(() => {});
    await dockerCommand(['image', 'rm', '-f', image], 20_000).catch(() => {});
    if (context) await fs.rm(context, { recursive: true, force: true });
  }
}

module.exports = { copyRegularTree, createVerificationContext, buildVerificationRunArgs, runDockerVerification };
