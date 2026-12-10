$ErrorActionPreference = 'Stop'
$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$initialLocation = (Get-Location).Path

try {
    Set-Location $repositoryRoot
    docker compose run --build --rm users-seed
    if ($LASTEXITCODE -ne 0) {
        throw "El seed de usuarios terminó con código $LASTEXITCODE."
    }
}
finally {
    Set-Location $initialLocation
}
