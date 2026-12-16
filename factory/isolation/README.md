# Advanced Docker isolation

This foundation runs a small local coding agent against `barca-qwen3:latest`
through the existing restricted model gateway. It uses no paid API or
credentials. The agent runs as UID/GID 10001 with a read-only root filesystem;
its only host bind is one validated task directory at `/workspace`.

## Build and start

Run from the repository root in PowerShell. The local Ollama service must
already have `barca-qwen3:latest` installed and be reachable by Docker Desktop
at `host.docker.internal:11434`. On a fresh machine, explicitly install and configure the local model once (the running factory does not pull models):

```powershell
ollama pull qwen3:8b
@"
FROM qwen3:8b
PARAMETER num_ctx 16384
"@ | Set-Content -Encoding ascii "$env:TEMP\Modelfile-barca-qwen3"
ollama create barca-qwen3 -f "$env:TEMP\Modelfile-barca-qwen3"
ollama list
```

This downloads a local model and requires sufficient disk space and RAM/VRAM.

```powershell
docker build --tag barca-local-agent:1 --file factory/isolation/Dockerfile factory/isolation
powershell -ExecutionPolicy Bypass -File factory/isolation/network.ps1 -Action create
powershell -ExecutionPolicy Bypass -File factory/isolation/run-gateway.ps1
```

Create each task as a direct child of `factory/isolation/tasks`, then start
the local agent:

```powershell
New-Item -ItemType Directory factory/isolation/tasks/task-001
powershell -ExecutionPolicy Bypass -File factory/isolation/run-agent.ps1 -TaskDirectory factory/isolation/tasks/task-001 -Prompt "Implement the approved task and return the required JSON response."
```

`run-agent.ps1` rejects the task root, paths outside it, non-direct children,
repository and home roots, Git metadata, symlinks, junctions, and any reparse
point in the task tree. The controlled task root is ignored by Git.

The agent exposes only `list_files`, `read_file`, `write_file`, `replace_text`, and
`finish_task`. File paths must be relative to `/workspace`; path traversal,
absolute paths, symlinks, non-regular files, and files over 256 KiB are denied.
It has no shell, Git, or general network tool. Production runner tasks allow
24 tool calls, up to the runner's 30-minute task deadline, 48,000 characters
of bounded context, and 256 KiB per file. The agent retains task instructions, prunes older complete tool-call/result pairs, and caps large tool results. Its final `finish_task` call
returns the `done`, `question`, or `stuck` response with `summary`, `question`,
and `tests` fields.

## Gateway and network policy

The gateway accepts only `GET /v1/models` and `POST /v1/responses`. It advertises
only `barca-qwen3:latest`, rejects other models and API paths, and forwards to
the constant upstream `http://host.docker.internal:11434/v1/responses`. It
does not accept an upstream URL from environment variables or requests. It
rejects redirects. Responses are relayed as HTTP chunked data as they arrive;
the gateway does not read the full upstream response before sending the first
downstream event.

The agent is attached only to the internal `barca-agent-isolated` Docker
network. The gateway is its sole peer and is also connected to Docker's standard
bridge so it can reach host Ollama. Do not attach other containers to the
isolated network. The agent bind does not include credentials, Git metadata,
host home directories, the Docker socket, or the repository root. Existing n8n
and PropertyScout networks are not changed.

## Automated checks

Run the gateway, tool, and task-path tests:

```powershell
python -m unittest discover -s factory/isolation -p 'test_*.py' -v
node factory/isolation/test-agent.js
powershell -NoProfile -ExecutionPolicy Bypass -File factory/isolation/test-workspace-policy.ps1
```

The Python tests cover gateway streaming, endpoint and model allowlisting,
fixed upstream, and redirect rejection. `test-agent.js` exercises permitted
listing, reading, creating and editing, and rejects traversal, absolute paths,
symlinks, unknown tools, and invalid schema data. Workspace tests cover
protected roots, nested paths, Git metadata, and junctions. Creating a Windows
symbolic-link fixture in the host policy test may require administrator
privilege; the agent tool tests use the available Node symlink support.

Run one end-to-end Docker acceptance task with:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File factory/isolation/test-local-agent.ps1
```

It asks the model to edit a seeded JavaScript file, create another JavaScript
file, read both back through tools, and return the structured result. The test
independently checks exact file contents on the host bind and validates the
response schema. It retains its task directory for inspection.

## Results on this machine

- Gateway tests: 5 passed, including a streaming test that reads the first
  event before the upstream stream is released, and a redirect test that
  confirms the redirected server received no request.
- Workspace tests: valid dedicated paths passed; repository/home roots, the
  controlled root, nested paths, Git metadata, and junctions were rejected.
  The symbolic-link fixture was skipped because Windows denied link creation
  without administrator privilege.
- Agent tool tests in Docker: passed list/read, create/edit, traversal and
  absolute-path denial, unknown-tool denial, finish response schema, and
  symlink file/directory denial, precise text replacement, and bounded history. These ran in the Linux container, where the
  symlink fixtures were available.
- Local-agent Docker acceptance: passed using the existing gateway and
  `barca-qwen3:latest`. Model-generated tool calls edited `edit-me.js` to
  `module.exports = { isolation: true };`, created `created.js` as
  `module.exports = { createdByAgent: true };`, read both back, then returned
  a valid `done` response with summary, empty question, and two test entries.
  The host acceptance script independently verified both exact file contents
  and the response fields. The task directory is retained under `tasks/`.
- Network checks from an agent-network container: external IP access returned
  `ENETUNREACH`; external and GitHub DNS, `host.docker.internal`, and n8n name
  resolution returned `EAI_AGAIN`. Direct host bridge attempts to Ollama port
  11434 and runner port 3001 returned `ENETUNREACH`.
- The earlier Codex CLI acceptance failed because the local model did not
  reliably emit command execution. The minimal agent replaces that path. One
  actual Docker task succeeded; avoid repeating expensive model tests unless
  the agent or model protocol changes. API-only function-call checks are not a
  substitute for the Docker acceptance test.

- Production end-to-end issue #48 completed through n8n with PR #49 and six passing trusted application tests. All 28 runner regression tests passed after synchronization with main. The Advanced implementation was merged in PR #50.

The gateway process can reach the host Ollama endpoint and, as a member of the
standard bridge, may have general outbound network reachability. The agent has
no route to that bridge. The host firewall should still limit Ollama ingress
to Docker Desktop. This does not isolate a compromised Docker daemon or host.
The model may still return malformed calls or stop early; the loop reports a
structured `stuck` result in that case. The agent has no durable memory and
does not run project test commands because arbitrary shell execution is
intentionally absent. Git and GitHub operations remain the responsibility of
the trusted host runner.
