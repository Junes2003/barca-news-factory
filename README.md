# Barça News Factory

Mit individuelle eksamensprojekt om AI og automatisering. Jeg har bygget en software factory, der omsætter GitHub-issues til pull requests. Som case bruger jeg en uofficiel nyhedshjemmeside om FC Barcelona.

## Hvordan fungerer det?

1. Jeg opretter et issue på GitHub.
2. n8n omskriver idéen til en specifikation.
3. Jeg godkender opgaven.
4. Runneren starter agenten og kontrollerer ændringerne.
5. Hvis verifikationen består, oprettes en pull request, som jeg selv gennemgår og merger.

Ved spørgsmål eller fejl bliver opgaven markeret som Waiting for you eller Stuck. Der merges aldrig automatisk.

## Status

| Del | Status |
|---|---|
| Basic A | Implementeret og afprøvet |
| Basic B | Implementeret og afprøvet |
| Advanced – uafhængig verifikation | Implementeret og testet |
| Advanced – Docker-isolation | Implementeret og merget ([PR #50](https://github.com/Junes2003/barca-news-factory/pull/50)); end-to-end-flow bestået på #48 |
| Flagged-label | Implementeret; separat PR-test bestået ([#46](https://github.com/Junes2003/barca-news-factory/pull/46)) |
| Gennemførte app-opgaver | 5 af 5 |

Runneren på `main` bruger nu en lokal Qwen3-agent i Docker, en begrænset modelgateway og en separat testcontainer. Agenten understøtter `replace_text` og afgrænset samtalehistorik. De 28 regressionstests bestod efter synkronisering med main. Den fulde Flagged-integration gennem n8n er ikke afprøvet.

## App-opgaver

| Issue | Funktion | Resultat |
|---|---|---|
| [#2](https://github.com/Junes2003/barca-news-factory/issues/2) | Forside | [PR #19](https://github.com/Junes2003/barca-news-factory/pull/19) |
| [#5](https://github.com/Junes2003/barca-news-factory/issues/5) | Artikelvisning | [PR #20](https://github.com/Junes2003/barca-news-factory/pull/20) |
| [#26](https://github.com/Junes2003/barca-news-factory/issues/26) | Kategorifilter | [PR #27](https://github.com/Junes2003/barca-news-factory/pull/27) |
| [#33](https://github.com/Junes2003/barca-news-factory/issues/33) | Søgning | [PR #34](https://github.com/Junes2003/barca-news-factory/pull/34) |
| [#45](https://github.com/Junes2003/barca-news-factory/issues/45) | Back to top | Automatisk PR #47 oprettet, afvist ved manuel QA |
| [#48](https://github.com/Junes2003/barca-news-factory/issues/48) | Ret eksisterende Back to top-link | [PR #49](https://github.com/Junes2003/barca-news-factory/pull/49) – merget |

Sorteringsopgaven [#44](https://github.com/Junes2003/barca-news-factory/issues/44) blev lukket uden implementering og bruges i evalueringen.

## Dokumentation

- [Basic B – arkitektur](docs/architecture.md)
- [Advanced – arkitektur](docs/advanced-architecture.md)
- [Specifikationsskabelon](factory/prompts/specification-template.md)
- [AI-prompt](factory/prompts/refinement-prompt.md)
- [Basic B – evaluering](docs/basic-b-evaluation.md)
- [Uafhængig verifikation](docs/advanced-verification-evaluation.md)
- [Docker-isolation – evaluering](docs/advanced-isolation-evaluation.md)
- [Roadmap](docs/roadmap.md)

## Kom i gang

Åbn `app/index.html` i en browser for at se hjemmesiden.

For at køre factoryen på main:

1. Følg [workflowvejledningen](factory/workflows/README.md) for at importere og konfigurere n8n.
2. Klargør lokal Ollama, modelgateway og Docker-agent efter [isolationsvejledningen](factory/isolation/README.md).
3. Følg [runnervejledningen](factory/runner/README.md) for at starte runneren.
4. Opret et issue og godkend specifikationen.

Tokens og credentials skal holdes lokalt og må ikke lægges på GitHub.
