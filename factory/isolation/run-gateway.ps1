$ErrorActionPreference = 'Stop'
$network = 'barca-agent-isolated'
docker network inspect $network *> $null
if ($LASTEXITCODE -ne 0) { throw "Run network.ps1 -Action create first" }
docker build --tag barca-model-gateway:1 --file factory/isolation/gateway.Dockerfile factory/isolation
docker rm --force barca-model-gateway *> $null
docker run --detach --name barca-model-gateway --network $network --network-alias model-gateway --read-only --tmpfs /tmp:rw,noexec,nosuid,size=8m --cap-drop ALL --security-opt no-new-privileges --pids-limit 32 --memory 128m --cpus 1 --add-host host.docker.internal:host-gateway barca-model-gateway:1
docker network connect bridge barca-model-gateway
