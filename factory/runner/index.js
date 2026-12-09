const express = require('express');
const path = require('node:path');
const { runCodex } = require('./codex-service');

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
  task.status = 'running';

  try {
    const result = await runCodex(
      task.specification,
      repoPath
    );

    task.status = result.success ? 'completed' : 'failed';
    task.result = result;

  } catch (error) {
    task.status = 'failed';
    task.error = error.message;

  } finally {
    task.finishedAt = new Date().toISOString();
    activeTask = null;

    console.log(
      `Task ${task.issueNumber}: ${task.status}`
    );
  }
}

app.post('/tasks', (req, res) => {
  const { issueNumber, title, specification } = req.body ?? {};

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
  console.log(`Runner listening on http://localhost:${PORT}`);
});