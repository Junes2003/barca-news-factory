const path = require('node:path');
const { runCodex } = require('./codex-service');

const repoPath = path.resolve(__dirname, '../..');

async function test() {
  const prompt = `
This is a timeout test.

Do not modify any files.

Run a PowerShell command that waits for 60 seconds
before returning a structured response.
`;

  const startedAt = Date.now();

  const result = await runCodex(
    prompt,
    repoPath,
    'read-only',
    5000
  );

  console.log('Success:', result.success);
  console.log('Timed out:', result.timedOut);
  console.log('Exit code:', result.exitCode);
  console.log('Error:', result.error);
  console.log('Duration:', Date.now() - startedAt, 'ms');

  if (
    result.timedOut !== true ||
    result.success !== false ||
    result.error !== 'Codex exceeded the execution timeout'
  ) {
    throw new Error('Timeout test failed');
  }

  console.log('TIMEOUT TEST PASSED');
}

test().catch(error => {
  console.error('Test failed:', error.message);
  process.exitCode = 1;
});