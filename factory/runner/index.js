const express = require('express');
const path = require('node:path');
const crypto = require('node:crypto');

const { runIsolatedAgent } = require('./isolated-agent-service');
const { createOrReusePR, flagProtectedChanges } = require('./github-service');
const {
  captureBaseline,
  verifyChanges
} = require('./verification-service');

const {
  runGit,
  prepareWorktree,
  removeWorktree,
  commitAndPush
} = require('./git-service');

const app = express();
const PORT = 3001;
const repoPath = path.resolve(__dirname, '../..');

process.loadEnvFile(path.join(__dirname, '.env'));

const RUNNER_API_TOKEN = process.env.RUNNER_API_TOKEN;

if (
  !RUNNER_API_TOKEN ||
  !/^[a-f0-9]{64}$/i.test(RUNNER_API_TOKEN)
) {
  throw new Error('Invalid or missing RUNNER_API_TOKEN');
}

const TASK_TIMEOUT_MS = Number(
  process.env.TASK_TIMEOUT_MS || 30 * 60 * 1000
);

if (
  !Number.isSafeInteger(TASK_TIMEOUT_MS) ||
  TASK_TIMEOUT_MS <= 0
) {
  throw new Error('Invalid TASK_TIMEOUT_MS');
}

function authenticate(req, res, next) {
  const authorization = req.get('Authorization') || '';

  const expected = Buffer.from(
    `Bearer ${RUNNER_API_TOKEN}`
  );

  const received = Buffer.from(authorization);

  if (
    received.length !== expected.length ||
    !crypto.timingSafeEqual(received, expected)
  ) {
    return res.status(401).json({
      error: 'Unauthorized'
    });
  }

  next();
}

app.use(authenticate);
app.use(express.json({ limit: '100kb' }));

let activeTask = null;
const tasks = new Map();

app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'barca-news-factory-runner',
    busy: activeTask !== null,
    processId: process.pid,
    taskTimeoutMs: TASK_TIMEOUT_MS
  });
});

