# Lokal runner

Runneren forbinder n8n med Codex CLI. Den modtager én opgave ad gangen, arbejder i en separat Git-worktree og opretter en pull request, når agenten svarer `done`.

## Krav og installation

På Windows skal maskinen have Node.js 20.6 eller nyere, Git, GitHub CLI (`gh`), PowerShell og Codex CLI tilgængelige i `PATH`. GitHub CLI skal være logget ind med adgang til repositoryet, og Codex CLI skal kunne startes af samme bruger.

```powershell
cd factory/runner
npm ci
Copy-Item .env.example .env
```

Åbn `.env` lokalt og erstat token-pladsholderen. Generér et tilfældigt token med:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Indsæt resultatet som `RUNNER_API_TOKEN`. Det skal være præcis 64 hex-tegn. Brug samme værdi i n8n's **Header Auth** credential: `Authorization` med værdien `Bearer <token>`. Sæt `TASK_TIMEOUT_MS=1800000` for standardgrænsen på 30 minutter. `.env` er lokal og må ikke committes.

Start runneren fra `factory/runner`:

```powershell
node index.js
```

Runneren lytter på `127.0.0.1:3001`. Alle endpoints, også `/health`, kræver autentifikation. `/health` viser blandt andet proces-ID og indlæst timeout; `POST /tasks` accepterer en opgave, og `GET /tasks/:id` returnerer dens status. Hold runneren kørende, mens n8n behandler tasks. For Docker-adressen og lokal netværksadgang, se [workflowvejledningen](../workflows/README.md).

## Hvad runneren gør

1. Henter Git-oplysninger og opretter worktree `../barca-news-worktrees/issue-N` på branchen `issue-N`.
2. Starter `codex exec` med `workspace-write` og den konfigurerede Codex-timeout.
3. Kontrollerer agentens strukturerede svar og afviser ændringer uden for `app/` eller uventede commits.
4. Ved `done` committer og pusher den kun `app/` og opretter eller genbruger en PR. Den merger ikke.
5. Ved `question` returnerer den `waiting_for_you`. Ved fejl eller timeout returnerer den `stuck`; Workflow 03 opdaterer issue og skriver en kommentar.

Timeouten gælder Codex-kørslen. Git-kommandoer har en grænse på to minutter, GitHub CLI på 30 sekunder og Windows `taskkill` på 15 sekunder. Ved Codex-timeout forsøger runneren at afslutte PowerShell-processen og dens procestræ. Loggen siger, om `taskkill` lykkedes.

Runneren sender ikke `RUNNER_API_TOKEN`, GitHub-tokenmiljøvariabler eller `N8N_API_KEY` videre til Codex. Brug ikke credentials i issue-tekst eller kode. Miljøfilteret er ikke en separat Windows-brugerkonto eller en containerisolering.

## Sikker testkommando og manuelle integrationstests

`npm test` kører kun en lokal test af credential-filteret. Den starter ikke Codex, Git eller GitHub-ændringer.

Følgende scripts er manuelle og **kører ikke** med `npm test`:

| Kommando | Virkning |
|---|---|
| `npm run test:manual:codex` | Starter en rigtig read-only Codex-kørsel |
| `npm run test:manual:timeout` | Starter Codex og kontrollerer timeout/terminering |
| `npm run test:manual:git` | Opretter testfil, commit og pusher branchen `issue-999` |
| `npm run test:manual:github` | Kan pushe en commit og skrive en kommentar på PR #29 |

Git- og GitHub-testene ændrer eksterne Git-data; kør dem kun, når det er tilsigtet.

## Begrænsninger og oprydning

Den uafhængige app-testproces får kun en lille liste nødvendige systemvariabler og ikke runnerens credentials. Appens JavaScript bliver dog evalueret i Node.js `vm` af testsuiten. Node dokumenterer ikke `vm` som en sikkerhedsgrænse; den må derfor ikke betragtes som isolation mod ondsindet app-kode. Fuld isolation implementeres separat.

Taskstatus ligger i en `Map` i runnerens hukommelse. En genstart mister status, og to runner-processer deler ikke lås. Runneren kan derfor ikke sikkert genoptage alle afbrudte forløb efter genstart. Worktrees bevares efter fejl til undersøgelse; kontrollér først, at agentprocessen er stoppet og ændringerne ikke skal gemmes, og fjern derefter den relevante worktree manuelt med Git. Automatisk oprydning efter runnernedbrud er ikke implementeret.

Se [Basic B-testoversigten](../../docs/basic-b-evaluation.md) for issue-testene og timeoutforløbet.
