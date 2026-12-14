# Workflow 02 – test og begrænsninger

**Workflow:** [02 – Start Task](../factory/workflows/02-start-task.json)

## Historiske Basic A-tests

Disse manuelle tests blev udført på den tidligere version af Workflow 02, før runnerintegrationen:

| Situation | Observeret resultat |
|---|---|
| Ingen godkendte issues | Workflowet stoppede uden statusændring |
| Ejeren godkendte issue #2 | Approved blev ændret til Building |
| Gentaget kørsel | Building-issue blev ikke startet igen |
| To testissues #23 og #24 | #24 blev Building; #23 forblev Approved |
| Gentagelse med #24 aktiv | Ingen anden opgave startede |
| #24 lukket og markeret Done | Næste kørsel satte #23 til Building |

De sidste tre resultater blev kontrolleret på GitHub 2. december 2026. Testissues blev lukket manuelt og tæller ikke som app-runs. Manuel agentoverdragelse blev også vist med app-issues #2 og #5.

Den aktuelle Workflow 02 kontrollerer runneren, starter en task og genoptager `Waiting for you` efter et nyt ejersvar. Basic B-testene står i [testoversigten](basic-b-evaluation.md); de historiske Basic A-tests beviser ikke alle nye runner-grene.

## Begrænsninger

- Den aktive-task-kontrol er sekventiel, ikke en atomisk lås. Samtidige workflowkørsler kan stadig konkurrere.
- Workflowets issue-lister har grænser for pagination; ikke alle forespørgsler gennemgår alle sider.
- `Stuck` blokerer nye opgaver og kræver ejerens handling. Genstart af runneren kan miste taskstatus.
- Statusopdateringer erstatter lifecycle-labels og forudsætter én aktiv statuslabel ad gangen.
- Tomt repository, samtidighed og alle negative ejer-/PR-cases er ikke uafhængigt testet.
