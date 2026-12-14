# Basic B – integrationstest

Basic B forbinder n8n med den lokale runner. Projektets testoversigt angiver integrationstests for [#31](https://github.com/Junes2003/barca-news-factory/issues/31), [#33](https://github.com/Junes2003/barca-news-factory/issues/33), [#35](https://github.com/Junes2003/barca-news-factory/issues/35), [#37](https://github.com/Junes2003/barca-news-factory/issues/37) og [#38](https://github.com/Junes2003/barca-news-factory/issues/38). De enkelte issues er reference til testforløbene; repositoryet indeholder ikke rå runnerlogs for hvert forsøg.

| Issue | Status og afgrænsning |
|---|---|
| #31 | Integrationstest markeret gennemført; detaljeret resultat er ikke kopieret til repositoryet. |
| #33 | Integrationstest markeret gennemført; detaljeret resultat er ikke kopieret til repositoryet. |
| #35 | Integrationstest markeret gennemført; detaljeret resultat er ikke kopieret til repositoryet. |
| #37 | Integrationstest markeret gennemført; detaljeret resultat er ikke kopieret til repositoryet. |
| #38 | Timeout-testen blev gennemført efter fejlfinding. Første forsøg fejlede; forløbet står nedenfor. |

Testissues er integrationstest, ikke ekstra app-issues i målet om fem app-runs. De beviser heller ikke alle fejl-, samtidigheds- og genstartsforløb.

## Issue #38 – timeout

### Første forsøg fejlede

Runnerens opstartslog viste `TASK_TIMEOUT_MS=5000`, men issue #38 sluttede efter cirka 52 sekunder med status `stuck` og `timedOut: false`. Agenten havde selv meldt sig fastlåst, fordi den ikke kunne gennemføre timeout-kontrollen. Det var derfor ikke bevis på, at runnerens femsekunders timeout virkede.

### Fejlfinding og gentagelse

Fejlsøgningen blev løst ved at gøre runner-processen synlig: proces-ID og timeout logges ved opstart og taskmodtagelse, timeouten logges lige før Codex startes, og den autentificerede `/health` viser proces-ID og indlæst timeout. Dermed kan man kontrollere, at tasken rammer den proces, der har femsekunders-indstillingen. Timeout-testen blev derefter gentaget og er markeret gennemført i issue #38. Repositoryet indeholder ikke den gentagne kørsels rå log.

I timeoutstien markerer runneren `timedOut: true`, forsøger at afslutte PowerShell-procestræet med Windows `taskkill` og frigiver tasklåsen, når processen er lukket. Workflow 03 håndterer Stuck og deduplikerer timeout-kommentaren under polling. Issue #38 beskriver timeout-testens afgrænsning: ingen app-ændring, commit, push eller PR. Teststatus er projektets registrering; denne dokumentopdatering kørte ikke integrationstesten igen.

Den første fejl viste, hvorfor opstartsloggen alene ikke var tilstrækkelig: man skal sammenholde proces-ID og timeout ved modtagelse af tasken med `/health` og Codex-startloggen. Ingen credentials eller tokens kopieres hertil.

## Hvad testene ikke dækker

Taskstatus ligger i runnerens hukommelse og forsvinder ved genstart. Der er ingen distribueret lås, og samtidige runner-processer er ikke testet som en sikker opsætning. Worktrees fra fejl bevares og skal ryddes manuelt efter inspektion. En fejl efter push kan efterlade en branch uden afsluttet PR-forløb. Automatisk rollback og fuld genoptagelse efter nedbrud er ikke implementeret.
