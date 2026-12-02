# Start Task evaluation

**Workflow:** [02 — Start Task](../factory/workflows/02-start-task.json)

## Manual tests

| Scenario | Reported outcome |
|---|---|
| No approved issues | Execution stops after Get Approved Issues. |
| Owner approves Issue #2 | Approved changes to Building. |
| Repeat execution | Building issue is not processed again. |

The owner reported successful manual tests. The exported filter checks issue ownership and excludes pull requests; separate negative tests for these conditions have not yet been demonstrated.

## Limitations

The workflow replaces the existing labels with Building. It does not launch a coding agent, handle pagination or guarantee concurrency safety. Basic A requires manual coding-agent handoff on branch issue-N; that handoff remains to be tested. The annotated export has not been re-imported or executed here. Credentials and instance metadata were removed before publication.
