# Roadmap

| Milepæl | Status |
|---|---|
| Repository og website-grundlag | Færdigt |
| Basic A – Workflow 01: raffinering | Implementeret og manuelt testet; begrænsninger beskrevet |
| Basic A – Workflow 02: godkendelse og opgavevalg | Implementeret; sekventielle tests bestået; samtidighed og pagination er begrænsninger |
| Basic A – Workflow 03: PR-status | Implementeret; manuelle test beskrevet |
| Basic B – lokal runner, polling, spørgsmål og timeout | Implementeret og integreret; testissues #31, #33, #35, #37 og #38 er registreret i [testoversigten](basic-b-evaluation.md) |
| Advanced – uafhængig verifikation | Implementeret og integrationstestet på issues #40 og #41; se [evalueringen](advanced-verification-evaluation.md) |
| Docker-isolation og netværksbegrænsning | Implementeret og merget via [PR #50](https://github.com/Junes2003/barca-news-factory/pull/50); end-to-end-test bestået på #48; 28/28 regressionstests |
| Fem app-issues fra start til PR | 5 af 5 gennemført: #2, #5, #26, #33 og #48. Se README for PR-links. |
| Kort rapport og mundtlig demo | Planlagt |

## Foreslåede Barça News-opgaver

| Opgave | Afhængighed | Issue |
|---|---|---|
| Forsidens layout | Ingen | [#2](https://github.com/Junes2003/barca-news-factory/issues/2) |
| Fiktive nyhedskort | Forside | Forslag |
| Artikelvisning | Nyhedskort | [#5](https://github.com/Junes2003/barca-news-factory/issues/5) |
| Kategorifilter | Nyhedskort | [#26](https://github.com/Junes2003/barca-news-factory/issues/26) |
| Søgning | Nyhedskort | [#33](https://github.com/Junes2003/barca-news-factory/issues/33) |
| Back to top-forbedring | Forside | [#48](https://github.com/Junes2003/barca-news-factory/issues/48) |
| Favoritter | Nyhedskort | Valgfrit |

Registrér issue- og PR-links, varighed, afklaringer, agentresultat, menneskelig indsats, testbevis og den endelige beslutning. Beskriv fejl ærligt. Bootstrap-, refinements- og Basic B-integrationstests tæller ikke som app-runs.

Se [Basic B-testoversigten](basic-b-evaluation.md), [raffineringstests](refinement-evaluation.md), [Workflow 02-test](start-task-evaluation.md) og [Workflow 03-test](track-pr-evaluation.md).
