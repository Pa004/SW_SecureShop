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

$loginBody = @{
    identifier = $Username
    password = $seedPassword
} | ConvertTo-Json

$session = Invoke-RestMethod `
    -Method Post `
    -Uri "$apiBase/api/v1/auth/login" `
    -ContentType 'application/json' `
    -Body $loginBody

if ([string]::IsNullOrWhiteSpace($session.accessToken)) {
    throw 'El login no entregó accessToken. Para este seed local, configura MFA_METHOD=none y vuelve a iniciar Users y Gateway.'
}

$headers = @{ Authorization = "Bearer $($session.accessToken)" }
$products = @(
    Invoke-RestMethod `
        -Method Get `
        -Uri "$apiBase/api/v1/products/?page=1&limit=100" `
        -Headers $headers
)
$existingOrders = @()
$ordersPageNumber = 0
do {
    $ordersPage = Invoke-RestMethod `
        -Method Get `
        -Uri "$apiBase/api/v1/orders?page=$ordersPageNumber&size=100" `
        -Headers $headers
    $existingOrders += @($ordersPage.content)
    $ordersPageNumber++
} while ($ordersPageNumber -lt [int]$ordersPage.totalPages)

$existingObservations = @($existingOrders | ForEach-Object { $_.observations })

foreach ($number in 1..10) {
    $sku = 'PROD-{0:D3}' -f $number
    $observation = 'SEED-DEMO-ORDER-{0:D3}' -f $number
    if ($existingObservations -contains $observation) {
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

    $order = Invoke-RestMethod `
        -Method Post `
        -Uri "$apiBase/api/v1/orders" `
        -Headers $headers `
        -ContentType 'application/json' `
        -Body $orderBody

    Write-Output "Orden de demostración creada: $observation, id $($order.id), estado $($order.status), total $($order.total)."
}
