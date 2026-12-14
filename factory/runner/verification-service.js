const { execFile, spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs/promises');
const crypto = require('node:crypto');

const VERIFICATION_TIMEOUT_MS = 2 * 60 * 1000;
const TRUSTED_TEST_RUNNER = path.resolve(__dirname, '../verification/run-tests.js');
const verifiedResults = new WeakSet();

function createVerificationEnvironment(source = process.env) {
  const allowedVariables = [
    'PATH', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'PATHEXT', 'COMSPEC'
  ];
  return Object.fromEntries(
    Object.entries(source).filter(([key]) =>
      allowedVariables.includes(key.toUpperCase())
    )
  );
}

function assertVerified(result, issueNumber, worktreePath) {
  const expectedPath = path.resolve(worktreePath);
  if (
    !result ||
    !verifiedResults.has(result) ||
    result.passed !== true ||
    result.issueNumber !== issueNumber ||
    result.worktreePath !== expectedPath
  ) {
    throw new Error('Successful verification for this task and worktree is required');
  }
}

async function assertCurrentVerification(result, issueNumber, worktreePath) {
  assertVerified(result, issueNumber, worktreePath);
  const [head, changes] = await Promise.all([
    git(['rev-parse', 'HEAD'], worktreePath),
    listChanges(worktreePath)
  ]);
  if (head.trim() !== result.baselineCommit ||
      JSON.stringify(changes) !== JSON.stringify(result.changes)) {
    throw new Error('Worktree changed after independent verification');
  }
  await assertCurrentContentFingerprint(result, worktreePath, changes);
}

async function assertCurrentContentFingerprint(result, worktreePath, changes) {
  if (await fingerprintChanges(worktreePath, changes) !== result.contentFingerprint) {
    throw new Error('Worktree contents changed after independent verification');
  }
}

async function fingerprintChanges(worktreePath, changes) {
  const hash = crypto.createHash('sha256');
  const files = [...new Set(changes.flatMap(change => [change.file, change.previousFile].filter(Boolean)))].sort();
  for (const file of files) {
    hash.update(`\\0${file}\\0`);
    try {
      const filePath = path.join(worktreePath, file);
      const info = await fs.lstat(filePath);
      hash.update(`mode:${info.mode & 0o777}\0`);
      if (info.isSymbolicLink()) hash.update(`symlink:${await fs.readlink(filePath)}`);
      else if (info.isFile()) hash.update(await fs.readFile(filePath));
      else hash.update(`type:${info.mode}`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      hash.update('missing');
    }
  }
  return hash.digest('hex');
}

function git(args, cwd) {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, windowsHide: true, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) return reject(new Error(stderr.trim() || error.message));
      resolve(stdout);
    });
  });
}

function parseStatus(output) {
  const entries = [];
  const records = output.split('\0');
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];
    if (!record) continue;
    const code = record.slice(0, 2);
    const file = record.slice(3);
    const entry = { code, file };
    if (code.includes('R') || code.includes('C')) {
      entry.previousFile = records[++index] || '';
    }
    entries.push(entry);
  }
  return entries;
}

async function listChanges(worktreePath) {
  const status = await git(
    ['status', '--porcelain=v1', '-z', '--untracked-files=all'],
    worktreePath
  );
  return parseStatus(status);
}

async function captureBaseline(worktreePath, issueNumber) {
  if (!Number.isSafeInteger(issueNumber) || issueNumber <= 0) {
    throw new Error('Invalid issue number for verification baseline');
  }
  const [commit, trackedFiles] = await Promise.all([
    git(['rev-parse', 'HEAD'], worktreePath),
    git(['ls-files', '-z'], worktreePath)
  ]);
  const files = trackedFiles.split('\0').filter(Boolean);
  const existingTests = files.filter(isTestFile);
  return {
    commit: commit.trim(),
    issueNumber,
    worktreePath: path.resolve(worktreePath),
    files,
    existingTests
  };
}

function isTestFile(file) {
  const normalized = file.replaceAll('\\', '/');
  return /(^|\/)(tests?|__tests__)(\/|$)/i.test(normalized) ||
    /(^|\/)(test|spec)[^/]*\.(?:[cm]?js|tsx?|jsx?)$/i.test(normalized) ||
    /\.(?:test|spec)\.(?:[cm]?js|tsx?|jsx?)$/i.test(normalized);
}

