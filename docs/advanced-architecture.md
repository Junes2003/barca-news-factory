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
    R -->|Beståede tests: push og PR| G
```

## Hvordan fungerer det?

- n8n sender den godkendte opgave til runneren.
- Agenten ændrer kun en kopi af app-filerne og bruger Qwen3 gennem modelgatewayen.
- Runneren kontrollerer ændringerne og kører tests i en separat container.
- Agenten har ikke adgang til GitHub-tokenet. Jeg godkender og merger selv PR'en.

## Status

28 automatiske tests er bestået. Den fulde kørsel af [issue #44](https://github.com/Junes2003/barca-news-factory/issues/44) er endnu ikke bekræftet. Lokal AI er langsom, fejlede worktrees og containere efter nedbrud kan kræve manuel oprydning, og Flagged-label mangler.

[Tidligere Basic B-arkitektur](architecture.md)
