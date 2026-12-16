$ErrorActionPreference = 'Stop'
$runner = Join-Path $PSScriptRoot 'run-agent.ps1'
$controlledRoot = Join-Path $PSScriptRoot 'tasks'
$createdRoot = -not (Test-Path -LiteralPath $controlledRoot)
if ($createdRoot) { New-Item -ItemType Directory -Path $controlledRoot | Out-Null }

$testId = [guid]::NewGuid().ToString('N')
$paths = @{}
function New-TestDirectory([string]$name) {
    $path = Join-Path $controlledRoot "$testId-$name"
    New-Item -ItemType Directory -Path $path | Out-Null
    $paths[$name] = $path
    return $path
}
function Assert-Accepted([string]$path, [string]$label) {
    $result = & $runner -TaskDirectory $path -Prompt 'policy test' -ValidateOnly
    if (($result -join '') -notlike 'TASK_DIRECTORY_VALID:*') {
        throw "Expected acceptance for $label; got: $result"
    }
    Write-Host "PASS accepts $label"
}
function Assert-Rejected([string]$path, [string]$label) {
    $rejected = $false
    try { $null = & $runner -TaskDirectory $path -Prompt 'policy test' -ValidateOnly }
    catch { $rejected = $true }
    if (-not $rejected) { throw "Expected rejection for $label" }
    Write-Host "PASS rejects $label"
}

try {
    $valid = New-TestDirectory 'valid'
    Assert-Accepted $valid 'a dedicated task directory'
    Assert-Rejected $controlledRoot 'the controlled task root itself'
    Assert-Rejected (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'the repository root'
    Assert-Rejected $env:USERPROFILE 'the host home directory'

    $gitTask = New-TestDirectory 'git'
    New-Item -ItemType File -Path (Join-Path $gitTask '.git') | Out-Null
    Assert-Rejected $gitTask 'Git metadata'

    $nestedParent = New-TestDirectory 'nested'
    $nested = Join-Path $nestedParent 'child'
    New-Item -ItemType Directory -Path $nested | Out-Null
    Assert-Rejected $nested 'a non-direct child of the controlled root'

    $junctionTarget = New-TestDirectory 'junction-target'
    $junctionTask = Join-Path $controlledRoot "$testId-junction-task"
    New-Item -ItemType Junction -Path $junctionTask -Target $junctionTarget | Out-Null
    $paths['junction-task'] = $junctionTask
    Assert-Rejected $junctionTask 'a junction task directory'

    $nestedLinkTask = New-TestDirectory 'nested-link'
    New-Item -ItemType Junction -Path (Join-Path $nestedLinkTask 'linked') -Target $junctionTarget | Out-Null
    Assert-Rejected $nestedLinkTask 'a task containing a junction'

    $symlinkTask = Join-Path $controlledRoot "$testId-symlink-task"
    $symlinkCreated = $false
    try {
        New-Item -ItemType SymbolicLink -Path $symlinkTask -Target $junctionTarget -ErrorAction Stop | Out-Null
        $symlinkCreated = $true
    } catch {
        if (Test-Path -LiteralPath $symlinkTask) { Remove-Item -LiteralPath $symlinkTask -Force }
        Write-Warning "SKIP symbolic link fixture creation was denied by Windows: $($_.Exception.Message)"
    }
    if ($symlinkCreated) {
        $paths['symlink-task'] = $symlinkTask
        Assert-Rejected $symlinkTask 'a symbolic-link task directory'
    }

    Write-Host 'Workspace policy checks passed.'
} finally {
    foreach ($path in $paths.Values) {
        if (Test-Path -LiteralPath $path) {
            $item = Get-Item -LiteralPath $path -Force
            if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
                Remove-Item -LiteralPath $path -Force
            } else {
                Remove-Item -LiteralPath $path -Recurse -Force
            }
        }
    }
    if ($createdRoot -and (Test-Path -LiteralPath $controlledRoot)) {
        Remove-Item -LiteralPath $controlledRoot -Force
    }
}
