const path = require('node:path');
const { runCodex } = require('./codex-service');

const repoPath = path.resolve(__dirname, '../..');

async function test() {
  const result = await runCodex(
    'Reply with RUNNER_TEST_OK. Do not modify any files.',
    repoPath
  );

  console.log('Success:', result.success);
  console.log('Exit code:', result.exitCode);
  console.log('Output:', result.stdout);
  console.log('Warnings:', result.stderr);
}

test().catch(error => {
  console.error('Test failed:', error.message);
  process.exitCode = 1;
});