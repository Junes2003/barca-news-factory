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

Ved andet forsøg stoppede agenten med HTTP 502. Ollama-loggen viste HTTP 500 efter præcis 10 minutter. Ingen PR blev oprettet.

### Nyt redigeringsværktøj – 16. december 2026

Jeg tilføjede `replace_text`, så agenten kan ændre en lille del af en eksisterende fil uden at skrive hele filen igen. Værktøjet kræver, at den gamle tekst findes præcis én gang. Det afviser manglende eller tvetydige tekstmatches og ændringer uden effekt. Det bruger de eksisterende læse- og skrivekontroller, så arbejdsområdets sikkerhedsgrænser bevares.

Efter ændringen genbyggede jeg Docker-imaget. Agentens egne tests bestod, herunder tekstudskiftning, afvisning af ugyldige ændringer, stioverskridelse og symlinks. Runnerens regressionstests bestod også: **28/28, 0 fejl**.

Jeg startede issue #45 igen gennem n8n med den opdaterede agent. Formålet er at undersøge, om mindre redigeringer reducerer køretid og kontekstforbrug. Forsøget stoppede ved kontekstgrænsen efter cirka 12 minutter. Jeg tilføjede derefter afgrænset samtalehistorik, som bevarer opgaveinstruktionerne og komplette nyere værktøjskald, men fjerner ældre historik og begrænser store værktøjsresultater. Docker-agentens nye test bestod, og runnerens 28 tests bestod igen.

### Gennemført Advanced-flow

Den næste kørsel gennemførte på cirka 14 minutter. Agenten ændrede `app/index.html`, de seks uafhængige app-tests bestod, og runneren oprettede automatisk [PR #47](https://github.com/Junes2003/barca-news-factory/pull/47). Ingen beskyttede filer blev ændret.

Ved manuel gennemgang opdagede jeg dog et dubletlink i footeren. PR #47 blev lukket uden merge: de generelle tests havde ikke fanget denne fejl. Den femte app-opgave var derfor endnu ikke godkendt. [Issue #48](https://github.com/Junes2003/barca-news-factory/issues/48) beskriver en konkret forbedring af det eksisterende link.

[Screenshot af gennemførelsen](images/advanced-isolation-completed.png) · [Screenshot af verifikationen](images/advanced-isolation-verification.png)

[Issue #45](https://github.com/Junes2003/barca-news-factory/issues/45)

## Issue #48 – Godkendt ændring

Den nye, mere præcise opgave gennemførte efter cirka 21 minutter. Runneren oprettede automatisk [PR #49](https://github.com/Junes2003/barca-news-factory/pull/49) med 6/6 beståede uafhængige app-tests og ingen ændringer i eksisterende tests eller .github. Kodegennemgangen bekræftede, at headeren fik `id="top"`, og det ene eksisterende Back to top-link blev ændret til `href="#top"`. Ingen andre filer blev ændret. PR'en blev merget efter godkendelse. En særskilt visuel browsertest er ikke dokumenteret her.

Dette er den femte gennemførte app-opgave. Advanced-runneren blev derefter testet igen efter synkronisering med main: **28/28 bestod, 0 fejl** (30,6 sekunder). Koden blev merget via [PR #50](https://github.com/Junes2003/barca-news-factory/pull/50).

## Begrænsninger

Den lokale model arbejder langsomt og har begrænset kontekst. Beståede regressionstests beviser ikke alene, at en ny funktion er implementeret korrekt. Fejlede worktrees og containere efter nedbrud kan kræve manuel oprydning. Den fulde Flagged-integration gennem n8n er endnu ikke testet.

[Arkitektur](advanced-architecture.md)

## Flagged – praktisk test

Jeg testede kontrollen på [PR #46](https://github.com/Junes2003/barca-news-factory/pull/46), hvor kun en kommentar i en eksisterende testfil blev tilføjet. Kontrollen tilføjede automatisk Flagged og en sikkerhedsadvarsel. Alle 28 regressionstests bestod. Test-PR'en blev lukket uden merge.

[Screenshot](images/advanced-flagged-test.png)

PR-kontrollen blev kørt direkte fra PowerShell; den fulde n8n-integration mangler at blive afprøvet. Advanced-koden er merget til main via PR #50.
