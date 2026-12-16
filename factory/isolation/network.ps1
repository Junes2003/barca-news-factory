param([ValidateSet('create','remove')][string]$Action = 'create')
$ErrorActionPreference = 'Stop'
$network = 'barca-agent-isolated'
if ($Action -eq 'create') {
    docker network inspect $network *> $null
    if ($LASTEXITCODE -ne 0) { docker network create --driver bridge --internal $network }
} else {
    docker network rm $network
}
