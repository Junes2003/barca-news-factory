# Advanced – Docker-isolation

Jeg har flyttet coding agenten og app-testene ind i hver sin Docker-container. Agenten bruger Qwen3 lokalt gennem en begrænset modelgateway.

## Testresultater

- Agenten kunne oprette og redigere filer i en separat Docker-test.
- Direkte adgang til GitHub, internet, n8n og runneren blev afvist i netværkstests.
- Alle 28 regressionstests bestod efter de seneste rettelser.

## Issue #44 – Sortering

Første forsøg stoppede med `fetch failed`. Jeg skiftede HTTP-klienten til http.request. Andet forsøg blev stoppet af en eksisterende worktree, som jeg fjernede manuelt. Tredje forsøg stoppede ved kontekstgrænsen. Jeg lukkede derfor [#44](https://github.com/Junes2003/barca-news-factory/issues/44) uden en PR.

## Issue #45 – Back to top

Ved første forsøg meldte agenten `done`, men havde ikke ændret nogen filer. De seks uafhængige app-tests bestod, fordi den eksisterende app stadig fungerede. Runneren stoppede opgaven med `No changes to commit`, satte status til Stuck og oprettede ingen PR.

[Screenshot af fejlhåndteringen](images/advanced-isolation-no-changes.png)

Jeg tilføjede derefter en kontrol af filernes indhold (SHA-256) i agenten. Hvis agenten melder done uden faktiske ændringer, får den besked på at fortsætte. Runnerens egen kontrol er bevaret. Alle 28 regressionstests bestod igen, men den nye kontrol mangler stadig at blive bekræftet i en rigtig agentkørsel.

[Issue #45](https://github.com/Junes2003/barca-news-factory/issues/45)

## Begrænsninger

Den lokale model arbejder langsomt og har begrænset kontekst. Beståede regressionstests beviser ikke alene, at en ny funktion er implementeret korrekt. Fejlede worktrees og containere efter nedbrud kan kræve manuel oprydning. Flagged-label mangler stadig.

[Arkitektur](advanced-architecture.md)
