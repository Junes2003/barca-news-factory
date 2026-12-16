# Local task runner

The runner preserves its authenticated HTTP API for n8n and processes one
issue task at a time. It prepares the existing issue worktree, copies only
`app/` into a fresh isolated task directory, and runs the local coding agent
container through the restricted `barca-model-gateway`. It never falls back to
host-based agent execution.

## Requirements and startup

The host needs Node.js 22 or newer, Git, GitHub CLI, PowerShell, and Docker
Desktop. Ollama must already have `barca-qwen3:latest` installed. Build and
start the gateway and agent image from the repository root:

```powershell
docker build --tag barca-local-agent:1 --file factory/isolation/Dockerfile factory/isolation
powershell -ExecutionPolicy Bypass -File factory/isolation/network.ps1 -Action create
powershell -ExecutionPolicy Bypass -File factory/isolation/run-gateway.ps1
```

Install runner dependencies and create the local environment file:

```powershell
cd factory/runner
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Set `RUNNER_API_TOKEN` to a random 64-character hexadecimal value and retain
`TASK_TIMEOUT_MS=1800000` for the 30-minute task deadline. The GitHub CLI
credential remains on the host for the trusted GitHub service. Start the
runner with `node index.js`.

The existing API remains authenticated: `POST /tasks` accepts a task,
`GET /tasks/:id` reports it, and `/health` reports runner status. `done`
continues to trigger independent verification and the existing commit/push/PR
path. `question` maps to `waiting_for_you`; `stuck`, Docker failures, malformed
responses, and timeouts map to `stuck`.

## Isolation and verification

Before each model call, the runner confirms Docker is available, the agent
network is internal, the gateway is running on that network, and the expected
agent image exists. Any failed check stops the task. The task workspace is a
fresh child of the ignored `factory/isolation/tasks/` directory. Only regular
files from the issue worktree's `app/` are copied there. Symlinks and junctions,
Git or credential paths, unexpected file types, and files over 256 KiB are
rejected.

The agent container has the existing resource limits, read-only root, no
credentials, and a single `/workspace` bind. It uses only `list_files`,
`read_file`, `write_file`, `replace_text`, and `finish_task`; it has no shell or Git tool and
is attached only to `barca-agent-isolated`. The runner accepts at most 24 tool
calls, a bounded context of up to 48,000 characters, and the remaining time until
the 30-minute task deadline. Older complete tool-call/result pairs are pruned and large results are capped while retaining the task instructions. The tool set cannot delete files or create new
directories; the runner rejects either result if it appears in the returned
workspace.

Before copying anything back, the runner validates the complete returned
workspace. It rejects symlinks/junctions, deletions, new directories,
protected test changes, credential or Git metadata names, unexpected file
types, and oversized files. Only validated changed `app/` files are copied to
the issue worktree.

After the agent finishes, the runner retains the existing SHA-256 content
fingerprints and protected-path checks. It builds a temporary verification
image from the candidate application and trusted tests, then runs the tests in
a disposable container with `--network none`, a read-only root, no credentials,
and no writable host mounts. Docker build or test failure blocks verification;
the existing commit service also rejects missing, stale, or failed verification
proofs. The temporary verification context, image, and container are removed.

The named agent container is killed and removed when its deadline expires.
Runner errors never switch to host execution. A successful verification is
still required before commit, push, or PR creation.

## Safe tests

From `factory/runner`, run:

```powershell
npm test
```

This covers existing integrity/commit guards, app-only workspace copy and
validation, structured response validation, Docker boundary arguments, timeout
cleanup, and fail-closed behavior. It does not call the model or modify GitHub.
The application test suite is exercised by the disposable Docker verification
path.

Final local regression run after synchronizing with main: all 28 runner tests passed (0 failures), including Docker-backed application verification. End-to-end issue #48 completed through n8n, generated PR #49 with six passing trusted application tests, and was merged after review. The previous PR #47 was rejected during manual QA because it introduced a duplicate link. The Advanced implementation was merged in PR #50. The post-sync regression run did not call the model.

The issue worktree is retained after task failure for inspection. The runner's
task status is in memory and is lost on restart; multiple runner processes do
not share a lock. A hard runner-process crash can leave a named Docker
container or temporary verification image behind; startup reconciliation is
not implemented. Normal completion and timeout paths remove their containers.
Docker Desktop and its daemon remain trusted infrastructure.
The gateway can reach host Ollama and has standard-bridge connectivity; the
agent itself remains on the internal network. Existing n8n workflows and
unrelated Docker networks are unchanged.
