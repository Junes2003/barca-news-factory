# Barça News Factory

Et individuelt eksamensprojekt: en menneskestyret softwarefabrik, der omsætter GitHub-issues til pull requests, som ejeren gennemgår. Barça News er et uofficielt fan-website om FC Barcelona.

## Status

| Del | Status |
|---|---|
| Workflow 01 – raffinering | Implementeret; manuelle test beskrevet |
| Workflow 02 – opgavestart | Integreret med runner; automatiske tests beskrevet |
| Workflow 03 – PR og runnerstatus | Integreret; automatiske tests beskrevet |
| Basic B – lokal runner | Implementeret; se [runnervejledningen](factory/runner/README.md) og [testoversigten](docs/basic-b-evaluation.md) |
| Advanced – uafhængig verifikation | Implementeret og testet; se [evalueringen](docs/advanced-verification-evaluation.md) |
| Docker-isolation | Ikke implementeret; host-baseret verifikation er ikke en sikkerhedssandbox |
| App-issues løst fra start til PR | 2 af 5; Basic B-integrationstests tæller ikke som app-runs |

## Sådan arbejder fabrikken

Ejeren opretter et issue. Workflow 01 laver et forslag til specifikation, som ejeren kan kommentere og godkende. Workflow 02 sender ét godkendt issue ad gangen til runneren. Runneren opretter en worktree og branchen `issue-N`, starter Codex, kontrollerer ændringerne, committer og pusher kun ændringer i `app/` og opretter eller genbruger en pull request. Workflow 03 følger runnerstatus og pull requesten.

En agent kan bede om afklaring. Issue får status `Waiting for you`; et nyt ejersvar genoptager opgaven automatisk. Fejl og timeout giver `Stuck`. Ejeren gennemgår og merger selv pull requesten. Fabrikken merger aldrig automatisk.

## Kom i gang

1. Importér og konfigurer de tre inaktive workflows efter [workflowvejledningen](factory/workflows/README.md).
2. Installér og start den lokale runner efter [runnervejledningen](factory/runner/README.md).
3. Gennemgå [arkitekturen](docs/architecture.md), [roadmap](docs/roadmap.md) og [Basic B-testene](docs/basic-b-evaluation.md).
4. Læs [evalueringen af uafhængig verifikation](docs/advanced-verification-evaluation.md).

Brug aldrig rigtige tokens i Git eller dokumentation. `.env` er lokal og ignoreret af Git; `.env.example` indeholder kun en falsk pladsholder. Brug fiktive nyheder eller indhold med passende licens.
