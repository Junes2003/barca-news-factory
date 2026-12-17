# Advanced – evaluering af uafhængig verifikation

## Issue #40: verifikation fejlede

Codex indførte med vilje en fejl i søgefunktionen og returnerede `done`. Runneren kørte selv alle seks app-tests: fire bestod, og to fejlede. Runneren afviste ændringen og returnerede `stuck`. Der blev hverken lavet commit, push eller pull request. Workflow 03 satte automatisk opgaven til Stuck og tilføjede en fejlkommentar. Den midlertidige worktree og branch blev fjernet.

## Issue #41 / PR #42: verifikation bestod

Codex oprettede kun filen `app/verification-test.txt`. Alle seks uafhængige app-tests bestod. Runneren lavede automatisk commit og push og oprettede PR #42. PR'en havde separate afsnit for agentens egne testresultater og runnerens uafhængige verifikation. Workflow 03 satte automatisk opgaven til Your QA. PR'en blev lukket uden merge, opgaven blev lukket, og de midlertidige branches blev slettet.

![Uafhængig verifikation med seks beståede tests og ingen ændringer i eksisterende tests eller .github](images/advanced-verification-success.png)

Billedet viser runnerens uafhængige verifikation: Alle seks app-tests bestod, og oversigten over ændrede filer bekræfter, at ingen eksisterende tests eller filer under `.github` blev ændret.
