# Advanced – arkitektur

I Basic B kørte Codex CLI direkte på min computer. I Advanced har jeg flyttet coding agenten og de uafhængige app-tests ind i hver sin Docker-container. Formålet er at begrænse agentens adgang uden at ændre den eksisterende proces i n8n.

```mermaid
flowchart TD
    O[Ejer: godkendelse og manuel QA] <--> G[GitHub: issues, labels og PR]
    G <--> N[n8n: Refine, Start og Track]
    N -->|Refinement| L[Ollama: Llama 3.2]
    N <-->|HTTP: task og status| R[Node.js runner på værten]
    R -->|Kopi af app-filer og opgave| A
    subgraph NET[Lukket Docker-netværk]
        A[Lokal coding agent] <-->|Modelkald| M[Begrænset modelgateway]
    end
    M <-->|Kun godkendt model-API| Q[Ollama: Qwen3 på værten]
    A -->|Ændringer og struktureret svar| R
    R -->|Valideret app-kopi og faste tests| V
    subgraph TEST[Separat Docker-container uden netværk]
        V[Uafhængige app-tests]
    end
    V -->|Testresultat| R
    R -->|Kun efter bestået verifikation: commit, push og PR| G
```

## Sikkerhed

- Agenten får en separat kopi af `app/`, ikke hele repositoryet eller GitHub-tokenet.
- Agenten har fire værktøjer: `list_files`, `read_file`, `write_file` og `finish_task`. Den har ingen shell- eller Git-værktøjer.
- Modelgatewayen begrænser adgangen til den lokale model `barca-qwen3:latest`. Direkte adgang til internet, GitHub og øvrige tjenester er blevet afvist i netværkstests.
- Runneren kontrollerer ændringer og SHA-256-hashes. De faste app-tests køres i en separat container uden netværk eller skrivbare host-mounts.
- Runneren håndterer Git-operationer og stopper opgaven ved fejl. Jeg godkender og merger stadig pull requests manuelt.

## Status pr. 15. december 2026

Den nye løsning er implementeret på den lokale Advanced-branch. De 28 regressionstests er bestået. Issue [#44](https://github.com/Junes2003/barca-news-factory/issues/44) har demonstreret automatisk start af Docker-agenten og overgang til Stuck ved fejl. Den fulde vellykkede kørsel fra issue til PR er endnu ikke bekræftet. Lokal inferens er langsom, og worktrees fra fejlede kørsler kan kræve manuel oprydning. Automatisk oprydning efter et pludseligt runner-nedbrud og GitHub-labelen Flagged mangler.

Se også [den tidligere Basic B-arkitektur](architecture.md) og [Basic B-evalueringen](basic-b-evaluation.md).
