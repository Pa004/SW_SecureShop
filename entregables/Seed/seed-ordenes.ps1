param(
    [string]$BaseUrl = 'http://localhost:8080',
    [string]$Username = 'dparedes',
    [string]$Password
)

$ErrorActionPreference = 'Stop'
$apiBase = $BaseUrl.TrimEnd('/')
$seedPassword = $Password
if ([string]::IsNullOrWhiteSpace($seedPassword)) {
    $seedPassword = $env:SEED_USERS_PASSWORD
}
if ([string]::IsNullOrWhiteSpace($seedPassword)) {
    $seedPassword = 'replace_with_demo_password_2026'
}

$availableClients = @('dparedes', 'ctorres', 'aparedes', 'jcastillo', 'mnavarro')
if ($Username -notin $availableClients) {
    throw "Username debe ser una cuenta CLIENTE seed: $($availableClients -join ', ')."
}
$otherClient = $availableClients | Where-Object { $_ -ne $Username } | Select-Object -First 1
$clientUsernames = @($Username, $otherClient)
$sessions = @{}
$existingObservations = @{}

foreach ($clientUsername in $clientUsernames) {
    $loginBody = @{
        identifier = $clientUsername
        password = $seedPassword
    } | ConvertTo-Json

    $session = Invoke-RestMethod `
        -Method Post `
        -Uri "$apiBase/api/v1/auth/login" `
        -ContentType 'application/json' `
        -Body $loginBody

    if ([string]::IsNullOrWhiteSpace($session.accessToken)) {
        throw "El login de $clientUsername no entregó accessToken. Para este seed local, configura MFA_METHOD=none y vuelve a iniciar Users y Gateway."
    }

    $sessions[$clientUsername] = $session
    $headers = @{ Authorization = "Bearer $($session.accessToken)" }
    $ordersPageNumber = 0
    do {
        $ordersPage = Invoke-RestMethod `
            -Method Get `
            -Uri "$apiBase/api/v1/orders?page=$ordersPageNumber&size=100" `
            -Headers $headers
        foreach ($order in $ordersPage.content) {
            if (-not [string]::IsNullOrWhiteSpace($order.observations)) {
                $existingObservations[$order.observations] = $true
            }
        }
        $ordersPageNumber++
    } while ($ordersPageNumber -lt [int]$ordersPage.totalPages)
}

$firstClient = $clientUsernames[0]
$productHeaders = @{ Authorization = "Bearer $($sessions[$firstClient].accessToken)" }
$products = @(
    Invoke-RestMethod `
        -Method Get `
        -Uri "$apiBase/api/v1/products/?page=1&limit=100" `
        -Headers $productHeaders
)

foreach ($number in 1..10) {
    $sku = 'PROD-{0:D3}' -f $number
    $observation = 'SEED-DEMO-ORDER-{0:D3}' -f $number
    if ($existingObservations.ContainsKey($observation)) {
        Write-Output "La orden de demostración $observation ya existe."
        continue
    }

    $product = $products |
        Where-Object { $_.sku -eq $sku -and $_.estado -eq $true } |
        Select-Object -First 1
    if ($null -eq $product) {
        throw "No se encontró el producto activo $sku. Ejecuta primero seed-productos.ps1."
    }
    if ($product.stock -lt 1) {
        throw "El producto $sku no tiene stock para crear la orden de demostración."
    }

    $orderBody = @{
        observations = $observation
        items = @(
            @{
                productId = $product.id
                quantity = 1
            }
        )
    } | ConvertTo-Json -Depth 5

    $clientUsername = $clientUsernames[($number - 1) % $clientUsernames.Count]
    $headers = @{ Authorization = "Bearer $($sessions[$clientUsername].accessToken)" }
    $order = Invoke-RestMethod `
        -Method Post `
        -Uri "$apiBase/api/v1/orders" `
        -Headers $headers `
        -ContentType 'application/json' `
        -Body $orderBody

    Write-Output "Orden de demostración creada: $observation, cliente $clientUsername, id $($order.id), estado $($order.status), total $($order.total)."
}
