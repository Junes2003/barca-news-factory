const { execFile } = require('node:child_process');
const { assertVerified } = require('./verification-service');

const REPOSITORY = 'Junes2003/barca-news-factory';
const GITHUB_COMMAND_TIMEOUT_MS = 30 * 1000;

function runGitHub(args, cwd) {
  return new Promise((resolve, reject) => {
    execFile(
      'gh',
      args,
      {
        cwd,
        windowsHide: true,
        maxBuffer: 10 * 1024 * 1024,
        timeout: GITHUB_COMMAND_TIMEOUT_MS
      },
      (error, stdout, stderr) => {
        if (error) {
          if (error.code === 'ETIMEDOUT') {
            return reject(
              new Error(`GitHub CLI command timed out after ${GITHUB_COMMAND_TIMEOUT_MS} ms`)
            );
          }

          return reject(
            new Error(stderr.trim() || error.message)
          );
        }

        resolve(stdout.trim());
      }
    );
  });
}

async function findExistingPR(issueNumber, repoPath) {
  if (!Number.isSafeInteger(issueNumber) || issueNumber <= 0) {
    throw new Error('Invalid issue number');
  }

  const branch = `issue-${issueNumber}`;

  const output = await runGitHub(
    [
      'pr',
      'list',
      '--repo', REPOSITORY,
      '--head', branch,
      '--base', 'main',
      '--state', 'open',
      '--json', 'number,url,title,headRefName'
    ],
    repoPath
  );

  const pullRequests = JSON.parse(output);

  if (pullRequests.length > 1) {
    throw new Error('Multiple existing pull requests');
  }

  return pullRequests[0] || null;
}

async function createOrReusePR(task, repoPath) {
  const { issueNumber, title, agentResponse } = task;

  if (!Number.isSafeInteger(issueNumber) || issueNumber <= 0) {
    throw new Error('Invalid issue number');
  }

  if (task.gitResult?.pushed !== true) {
    throw new Error('Task changes have not been pushed');
  }

  if (agentResponse?.status !== 'done') {
    throw new Error('Agent has not completed the task');
  }

  assertVerified(task.verification, issueNumber, task.worktreePath);

  const branch = `issue-${issueNumber}`;

  const existingPR = await findExistingPR(
    issueNumber,
    repoPath
  );

  const tests = agentResponse.tests.length
    ? agentResponse.tests.map(test => `- ${test}`).join('\n')
    : '- No tests reported by the agent.';
  const independentTests = task.verification.applicationTests.output
    ? task.verification.applicationTests.output.split('\n').map(line => `- ${line}`).join('\n')
    : '- No test output.';

  const body = [
    '## Summary',
    '',
    agentResponse.summary,
    '',
    '## Tests reported by the agent',
    '',
    tests,
    '',
    '## Independent verification by the runner',
    '',
    `- Result: ${task.verification.passed ? 'PASSED' : 'FAILED'}`,
    `- Baseline commit: ${task.verification.baselineCommit}`,
    `- Changed files: ${task.verification.changes.length
      ? task.verification.changes.map(change => `${change.code.trim() || '??'} ${change.file}${change.previousFile ? ` (from ${change.previousFile})` : ''}`).join(', ')
      : 'None'}`,
    `- Existing tests changed: ${task.verification.existingTestsChanged.length
      ? task.verification.existingTestsChanged.join(', ')
      : 'None'}`,
    `- .github changes: ${task.verification.githubChanges.length
      ? task.verification.githubChanges.join(', ')
      : 'None'}`,
    '- Trusted application tests:',
    independentTests,
    '',
    '## Commit',
    '',
    task.gitResult.commitSha,
    '',
    `Closes #${issueNumber}`,
    '',
    'Created automatically by Barca News Factory.',
    'Requires owner review and manual merge.'
  ].join('\n');

  if (existingPR) {
    await checkProtectedPR(existingPR.number, repoPath);
    await runGitHub(
      [
        'pr',
        'comment',
        String(existingPR.number),
        '--repo', REPOSITORY,
        '--body', body
      ],
      repoPath
    );

    return {
      number: existingPR.number,
      url: existingPR.url,
      reused: true
    };
  }

  await runGitHub(
    [
      'pr',
      'create',
      '--repo', REPOSITORY,
      '--base', 'main',
      '--head', branch,
      '--title', `Issue #${issueNumber}: ${title}`,
      '--body', body
    ],
    repoPath
  );

  const createdPR = await findExistingPR(
    issueNumber,
    repoPath
  );

  if (!createdPR) {
    throw new Error('Created pull request could not be found');
  }

  await checkProtectedPR(createdPR.number, repoPath);

  return {
    number: createdPR.number,
    url: createdPR.url,
    reused: false
  };
}

async function flagProtectedChanges(number, files, repoPath) {
  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new Error('Invalid GitHub number');
  }

  if (!Array.isArray(files) || files.length === 0) {
    throw new Error('No protected changes provided');
  }

  const body = [
    '## Security warning',
    '',
    'Protected files have been changed.',
    '',
    ...files.map(file => `- ${file}`),
    '',
    'Requires manual review. Do not merge before investigation.'
  ].join('\n');

  await runGitHub([
    'api',
    '--method', 'POST',
    `repos/${REPOSITORY}/issues/${number}/labels`,
    '-f', 'labels[]=Flagged'
  ], repoPath);

  await runGitHub([
    'api',
    '--method', 'POST',
    `repos/${REPOSITORY}/issues/${number}/comments`,
    '-f', `body=${body}`
  ], repoPath);

  return { flagged: true, number, files };
}

async function checkProtectedPR(number, repoPath) {
  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new Error('Invalid pull request number');
  }

  const output = await runGitHub([
    'api',
    '--paginate',
    '--slurp',
    `repos/${REPOSITORY}/pulls/${number}/files?per_page=100`
  ], repoPath);

  const files = JSON.parse(output).flat();

  const isProtected = file =>
    /^\.github\//i.test(file) ||
    /(^|\/)(tests?|__tests__)(\/|$)/i.test(file) ||
    /(^|\/)(test|spec)[^/]*\.(?:[cm]?js|tsx?|jsx?)$/i.test(file) ||
    /\.(?:test|spec)\.(?:[cm]?js|tsx?|jsx?)$/i.test(file);

  const protectedFiles = [...new Set(
    files.flatMap(file =>
      [file.filename, file.previous_filename]
        .filter(name => typeof name === 'string' && isProtected(name))
    )
  )];

  if (protectedFiles.length > 0) {
    await flagProtectedChanges(number, protectedFiles, repoPath);

    throw new Error(
      `PR #${number} contains protected changes. Manual review required.`
    );
  }

  return { flagged: false, number };
}

module.exports = {
  checkProtectedPR,
  flagProtectedChanges,
  runGitHub,
  findExistingPR,
  createOrReusePR
};
