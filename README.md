# Barça News Factory

An individual exam project: a human-controlled software factory that turns GitHub issues into reviewed pull requests. Barça News is an unofficial FC Barcelona fan-news website used to evaluate the factory.

## Project status

| Component | Status |
|---|---|
| 01 — Refine Task | Implemented; manually tested |
| 02 — Start Task | Implemented; sequential single-task tests passed |
| 03 — Track PR | Implemented; main manual tests passed |
| Basic B runner | Planned |
| Advanced verification and isolation | Planned |
| Five completed issue-to-PR runs | 2 of 5 completed (Basic A) |

## Repository guide

| Location | Purpose |
|---|---|
| [app/](app/) | Website built through the factory |
| [factory/workflows/](factory/workflows/) | Importable n8n workflows and setup |
| [factory/runner/](factory/runner/) | Future Basic B runner |
| [factory/prompts/](factory/prompts/) | Specification template and actual AI prompts |
| [docs/architecture.md](docs/architecture.md) | Factory architecture |
| [docs/refinement-evaluation.md](docs/refinement-evaluation.md) | Refinement experiments, tests and limitations |
| [docs/start-task-evaluation.md](docs/start-task-evaluation.md) | Start Task tests and limitations |
| [docs/track-pr-evaluation.md](docs/track-pr-evaluation.md) | Track PR tests and first two app runs |
| [docs/roadmap.md](docs/roadmap.md) | Project plan |

## How the factory works

Ideas → Refining → Ready for approval → Approved → Building → Your QA → Done.

Only the owner approves tasks and merges pull requests. The manually started coding agent works on branch `issue-N`. Waiting for you and Stuck handle questions and failures during building.

## Getting started

Start with the [Workflow 01 setup guide](factory/workflows/README.md). The exported workflow is inactive by default. Configure your own GitHub and Ollama credentials in n8n before testing.

Never commit credentials, API keys or real .env files. Use fictional sample news or properly licensed content. Refinement tests alone do not count as completed issue-to-PR runs.
