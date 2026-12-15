const { execFile } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs/promises');
const { assertCurrentVerification, assertCurrentContentFingerprint } = require('./verification-service');

const GIT_COMMAND_TIMEOUT_MS = 2 * 60 * 1000;

function runGit(args, cwd) {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      args,
      {
        cwd,
        windowsHide: true,
        maxBuffer: 10 * 1024 * 1024,
        timeout: GIT_COMMAND_TIMEOUT_MS
      },
      (error, stdout, stderr) => {
        if (error) {
          if (error.code === 'ETIMEDOUT') {
            return reject(
              new Error(`Git command timed out after ${GIT_COMMAND_TIMEOUT_MS} ms`)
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

async function assertStagedMatchesVerification(verification, worktreePath) {
  const staged = (await runGit(['diff', '--cached', '--name-only', '-z'], worktreePath))
    .split('\0').filter(Boolean).sort();
  const verified = [...new Set(verification.changes.map(change => change.file))].sort();
  if (JSON.stringify(staged) !== JSON.stringify(verified)) {
    throw new Error('Staged files do not match independently verified changes');
  }
  try {
    await runGit(['diff', '--quiet', '--'], worktreePath);
  } catch {
    throw new Error('Staged contents do not match independently verified contents');
  }
}

async function prepareWorktree(issueNumber, repoPath) {
  if (!Number.isSafeInteger(issueNumber) || issueNumber <= 0) {
    throw new Error('Invalid issue number');
  }

  const branch = `issue-${issueNumber}`;

  const worktreesDir = path.resolve(
    repoPath,
    '../barca-news-worktrees'
  );

  const worktreePath = path.join(worktreesDir, branch);

  await fs.mkdir(worktreesDir, { recursive: true });

  await runGit(['fetch', '--prune', 'origin'], repoPath);

  const localBranch = await runGit(
    ['branch', '--list', branch],
    repoPath
  );

  const remoteBranch = await runGit(
    ['branch', '-r', '--list', `origin/${branch}`],
    repoPath
  );

  if (localBranch) {
    await runGit(
      ['worktree', 'add', worktreePath, branch],
      repoPath
    );
  } else {
    await runGit(
      [
        'worktree',
        'add',
        '-b',
        branch,
        worktreePath,
        remoteBranch ? `origin/${branch}` : 'origin/main'
      ],
      repoPath
    );
  }

  if (remoteBranch) {
    await runGit(
      ['merge', '--ff-only', `origin/${branch}`],
      worktreePath
    );
  }

  return {
    branch,
    worktreePath
  };
}

async function removeWorktree(worktreePath, repoPath) {
  await runGit(
    ['worktree', 'remove', worktreePath],
    repoPath
  );
}

async function commitAndPush(issueNumber, worktreePath, verification) {
  if (!Number.isSafeInteger(issueNumber) || issueNumber <= 0) {
    throw new Error('Invalid issue number');
  }

  await assertCurrentVerification(verification, issueNumber, worktreePath);

  const branch = `issue-${issueNumber}`;

  const currentBranch = await runGit(
    ['branch', '--show-current'],
    worktreePath
  );

  if (currentBranch !== branch) {
    throw new Error('Unexpected branch');
  }

  const changes = await runGit(
    ['status', '--porcelain', '--untracked-files=all'],
    worktreePath
  );

  if (!changes) {
    throw new Error('No changes to commit');
  }

  await runGit(
    ['add', '--', 'app/'],
    worktreePath
  );

  const stagedFiles = await runGit(
    ['diff', '--cached', '--name-only'],
    worktreePath
  );

  if (!stagedFiles) {
    throw new Error('No application changes to commit');
  }

  if (stagedFiles.split('\n').some(file => !file.startsWith('app/'))) {
    throw new Error('Unexpected staged files');
  }

  await assertCurrentContentFingerprint(
    verification,
    worktreePath,
    verification.changes
  );

  await assertStagedMatchesVerification(verification, worktreePath);

  await runGit(
    ['commit', '-m', `Implement issue #${issueNumber}`],
    worktreePath
  );

  const commitSha = await runGit(
    ['rev-parse', 'HEAD'],
    worktreePath
  );

  await runGit(
    ['push', '-u', 'origin', `HEAD:refs/heads/${branch}`],
    worktreePath
  );

  return {
    branch,
    commitSha,
    pushed: true
  };
}

module.exports = {
  runGit,
  prepareWorktree,
  removeWorktree,
  assertStagedMatchesVerification,
  commitAndPush
};
