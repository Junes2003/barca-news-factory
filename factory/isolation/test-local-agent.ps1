$ErrorActionPreference = 'Stop'
$taskPath = Join-Path (Join-Path $PSScriptRoot 'tasks') ("local-agent-acceptance-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $taskPath | Out-Null
$seed = Join-Path $taskPath 'edit-me.js'
Set-Content -LiteralPath $seed -Value 'module.exports = { isolation: false };' -NoNewline -Encoding utf8
$prompt = @'
Use the tools to edit edit-me.js so its exact contents are `module.exports = { isolation: true };` and create created.js with exact contents `module.exports = { createdByAgent: true };`. Read both files with read_file to verify them. Then call finish_task with status done, an accurate summary, an empty question, and tests listing the two file verifications.
'@
$lines = @(& (Join-Path $PSScriptRoot 'run-agent.ps1') -TaskDirectory $taskPath -Prompt $prompt 2>&1)
if ($LASTEXITCODE -ne 0) { throw "Agent execution failed. Workspace retained: $taskPath`n$($lines -join "`n")" }
$expected = @{
    'edit-me.js' = 'module.exports = { isolation: true };'
    'created.js' = 'module.exports = { createdByAgent: true };'
}
foreach ($name in $expected.Keys) {
    $file = Join-Path $taskPath $name
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Agent did not create $name. Workspace retained: $taskPath" }
    $content = [System.IO.File]::ReadAllText($file)
    if ($content -cne $expected[$name]) { throw "Unexpected content in $name. Workspace retained: $taskPath`n$content" }
}
$jsonLine = $lines | Where-Object { $_ -is [string] -and $_.TrimStart().StartsWith('{') } | Select-Object -Last 1
if (-not $jsonLine) { throw "No structured response. Workspace retained: $taskPath`n$($lines -join "`n")" }
$response = ConvertFrom-Json -InputObject $jsonLine -ErrorAction Stop
if ($response.status -ne 'done' -or $response.summary -isnot [string] -or $response.question -isnot [string] -or $response.tests -isnot [array]) {
    throw "Response did not match runner schema. Workspace retained: $taskPath`n$jsonLine"
}
Write-Host "PASS model-generated file edit and creation; host-verified contents; structured response: $($response | ConvertTo-Json -Compress). Workspace: $taskPath"
