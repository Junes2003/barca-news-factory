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
- Agenten kan bruge `replace_text` til små, præcise ændringer frem for at omskrive hele filer. Værktøjet kræver ét entydigt tekstmatch og bruger de eksisterende filkontroller.
- Agenten kontrollerer, om filerne faktisk er ændret, før den accepterer done.
- Runneren kontrollerer selv ændringerne og kører tests i en separat container.
- Agenten har ikke adgang til GitHub-tokenet. Jeg godkender og merger selv PR'en.

## Status

28 automatiske regressionstests er bestået efter tilføjelsen af `replace_text`. Agentens separate Docker-tests af værktøjet, afgrænset samtalehistorik og adgangsbegrænsningerne er også bestået. Issue #45 viste, at runneren afviser et resultat uden kodeændringer, selv når alle seks app-tests består. Docker-agenten gennemførte senere det tekniske flow på #45 og oprettede PR #47 med seks beståede app-tests. Manuel QA afviste dog et dubletlink, og PR'en blev lukket uden merge. Issue #48 gennemførte derefter med korrekte ændringer, seks beståede app-tests og en automatisk oprettet [PR #49](https://github.com/Junes2003/barca-news-factory/pull/49), som er merget efter godkendelse. Advanced-koden er merget via [PR #50](https://github.com/Junes2003/barca-news-factory/pull/50) efter 28/28 beståede regressionstests. Flagged er implementeret, og PR-kontrollen er testet på [#46](https://github.com/Junes2003/barca-news-factory/pull/46).

[Evaluering af Docker-isolation](advanced-isolation-evaluation.md) · [Tidligere Basic B-arkitektur](architecture.md)
