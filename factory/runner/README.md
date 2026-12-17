# Lokal runner

Runneren bevarer sit HTTP API med autentificering til n8n og håndterer én opgave ad gangen. Den klargør opgavens worktree, kopierer kun `app/` til en ny isoleret opgavemappe og starter den lokale coding agent i Docker via den begrænsede `barca-model-gateway`. Den skifter aldrig til at køre agenten direkte på værtsmaskinen.

## Krav og opstart

Værtsmaskinen skal have Node.js 22 eller nyere, Git, GitHub CLI, PowerShell og Docker Desktop. Modellen `barca-qwen3:latest` skal allerede være installeret i Ollama. Byg agentens Docker-image og start gatewayen fra roden af repositoryet:

```powershell
docker build --tag barca-local-agent:1 --file factory/isolation/Dockerfile factory/isolation
powershell -ExecutionPolicy Bypass -File factory/isolation/network.ps1 -Action create
powershell -ExecutionPolicy Bypass -File factory/isolation/run-gateway.ps1
```

Installér runnerens afhængigheder, og opret den lokale miljøfil:

```powershell
cd factory/runner
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Sæt `RUNNER_API_TOKEN` til en tilfældig hexadecimal værdi på 64 tegn, og behold `TASK_TIMEOUT_MS=1800000`, så tidsgrænsen er 30 minutter. GitHub CLI's adgangsoplysninger forbliver på værtsmaskinen, hvor den betroede GitHub-tjeneste kører. Start runneren med `node index.js`.

API'et kræver fortsat autentificering. `POST /tasks` modtager en opgave, `GET /tasks/:id` viser opgaven, og `/health` viser runnerens status. `done` starter den uafhængige verifikation og det eksisterende flow for commit, push og PR. `question` bliver til `waiting_for_you`. `stuck`, Docker-fejl, ugyldige svar og overskridelse af tidsgrænsen bliver til `stuck`.

## Isolation og verifikation

Inden modelkaldet kontrollerer runneren, at Docker er tilgængelig, at agentens netværk er internt, at gatewayen kører på netværket, og at det forventede agent-image findes. Hvis en kontrol fejler, stoppes opgaven. Opgavens arbejdsmappe er en ny undermappe i `factory/isolation/tasks/`, som Git ignorerer. Kun almindelige filer fra opgavens `app/` kopieres. Symbolske links, junctions, stier til Git eller adgangsoplysninger, uventede filtyper og filer over 256 KiB afvises.

Agentens container har ressourcegrænser, et skrivebeskyttet rodfilsystem, ingen adgangsoplysninger og én monteret arbejdsmappe ved `/workspace`. Agenten bruger kun `list_files`, `read_file`, `write_file`, `replace_text` og `finish_task`. Den har ingen shell- eller Git-værktøjer og er kun tilsluttet `barca-agent-isolated`. Runneren tillader højst 24 værktøjskald, op til 48.000 tegn i konteksten og den resterende tid inden opgavens tidsgrænse på 30 minutter. Ældre komplette værktøjskald og deres resultater fjernes fra historikken efter behov. Store resultater begrænses, mens opgaveinstruktionerne bevares. Agentens værktøjer kan ikke slette filer eller oprette nye mapper. Hvis en af delene findes i den returnerede arbejdsmappe, afviser runneren resultatet.

Inden filer kopieres tilbage, kontrollerer runneren hele den returnerede arbejdsmappe. Den afviser symbolske links og junctions, slettede filer, nye mapper, ændringer i beskyttede tests, filnavne knyttet til adgangsoplysninger eller Git-metadata, uventede filtyper og for store filer. Kun godkendte ændringer under `app/` kopieres til opgavens worktree.

Når agenten er færdig, bevarer runneren de eksisterende SHA-256-kontroller af filindhold og beskyttede stier. Den bygger et midlertidigt test-image med appen og de betroede tests. Testene køres i en separat container med `--network none`, et skrivebeskyttet rodfilsystem, ingen adgangsoplysninger og ingen skrivbare monteringer fra værtsmaskinen. Fejl ved build eller test blokerer verifikationen. Den eksisterende commit-tjeneste afviser desuden manglende, forældet eller fejlet verifikation. Den midlertidige testmappe, imaget og containeren fjernes efterfølgende.

Agentens navngivne container stoppes og fjernes, når tidsgrænsen overskrides. Runnerfejl medfører aldrig kørsel af agenten på værtsmaskinen. Bestået verifikation er stadig et krav før commit, push og oprettelse af PR.

## Test uden ændringer på GitHub

Kør følgende fra `factory/runner`:

```powershell
npm test
```

Testene dækker kontrol af filintegritet og commit, kopiering og validering af app-filer, strukturerede svar, Docker-begrænsninger, oprydning ved timeout og afvisning ved fejl. De kalder ikke modellen og ændrer ikke GitHub. App-testene køres gennem den midlertidige Docker-testcontainer.

Ved den afsluttende lokale test efter synkronisering med main bestod alle 28 runner-tests (0 fejl), herunder verifikation af appen i Docker. Issue #48 gennemførte hele flowet via n8n og oprettede PR #49 med seks beståede uafhængige app-tests. PR'en blev merget efter gennemgang. Den tidligere PR #47 blev afvist ved manuel QA, fordi den tilføjede et dubletlink. Advanced blev merget i PR #50. Den afsluttende regressionstest kaldte ikke modellen.

## Begrænsninger

Opgavens worktree bevares til undersøgelse efter fejl. Runnerens opgavestatus ligger i hukommelsen og forsvinder ved genstart. Flere runner-processer har ikke en fælles lås. Hvis runneren går ned, kan en navngiven Docker-container eller et midlertidigt test-image blive efterladt. Automatisk oprydning ved opstart er ikke implementeret. Normal afslutning og timeout fjerner containerne.

Docker Desktop og Docker-daemonen er fortsat betroet infrastruktur. Gatewayen kan nå Ollama på værtsmaskinen og er tilsluttet Dockers almindelige bridge-netværk. Agenten forbliver på det interne netværk. Eksisterende n8n-workflows og øvrige Docker-netværk er uændrede.
