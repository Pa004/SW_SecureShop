$ErrorActionPreference = 'Stop'

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Push-Location $repositoryRoot

try {
    $mysqlCommand = 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql --batch --skip-column-names -uroot order_db'
    $probeSql = @'
SELECT CONCAT(
    COALESCE((SELECT id FROM users_ref WHERE username = 'dparedes' AND estado = 1 LIMIT 1), 'MISSING'),
    '|',
    COALESCE((SELECT id FROM products_ref WHERE sku = 'PROD-002' AND estado = 1 LIMIT 1), 'MISSING')
);
'@
    $probeOutput = $probeSql | & docker compose exec -T order-db sh -c $mysqlCommand 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "No se pudo consultar MySQL: $($probeOutput -join ' ')"
    }

    $references = ($probeOutput | Select-Object -Last 1).ToString().Trim()
    if ($references -notmatch '^[0-9a-fA-F-]{36}\|[0-9a-fA-F-]{36}$') {
        throw 'Faltan las referencias activas del usuario dparedes o del producto PROD-002. Espera la sincronización de Orders.'
    }
    $parts = $references.Split('|')
    $userId = $parts[0]
    $productId = $parts[1]

    $invalidUserId = [guid]::NewGuid().ToString()
    $invalidUserSql = @"
SET @test_order_id = UUID();
START TRANSACTION;
INSERT INTO orders (id, user_id, status, total, version, created_at, updated_at)
VALUES (@test_order_id, '$invalidUserId', 'PENDING', 1.00, 0, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6));
ROLLBACK;
SELECT CONCAT('MISSING_USER_ORDER_COUNT=', COUNT(*)) FROM orders WHERE id = @test_order_id;
"@
    $continueAfterConstraintFailure = 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql --force --batch --skip-column-names -uroot order_db'
    $invalidUserOutput = $invalidUserSql | & docker compose exec -T order-db sh -c $continueAfterConstraintFailure 2>&1
    $invalidUserTranscript = $invalidUserOutput -join "`n"
    if ($invalidUserTranscript -notmatch 'ERROR 1644' -or
        $invalidUserTranscript -notmatch 'Usuario inexistente o inactivo' -or
        $invalidUserTranscript -notmatch 'MISSING_USER_ORDER_COUNT=0') {
        throw "MySQL no rechazó/rollback una orden con usuario inexistente. Salida: $invalidUserTranscript"
    }

    $invalidProductId = [guid]::NewGuid().ToString()
    $invalidProductSql = @"
SET @test_order_id = UUID();
SET @test_item_id = UUID();
START TRANSACTION;
INSERT INTO orders (id, user_id, status, total, version, created_at, updated_at)
VALUES (@test_order_id, '$userId', 'PENDING', 1.00, 0, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6));
INSERT INTO order_items (id, order_id, product_id, product_name, product_sku, unit_price, quantity, subtotal)
VALUES (@test_item_id, @test_order_id, '$invalidProductId', 'Prueba de referencia', 'TEST-REF', 1.00, 1, 1.00);
ROLLBACK;
SELECT CONCAT('MISSING_PRODUCT_ORDER_COUNT=', COUNT(*)) FROM orders WHERE id = @test_order_id;
"@
    $invalidProductOutput = $invalidProductSql | & docker compose exec -T order-db sh -c $continueAfterConstraintFailure 2>&1
    $invalidProductTranscript = $invalidProductOutput -join "`n"
    if ($invalidProductTranscript -notmatch 'ERROR 1644' -or
        $invalidProductTranscript -notmatch 'Producto inexistente o inactivo' -or
        $invalidProductTranscript -notmatch 'MISSING_PRODUCT_ORDER_COUNT=0') {
        throw "MySQL no rechazó/rollback un ítem con producto inexistente. Salida: $invalidProductTranscript"
    }

    $transactionSql = @"
SET @test_order_id = UUID();
SET @test_item_id = UUID();
START TRANSACTION;
INSERT INTO orders (id, user_id, status, total, version, created_at, updated_at)
VALUES (@test_order_id, '$userId', 'PENDING', 1.00, 0, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6));
INSERT INTO order_items (id, order_id, product_id, product_name, product_sku, unit_price, quantity, subtotal)
VALUES (@test_item_id, @test_order_id, '$productId', 'Prueba de restricción', 'TEST-DB', 1.00, 0, 0.00);
ROLLBACK;
SELECT CONCAT('ROLLBACK_ORDER_COUNT=', COUNT(*)) FROM orders WHERE id = @test_order_id;
"@
    $testOutput = $transactionSql | & docker compose exec -T order-db sh -c $continueAfterConstraintFailure 2>&1
    $transcript = $testOutput -join "`n"

    if ($transcript -notmatch 'ERROR 3819' -or $transcript -notmatch 'ck_items_quantity') {
        throw "MySQL no rechazó el ítem mediante ck_items_quantity. Salida: $transcript"
    }
    if ($transcript -notmatch 'ROLLBACK_ORDER_COUNT=0') {
        throw "El rollback no dejó la orden temporal fuera de la base. Salida: $transcript"
    }

    Write-Output 'PASS: MySQL rechazó una orden con usuario inexistente mediante trg_orders_bi y revirtió la transacción.'
    Write-Output 'PASS: MySQL rechazó un ítem con producto inexistente mediante trg_order_items_bi y revirtió la orden.'
    Write-Output 'PASS: MySQL rechazó quantity=0 mediante ck_items_quantity (ERROR 3819).'
    Write-Output 'PASS: la transacción revirtió la orden temporal (ROLLBACK_ORDER_COUNT=0).'
}
finally {
    Pop-Location
}
