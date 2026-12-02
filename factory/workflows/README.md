# n8n workflows

| Workflow | Purpose |
|---|---|
| [01-refine-task.json](01-refine-task.json) | Initial refinement, owner clarifications and AI error recovery |
| 02 — Start Task | Planned |
| 03 — Track PR | Planned |

## Import and configure

1. Import the JSON into n8n using Import from File.
2. Select your own GitHub API credential in every HTTP Request node (issue read/write access for this repository).
3. Select your Ollama credential in both model nodes. Ensure `llama3.2:latest` is available and reachable from n8n.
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
