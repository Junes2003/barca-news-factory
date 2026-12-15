const path = require('node:path');
const fs = require('node:fs/promises');

const {
  prepareWorktree,
  commitAndPush,
  removeWorktree
} = require('./git-service');

const {
  findExistingPR,
  createOrReusePR
} = require('./github-service');
const { captureBaseline, verifyChanges } = require('./verification-service');

const repoPath = path.resolve(__dirname, '../..');

async function test() {
  const issueNumber = 999;

  const originalPR = await findExistingPR(
    issueNumber,
    repoPath
  );

  if (!originalPR || originalPR.number !== 29) {
    throw new Error('Expected PR #29 was not found');
  }

  console.log('Original PR:', originalPR.number);

  const workspace = await prepareWorktree(
    issueNumber,
    repoPath
  );

  const baseline = await captureBaseline(workspace.worktreePath, issueNumber);

  await fs.writeFile(
    path.join(
      workspace.worktreePath,
      'app',
      'runner-test.txt'
    ),
    'AUTOMATIC_PR_REVISION_TEST',
    'utf8'
  );

  const verification = await verifyChanges({
    issueNumber,
    worktreePath: workspace.worktreePath,
    baseline
  });
  if (!verification.passed) throw new Error(verification.violations.join('; '));

  const gitResult = await commitAndPush(
    issueNumber,
    workspace.worktreePath,
    verification
  );

  console.log('Git result:', gitResult);

  const task = {
    issueNumber,
    worktreePath: workspace.worktreePath,
    title: 'Temporary automated PR test',
    gitResult,
    agentResponse: {
      status: 'done',
      summary: 'Updated the temporary test file to verify PR reuse.',
      question: '',
      tests: []
    },
    verification
  };

  const pr = await createOrReusePR(
    task,
    repoPath
  );

  console.log('Pull request:', pr);

  if (
    pr.number !== originalPR.number ||
    pr.reused !== true
  ) {
    throw new Error('PR reuse test failed');
  }

  await removeWorktree(
    workspace.worktreePath,
    repoPath
  );

  console.log('PR REUSE TEST PASSED');
}

test().catch(error => {
  console.error('Test failed:', error.message);
  process.exitCode = 1;
});
