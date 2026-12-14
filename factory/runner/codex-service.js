const { spawn, execFile } = require('node:child_process');
const path = require('node:path');

const DEFAULT_TIMEOUT_MS = 30 * 60 * 1000;
const TASKKILL_TIMEOUT_MS = 15 * 1000;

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

function createAgentEnvironment() {
  const blockedVariables = [
    'RUNNER_API_TOKEN',
    'GITHUB_TOKEN',
    'GH_TOKEN',
    'GH_ENTERPRISE_TOKEN',
    'GITHUB_ENTERPRISE_TOKEN',
    'N8N_API_KEY'
  ];

  return Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !blockedVariables.includes(key.toUpperCase())
    )
  );
}

function runCodex(
  prompt,
  repoPath,
  sandbox = 'read-only',
  timeoutMs = DEFAULT_TIMEOUT_MS
) {
  return new Promise((resolve, reject) => {
    const allowedSandboxes = [
      'read-only',
      'workspace-write'
    ];

    if (!allowedSandboxes.includes(sandbox)) {
      return reject(new Error('Invalid sandbox mode'));
    }

    if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
      return reject(new Error('Invalid timeout'));
    }

    const schemaPath = path.join(
      __dirname,
      'agent-response.schema.json'
    );

    const safeRepoPath = repoPath.replace(/'/g, "''");
    const safeSchemaPath = schemaPath.replace(/'/g, "''");

    console.log('Codex workspace:', repoPath);
    console.log('Codex sandbox:', sandbox);
    console.log('Codex timeout:', timeoutMs, 'ms');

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
        stdio: ['pipe', 'pipe', 'pipe'],
        env: createAgentEnvironment()
      }
    );

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let processError = null;
    let termination = Promise.resolve();

    child.stdout.on('data', data => {
      stdout += data.toString();
    });

    child.stderr.on('data', data => {
      stderr += data.toString();
    });

    const timer = setTimeout(() => {
      timedOut = true;

      console.error(
        `Codex timeout reached after ${timeoutMs} ms; processId=${child.pid ?? 'unavailable'}`
      );

      termination = new Promise(finish => {
        if (!child.pid) {
          processError = 'Process termination failed: agent process ID is unavailable';
          console.error(processError);
          finish();
          return;
        }

        execFile(
          'taskkill.exe',
          ['/PID', String(child.pid), '/T', '/F'],
          {
            windowsHide: true,
            timeout: TASKKILL_TIMEOUT_MS
          },
          error => {
            if (error) {
              const timeoutMessage = error.code === 'ETIMEDOUT'
                ? `taskkill timed out after ${TASKKILL_TIMEOUT_MS} ms`
                : `taskkill failed: ${error.message}`;

              processError = `Process termination failed: ${timeoutMessage}`;

              console.error(
                `${processError}; processId=${child.pid}`
              );
            } else {
              console.log(
                `Process termination succeeded: processId=${child.pid}`
              );
            }

            finish();
          }
        );
      });
    }, timeoutMs);

    child.stdin.on('error', error => {
      processError = error.message;
    });

    child.on('error', error => {
      processError = error.message;
    });

    child.on('close', async code => {
      clearTimeout(timer);

      await termination;

      if (timedOut) {
        return resolve({
          success: false,
          timedOut: true,
          exitCode: code,
          stdout,
          stderr,
          agentResponse: null,
          error: processError ||
            'Codex exceeded the execution timeout'
        });
      }

      if (processError || code !== 0) {
        return resolve({
          success: false,
          timedOut: false,
          exitCode: code,
          stdout,
          stderr,
          agentResponse: null,
          error: processError ||
            `Codex failed with exit code ${code}`
        });
      }

      try {
        const agentResponse = parseAgentResponse(stdout);

        resolve({
          success: true,
          timedOut: false,
          exitCode: code,
          stdout,
          stderr,
          agentResponse
        });
      } catch (error) {
        resolve({
          success: false,
          timedOut: false,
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
  parseAgentResponse,
  createAgentEnvironment
};
