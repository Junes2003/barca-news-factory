# Track PR evaluation

Manual tests on 2 December 2026, using the original 14-node workflow. Export adds five Danish sticky notes; runtime parameters and connections are unchanged.

| Scenario | Observed result |
|---|---|
| Unrelated PRs | Filtered out |
| Merged PR #19, issue #2 | Done label confirmed; issue stayed open |
| Repeat run after Done | User confirmed stop at Check Linked Issue |
| Open PR #20, issue #5 | Your QA label confirmed before merge |
| Merged PR #20, issue #5 | Closed and Done confirmed; both completion branches can apply |
| Closed test issue #21 without PR | Stuck → Done confirmed; screenshot shows closed-issue branch executed |

## App runs (Basic A)

| Issue | PR | Agent time | Outcome |
|---|---|---|---|
| [#2](https://github.com/Junes2003/barca-news-factory/issues/2) | [#19](https://github.com/Junes2003/barca-news-factory/pull/19) | 4m 50s + 1m 2s = 5m 52s | Homepage, mobile overflow correction after human review |
| [#5](https://github.com/Junes2003/barca-news-factory/issues/5) | [#20](https://github.com/Junes2003/barca-news-factory/pull/20) | 3m 11s | Article details, no further corrections requested |

Total agent time: 9m 3s. Codex lacked a browser in both sessions; human visual checks supplied evidence. Full interaction test results are not independently confirmed. Test issue #21 does not count as an app run.

## Limitations and next steps

- Polls only the first 100 PRs and closed issues; pagination, HTTP failure handling and overlapping runs remain to be tested.
- Status PATCH replaces labels; assumes one lifecycle label per issue.
- Multiple or older PRs for the same issue branch may require deduplication and additional safeguards.
- Closed unmerged PR alone does not finish an open issue. No automatic merge.
- Repeat test for closed-issue branch, owner-requested revisions, single-active-task enforcement in Workflow 02 and sanitized export re-import remain to be verified.
- Credentials and instance metadata removed; configure GitHub issue write and PR read permissions after import. Workflow inactive by default.
