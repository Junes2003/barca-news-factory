# n8n-workflows

De tre JSON-filer er rensede eksporter fra de aktuelle workflows. De er inaktive, og credentials er fjernet. Importér dem i n8n med **Import from File**, og forbind credentials igen før aktivering.

## Credentials og runnerforbindelse

1. Vælg din GitHub API credential i alle GitHub HTTP Request-noder i de tre workflows. Den skal kunne læse og opdatere issues, læse pull requests og skrive issue-kommentarer.
2. I Workflow 01 vælger du også din Ollama credential i begge modelnoder. Modellen er `llama3.2:latest`.
3. I n8n opretter du en **Header Auth** credential til runneren: headernavn `Authorization`, værdi `Bearer <RUNNER_API_TOKEN>`. Vælg den i Workflow 02's runnernoder (health, POST task og GET task) og Workflow 03's runnerstatusnode. Brug samme token som i `factory/runner/.env`.
4. Workflow-eksporterne kalder `http://host.docker.internal:3001`. Det er adressen, der er konfigureret til n8n i Docker. Kontrollér fra n8n-miljøet, at værtsmaskinen kan nå runnerens port. Runneren lytter som standard kun på `127.0.0.1`; netværksadgang fra containeren afhænger derfor af lokal Windows/Docker-netværksopsætning. Eksponér ikke porten offentligt.
5. Hold workflows inaktive, mens credentials og forbindelsen kontrolleres. Aktivér dem først ved en planlagt test.

Runnerinstallation, `.env` og opstart står i [runnervejledningen](../runner/README.md). Brug ikke `N8N_API_KEY` som runner-token; n8n API-nøglen bruges ikke af coding-agenten.

## Workflow 01 – raffinér opgave

Workflowet kører hvert andet minut. Det henter idéer, kontrollerer issue-ejeren og lader Ollama udarbejde eller revidere en specifikation. Specifikationen bliver en issue-kommentar, og issue sættes til Ready for approval. Et nyt ejersvar på en afventende specifikation starter en ny raffinering. Fangede model-fejl nulstiller status, så issue kan håndteres igen. Workflowet godkender aldrig opgaven på ejerens vegne.

![Workflow 01 – raffinering og ejersvar](../../docs/images/workflow-01-sticky-notes.png)

## Workflow 02 – start og genoptag opgave

Workflowet kører hvert andet minut. Det kontrollerer først aktive issues og runnerens `/health`, vælger én Approved-opgave, gemmer build-context og sender issue, titel og specifikation til runneren. Runneren arbejder på en separat `issue-N` worktree. Et nyt ejersvar efter den seneste runner-afklaring flytter et åbent `Waiting for you`-issue tilbage til Approved, så det kan sendes igen.

![Workflow 02 – opgavestart](../../docs/images/workflow-02-sticky-notes.png)

## Workflow 03 – følg runner og pull request

Workflowet henter status for Building-issues. Ved `waiting_for_you` lægger det ét spørgsmål på issue og sætter Waiting for you. Ved `stuck` eller timeout lægger det én fejlkommentar og sætter Stuck. Det undgår dubletter ved at kontrollere kommentarens markør og taskens starttid. Det følger også pull requests: ny commit kan sætte Your QA, og merge eller lukket issue kan sætte Done. Workflowet merger aldrig PR'er.

![Workflow 03 – PR og runnerstatus](../../docs/images/workflow-03-sticky-notes.png)

## Kendte begrænsninger

Workflows er tidsplanlagte, ikke transaktionelle. En runner-genstart kan miste taskstatus, fordi den kun ligger i runnerens hukommelse. Samtidige runner-processer har ikke en fælles lås. Tasks i Stuck kræver ejerens handling; Waiting for you genoptages kun efter et nyt ejersvar. Runneren bevarer worktrees efter fejl, og de skal ryddes manuelt, når processer og ændringer er kontrolleret. Ikke alle HTTP-fejl, samtidighedsforløb eller genstarter er testet.

Se [Basic B-testoversigten](../../docs/basic-b-evaluation.md) og de historiske [Workflow 02](../../docs/start-task-evaluation.md)- og [Workflow 03](../../docs/track-pr-evaluation.md)-tests.
