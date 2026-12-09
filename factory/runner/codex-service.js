const { spawn } = require('node:child_process');

function runCodex(prompt, repoPath, sandbox = 'read-only') {
  return new Promise((resolve, reject) => {
    const allowedSandboxes = [
      'read-only',
      'workspace-write'
    ];

    if (!allowedSandboxes.includes(sandbox)) {
      return reject(new Error('Invalid sandbox mode'));
    }

    console.log('Codex workspace:', repoPath);
    console.log('Codex sandbox:', sandbox);

    const child = spawn(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `codex exec -C '${repoPath.replace(/'/g, "''")}' --sandbox ${sandbox} --json -`
      ],
      {
        cwd: repoPath,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      }
    );

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    child.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    child.stdin.on('error', reject);
    child.on('error', reject);

    child.on('close', (code) => {
      resolve({
        success: code === 0,
        exitCode: code,
        stdout,
        stderr
      });
    });

    child.stdin.end(prompt, 'utf8');
  });
}

module.exports = { runCodex };