function inspectChanges(changes, baseline) {
  const violations = [];
  const existingTestsChanged = new Set();
  const githubChanges = new Set();
  const outsideApp = new Set();
  const changedPaths = new Set();

  for (const change of changes) {
    const affected = [change.file, change.previousFile].filter(Boolean);
    for (const file of affected) {
      changedPaths.add(file);
      if (file === '.github' || file.startsWith('.github/')) githubChanges.add(file);
      if (!(file === 'app' || file.startsWith('app/'))) outsideApp.add(file);
      if (baseline.existingTests.includes(file)) existingTestsChanged.add(file);
    }
  }

  if (existingTestsChanged.size) {
    violations.push(`Existing tests changed or deleted: ${[...existingTestsChanged].join(', ')}`);
  }
  if (githubChanges.size) {
    violations.push(`Changes under .github/ are forbidden: ${[...githubChanges].join(', ')}`);
  }
  if (outsideApp.size) {
    violations.push(`Changes outside app/ are forbidden: ${[...outsideApp].join(', ')}`);
  }

  return {
    changes,
    changedFiles: [...changedPaths].sort(),
    existingTestsChanged: [...existingTestsChanged].sort(),
    githubChanges: [...githubChanges].sort(),
    outsideApp: [...outsideApp].sort(),
    violations
  };
}

function runTrustedTests(appDir, timeoutMs = VERIFICATION_TIMEOUT_MS) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [TRUSTED_TEST_RUNNER, '--app-dir', appDir], {
      cwd: path.resolve(__dirname, '../..'),
      windowsHide: true,
      env: createVerificationEnvironment(),
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);
    child.on('error', error => {
      clearTimeout(timer);
      resolve({ passed: false, timedOut, exitCode: null, output: `${stdout}${stderr}${error.message}` });
    });
    child.on('close', (exitCode, signal) => {
      clearTimeout(timer);
      resolve({
        passed: exitCode === 0 && !timedOut,
        timedOut,
        exitCode,
        signal,
        output: `${stdout}${stderr}`.trim().slice(-30000)
      });
    });
  });
}

async function verifyChanges({ issueNumber, worktreePath, baseline, timeoutMs = VERIFICATION_TIMEOUT_MS, trustedTestRunner = runTrustedTests }) {
  if (
    !Number.isSafeInteger(issueNumber) || issueNumber <= 0 ||
    baseline?.issueNumber !== issueNumber ||
    baseline?.worktreePath !== path.resolve(worktreePath)
  ) {
    throw new Error('Verification baseline does not belong to this task and worktree');
  }
  const beforeTests = inspectChanges(await listChanges(worktreePath), baseline);
  // Do not execute application code until all protected-file checks have passed.
  if (beforeTests.violations.length) {
    return {
      passed: false,
      issueNumber,
      worktreePath: path.resolve(worktreePath),
      baselineCommit: baseline.commit,
      checkedAt: new Date().toISOString(),
      files: beforeTests.changedFiles,
      changes: beforeTests.changes,
      contentFingerprint: await fingerprintChanges(worktreePath, beforeTests.changes),
      existingTestsChanged: beforeTests.existingTestsChanged,
      githubChanges: beforeTests.githubChanges,
      applicationTests: { passed: false, skipped: true, timedOut: false, exitCode: null, output: '' },
      violations: beforeTests.violations
    };
  }
  const beforeFingerprint = await fingerprintChanges(worktreePath, beforeTests.changes);
  const applicationTests = await trustedTestRunner(path.join(worktreePath, 'app'), timeoutMs);
  const afterTests = inspectChanges(await listChanges(worktreePath), baseline);
  const contentFingerprint = await fingerprintChanges(worktreePath, afterTests.changes);
  const changedDuringVerification = JSON.stringify(afterTests.changes) === JSON.stringify(beforeTests.changes)
    ? []
    : afterTests.changedFiles;
  const violations = [...beforeTests.violations];
  if (!applicationTests.passed) violations.push(applicationTests.timedOut
    ? `Trusted application tests timed out after ${timeoutMs} ms`
    : 'Trusted application tests failed');
  if (afterTests.violations.some(item => !violations.includes(item))) {
    violations.push(...afterTests.violations.filter(item => !violations.includes(item)));
  }
  if (changedDuringVerification.length) {
    violations.push(`Files changed during verification: ${changedDuringVerification.join(', ')}`);
  }
  if (beforeFingerprint !== contentFingerprint) {
    violations.push('File contents changed during verification');
  }

  const result = {
    passed: violations.length === 0,
    issueNumber,
    worktreePath: path.resolve(worktreePath),
    baselineCommit: baseline.commit,
    checkedAt: new Date().toISOString(),
    files: afterTests.changedFiles,
    changes: afterTests.changes,
    contentFingerprint,
    existingTestsChanged: afterTests.existingTestsChanged,
    githubChanges: afterTests.githubChanges,
    applicationTests,
    violations
  };
  if (result.passed) verifiedResults.add(result);
  return result;
}

module.exports = {
  VERIFICATION_TIMEOUT_MS,
  createVerificationEnvironment,
  assertVerified,
  assertCurrentVerification,
  assertCurrentContentFingerprint,
  fingerprintChanges,
  captureBaseline,
  listChanges,
  inspectChanges,
  runTrustedTests,
  verifyChanges
};