async function executeTask(task) {
  let workspace = null;

  task.status = 'running';

  try {
    workspace = await prepareWorktree(
      task.issueNumber,
      repoPath
    );

    task.branch = workspace.branch;
    task.worktreePath = workspace.worktreePath;
    task.verificationBaseline = await captureBaseline(
      workspace.worktreePath,
      task.issueNumber
    );

    console.log('Worktree prepared:', workspace);

    const initialSha = await runGit(
      ['rev-parse', 'HEAD'],
      workspace.worktreePath
    );

    const prompt = `
You are the coding agent for Barca News Factory.

Implement GitHub issue #${task.issueNumber}.

Title:
${task.title}

Specification:
${task.specification}

Rules:
- Only modify application files inside app/.
- The workspace contains application files only. Use only list_files, read_file, write_file, replace_text, and finish_task. Prefer replace_text for small edits.
- Do not create or modify tests, credentials, metadata, or files outside the application.
- No shell, Git, internet, or host runner tools are available.
- Verify changed files with read_file before finishing.

Return a structured response:
- Use "done" if the implementation is completed.
- Use "question" if owner clarification is required.
- Use "stuck" if you cannot complete the task.
- Include a summary of your work.
- Include your question when status is "question".
- Otherwise use an empty question string.
- List the tests you actually ran.
- Never claim tests were run if they were not.

If requirements are unclear, ask before modifying files.

The runner handles Git and GitHub operations.
`;

    const deadlineAt = Date.parse(task.startedAt) + TASK_TIMEOUT_MS;
    const remainingTaskMs = deadlineAt - Date.now();
    if (remainingTaskMs <= 0) throw new Error('Task deadline expired before agent start');
    console.log(`Starting isolated local agent for issue #${task.issueNumber}: remaining=${remainingTaskMs} ms`);

    const result = await runIsolatedAgent({
      issueNumber: task.issueNumber,
      prompt,
      worktreePath: workspace.worktreePath,
      timeoutMs: remainingTaskMs,
      deadlineAt
    });

    task.result = result;

    if (result.timedOut) {
      task.timedOut = true;

      throw new Error(
        result.error || 'Isolated local agent execution timed out'
      );
    }

    if (!result.success) {
      throw new Error(
        result.error ||
        `Isolated local agent failed with exit code ${result.exitCode}`
      );
    }

    const agentResponse = result.agentResponse;

    task.agentResponse = agentResponse;

    const currentSha = await runGit(
      ['rev-parse', 'HEAD'],
      workspace.worktreePath
    );

    if (initialSha !== currentSha) {
      throw new Error('Agent created unexpected commits');
    }

    if (agentResponse.status === 'question') {
      const outsideChanges = await runGit(
        ['status', '--porcelain', '--untracked-files=all', '--', '.', ':(exclude)app/**'],
        workspace.worktreePath
      );
      if (outsideChanges) throw new Error('Unexpected changes outside app/');

      task.status = 'waiting_for_you';
      task.question = agentResponse.question;

      console.log('Agent question:', task.question);

      const changes = await runGit(
        ['status', '--porcelain', '--untracked-files=all'],
        workspace.worktreePath
      );

      if (!changes) {
        await removeWorktree(
          workspace.worktreePath,
          repoPath
        );
      } else {
        task.worktreeRetained = true;
      }

      return;
    }

    if (agentResponse.status === 'stuck') {
      const outsideChanges = await runGit(
        ['status', '--porcelain', '--untracked-files=all', '--', '.', ':(exclude)app/**'],
        workspace.worktreePath
      );
      if (outsideChanges) throw new Error('Unexpected changes outside app/');
      throw new Error(
        agentResponse.summary || 'Agent is stuck'
      );
    }

    if (agentResponse.status !== 'done') {
      throw new Error('Unexpected agent status');
    }

    task.verification = await verifyChanges({
      issueNumber: task.issueNumber,
      worktreePath: workspace.worktreePath,
      baseline: task.verificationBaseline
    });
    delete task.verificationBaseline;
    const protectedFiles = [
      ...new Set([
        ...task.verification.existingTestsChanged,
        ...task.verification.githubChanges
      ])
    ];

    if (protectedFiles.length > 0) {
      task.flagged = true;

      try {
        task.flagResult = await flagProtectedChanges(
          task.issueNumber,
          protectedFiles,
          repoPath
        );
      } catch (error) {
        task.flagError = error.message;
        console.error('GitHub flagging failed:', error.message);
      }

      throw new Error(
        'Protected files changed. Manual review required.'
      );
    }

    if (!task.verification.passed) {
      throw new Error(`Independent verification failed: ${task.verification.violations.join('; ')}`);
    }

    const gitResult = await commitAndPush(
      task.issueNumber,
      workspace.worktreePath,
      task.verification
    );

    task.gitResult = gitResult;

    console.log('Changes pushed:', gitResult);

    const pullRequest = await createOrReusePR(
      task,
      repoPath
    );

    task.pullRequest = pullRequest;

    console.log('Pull request:', pullRequest);

    await removeWorktree(
      workspace.worktreePath,
      repoPath
    );

    task.status = 'completed';

  } catch (error) {
    task.status = 'stuck';
    task.error = error.message;

    if (!task.flagged &&
        Array.isArray(error.protectedFiles) &&
        error.protectedFiles.length > 0) {
      task.flagged = true;

      try {
        task.flagResult = await flagProtectedChanges(
          task.issueNumber,
          error.protectedFiles,
          repoPath
        );
      } catch (flagError) {
        task.flagError = flagError.message;
        console.error('GitHub flagging failed:', flagError.message);
      }
    }

    if (workspace) {
      task.worktreeRetained = true;

      console.error(
        'Worktree retained for inspection:',
        workspace.worktreePath
      );
    }

    console.error('Task stuck:', task.error);

  } finally {
    delete task.verificationBaseline;
    task.finishedAt = new Date().toISOString();
    activeTask = null;

    console.log(
      `Task ${task.issueNumber}: ${task.status}`
    );
  }
}

app.post('/tasks', (req, res) => {
  const {
    issueNumber,
    title,
    specification
  } = req.body ?? {};

  if (
    !Number.isSafeInteger(issueNumber) ||
    issueNumber <= 0 ||
    typeof title !== 'string' ||
    !title.trim() ||
    typeof specification !== 'string' ||
    !specification.trim()
  ) {
    return res.status(400).json({
      error: 'Invalid or missing task fields'
    });
  }

  if (activeTask !== null) {
    return res.status(409).json({
      error: 'Runner is already busy'
    });
  }

  const task = {
    issueNumber,
    title,
    specification,
    branch: `issue-${issueNumber}`,
    status: 'accepted',
    startedAt: new Date().toISOString()
  };

  activeTask = task;
  tasks.set(issueNumber, task);

  console.log(
    `Task received: issue #${issueNumber}, processId=${process.pid}, timeout=${TASK_TIMEOUT_MS} ms`
  );

  res.status(202).json({
    message: 'Task accepted',
    task
  });

  void executeTask(task);
});

app.get('/tasks/:id', (req, res) => {
  const issueNumber = Number(req.params.id);
  const task = tasks.get(issueNumber);

  if (!task) {
    return res.status(404).json({
      error: 'Task not found'
    });
  }

  return res.status(200).json(task);
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(
    `Runner processId=${process.pid}, timeout=${TASK_TIMEOUT_MS} ms`
  );

  console.log(
    `Runner listening on http://localhost:${PORT}`
  );

  console.log(
    'Task timeout:', TASK_TIMEOUT_MS, 'ms'
  );

  console.log('API authentication enabled');
});
