const assert = require('node:assert/strict');

const {
  createAgentEnvironment
} = require('./codex-service');

process.env.RUNNER_API_TOKEN = 'fake-runner-token';
process.env.GITHUB_TOKEN = 'fake-github-token';
process.env.GH_TOKEN = 'fake-gh-token';
process.env.GH_ENTERPRISE_TOKEN = 'fake-enterprise-token';
process.env.GITHUB_ENTERPRISE_TOKEN = 'fake-github-enterprise-token';
process.env.N8N_API_KEY = 'fake-n8n-api-key';
process.env.RUNNER_TEST_VARIABLE = 'allowed-value';

const agentEnv = createAgentEnvironment();

const blockedVariables = [
  'RUNNER_API_TOKEN',
  'GITHUB_TOKEN',
  'GH_TOKEN',
  'GH_ENTERPRISE_TOKEN',
  'GITHUB_ENTERPRISE_TOKEN',
  'N8N_API_KEY'
];

for (const variable of blockedVariables) {
  const exists = Object.keys(agentEnv).some(
    key => key.toUpperCase() === variable
  );

  assert.equal(exists, false);

  console.log(`${variable}: BLOCKED`);
}

assert.equal(
  agentEnv.RUNNER_TEST_VARIABLE,
  'allowed-value'
);

console.log('RUNNER_TEST_VARIABLE: ALLOWED');

assert.equal(
  process.env.RUNNER_API_TOKEN,
  'fake-runner-token'
);

console.log('Runner environment: PRESERVED');

console.log('ENVIRONMENT SECURITY TEST PASSED');
