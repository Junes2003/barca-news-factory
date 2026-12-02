# n8n workflows

| Workflow | Purpose |
|---|---|
| [01-refine-task.json](01-refine-task.json) | Initial refinement, owner clarifications and AI error recovery |
| [02-start-task.json](02-start-task.json) | Active-task guard, approved issue filtering and Building transition |
| [03-track-pr.json](03-track-pr.json) | Track open and merged PRs and closed issues |

## Import and configure

1. Import the JSON into n8n using Import from File.
2. Select your own GitHub API credential in every HTTP Request node (issue read/write and pull request read access for this repository).
3. For Workflow 01, select your Ollama credential in both model nodes. Ensure `llama3.2:latest` is available and reachable from n8n.
4. Keep the workflow inactive during manual tests. It is configured to run every two minutes when enabled.

The export targets `Junes2003/barca-news-factory` and owner `Junes2003`. Adapt repository URLs, owner checks and the legacy first-comment ID if reusing it elsewhere. Credential bindings and instance metadata were removed; reconnect them before running. Node parameters and connections otherwise match the tested export.

## Workflow 01

```mermaid
flowchart TD
    T[Schedule Trigger] --> I[Get Ideas]
    I --> O[Check Issue Owner]
    O --> R[Set Refining]
    R --> A[AI Refinement]
    A -->|Success| P[Post Specification]
    P --> Q[Ready for approval]
    A -->|Error| E[Reset to Ideas]
    T --> G[Get Ready Issues]
    G --> C[Get Comments]
    C --> D[Detect Owner Reply]
    D -->|New reply| RR[Set Refining Again]
    RR --> AR[AI Re-Refinement]
    AR -->|Success| UP[Post Updated Specification]
    UP --> Q
    AR -->|Error| RE[Reset to Ready for approval]
```

With no new owner reply, the reply branch stops. Both LLM chains retry failures with a five-second delay and route caught errors to their reset nodes. Neither branch approves tasks.

## Manual verification

- New Ideas issue: verify specification and Ready for approval label.
- New owner clarification: verify updated specification preserves applicable requirements.
- No new comment: verify no duplicate specification.
- Invalid model: verify reset branch, then restore the working model and retry.

See [evaluation and limitations](../../docs/refinement-evaluation.md) before activating. HTTP errors, interruptions, pagination and multi-issue safety still need additional work. Re-import the sanitized export and reconnect credentials before treating it as deployment-ready.

## Workflow 02

```mermaid
flowchart LR
    T[Schedule Trigger] --> A[Get Active Issues]
    A --> C[Check Active Tasks]
    C -->|No active task| G[Get Approved Issues]
    G --> F[Check Issue Owner]
    F --> L[Select One Issue]
    L --> B[Set Building]
```

The export includes seven operational nodes and five Danish sticky notes. Only one approved, owner-created issue (not a PR) proceeds to Building per run, provided no open owner task is Building, Waiting for you or Stuck. Sequential tests passed; pagination and concurrent execution safety remain unresolved. Basic A requires manual coding-agent handoff. See [Start Task evaluation](../../docs/start-task-evaluation.md) for the manual tests and limitations.

## Workflow 03

```mermaid
flowchart TD
    T[Schedule Trigger] --> P[Get Pull Requests]
    P --> F[Filter Factory PRs]
    F --> N[Extract Issue Number]
    N --> I[Get Linked Issue]
    I --> C[Check Linked Issue]
    C --> D[Get PR Details]
    D --> M{Check If Merged}
    M -->|True| DONE[Set Done]
    M -->|False| O{Check If Open}
    O -->|True| QA[Set Your QA]
    T --> G[Get Closed Issues]
    G --> CF[Filter Closed Issues]
    CF --> CD[Set Closed Issue Done]
```

The export contains 14 operational nodes and five Danish sticky notes. It does not merge PRs. See [Track PR evaluation](../../docs/track-pr-evaluation.md) for observed tests and limitations. Reconnect credentials and test the imported copy before activation.
