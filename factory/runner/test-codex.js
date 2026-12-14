const path = require('node:path');
const { runCodex } = require('./codex-service');

const repoPath = path.resolve(__dirname, '../..');

async function test() {
  const prompt = `
This is a test of the structured response format.

Do not modify any files.

Return a response with:
- status: question
- summary: Structured response test
- question: Which news categories should be displayed?
- tests: an empty array
`;

  const result = await runCodex(
    prompt,
    repoPath,
    'read-only'
  );

  console.log('Success:', result.success);
  console.log('Exit code:', result.exitCode);

  console.log(
    'Agent response:',
    JSON.stringify(result.agentResponse, null, 2)
  );

  if (!result.success) {
    console.error('Error:', result.error);
    console.error('Output:', result.stdout);
    console.error('Warnings:', result.stderr);
    process.exitCode = 1;
  }
}

test().catch(error => {
  console.error('Test failed:', error.message);
  process.exitCode = 1;
});