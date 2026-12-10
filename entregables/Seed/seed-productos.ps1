$ErrorActionPreference = 'Stop'
$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$initialLocation = (Get-Location).Path

try {
    Set-Location $repositoryRoot
    docker compose run --build --rm -e ENABLE_SEED=true products-migrate
    if ($LASTEXITCODE -ne 0) {
        throw "El seed de productos terminó con código $LASTEXITCODE."
    }
}
finally {
    Set-Location $initialLocation
}
