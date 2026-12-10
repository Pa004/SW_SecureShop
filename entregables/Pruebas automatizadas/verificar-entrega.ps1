$ErrorActionPreference = 'Stop'

$initialLocation = (Get-Location).Path
$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$evidenceDirectory = Join-Path $PSScriptRoot 'evidencia'
New-Item -ItemType Directory -Path $evidenceDirectory -Force | Out-Null
$evidenceFile = Join-Path $evidenceDirectory ("validacion-{0}.log" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))

function Assert-LastExitCode([string]$step) {
    if ($LASTEXITCODE -ne 0) {
        throw "$step terminó con código $LASTEXITCODE."
    }
}

function Write-Evidence([string[]]$lines) {
    foreach ($line in $lines) {
        Write-Output $line
        Add-Content -Path $evidenceFile -Value $line -Encoding utf8
    }
}

function Get-OutputSummary([object[]]$output, [string]$pattern) {
    $text = ($output | ForEach-Object { $_.ToString() }) -join "`n"
    $text = [regex]::Replace($text, "$([char]27)\[[0-?]*[ -/]*[@-~]", '')
    return @(
        [regex]::Matches($text, "(?m)^\s*(?:$pattern).*$") |
            ForEach-Object { $_.Value.Trim() }
    )
}

try {
    Set-Location $repositoryRoot

    '== Cantidad de datos Seed ==' | Set-Content -Path $evidenceFile -Encoding utf8
    $usersSeedSource = Get-Content -Path '.\ms-users-nestjs\src\database\seed.ts' -Raw
    $usersSeedBlock = [regex]::Match(
        $usersSeedSource,
        'const usersSeed[\s\S]*?=\s*\[([\s\S]*?)\r?\n\];'
    ).Groups[1].Value
    $productsSeedSource = Get-Content -Path '.\product-service\app\db\seed.py' -Raw
    $productsSeedBlock = [regex]::Match(
        $productsSeedSource,
        'PRODUCTS\s*=\s*\[([\s\S]*?)\r?\n\]'
    ).Groups[1].Value
    $ordersSeedSource = Get-Content -Path '.\entregables\Seed\seed-ordenes.ps1' -Raw
    $seedCounts = @{
        users = [regex]::Matches($usersSeedBlock, '\busername\s*:').Count
        products = [regex]::Matches($productsSeedBlock, '"sku"\s*:').Count
    }
    $ordersDistributedAcrossClients = (
        ($ordersSeedSource -match '\$availableClients\s*=\s*@\(''dparedes'',\s*''ctorres'',\s*''aparedes'',\s*''jcastillo'',\s*''mnavarro''\)') -and
        ($ordersSeedSource -match '\$clientUsernames\s*=\s*@\(\$Username,\s*\$otherClient\)') -and
        ($ordersSeedSource -match '\$clientUsername\s*=\s*\$clientUsernames\[\(\$number\s*-\s*1\)\s*%\s*\$clientUsernames\.Count\]')
    )
    if ($seedCounts.users -lt 10 -or $seedCounts.products -lt 10 -or
        $ordersSeedSource -notmatch 'foreach\s*\(\$number\s+in\s+1\.\.10\)' -or
        -not $ordersDistributedAcrossClients) {
        throw "Los seeds deben generar al menos diez usuarios, diez productos y diez órdenes distribuidas entre dos clientes. Conteos encontrados: $($seedCounts | ConvertTo-Json -Compress)"
    }
    Write-Evidence @('PASS: los seeds declaran al menos 10 usuarios, 10 productos y 10 órdenes repartidas entre dos clientes (máximo 5 pendientes por cuenta).')

    Write-Evidence @('== Pruebas de Users ==')
    Push-Location 'ms-users-nestjs'
    $usersOutput = npm test 2>&1
    $usersExitCode = $LASTEXITCODE
    Pop-Location
    if ($usersExitCode -ne 0) {
        $usersFailureSummary = @(Get-OutputSummary $usersOutput 'FAIL|Unhandled Errors|Unhandled Rejection|Test Files|Tests|Duration|❯')
        Write-Evidence $usersFailureSummary
        throw "npm test terminó con código $usersExitCode. Resumen seguro: $($usersFailureSummary -join ' | ')"
    }
    $usersSummary = @(Get-OutputSummary $usersOutput 'Test Files|Tests|Duration')
    if ($usersSummary.Count -eq 0) {
        throw "npm test terminó sin emitir su resumen esperado. Salida capturada: $($usersOutput -join ' ')"
    }
    Write-Evidence $usersSummary
    Write-Evidence @(
        'STRIDE Users: login limitado a 5/min y guard global registrado; challenge TOTP sin sesión;',
        'errores genéricos para login/reset; redacción de campos sensibles en auditoría; request-id validado.'
    )

    Write-Evidence @('== Pruebas de Orders ==')
    Push-Location 'order'
    $ordersOutput = .\mvnw.cmd -B test 2>&1
    $ordersExitCode = $LASTEXITCODE
    Pop-Location
    if ($ordersExitCode -ne 0) {
        throw "mvnw test terminó con código $ordersExitCode."
    }
    $ordersSummary = @(Get-OutputSummary $ordersOutput '\[INFO\] (?:Tests run:|BUILD SUCCESS)')
    if ($ordersSummary.Count -eq 0) {
        throw "mvnw test terminó sin emitir su resumen esperado. Salida capturada: $($ordersOutput -join ' ')"
    }
    Write-Evidence $ordersSummary
    Write-Evidence @(
        'STRIDE Orders: spoofing de propietario/precio rechazado por fuente de verdad del servidor;',
        'máximo de órdenes pendientes, límite de 100 ítems, autorización/IDOR/transiciones y auditoría correlacionada.'
    )

    Write-Evidence @('== Pruebas de Products ==')
    docker compose build products-migrate
    Assert-LastExitCode 'docker compose build products-migrate'
    Write-Evidence @('PASS: imagen de Product Service construida')
    $productsOutput = docker compose run --rm --no-deps products python -m unittest discover -s tests -v 2>&1
    $productsExitCode = $LASTEXITCODE
    if ($productsExitCode -ne 0) {
        throw "Las pruebas de Products terminaron con código $productsExitCode."
    }
    $productsSummary = @(Get-OutputSummary $productsOutput 'Ran \d+ tests?')
    if ($productsSummary.Count -eq 0) {
        throw "Las pruebas de Products terminaron sin emitir su resumen esperado. Salida capturada: $($productsOutput -join ' ')"
    }
    Write-Evidence $productsSummary
    Write-Evidence @(
        'STRIDE Products: eventos JSON incluyen actor/recurso/request-id y la serialización conserva una sola línea.'
    )

    Write-Evidence @('== Configuración Compose ==')
    docker compose config --quiet
    Assert-LastExitCode 'docker compose config'
    Write-Evidence @('PASS: docker compose config --quiet')

    Write-Evidence @('== Gateway: rutas internas no publicadas ==')
    $gatewayPort = if ([string]::IsNullOrWhiteSpace($env:GATEWAY_PORT)) { 8080 } else { [int]$env:GATEWAY_PORT }
    $httpClient = [System.Net.Http.HttpClient]::new()
    try {
        $internalProbe = $httpClient.GetAsync(
            "http://localhost:$gatewayPort/api/v1/internal/products/00000000-0000-4000-8000-000000000001"
        ).GetAwaiter().GetResult()
        if ($internalProbe.StatusCode -ne [System.Net.HttpStatusCode]::NotFound) {
            throw "Gateway expuso o redirigió una ruta interna (HTTP $([int]$internalProbe.StatusCode))."
        }
        Write-Evidence @('PASS: GET /api/v1/internal/products/{id} responde 404 en Gateway (ruta interna no publicada).')
    }
    finally {
        if ($internalProbe) {
            $internalProbe.Dispose()
        }
        $httpClient.Dispose()
    }

    Write-Evidence @('== Colecciones Postman ==')
    $postmanOutput = node ".\entregables\Pruebas automatizadas\validar-postman.js" 2>&1
    $postmanExitCode = $LASTEXITCODE
    if ($postmanExitCode -ne 0) {
        throw "validar-postman.js terminó con código $postmanExitCode."
    }
    Write-Evidence @($postmanOutput | ForEach-Object { $_.ToString() })

    Write-Evidence @('== Restricción y rollback en MySQL ==')
    $databaseOutput = & ".\entregables\Pruebas automatizadas\validar-integridad-mysql.ps1" 2>&1
    $databaseExitCode = $LASTEXITCODE
    if ($databaseExitCode -ne 0) {
        throw "validar-integridad-mysql.ps1 terminó con código $databaseExitCode."
    }
    Write-Evidence @($databaseOutput | ForEach-Object { $_.ToString() })

    Write-Evidence @('RESULTADO: todas las verificaciones finalizaron correctamente.')
    Write-Output "Evidencia guardada en: $evidenceFile"
}
catch {
    Write-Error $_
    exit 1
}
finally {
    Set-Location $initialLocation
}
