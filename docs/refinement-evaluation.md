# AI refinement evaluation

**Period:** 25 November – 2 December 2026  
**Model:** Ollama (`llama3.2:latest`)  
**Workflow:** [01 – Refine Task](../factory/workflows/01-refine-task.json)  
**Cases:** [Issue #2 — Homepage](https://github.com/Junes2003/barca-news-factory/issues/2), [Issue #5 — Article details](https://github.com/Junes2003/barca-news-factory/issues/5)

## 1. Prompt experiments

The original homepage issue requested FC Barcelona colors, navigation and a latest news section.

| Test | Observed result |
|---|---|
| Initial refinement | Invented an existing CMS, database, logo and brand guidelines; added a minimum article count. |
| Revised initial refinement | Project-from-scratch context removed the infrastructure assumptions and encouraged local sample data. Some criteria remained vague. |
| First re-refinement | Included most owner clarifications but omitted HTML, CSS and JavaScript. Invented a three-second loading target and article dates. |
| Revised re-refinement | Preserved the technology requirements and improved structure, but retained the loading target and introduced images, article count and other unrequested details. |
| Clarification history test | Retained earlier technology, data, color, layout and testing requirements and added the new minimum of three articles. Some negative constraints were still imprecise. |

The initial prompt was extended to prohibit assumptions about existing infrastructure. The re-refinement prompt was extended to preserve explicit requirements and avoid invented features or performance targets. The final version includes earlier and latest owner clarifications, with explicit precedence for newer requirements. See the [actual exported prompts](../factory/prompts/refinement-prompt.md); earlier experiments remain in Git history.

Example evidence: [initial specification](https://github.com/Junes2003/barca-news-factory/issues/2#issuecomment-7160463709), [owner clarification](https://github.com/Junes2003/barca-news-factory/issues/2#issuecomment-7161095003), [updated specification](https://github.com/Junes2003/barca-news-factory/issues/2#issuecomment-7161454619).

## 2. Workflow tests

Manual tests were performed in n8n; the owner supplied execution screenshots, outputs and recovery confirmations.

| Test | Observed outcome |
|---|---|
| New issue refinement | Specification posted and status changed to Ready for approval. |
| Owner reply | New comment detected; issue returned to Refining, updated specification posted and status restored. |
| No new owner reply | Execution stopped at Detect Owner Reply; no additional specification generated. |
| Previous clarifications | A short new request for at least three articles retained earlier requirements. |
| Re-refinement model failure | Invalid model name triggered retries and error output; reset node returned the issue to Ready for approval. Restoring the model allowed another successful run. |
| Initial model failure | Invalid model name triggered retries and error output; reset node returned Issue #5 to Ideas. The owner reported successful operation after restoring the model. |

An earlier interrupted manual execution left an issue on Refining. Manual label recovery was needed. Model-error branches now handle caught AI failures, but do not recover from all interruptions.

## 3. Evaluation and limitations

Prompt changes improved requirement coverage, but the model still introduced unsupported details. The latest history test contained an ambiguous negative article-count constraint despite adding the new minimum. Human review remains essential.

The AI marker distinguishes specification comments from human replies on the same account. The first unmarked specification is recognized by its known comment ID. The current workflow does not paginate GitHub results, explicitly exclude PRs, independently verify issue ownership in the reply branch, preserve unrelated labels, or recover all HTTP failures and process shutdowns. Concurrent and multi-issue processing, persistent failures and automatic scheduling require further validation.

These are qualitative manual tests, not a controlled benchmark. No completed coding-agent issue-to-PR run is claimed. The exported workflow has been statically checked and stripped of instance-specific credentials, but re-import has not been tested here.
