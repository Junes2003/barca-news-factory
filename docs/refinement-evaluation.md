# Evaluering af Workflow 01

**Periode:** 25. november – 2. december 2026
**Model:** Ollama (`llama3.2:latest`)
**Issues:** [#2 – Forside](https://github.com/Junes2003/barca-news-factory/issues/2) og [#5 – Artikeldetaljer](https://github.com/Junes2003/barca-news-factory/issues/5)

## Promptforsøg

Den første forsideopgave bad om Barça-farver, navigation og en sektion med seneste nyheder.

| Forsøg | Resultat |
|---|---|
| Første raffinering | Antog et eksisterende CMS, database, logo og brandguide; tilføjede også minimumskrav til antal artikler |
| Revideret prompt | Fjernede antagelser om eksisterende infrastruktur; nogle acceptkriterier var stadig uklare |
| Første re-raffinering | Medtog det meste af ejerens feedback, men udelod HTML, CSS og JavaScript og fandt på tidskrav og datoer |
| Revideret re-raffinering | Bevarede flere oprindelige krav, men tilføjede stadig uønskede detaljer |
| Test af kommentarhistorik | Bevarede tidligere krav og tilføjede minimum tre artikler; nogle negative krav var tvetydige |

Prompten blev udvidet, så modellen ikke skulle antage eksisterende infrastruktur. Re-raffinering skal bevare tidligere udtrykkelige krav og prioritere nyere ejerbeskeder. Se [de aktuelle prompts](../factory/prompts/refinement-prompt.md).

Eksempler: [første specifikation](https://github.com/Junes2003/barca-news-factory/issues/2#issuecomment-7160463709), [ejerens afklaring](https://github.com/Junes2003/barca-news-factory/issues/2#issuecomment-7161095003), [opdateret specifikation](https://github.com/Junes2003/barca-news-factory/issues/2#issuecomment-7161454619).

## Workflowtests

Manuelle n8n-tests blev vurderet ud fra ejerens screenshots, outputs og bekræftelser.

| Test | Observeret resultat |
|---|---|
| Nyt issue | Specifikation blev postet, og status blev Ready for approval |
| Ejersvar | Ny kommentar blev fundet; specifikation blev opdateret |
| Intet nyt ejersvar | Workflowet stoppede uden en ekstra specifikation |
| Tidligere afklaringer | En ny anmodning bevarede tidligere krav |
| Fejl i re-raffinering | Ugyldigt modelnavn gav retries; fejlgren satte status tilbage til Ready for approval |
| Fejl i første raffinering | Ugyldigt modelnavn gav retries; fejlgren satte issue #5 tilbage til Ideas |

Et tidligere afbrudt forsøg efterlod et issue på Refining, og ejeren måtte rette label manuelt. Fejlgrene håndterer fangede AI-fejl, men ikke alle afbrydelser.

## Begrænsninger

Modellen fandt fortsat på detaljer, så menneskelig gennemgang er nødvendig. Tests er kvalitative, manuelle forsøg – ikke et kontrolleret benchmark. Workflowet håndterer ikke alle HTTP-fejl, afbrydelser, pagination eller samtidighed. Den aktuelle eksport er statisk valideret; import og kørsel af en ny kopi er ikke testet her.
