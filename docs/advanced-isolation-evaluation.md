# Advanced – Docker-isolation

Jeg har flyttet coding agenten og app-testene ind i hver sin Docker-container. Agenten bruger Qwen3 lokalt gennem en begrænset modelgateway.

## Testresultater

- Agenten kunne oprette og redigere filer i en separat Docker-test.
- Direkte adgang til GitHub, internet, n8n og runneren blev afvist i netværkstests.
- Alle 28 regressionstests bestod efter ændringen af HTTP-klienten.
- Issue [#44](https://github.com/Junes2003/barca-news-factory/issues/44) blev startet automatisk, men endte i Stuck uden en PR.

## Hvad gik galt?

Første forsøg på #44 stoppede med `fetch failed`. Jeg skiftede HTTP-klienten fra fetch til http.request. Andet forsøg blev stoppet af en eksisterende worktree, som jeg fjernede manuelt. Tredje forsøg stoppede ved agentens kontekstgrænse, selv om modelkaldene lykkedes.

Jeg valgte derfor en mindre opgave, [#45 – Back to top](https://github.com/Junes2003/barca-news-factory/issues/45), som kun kræver ændringer i én HTML-fil. Resultatet af denne kørsel mangler endnu.

## Begrænsninger

Den lokale model arbejder langsomt og har begrænset kontekst. Fejlede worktrees og containere efter et pludseligt nedbrud kan kræve manuel oprydning. Flagged-label mangler stadig.

[Arkitektur](advanced-architecture.md)
