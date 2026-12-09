const express = require('express');
const path = require('node:path');
const { runCodex } = require('./codex-service');

const {
  runGit,
  prepareWorktree,
  removeWorktree,
  commitAndPush
} = require('./git-service');

const app = express();
const PORT = 3001;
const repoPath = path.resolve(__dirname, '../..');

app.use(express.json({ limit: '100kb' }));

let activeTask = null;
const tasks = new Map();

app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'barca-news-factory-runner',
    busy: activeTask !== null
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
- Do not modify factory workflows or existing tests.
- Do not run git commit or git push.
- Do not create branches or pull requests.
- Do not merge anything.
- Verify your implementation.
- Report what you changed and which tests you ran.
- If requirements are unclear, ask a question instead of guessing.

The runner handles Git operations.
`;

    const result = await runCodex(
      prompt,
      workspace.worktreePath,
      'workspace-write'
    );

    task.result = result;

    if (!result.success) {
      throw new Error(
        `Codex failed with exit code ${result.exitCode}`
      );
    }

    const currentSha = await runGit(
      ['rev-parse', 'HEAD'],
      workspace.worktreePath
    );

    if (initialSha !== currentSha) {
      throw new Error('Agent created unexpected commits');
    }

    const outsideChanges = await runGit(
      [
        'status',
        '--porcelain',
        '--untracked-files=all',
        '--',
        '.',
        ':(exclude)app/**'
      ],
      workspace.worktreePath
    );

    if (outsideChanges) {
      throw new Error(
        'Unexpected changes outside app/'
      );
    }

    const gitResult = await commitAndPush(
      task.issueNumber,
      workspace.worktreePath
    );

    task.gitResult = gitResult;

    await removeWorktree(
      workspace.worktreePath,
      repoPath
    );

    task.status = 'completed';

  } catch (error) {
    task.status = 'failed';
    task.error = error.message;

    if (workspace) {
      console.error(
        'Worktree retained for inspection:',
        workspace.worktreePath
      );
    }

  } finally {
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

  console.log('Task received:', issueNumber);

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
    `Runner listening on http://localhost:${PORT}`
  );
});