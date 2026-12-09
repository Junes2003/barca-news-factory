const { spawn } = require('node:child_process');
const path = require('node:path');

function parseAgentResponse(stdout) {
  const events = stdout
    .split(/\r?\n/)
    .filter(line => line.trim())
    .map(line => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);

  const messages = events.filter(event =>
    event.type === 'item.completed' &&
    event.item?.type === 'agent_message'
  );

  const finalMessage = messages.at(-1)?.item?.text;

  if (!finalMessage) {
    throw new Error('No final agent response');
  }

  const response = JSON.parse(finalMessage);

  if (
    !response ||
    !['done', 'question', 'stuck'].includes(response.status) ||
    typeof response.summary !== 'string' ||
    typeof response.question !== 'string' ||
    !Array.isArray(response.tests) ||
    !response.tests.every(test => typeof test === 'string')
  ) {
    throw new Error('Invalid agent response');
  }

  if (
    response.status === 'question' &&
    !response.question.trim()
  ) {
    throw new Error('Agent question is missing');
  }

  return response;
}

function runCodex(prompt, repoPath, sandbox = 'read-only') {
  return new Promise((resolve, reject) => {
    const allowedSandboxes = [
      'read-only',
      'workspace-write'
    ];

    if (!allowedSandboxes.includes(sandbox)) {
      return reject(new Error('Invalid sandbox mode'));
    }

    const schemaPath = path.join(
      __dirname,
      'agent-response.schema.json'
    );

    const safeRepoPath = repoPath.replace(/'/g, "''");
    const safeSchemaPath = schemaPath.replace(/'/g, "''");

    console.log('Codex workspace:', repoPath);
    console.log('Codex sandbox:', sandbox);

    const child = spawn(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `codex exec -C '${safeRepoPath}' --sandbox ${sandbox} --output-schema '${safeSchemaPath}' --json -`
      ],
      {
        cwd: repoPath,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      }
    );

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', data => {
      stdout += data.toString();
    });

    child.stderr.on('data', data => {
      stderr += data.toString();
    });

    child.stdin.on('error', reject);
    child.on('error', reject);

    child.on('close', code => {
      if (code !== 0) {
        return resolve({
          success: false,
          exitCode: code,
          stdout,
          stderr,
          agentResponse: null
        });
      }

      try {
        const agentResponse = parseAgentResponse(stdout);

        resolve({
          success: true,
          exitCode: code,
          stdout,
          stderr,
          agentResponse
        });
      } catch (error) {
        resolve({
          success: false,
          exitCode: code,
          stdout,
          stderr,
          agentResponse: null,
          error: error.message
        });
      }
    });

    child.stdin.end(prompt, 'utf8');
  });
}

module.exports = {
  runCodex,
  parseAgentResponse
};