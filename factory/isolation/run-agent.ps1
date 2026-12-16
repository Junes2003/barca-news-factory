param(
    [Parameter(Mandatory=$true)][string]$TaskDirectory,
    [Parameter(Mandatory=$true)][string]$Prompt,
    [switch]$ValidateOnly
)

$ErrorActionPreference = 'Stop'

function Assert-NoReparsePath([string]$Path) {
    $fullPath = [System.IO.Path]::GetFullPath($Path)
    $cursor = [System.IO.Path]::GetPathRoot($fullPath)
    $rest = $fullPath.Substring($cursor.Length)
    foreach ($segment in $rest.Split([System.IO.Path]::DirectorySeparatorChar, [System.StringSplitOptions]::RemoveEmptyEntries)) {
        $cursor = Join-Path $cursor $segment
        if (Test-Path -LiteralPath $cursor) {
            $item = Get-Item -LiteralPath $cursor -Force
            if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
                throw "Reparse points are not allowed in task paths: $cursor"
            }
        }
    }
}

function Assert-TaskTreeSafe([string]$Path) {
    foreach ($item in Get-ChildItem -LiteralPath $Path -Force -Recurse -ErrorAction Stop) {
        if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw "Symlinks and junctions are not allowed inside task directories: $($item.FullName)"
        }
        if ($item.Name -ieq '.git') {
            throw "Git metadata is not allowed inside task directories: $($item.FullName)"
        }
    }
}

$controlledRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'tasks')).TrimEnd('\')
$candidate = [System.IO.Path]::GetFullPath($TaskDirectory).TrimEnd('\')
Assert-NoReparsePath $controlledRoot
Assert-NoReparsePath $candidate

if (-not (Test-Path -LiteralPath $controlledRoot -PathType Container)) {
    New-Item -ItemType Directory -Path $controlledRoot | Out-Null
}
if (-not (Test-Path -LiteralPath $candidate -PathType Container)) {
    throw 'TaskDirectory must be an existing dedicated directory.'
}

$parent = [System.IO.Directory]::GetParent($candidate).FullName.TrimEnd('\')
if (-not [string]::Equals($parent, $controlledRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "TaskDirectory must be a direct child of the controlled task root: $controlledRoot"
}
if ([string]::Equals($candidate, $controlledRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw 'The controlled task root itself cannot be used as a task directory.'
}

$repositoryRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..')).TrimEnd('\')
foreach ($protectedRoot in @($repositoryRoot, $env:USERPROFILE, $env:HOME)) {
    if ($protectedRoot -and [string]::Equals($candidate, [System.IO.Path]::GetFullPath($protectedRoot).TrimEnd('\'), [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Repository and host home roots cannot be used as task directories: $candidate"
    }
}

Assert-TaskTreeSafe $candidate

if ($ValidateOnly) {
    Write-Output "TASK_DIRECTORY_VALID:$candidate"
    return
}

$gatewayRunning = docker inspect --format '{{.State.Running}}' barca-model-gateway 2>$null
if ($LASTEXITCODE -ne 0 -or $gatewayRunning -ne 'true') {
    throw 'Start the model gateway first with run-gateway.ps1'
}

$dockerArgs = @(
    'run', '--rm', '--network', 'barca-agent-isolated', '--read-only',
    '--tmpfs', '/tmp:rw,noexec,nosuid,size=16m',
    '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--pids-limit', '128',
    '--memory', '4g', '--cpus', '4', '--mount', "type=bind,src=$candidate,dst=/workspace",
    'barca-local-agent:1', $Prompt
)
$oldErrorActionPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
    & docker @dockerArgs
    $dockerExitCode = $LASTEXITCODE
} finally {
    $ErrorActionPreference = $oldErrorActionPreference
}
if ($dockerExitCode -ne 0) { throw "Local agent container exited with code $dockerExitCode" }
