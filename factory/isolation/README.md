# Advanced – Docker-isolation

Her køres en lille lokal coding agent med modellen `barca-qwen3:latest` via den eksisterende begrænsede modelgateway. Agenten bruger ingen betalt API eller adgangsoplysninger. Den kører som UID/GID 10001 med et skrivebeskyttet rodfilsystem. Kun én valideret opgavemappe fra værtsmaskinen monteres ved `/workspace`.

## Build og opstart

Kør kommandoerne fra roden af repositoryet i PowerShell. Ollama skal have `barca-qwen3:latest` installeret og kunne nås fra Docker Desktop på `host.docker.internal:11434`. På en ny computer installeres og konfigureres modellen én gang (factoryen henter ikke selv nye modeller):

```powershell
ollama pull qwen3:8b
@"
FROM qwen3:8b
PARAMETER num_ctx 16384
"@ | Set-Content -Encoding ascii "$env:TEMP\Modelfile-barca-qwen3"
ollama create barca-qwen3 -f "$env:TEMP\Modelfile-barca-qwen3"
ollama list
```

Modellen downloades lokalt og kræver tilstrækkelig diskplads og RAM/VRAM.

```powershell
docker build --tag barca-local-agent:1 --file factory/isolation/Dockerfile factory/isolation
powershell -ExecutionPolicy Bypass -File factory/isolation/network.ps1 -Action create
powershell -ExecutionPolicy Bypass -File factory/isolation/run-gateway.ps1
```

Opret hver opgave som en direkte undermappe i `factory/isolation/tasks`, og start derefter den lokale agent:

```powershell
New-Item -ItemType Directory factory/isolation/tasks/task-001
powershell -ExecutionPolicy Bypass -File factory/isolation/run-agent.ps1 -TaskDirectory factory/isolation/tasks/task-001 -Prompt "Implement the approved task and return the required JSON response."
```

`run-agent.ps1` afviser selve opgaveroden, stier uden for den, mapper der ikke er direkte undermapper, repositoryets rod, hjemmemapper, Git-metadata, symbolske links, junctions og reparse points i opgavemappen. Git ignorerer den kontrollerede opgaverod.

Agenten har kun værktøjerne `list_files`, `read_file`, `write_file`, `replace_text` og `finish_task`. Filstier skal være relative til `/workspace`. Forsøg på at gå uden for arbejdsområdet, absolutte stier, symbolske links, særlige filtyper og filer over 256 KiB afvises. Agenten har ingen shell, Git eller generelle netværksværktøjer. Runnerens almindelige opgaver tillader 24 værktøjskald, højst 30 minutters køretid, en afgrænset kontekst på 48.000 tegn og 256 KiB pr. fil. Agenten bevarer opgaveinstruktionerne, fjerner gamle komplette værktøjskald med tilhørende resultater efter behov og begrænser store resultater. Det afsluttende kald til `finish_task` returnerer `done`, `question` eller `stuck` med felterne `summary`, `question` og `tests`.

## Modelgateway og netværksbegrænsninger

Gatewayen accepterer kun `GET /v1/models` og `POST /v1/responses`. Den viser kun modellen `barca-qwen3:latest`, afviser andre modeller og API-stier og videresender til den faste adresse `http://host.docker.internal:11434/v1/responses`. Adressen kan ikke ændres via miljøvariabler eller forespørgsler. Viderestillinger afvises. Svar videresendes løbende i HTTP-datablokke; gatewayen venter ikke på hele svaret fra Ollama, før den sender første hændelse videre.

Agenten er kun tilsluttet det interne Docker-netværk `barca-agent-isolated`. Gatewayen er den eneste anden tjeneste på netværket og er desuden tilsluttet Dockers almindelige bridge-netværk for at kunne nå Ollama på værtsmaskinen. Tilslut ikke andre containere til det isolerede netværk. Agentens monterede mappe indeholder ingen adgangsoplysninger, Git-metadata, hjemmemapper, Docker-socket eller repositoryrod. Eksisterende n8n- og PropertyScout-netværk ændres ikke.

## Automatiske tests

Kør testene af gatewayen, værktøjerne og opgavestierne:

```powershell
python -m unittest discover -s factory/isolation -p 'test_*.py' -v
node factory/isolation/test-agent.js
powershell -NoProfile -ExecutionPolicy Bypass -File factory/isolation/test-workspace-policy.ps1
```

