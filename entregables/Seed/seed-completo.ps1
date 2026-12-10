$ErrorActionPreference = 'Stop'
$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$initialLocation = (Get-Location).Path

try {
    Set-Location $repositoryRoot
    docker compose up --build -d --wait
    if ($LASTEXITCODE -ne 0) {
        throw "Docker Compose terminó con código $LASTEXITCODE."
    }

    & (Join-Path $PSScriptRoot 'seed-usuarios.ps1')
    & (Join-Path $PSScriptRoot 'seed-productos.ps1')

    Write-Output 'Esperando la sincronización de referencias de Orders (35 segundos)...'
    Start-Sleep -Seconds 35

    & (Join-Path $PSScriptRoot 'seed-ordenes.ps1')
}
finally {
    Set-Location $initialLocation
}
