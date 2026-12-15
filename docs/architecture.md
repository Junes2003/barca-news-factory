# Arkitektur

## Fra issue til pull request

```mermaid
flowchart TD
    O[Ejer opretter og godkender issue] --> G[GitHub Issues]
    G --> W1[Workflow 01: skriv og revidér specifikation]
    W1 -->|Specifikation klar til godkendelse| G
    G --> W2[Workflow 02: vælg ét godkendt issue]
    W2 -->|HTTP med bearer-token| R[Runner på ejerens computer]
    R -->|Worktree issue-N| C[Codex CLI]
    C -->|Struktureret svar og app-ændringer| R
    R -->|Commit og push| B[Branch issue-N]
    B --> P[Opret eller genbrug pull request]
    W3[Workflow 03: overvåg runner og PR] -->|HTTP polling| R
    W3 -->|Waiting for you, Stuck, Your QA eller Done| G
    P --> H[Ejer gennemgår og merger manuelt]
```

Workflow 02 og 03 kører efter en tidsplan på to minutter. Workflow 02 kontrollerer runnerens `/health`, vælger én godkendt opgave og sender issue-nummer, titel og specifikation til `POST /tasks`. Runneren svarer med det samme og gemmer taskstatus i hukommelsen. Workflow 03 henter status fra `GET /tasks/:issueNumber`.

Runneren bruger en separat worktree uden for hovedarbejdsområdet. Codex arbejder i `workspace-write`, men runneren accepterer kun ændringer under `app/`. Før commit registrerer runneren en Git-baseline, kontrollerer filændringer og indholdshashes og kører de seks faste app-tests fra runnerens repository mod worktree-appen. En gyldig verifikation er knyttet til taskens issue, worktree og baseline. Testprocessen arver ikke runnerens credentials. Verifikation og tests kører på værten; dette er ikke en sikkerhedssandbox. Docker-isolation er ikke implementeret. Runneren laver kun commit, push og PR efter bestået verifikation. Ejeren foretager QA og merger. Ingen automatisk merge. Se [evalueringen](advanced-verification-evaluation.md).

## Statusser

| Status | Hvad sker der |
|---|---|
| Ideas → Refining → Ready for approval | Workflow 01 udarbejder en specifikation; ejeren godkender den |
| Approved → Building | Workflow 02 sender opgaven til runneren |
| Waiting for you | Runneren har et spørgsmål; Workflow 03 kommenterer og opdaterer label |
| Approved igen | Workflow 02 finder et nyt ejersvar efter runnerens spørgsmål og genoptager opgaven |
| Stuck | Runneren eller agenten fejlede, eller Codex overskred timeout; Workflow 03 kommenterer og markerer issue |
| Your QA | En åben PR med nye ændringer er klar til ejerens gennemgang |
| Done | Workflow 03 registrerer en merge eller et lukket issue |

`Stuck` blokerer nye opgaver, indtil ejeren håndterer issue-statussen. `Waiting for you` kan genoptages efter et nyt ejersvar. Runnerens taskstatus findes kun i hukommelsen og forsvinder ved genstart.

## Sikkerhed og begrænsninger

Runner API kræver et bearer-token og lytter på `127.0.0.1:3001`. Tokenet skal også være konfigureret som n8n HTTP Header Auth. Runneren fjerner runner-, GitHub- og `N8N_API_KEY`-miljøvariabler fra Codex-processen. Git, GitHub CLI og `taskkill` har afgrænsede tidsgrænser. Se [runnervejledningen](../factory/runner/README.md).

Runneren beskytter kun mod parallelle tasks i samme proces. Der er ingen vedvarende taskdatabase eller lås mellem processer. Efter fejl bevares worktree til undersøgelse, så ejeren skal rydde op manuelt, når seje processer og ændringer er kontrolleret. Git- og GitHub-handlinger før en fejl kan allerede være udført; genoptagelse er ikke transaktionel.

Basic B er implementeret og integrationstestet på de nævnte issues; testregistreringen er i [Basic B-testoversigten](basic-b-evaluation.md). Uafhængig verifikation er implementeret og afprøvet med et fejlet og et bestået forløb. Ikke alle fejl-, samtidigheds- og genstartsforløb er dermed dækket. Docker-isolation og netværksbegrænsning er ikke implementeret.
