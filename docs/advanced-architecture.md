# Advanced – arkitektur

I Basic B kørte Codex direkte på min computer. I Advanced har jeg flyttet agenten og app-testene ind i hver sin Docker-container for at gøre processen mere sikker.

```mermaid
flowchart TD
    G[GitHub: issues og PR] <--> N[n8n: styrer opgaver]
    N <--> R[Runner: starter og kontrollerer opgaver]
    subgraph D[Lukket Docker-netværk]
        A[Coding agent] <--> M[Modelgateway]
    end
    R <-->|App-filer og ændringer| A
    M <--> Q[Ollama / Qwen3 på værten]
    R <-->|Testresultat| T[Separat testcontainer uden netværk]
    R -->|Godkendte ændringer og beståede tests: push og PR| G
```

## Hvordan fungerer det?

- n8n sender den godkendte opgave til runneren.
- Agenten ændrer kun en kopi af app-filerne og bruger Qwen3 gennem modelgatewayen.
- Agenten kontrollerer, om filerne faktisk er ændret, før den accepterer done.
- Runneren kontrollerer selv ændringerne og kører tests i en separat container.
- Agenten har ikke adgang til GitHub-tokenet. Jeg godkender og merger selv PR'en.

## Status

28 automatiske regressionstests er bestået. Issue #45 viste, at runneren afviser et resultat uden kodeændringer, selv når alle seks app-tests består. En vellykket fuld kørsel med Docker-agenten mangler stadig, ligesom Flagged-label og merge af Advanced-koden.

[Evaluering af Docker-isolation](advanced-isolation-evaluation.md) · [Tidligere Basic B-arkitektur](architecture.md)
