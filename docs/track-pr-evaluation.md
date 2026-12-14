# Workflow 03 – test og begrænsninger

**Workflow:** [03 – Track PR](../factory/workflows/03-track-pr.json)

## Historiske Basic A-tests

De manuelle tests nedenfor blev udført 2. december 2026 på den tidligere version med 14 noder, før runnerovervågning blev tilføjet.

| Situation | Observeret resultat |
|---|---|
| Urelaterede PR'er | Filtreret fra |
| Merged PR #19, issue #2 | Done bekræftet; issue forblev åbent |
| Gentagelse efter Done | Ejeren bekræftede stop ved Check Linked Issue |
| Åben PR #20, issue #5 | Your QA bekræftet før merge |
| Merged PR #20, issue #5 | Lukket og Done bekræftet |
| Lukket testissue #21 uden PR | Stuck → Done bekræftet |

## App-runs med Basic A

| Issue | PR | Agenttid | Resultat |
|---|---|---|---|
| [#2](https://github.com/Junes2003/barca-news-factory/issues/2) | [#19](https://github.com/Junes2003/barca-news-factory/pull/19) | 5 min. 52 sek. | Forside; rettede mobil-overflow efter ejerens review |
| [#5](https://github.com/Junes2003/barca-news-factory/issues/5) | [#20](https://github.com/Junes2003/barca-news-factory/pull/20) | 3 min. 11 sek. | Artikeldetaljer; ingen rettelsesrunde |

Samlet agenttid var 9 min. 3 sek. Codex havde ikke browser i sessionerne, så ejeren kontrollerede udseendet manuelt. Interaktionstests er ikke uafhængigt bekræftet. Testissue #21 tæller ikke som app-run.

Den aktuelle Workflow 03 henter også runnerstatus og håndterer spørgsmål, fejl og timeout. Basic B-testene står i [testoversigten](basic-b-evaluation.md). De historiske PR-tests beviser ikke de nye runnergrene.

## Begrænsninger

- PR- og issue-lister har grænser for pagination; HTTP-fejl og overlappende kørsel kræver flere tests.
- Statusopdateringer erstatter lifecycle-labels.
- Flere eller ældre PR'er på samme issue-branch kræver fortsat deduplikering.
- Lukket, ikke-merget PR afslutter ikke et åbent issue. Der er ingen automatisk merge.
- Runnerstatus ligger kun i hukommelsen; alle genstarts- og afbrudsforløb er ikke testet.