Python-testene dækker streaming, tilladte API-stier og modeller, den faste Ollama-adresse og afvisning af viderestillinger. `test-agent.js` tester tilladt visning, læsning, oprettelse og redigering af filer og afviser stier uden for arbejdsområdet, absolutte stier, symbolske links, ukendte værktøjer og ugyldige svar. Arbejdsområdet testes for beskyttede rodmapper, dybere undermapper, Git-metadata og junctions. Oprettelse af et symbolsk testlink på Windows kan kræve administratorrettigheder. Agentens værktøjstests bruger Nodes understøttelse af symbolske links.

En samlet Docker-test kan køres med:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File factory/isolation/test-local-agent.ps1
```

Testen beder modellen om at redigere en eksisterende JavaScript-fil, oprette en anden, læse begge filer tilbage via værktøjerne og returnere et struktureret svar. Testen kontrollerer uafhængigt filernes præcise indhold på værtsmaskinen og validerer svarformatet. Opgavemappen bevares til undersøgelse.

## Resultater på min computer

- Gateway: 5 tests bestod, herunder streaming, hvor første hændelse modtages, inden svaret fra Ollama frigives, og en test, hvor en viderestilling afvises uden kald til den viderestillede server.
- Arbejdsområde: Gyldige, separate opgavestier blev accepteret. Repositoryrod, hjemmemapper, den kontrollerede rod, dybere undermapper, Git-metadata og junctions blev afvist. Testen med symbolske links blev sprunget over på Windows, fordi linket ikke kunne oprettes uden administratorrettigheder.
- Agentens værktøjstests i Docker: Tests af visning, læsning, oprettelse, redigering, afvisning af stier uden for arbejdsområdet, absolutte stier og ukendte værktøjer bestod. Det samme gjorde kontrol af svarformat, symbolske fil- og mappelinks, præcis tekstudskiftning og afgrænset historik. Disse tests kørte i Linux-containeren, hvor symbolske testlinks kunne oprettes.
- Samlet Docker-test: Bestod med den eksisterende gateway og `barca-qwen3:latest`. Modellen kaldte værktøjerne og ændrede `edit-me.js` til `module.exports = { isolation: true };`, oprettede `created.js` med `module.exports = { createdByAgent: true };`, læste begge filer tilbage og returnerede et gyldigt `done`-svar med opsummering, tomt spørgsmål og to testpunkter. Testscriptet på værtsmaskinen kontrollerede uafhængigt begge filers præcise indhold og svarfelterne. Opgavemappen er bevaret under `tasks/`.
- Netværkstests fra en container på agentens netværk: Direkte adgang til eksterne IP-adresser gav `ENETUNREACH`. Ekstern DNS, GitHub DNS, `host.docker.internal` og opslag af n8n-navnet gav `EAI_AGAIN`. Direkte forsøg på at nå Ollama på port 11434 og runneren på port 3001 via værtens bridge gav `ENETUNREACH`.
- Den tidligere Codex CLI-test fejlede, fordi den lokale model ikke pålideligt kaldte værktøjet til kommandokørsel. Den minimale agent erstatter derfor denne løsning. En rigtig Docker-opgave bestod. Undgå at gentage de ressourcekrævende modeltests, medmindre agenten eller modelprotokollen ændres. Funktionstest direkte mod API'et erstatter ikke den samlede Docker-test.
- Issue #48 gennemførte hele flowet via n8n med PR #49 og seks beståede uafhængige app-tests. Alle 28 runner-tests bestod efter synkronisering med main. Advanced blev merget i PR #50.

## Begrænsninger

Gatewayen kan nå Ollama på værtsmaskinen og kan som medlem af det almindelige bridge-netværk muligvis også oprette udgående netværksforbindelser. Agenten har ingen rute til dette netværk. Værtsmaskinens firewall bør stadig begrænse indgående adgang til Ollama til Docker Desktop. Løsningen isolerer ikke en kompromitteret Docker-daemon eller værtsmaskine.

Modellen kan stadig returnere ugyldige værktøjskald eller stoppe for tidligt. I de tilfælde returnerer agenten et struktureret `stuck`-svar. Agenten har ikke vedvarende hukommelse og kører ikke selv projektets testkommandoer, fordi vilkårlig shell-kørsel bevidst er udeladt. Git- og GitHub-handlinger håndteres fortsat af den betroede runner på værtsmaskinen.
