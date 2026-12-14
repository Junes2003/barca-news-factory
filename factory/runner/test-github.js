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

  await fs.writeFile(
    path.join(
      workspace.worktreePath,
      'app',
      'runner-test.txt'
    ),
    'AUTOMATIC_PR_REVISION_TEST',
    'utf8'
  );

  const gitResult = await commitAndPush(
    issueNumber,
    workspace.worktreePath
  );

  console.log('Git result:', gitResult);

  const task = {
    issueNumber,
    title: 'Temporary automated PR test',
    gitResult,
    agentResponse: {
      status: 'done',
      summary: 'Updated the temporary test file to verify PR reuse.',
      question: '',
      tests: []
    }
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