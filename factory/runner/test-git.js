const path = require('node:path');
const fs = require('node:fs/promises');

const {
  runGit,
  prepareWorktree,
  removeWorktree,
  commitAndPush
} = require('./git-service');
const { captureBaseline, verifyChanges } = require('./verification-service');

const repoPath = path.resolve(__dirname, '../..');

async function test() {
  const issueNumber = 999;

  const workspace = await prepareWorktree(
    issueNumber,
    repoPath
  );

  console.log('Worktree prepared:', workspace);
  const baseline = await captureBaseline(workspace.worktreePath, issueNumber);

  const testFile = path.join(
    workspace.worktreePath,
    'app',
    'runner-test.txt'
  );

  await fs.writeFile(
    testFile,
    'Automatic runner commit and push test.',
    'utf8'
  );

  console.log('Test file created');

  const verification = await verifyChanges({
    issueNumber,
    worktreePath: workspace.worktreePath,
    baseline
  });
  if (!verification.passed) throw new Error(verification.violations.join('; '));

  const result = await commitAndPush(
    issueNumber,
    workspace.worktreePath,
    verification
  );

  console.log('Commit and push result:', result);

  await removeWorktree(
    workspace.worktreePath,
    repoPath
  );

  console.log('Worktree removed successfully');

  const currentBranch = await runGit(
    ['branch', '--show-current'],
    repoPath
  );

  console.log('Main workspace branch:', currentBranch);
}

test().catch(error => {
  console.error('Test failed:', error.message);
  process.exitCode = 1;
});
