# Start Task evaluation

**Workflow:** [02 — Start Task](../factory/workflows/02-start-task.json)

## Manual tests

| Scenario | Observed outcome |
|---|---|
| No approved issues | Execution stops without a status update. |
| Owner approves Issue #2 | Approved changes to Building. |
| Repeat execution | Building issue is not processed again. |
| Two approved test issues #23 and #24 | #24 moved to Building; #23 remained Approved. |
| Repeat with #24 active | Both labels unchanged; no second task started. |
| #24 manually closed and marked Done | Next run moved #23 to Building. |

The final three results were checked directly on GitHub on 2 December 2026. Both test issues were manually closed and marked Done after testing; neither counts as an app run. Manual agent handoff was demonstrated with app issues #2 and #5.

## Single-task guard

The seven operational nodes check open issues for owner-created, non-PR tasks labelled Building, Waiting for you or Stuck. When any exists, the code node returns no items. Otherwise, approved issues are fetched, filtered by owner and issue type, and limited to the first item before the Building update. Your QA does not block a new implementation. The active-issue request uses Always Output Data so an empty result can reach the code node.

## Limitations

- Sequential manual tests passed; simultaneous executions can still race. This is not an atomic lock.
- The active-issue query reads only the first 100 open issues, and the Approved query has no pagination.
- Waiting for you and Stuck blocking, separate negative owner/PR cases and empty-repository behaviour have not been independently tested.
- The status update replaces labels; assumes one lifecycle label per issue.
- Coding-agent handoff remains manual at Basic A.
- Credentials and instance metadata were removed. The export adds five Danish sticky notes; runtime parameters and connections are unchanged from the supplied export. Re-import has not been tested.
